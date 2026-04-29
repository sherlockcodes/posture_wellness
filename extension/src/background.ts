import { api } from "./api";
import { ActivityType, PostureState, SessionMode, WellnessSettings } from "./types";

const STORAGE_KEYS = {
  state: "wellnessHub.state",
  settings: "wellnessHub.settings",
  sessionMode: "wellnessHub.sessionMode",
  focusModeActive: "wellnessHub.focusModeActive",
  adhocMeetingActive: "wellnessHub.adhocMeetingActive",
  lastStateChangedAt: "wellnessHub.lastStateChangedAt",
  lastPostureAlarmFiredAt: "wellnessHub.lastPostureAlarmFiredAt",
} as const;

const DEFAULT_SETTINGS: WellnessSettings = {
  sittingDurationMinutes: 45,
  standingDurationMinutes: 15,
  maxStandTimeMinutes: 60,
  breakFrequencyMinutes: 60,
  wellnessThresholdPercent: 80,
  householdTask: "dishes",
};

const NOTIFICATION_AUTO_CLOSE_MS = 5000;
const POSTURE_TIMER = "posture-timer";
const BREAK_TIMER = "break-frequency";
const MOCK_CALENDAR_TIMER = "mock-calendar-sync";

const getStorage = <T>(key: string): Promise<T | undefined> =>
  chrome.storage.local.get(key).then((result) => result[key] as T | undefined);

const setStorage = (values: Record<string, unknown>) => chrome.storage.local.set(values);

const getSettings = async () =>
  (await getStorage<WellnessSettings>(STORAGE_KEYS.settings)) ?? DEFAULT_SETTINGS;

const getState = async () => (await getStorage<PostureState>(STORAGE_KEYS.state)) ?? "Sitting";

const getSessionMode = async (): Promise<SessionMode> => {
  const mode = await getStorage<SessionMode>(STORAGE_KEYS.sessionMode);
  return mode === "Work" || mode === "Break" ? mode : null;
};

const getFocusModeActive = async () => {
  const explicitValue = await getStorage<boolean>(STORAGE_KEYS.focusModeActive);
  if (typeof explicitValue === "boolean") {
    return explicitValue;
  }

  return (await getStorage<SessionMode>(STORAGE_KEYS.sessionMode)) === "Focus";
};

const getAdhocMeetingActive = async () =>
  (await getStorage<boolean>(STORAGE_KEYS.adhocMeetingActive)) ?? false;

const createNotification = async (
  id: string,
  title: string,
  message: string,
  buttons: chrome.notifications.ButtonOptions[] = [],
  options: { requireInteraction?: boolean } = {},
) => {
  if (await getFocusModeActive()) {
    return { id, permissionLevel: "suppressed-focus" };
  }

  await new Promise<void>((resolve) => {
    chrome.notifications.clear(id, () => resolve());
  });

  const permissionLevel = await new Promise<string>((resolve) => {
    chrome.notifications.getPermissionLevel(resolve);
  });

  return new Promise<{ id: string; permissionLevel: string }>((resolve, reject) => {
    chrome.notifications.create(
      id,
      {
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
        title,
        message,
        priority: 2,
        requireInteraction: options.requireInteraction ?? true,
        ...(buttons.length > 0 ? { buttons } : {}),
      },
      (notificationId) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }

        const createdId = notificationId ?? id;
        setTimeout(() => {
          chrome.notifications.clear(createdId);
        }, NOTIFICATION_AUTO_CLOSE_MS);
        resolve({ id: createdId, permissionLevel });
      },
    );
  });
};

const activityTypeForState = (state: PostureState): ActivityType =>
  state === "Standing" ? "stand_time" : "sit_time";

