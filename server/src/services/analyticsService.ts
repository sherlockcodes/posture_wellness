import {
  differenceInMinutes,
  eachDayOfInterval,
  endOfDay,
  format,
  isBefore,
  max,
  min,
  parseISO,
  startOfDay,
  subDays,
} from "date-fns";
import {
  calendarBusyBlocks,
  choresStore,
  meetingEvents,
  sessionModeEvents,
  settingsStore,
  stateEvents,
} from "../db.js";
import { CalendarBusyBlock, MeetingEvent, SessionMode, SessionModeEvent, StateEvent } from "../types.js";

type Interval = {
  type: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
};

const TARGET_WORK_MINUTES = 8 * 60;

const clampInterval = (startAt: Date, endAt: Date, rangeStart: Date, rangeEnd: Date) => {
  const start = max([startAt, rangeStart]);
  const end = min([endAt, rangeEnd]);

  if (!isBefore(start, end)) {
    return null;
  }

  return {
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    durationMinutes: Math.max(differenceInMinutes(end, start), 0),
  };
};

const sumMinutes = (intervals: Interval[]) =>
  intervals.reduce((total, interval) => total + interval.durationMinutes, 0);

const reconstructModeSessions = (
  events: SessionModeEvent[],
  mode: SessionMode,
  rangeStart: Date,
  rangeEnd: Date,
  now: Date,
): Interval[] => {
  const sessions: Interval[] = [];
  let openStart: Date | null = null;
  const endsTargetMode = (event: SessionModeEvent) => {
    if (event.mode === mode) {
      return event.action === "end";
    }

    if (mode === "Focus") {
      return false;
    }

    return event.action === "start" && (event.mode === "Work" || event.mode === "Break");
  };

  for (const event of events) {
    const occurredAt = parseISO(event.occurredAt);

    if (event.mode === mode && event.action === "start") {
      if (openStart) {
        const clipped = clampInterval(openStart, occurredAt, rangeStart, rangeEnd);
        if (clipped) {
          sessions.push({ type: mode, ...clipped });
        }
      }
      openStart = occurredAt;
      continue;
    }

    if (openStart && endsTargetMode(event)) {
      const clipped = clampInterval(openStart, occurredAt, rangeStart, rangeEnd);
      if (clipped) {
        sessions.push({ type: mode, ...clipped });
      }
      openStart = null;
    }
  }

  if (openStart) {
    const clipped = clampInterval(openStart, now, rangeStart, rangeEnd);
    if (clipped) {
      sessions.push({ type: mode, ...clipped });
    }
  }

  return sessions;
};

const getActiveMode = (events: SessionModeEvent[], mode: SessionMode) => {
  const latest = [...events]
    .reverse()
    .find((event) => event.mode === mode);
  return latest?.action === "start";
};

const getActiveWorkBreakMode = (events: SessionModeEvent[]) => {
  const latest = [...events]
    .reverse()
    .find((event) => event.mode === "Work" || event.mode === "Break");
  return latest?.action === "start" ? latest.mode : null;
};

const reconstructMeetingSessions = (
  events: MeetingEvent[],
  rangeStart: Date,
  rangeEnd: Date,
  now: Date,
): Interval[] => {
  const sessions: Interval[] = [];
  let openStart: Date | null = null;

  for (const event of events) {
    const occurredAt = parseISO(event.occurredAt);

    if (event.action === "start") {
      openStart = occurredAt;
      continue;
    }

    if (openStart) {
      const clipped = clampInterval(openStart, occurredAt, rangeStart, rangeEnd);
      if (clipped) {
        sessions.push({ type: "Adhoc Meeting", ...clipped });
      }
      openStart = null;
    }
  }

  if (openStart) {
    const clipped = clampInterval(openStart, now, rangeStart, rangeEnd);
    if (clipped) {
      sessions.push({ type: "Adhoc Meeting", ...clipped });
    }
  }

  return sessions;
};

const reconstructPostureSessions = (
  events: StateEvent[],
  rangeStart: Date,
  rangeEnd: Date,
  now: Date,
): Interval[] => {
  const sessions: Interval[] = [];

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    const nextEvent = events[index + 1];
    const startAt = parseISO(event.occurredAt);
    const endAt = nextEvent ? parseISO(nextEvent.occurredAt) : now;
    const clipped = clampInterval(startAt, endAt, rangeStart, rangeEnd);

    if (clipped) {
      sessions.push({ type: event.state, ...clipped });
    }
  }

  return sessions;
};

const toBusyIntervals = (blocks: CalendarBusyBlock[], rangeStart: Date, rangeEnd: Date): Interval[] =>
  blocks
    .map((block) => {
      const clipped = clampInterval(parseISO(block.startAt), parseISO(block.endAt), rangeStart, rangeEnd);
      return clipped ? { type: "Planned Meeting", ...clipped } : null;
    })
    .filter((item): item is Interval => item !== null);

