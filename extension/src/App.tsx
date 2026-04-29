import {
  Activity,
  Bell,
  Briefcase,
  CalendarClock,
  Coffee,
  Focus,
  Settings,
  Timer,
  UserRoundCheck,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { PostureState, SessionMode, WellnessSettings } from "./types";

const DEFAULT_SETTINGS: WellnessSettings = {
  sittingDurationMinutes: 45,
  standingDurationMinutes: 15,
  maxStandTimeMinutes: 60,
  breakFrequencyMinutes: 60,
  wellnessThresholdPercent: 80,
  householdTask: "dishes",
};

type StatusResponse = {
  state: PostureState;
  sessionMode: SessionMode;
  focusModeActive: boolean;
  adhocMeetingActive: boolean;
  settings: WellnessSettings;
  nextPostureAlarmAt: number | null;
  lastPostureAlarmFiredAt: string | null;
};

const sendMessage = <T,>(message: Record<string, unknown>) =>
  new Promise<T>((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      reject(new Error("Chrome runtime is not available."));
      return;
    }

    chrome.runtime.sendMessage(message, (response) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve(response as T);
    });
  });

export function App() {
  const [state, setState] = useState<PostureState>("Sitting");
  const [sessionMode, setSessionMode] = useState<SessionMode>(null);
  const [focusModeActive, setFocusModeActive] = useState(false);
  const [adhocMeetingActive, setAdhocMeetingActive] = useState(false);
  const [settings, setSettings] = useState<WellnessSettings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("Loading local status...");
  const [nextPostureAlarmAt, setNextPostureAlarmAt] = useState<number | null>(null);
  const [lastPostureAlarmFiredAt, setLastPostureAlarmFiredAt] = useState<string | null>(null);
  const [modeSaving, setModeSaving] = useState(false);
  const [focusSaving, setFocusSaving] = useState(false);

  const nextPrompt = useMemo(
    () =>
      state === "Sitting"
        ? `Stand reminder after ${settings.sittingDurationMinutes} minutes`
        : `Sit reminder after ${Math.min(settings.standingDurationMinutes, settings.maxStandTimeMinutes)} minutes`,
    [settings.maxStandTimeMinutes, settings.sittingDurationMinutes, settings.standingDurationMinutes, state],
  );

  useEffect(() => {
    sendMessage<StatusResponse>({ type: "GET_STATUS" })
      .then((response) => {
        setState(response.state);
        setSessionMode(response.sessionMode);
        setFocusModeActive(response.focusModeActive);
        setAdhocMeetingActive(response.adhocMeetingActive);
        setSettings(response.settings);
        setNextPostureAlarmAt(response.nextPostureAlarmAt);
        setLastPostureAlarmFiredAt(response.lastPostureAlarmFiredAt);
        setStatus("Connected to extension service worker.");
      })
      .catch(() => setStatus("Open this popup from the installed Chrome extension."));
  }, []);

  const updateState = async (nextState: PostureState) => {
    setStatus(`Saving ${nextState.toLowerCase()} state...`);
    const response = await sendMessage<{ state: PostureState }>({
      type: "SET_STATE",
      state: nextState,
    });
    setState(response.state);
    setStatus(`${nextState} state saved locally and synced to the server.`);
  };

  const updateSessionMode = async (selectedMode: "Work" | "Break") => {
    if (modeSaving) {
      return;
    }

    const nextMode: SessionMode = sessionMode === selectedMode ? null : selectedMode;
    setStatus(nextMode ? `Switching ${nextMode.toLowerCase()} mode on...` : "Turning mode off...");
    setModeSaving(true);

    try {
      const response = await sendMessage<{ sessionMode: SessionMode; focusModeActive?: boolean }>({
        type: "SET_SESSION_MODE",
        sessionMode: nextMode,
      });

      setSessionMode(response.sessionMode);
      if (typeof response.focusModeActive === "boolean") {
        setFocusModeActive(response.focusModeActive);
      }
      setStatus(
        response.sessionMode === "Break"
          ? "Break Mode is on. Focus Mode is off."
          : response.sessionMode
            ? `${response.sessionMode} Mode is on.`
            : "Work Mode and Break Mode are off.",
      );
    } finally {
      setModeSaving(false);
    }
  };

  const toggleFocusMode = async () => {
    if (focusSaving) {
      return;
    }

    const nextActive = !focusModeActive;
    setStatus(nextActive ? "Turning focus mode on..." : "Turning focus mode off...");
    setFocusSaving(true);

    try {
      const response = await sendMessage<{ focusModeActive: boolean }>({
        type: "SET_FOCUS_MODE_ACTIVE",
        focusModeActive: nextActive,
      });

      setFocusModeActive(response.focusModeActive);
      setStatus(
        response.focusModeActive
          ? "Focus Mode is on. Notifications are muted."
          : "Focus Mode is off.",
      );
    } finally {
      setFocusSaving(false);
    }
  };

  const toggleAdhocMeeting = async () => {
    const nextActive = !adhocMeetingActive;
    setStatus(nextActive ? "Starting adhoc meeting..." : "Ending adhoc meeting...");

    const response = await sendMessage<{ adhocMeetingActive: boolean }>({
      type: "SET_ADHOC_MEETING_ACTIVE",
      adhocMeetingActive: nextActive,
    });

    setAdhocMeetingActive(response.adhocMeetingActive);
    setStatus(response.adhocMeetingActive ? "Adhoc Meeting is on." : "Adhoc Meeting is off.");
  };

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus("Saving settings...");

    const response = await sendMessage<{ settings: WellnessSettings }>({
      type: "SAVE_SETTINGS",
      settings,
    });

    setSettings(response.settings);
    const refreshed = await sendMessage<StatusResponse>({ type: "GET_STATUS" });
    setNextPostureAlarmAt(refreshed.nextPostureAlarmAt);
    setLastPostureAlarmFiredAt(refreshed.lastPostureAlarmFiredAt);
    setStatus("Settings saved. Timers were rescheduled.");
  };

  const testNotification = async () => {
    setStatus("Sending test notification...");
    const response = await sendMessage<{
      ok: boolean;
      result?: { id: string; permissionLevel: string };
      error?: string;
    }>({ type: "TEST_NOTIFICATION" });

    if (!response.ok) {
      setStatus(`Notification failed: ${response.error ?? "Unknown Chrome error"}`);
      return;
    }

    setStatus(
      `Notification created (${response.result?.permissionLevel ?? "unknown"} permission). If unseen, check Notification Centre.`,
    );
  };

  return (
    <main className="min-h-[560px] w-[380px] bg-slate-950 p-4 text-slate-100">
      <section className="rounded-3xl border border-teal-300/20 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-teal-300">Wellness Hub</p>
            <h1 className="mt-1 text-2xl font-semibold">Posture Control</h1>
          </div>
          <div className="rounded-2xl bg-teal-400/10 p-3 text-teal-300">
            <Activity size={28} />
          </div>
        </div>

        <div className="mt-5 rounded-2xl bg-slate-800 p-4">
          <p className="text-sm text-slate-400">Current state</p>
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserRoundCheck className="text-teal-300" size={22} />
              <span className="text-3xl font-bold">{state}</span>
            </div>
            <span className="rounded-full bg-teal-400/10 px-3 py-1 text-xs text-teal-200">
              Local-first
            </span>
          </div>
          <p className="mt-3 flex items-center gap-2 text-sm text-slate-300">
            <Timer size={16} />
            {nextPrompt}
          </p>
          {nextPostureAlarmAt ? (
            <p className="mt-2 text-xs text-slate-400">
              Next reminder: {new Date(nextPostureAlarmAt).toLocaleTimeString()}
            </p>
          ) : null}
          {lastPostureAlarmFiredAt ? (
            <p className="mt-1 text-xs text-slate-500">
              Last fired: {new Date(lastPostureAlarmFiredAt).toLocaleTimeString()}
            </p>
          ) : null}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            aria-pressed={state === "Standing"}
            className={`rounded-2xl px-4 py-3 font-semibold transition ${
              state === "Standing"
                ? "bg-teal-400 text-slate-950 hover:bg-teal-300"
                : "bg-slate-700 text-white hover:bg-slate-600"
            }`}
            onClick={() => updateState("Standing")}
            type="button"
          >
            I'm Standing
          </button>
          <button
            aria-pressed={state === "Sitting"}
            className={`rounded-2xl px-4 py-3 font-semibold transition ${
              state === "Sitting"
                ? "bg-teal-400 text-slate-950 hover:bg-teal-300"
                : "bg-slate-700 text-white hover:bg-slate-600"
            }`}
            onClick={() => updateState("Sitting")}
            type="button"
          >
            I'm Sitting
          </button>
        </div>

        <button
          aria-pressed={adhocMeetingActive}
          className={`mt-3 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 font-semibold transition ${
            adhocMeetingActive
              ? "bg-teal-400 text-slate-950 hover:bg-teal-300"
              : "bg-slate-800 text-slate-100 hover:bg-slate-700"
          }`}
          onClick={toggleAdhocMeeting}
          type="button"
        >
          <CalendarClock size={17} />
          Adhoc Meeting {adhocMeetingActive ? "On" : "Off"}
        </button>
      </section>

      <section className="mt-4 rounded-3xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Session Mode</p>
            <h2 className="mt-1 text-lg font-semibold">
              {sessionMode ? `${sessionMode} Mode On` : "Work/Break Off"}
            </h2>
          </div>
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
            Work/Break exclusive
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            aria-pressed={sessionMode === "Work"}
            className={`flex items-center justify-center gap-2 rounded-2xl px-4 py-3 font-semibold transition ${
              sessionMode === "Work"
                ? "bg-teal-400 text-slate-950 hover:bg-teal-300"
                : "bg-slate-800 text-slate-100 hover:bg-slate-700"
            }`}
            disabled={modeSaving}
            onClick={() => updateSessionMode("Work")}
            type="button"
          >
            <Briefcase size={17} />
            Work Mode
          </button>
          <button
            aria-pressed={sessionMode === "Break"}
            className={`flex items-center justify-center gap-2 rounded-2xl px-4 py-3 font-semibold transition ${
              sessionMode === "Break"
                ? "bg-teal-400 text-slate-950 hover:bg-teal-300"
                : "bg-slate-800 text-slate-100 hover:bg-slate-700"
            }`}
            disabled={modeSaving}
            onClick={() => updateSessionMode("Break")}
            type="button"
          >
            <Coffee size={17} />
            Break Mode
          </button>
        </div>
        <button
          aria-pressed={focusModeActive}
          className={`mt-3 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 font-semibold transition ${
            focusModeActive
              ? "bg-teal-400 text-slate-950 hover:bg-teal-300"
              : "bg-slate-800 text-slate-100 hover:bg-slate-700"
          }`}
          disabled={focusSaving}
          onClick={toggleFocusMode}
          type="button"
        >
          <Focus size={17} />
          Focus Mode {focusModeActive ? "On" : "Off"}
        </button>
        {focusModeActive ? (
          <p className="mt-3 rounded-2xl bg-teal-400/10 px-3 py-2 text-center text-xs text-teal-200">
            Focus Mode can run with Work Mode and mutes all Wellness Hub notifications.
          </p>
        ) : null}
      </section>

      <form className="mt-4 rounded-3xl border border-slate-800 bg-slate-900 p-5" onSubmit={saveSettings}>
        <div className="mb-4 flex items-center gap-2">
          <Settings className="text-teal-300" size={20} />
          <h2 className="text-lg font-semibold">Settings</h2>
        </div>

        <label className="block text-sm text-slate-300">
          Sitting Duration
          <input
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            min={1}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                sittingDurationMinutes: Number(event.target.value),
              }))
            }
            type="number"
            value={settings.sittingDurationMinutes}
          />
        </label>

        <label className="mt-3 block text-sm text-slate-300">
          Standing Duration
          <input
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            min={1}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                standingDurationMinutes: Number(event.target.value),
              }))
            }
            type="number"
            value={settings.standingDurationMinutes}
          />
        </label>

        <label className="mt-3 block text-sm text-slate-300">
          Max Stand Time
          <input
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            min={1}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                maxStandTimeMinutes: Number(event.target.value),
              }))
            }
            type="number"
            value={settings.maxStandTimeMinutes}
          />
        </label>

        <label className="mt-3 block text-sm text-slate-300">
          Break Frequency
          <input
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            min={1}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                breakFrequencyMinutes: Number(event.target.value),
              }))
            }
            type="number"
            value={settings.breakFrequencyMinutes}
          />
        </label>

        <button
          className="mt-4 w-full rounded-2xl bg-white px-4 py-3 font-semibold text-slate-950 transition hover:bg-slate-200"
          type="submit"
        >
          Save Settings
        </button>
      </form>

      <section className="mt-4">
        <button
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 px-3 py-3 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
          onClick={testNotification}
          type="button"
        >
          <Bell size={16} />
          Test Notification
        </button>
      </section>

      <div className="mt-3 flex items-center justify-center gap-2 rounded-2xl bg-slate-800 px-3 py-3 text-sm text-slate-300">
        <Coffee size={16} />
        Breaks every {settings.breakFrequencyMinutes}m
      </div>

      <p className="mt-4 text-center text-xs text-slate-400">{status}</p>
    </main>
  );
}