const recordState = async (state: PostureState, notes?: string) => {
  const occurredAt = new Date().toISOString();

  await setStorage({
    [STORAGE_KEYS.state]: state,
    [STORAGE_KEYS.lastStateChangedAt]: occurredAt,
  });

  await Promise.allSettled([
    api.saveState({ state, occurredAt, source: "extension", notes }),
    api.createActivityLog({
      type: activityTypeForState(state),
      occurredAt,
      source: "extension",
      notes,
    }),
  ]);

  await schedulePostureTimer();
  return { state, occurredAt };
};

let sessionModeUpdateQueue: Promise<unknown> = Promise.resolve();

const setSessionMode = async (sessionMode: SessionMode) => {
  const occurredAt = new Date().toISOString();
  const previousMode = await getSessionMode();
  const previousFocusActive = await getFocusModeActive();
  await setStorage({
    [STORAGE_KEYS.sessionMode]: sessionMode,
    ...(sessionMode === "Break" ? { [STORAGE_KEYS.focusModeActive]: false } : {}),
  });

  const syncs: Promise<unknown>[] = [];

  if (previousMode && previousMode !== sessionMode) {
    syncs.push(
      api.createSessionModeEvent({
        mode: previousMode,
        action: "end",
        occurredAt,
        source: "extension",
        notes: `${previousMode} mode ended.`,
      }),
    );
  }

  if (sessionMode && sessionMode !== previousMode) {
    syncs.push(
      api.createSessionModeEvent({
        mode: sessionMode,
        action: "start",
        occurredAt,
        source: "extension",
        notes: `${sessionMode} mode started.`,
      }),
    );
  }

  if (sessionMode === "Break" && previousMode !== "Break") {
    syncs.push(api.createActivityLog({
      type: "break_time",
      occurredAt,
      source: "extension",
      notes: "Break mode started.",
    }));
  }

  if (sessionMode === "Break" && previousFocusActive) {
    syncs.push(
      api.createSessionModeEvent({
        mode: "Focus",
        action: "end",
        occurredAt,
        source: "extension",
        notes: "Focus mode ended because Break mode started.",
      }),
    );
  }

  await Promise.allSettled(syncs);
  return { sessionMode, focusModeActive: sessionMode === "Break" ? false : previousFocusActive, occurredAt };
};

const queueSessionModeUpdate = (sessionMode: SessionMode) => {
  const update = sessionModeUpdateQueue
    .catch(() => undefined)
    .then(() => setSessionMode(sessionMode));
  sessionModeUpdateQueue = update.then(
    () => undefined,
    () => undefined,
  );
  return update;
};

let focusModeUpdateQueue: Promise<unknown> = Promise.resolve();

const setFocusModeActive = async (focusModeActive: boolean) => {
  const occurredAt = new Date().toISOString();
  const previousActive = await getFocusModeActive();
  const storedSessionMode = await getStorage<SessionMode>(STORAGE_KEYS.sessionMode);
  await setStorage({
    [STORAGE_KEYS.focusModeActive]: focusModeActive,
    ...(storedSessionMode === "Focus"
      ? { [STORAGE_KEYS.sessionMode]: null }
      : {}),
  });

  if (previousActive !== focusModeActive) {
    await api.createSessionModeEvent({
      mode: "Focus",
      action: focusModeActive ? "start" : "end",
      occurredAt,
      source: "extension",
      notes: focusModeActive ? "Focus mode started." : "Focus mode ended.",
    }).catch(() => undefined);
  }

  return { focusModeActive, occurredAt };
};

const queueFocusModeUpdate = (focusModeActive: boolean) => {
  const update = focusModeUpdateQueue
    .catch(() => undefined)
    .then(() => setFocusModeActive(focusModeActive));
  focusModeUpdateQueue = update.then(
    () => undefined,
    () => undefined,
  );
  return update;
};