const getRangeData = (rangeStart: Date, rangeEnd: Date) => {
  const now = new Date();
  const sessionEvents = sessionModeEvents.list({ limit: 10000 });
  const postureEvents = stateEvents.list({ limit: 10000 });
  const adhocMeetingEvents = meetingEvents.list({ limit: 10000 });
  const busyBlocks = calendarBusyBlocks.list({
    from: rangeStart.toISOString(),
    to: rangeEnd.toISOString(),
  });

  const workSessions = reconstructModeSessions(sessionEvents, "Work", rangeStart, rangeEnd, now);
  const breakSessions = reconstructModeSessions(sessionEvents, "Break", rangeStart, rangeEnd, now);
  const focusSessions = reconstructModeSessions(sessionEvents, "Focus", rangeStart, rangeEnd, now);
  const postureSessions = reconstructPostureSessions(postureEvents, rangeStart, rangeEnd, now);
  const adhocMeetingSessions = reconstructMeetingSessions(adhocMeetingEvents, rangeStart, rangeEnd, now);
  const plannedMeetingSessions = toBusyIntervals(busyBlocks, rangeStart, rangeEnd);

  return {
    workSessions,
    breakSessions,
    focusSessions,
    postureSessions,
    adhocMeetingSessions,
    plannedMeetingSessions,
  };
};

const buildDaySummary = (day: Date) => {
  const rangeStart = startOfDay(day);
  const rangeEnd = endOfDay(day);
  const data = getRangeData(rangeStart, rangeEnd);
  const sittingMinutes = sumMinutes(data.postureSessions.filter((session) => session.type === "Sitting"));
  const standingMinutes = sumMinutes(data.postureSessions.filter((session) => session.type === "Standing"));
  const breakMinutes = sumMinutes(data.breakSessions);
  const workMinutes = sumMinutes(data.workSessions);
  const focusMinutes = sumMinutes(data.focusSessions);
  const adhocMeetingMinutes = sumMinutes(data.adhocMeetingSessions);
  const plannedMeetingMinutes = sumMinutes(data.plannedMeetingSessions);
  const meetingMinutes = adhocMeetingMinutes + plannedMeetingMinutes;
  const score = Math.min(
    Math.round((((standingMinutes * 1.5) + (breakMinutes * 2)) / TARGET_WORK_MINUTES) * 100),
    999,
  );

  return {
    date: format(day, "yyyy-MM-dd"),
    workMinutes,
    focusMinutes,
    breakMinutes,
    sittingMinutes,
    standingMinutes,
    adhocMeetingMinutes,
    plannedMeetingMinutes,
    meetingMinutes,
    breakCount: data.breakSessions.length,
    heavilyPacked: workMinutes > 8 * 60 || meetingMinutes > 4 * 60,
    wellnessScore: score,
  };
};

export const analyticsService = {
  getToday() {
    const settings = settingsStore.get();
    const defaultChore = choresStore.getDefault();
    const householdTask = defaultChore?.name ?? settings.householdTask;
    const currentPosture = stateEvents.current()?.state ?? "Sitting";
    const sessionEvents = sessionModeEvents.list({ limit: 10000 });
    const currentSessionMode = getActiveWorkBreakMode(sessionEvents);
    const currentFocusActive = getActiveMode(sessionEvents, "Focus");
    const summary = buildDaySummary(new Date());
    const postureTotal = summary.sittingMinutes + summary.standingMinutes;
    const standingRatio = postureTotal > 0 ? Math.round((summary.standingMinutes / postureTotal) * 100) : 0;
    const goalMet = summary.wellnessScore >= settings.wellnessThresholdPercent;

    return {
      ...summary,
      currentPosture,
      currentSessionMode,
      currentFocusActive,
      standingRatio,
      settings,
      stake: {
        goalMet,
        threshold: settings.wellnessThresholdPercent,
        householdTask,
        message: goalMet
          ? `Goal Met! Weekend Task: Husband Handles ${householdTask}.`
          : `Goal Missed. Weekend Task: Wife/Standard Task: ${householdTask}.`,
      },
    };
  },

  getWeekly() {
    const today = new Date();
    const start = startOfDay(subDays(today, 6));
    const end = endOfDay(today);
    const days = eachDayOfInterval({ start, end });

    return {
      from: start.toISOString(),
      to: end.toISOString(),
      days: days.map(buildDaySummary),
    };
  },

  getTimeline(dateInput?: string) {
    const day = dateInput ? parseISO(dateInput) : new Date();
    const rangeStart = startOfDay(day);
    const rangeEnd = endOfDay(day);
    const data = getRangeData(rangeStart, rangeEnd);

    return {
      date: format(day, "yyyy-MM-dd"),
      from: rangeStart.toISOString(),
      to: rangeEnd.toISOString(),
      sessions: [
        ...data.workSessions,
        ...data.breakSessions,
        ...data.focusSessions,
        ...data.postureSessions,
        ...data.adhocMeetingSessions,
        ...data.plannedMeetingSessions,
      ].sort((a, b) => a.startAt.localeCompare(b.startAt)),
    };
  },
};