const setAdhocMeetingActive = async (adhocMeetingActive: boolean) => {
  const occurredAt = new Date().toISOString();
  const previousActive = await getAdhocMeetingActive();
  await setStorage({ [STORAGE_KEYS.adhocMeetingActive]: adhocMeetingActive });

  if (previousActive !== adhocMeetingActive) {
    await api.createMeetingEvent({
      action: adhocMeetingActive ? "start" : "end",
      occurredAt,
      source: "extension",
      notes: adhocMeetingActive ? "Adhoc meeting started." : "Adhoc meeting ended.",
    }).catch(() => undefined);
  }

  return { adhocMeetingActive, occurredAt };
};

const schedulePostureTimer = async () => {
  const [state, settings] = await Promise.all([getState(), getSettings()]);
  const delayInMinutes =
    state === "Sitting"
      ? settings.sittingDurationMinutes
      : Math.min(settings.standingDurationMinutes, settings.maxStandTimeMinutes);

  await chrome.alarms.clear(POSTURE_TIMER);
  chrome.alarms.create(POSTURE_TIMER, {
    when: Date.now() + delayInMinutes * 60 * 1000,
  });
};

const scheduleBreakTimer = async () => {
  const settings = await getSettings();
  await chrome.alarms.clear(BREAK_TIMER);
  chrome.alarms.create(BREAK_TIMER, {
    delayInMinutes: settings.breakFrequencyMinutes,
    periodInMinutes: settings.breakFrequencyMinutes,
  });
};

const scheduleMockCalendarSync = async () => {
  await chrome.alarms.clear(MOCK_CALENDAR_TIMER);
  chrome.alarms.create(MOCK_CALENDAR_TIMER, {
    delayInMinutes: 120,
    periodInMinutes: 120,
  });
};

const notifyForPostureTimer = async () => {
  const state = await getState();
  await setStorage({ [STORAGE_KEYS.lastPostureAlarmFiredAt]: new Date().toISOString() });

  if (state === "Sitting") {
    await createNotification(
      `wellness-hub-stand-${Date.now()}`,
      "Time to stand",
      "Your sitting interval is complete. Stand up to keep your score on track.",
      [{ title: "I'm Standing now" }],
      { requireInteraction: false },
    );
    await chrome.action.setBadgeText({ text: "UP" });
    return;
  }

  await createNotification(
    `wellness-hub-sit-${Date.now()}`,
    "Time to sit",
    "Your standing interval is complete. Sit when you're ready.",
    [{ title: "I'm Sitting now" }],
    { requireInteraction: false },
  );
  await chrome.action.setBadgeText({ text: "SIT" });
};

const notifyForBreak = async () => {
  await api.createActivityLog({
    type: "break_time",
    occurredAt: new Date().toISOString(),
    source: "extension",
    notes: "Break frequency reminder triggered.",
  }).catch(() => undefined);

  await createNotification(
    "wellness-hub-break",
    "Break reminder",
    "Take a short reset: stretch, hydrate, and look away from the screen.",
    [{ title: "Done" }],
  );
};

const notifyForMeeting = async () => {
  const state = await getState();

  if (state === "Standing") {
    return;
  }

  await createNotification(
    "wellness-hub-meeting",
    "Stand and Attend",
    "Mock calendar sync found a meeting starting now. Stand up for this one.",
    [{ title: "I'm Standing now" }],
  );
};

const notifyForTest = async () => {
  const notificationId = `wellness-hub-test-${Date.now()}`;
  const result = await createNotification(
    notificationId,
    "Wellness Hub test",
    "Notifications are working. Timer reminders will appear from the background worker.",
    [],
    { requireInteraction: false },
  );
  await chrome.action.setBadgeText({ text: "OK" });
  await chrome.action.setBadgeBackgroundColor({ color: "#0f766e" });
  return result;
};

const bootstrap = async () => {
  const [serverSettings, serverState] = await Promise.allSettled([
    api.getSettings(),
    api.getCurrentState(),
  ]);

  const settings =
    serverSettings.status === "fulfilled" ? serverSettings.value : await getSettings();
  const state =
    serverState.status === "fulfilled" && serverState.value.state
      ? serverState.value.state
      : await getState();

  await setStorage({
    [STORAGE_KEYS.settings]: settings,
    [STORAGE_KEYS.state]: state,
  });

  await Promise.all([schedulePostureTimer(), scheduleBreakTimer(), scheduleMockCalendarSync()]);
};

chrome.runtime.onInstalled.addListener(() => {
  void bootstrap();
});

chrome.runtime.onStartup.addListener(() => {
  void bootstrap();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POSTURE_TIMER) {
    void notifyForPostureTimer().finally(() => {
      void schedulePostureTimer();
    });
  }

  if (alarm.name === BREAK_TIMER) {
    void notifyForBreak();
  }

  if (alarm.name === MOCK_CALENDAR_TIMER) {
    void notifyForMeeting();
  }
});

chrome.notifications.onButtonClicked.addListener((notificationId) => {
  if (notificationId.startsWith("wellness-hub-stand") || notificationId === "wellness-hub-meeting") {
    void recordState("Standing", "Updated from notification action.");
  }

  if (notificationId.startsWith("wellness-hub-sit")) {
    void recordState("Sitting", "Updated from notification action.");
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_STATUS") {
    void Promise.all([
      getState(),
      getSettings(),
      getSessionMode(),
      getFocusModeActive(),
      getAdhocMeetingActive(),
      chrome.alarms.get(POSTURE_TIMER),
      getStorage<string>(STORAGE_KEYS.lastPostureAlarmFiredAt),
    ]).then(
      ([state, settings, sessionMode, focusModeActive, adhocMeetingActive, postureAlarm, lastPostureAlarmFiredAt]) =>
        sendResponse({
          state,
          settings,
          sessionMode,
          focusModeActive,
          adhocMeetingActive,
          nextPostureAlarmAt: postureAlarm?.scheduledTime ?? null,
          lastPostureAlarmFiredAt: lastPostureAlarmFiredAt ?? null,
        }),
    );
    return true;
  }

  if (message?.type === "SET_STATE") {
    void recordState(message.state, "Updated from popup.").then(sendResponse);
    return true;
  }

  if (message?.type === "SET_SESSION_MODE") {
    const requestedMode = message.sessionMode;

    if (
      requestedMode !== "Work" &&
      requestedMode !== "Break" &&
      requestedMode !== null
    ) {
      sendResponse({ error: "sessionMode must be Work, Break, or null." });
      return false;
    }

    void queueSessionModeUpdate(requestedMode).then(sendResponse);
    return true;
  }

  if (message?.type === "SET_FOCUS_MODE_ACTIVE") {
    if (typeof message.focusModeActive !== "boolean") {
      sendResponse({ error: "focusModeActive must be a boolean." });
      return false;
    }

    void queueFocusModeUpdate(message.focusModeActive).then(sendResponse);
    return true;
  }

  if (message?.type === "SET_ADHOC_MEETING_ACTIVE") {
    if (typeof message.adhocMeetingActive !== "boolean") {
      sendResponse({ error: "adhocMeetingActive must be a boolean." });
      return false;
    }

    void setAdhocMeetingActive(message.adhocMeetingActive).then(sendResponse);
    return true;
  }

  if (message?.type === "SAVE_SETTINGS") {
    void (async () => {
      const settings = { ...DEFAULT_SETTINGS, ...(message.settings as Partial<WellnessSettings>) };
      await setStorage({ [STORAGE_KEYS.settings]: settings });
      await api.saveSettings(settings).catch(() => undefined);
      await Promise.all([schedulePostureTimer(), scheduleBreakTimer()]);
      sendResponse({ settings });
    })();
    return true;
  }

  if (message?.type === "MOCK_MEETING_START") {
    void notifyForMeeting().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type === "TEST_NOTIFICATION") {
    void notifyForTest()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: Error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});
