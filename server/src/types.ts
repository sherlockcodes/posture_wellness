export const ACTIVITY_TYPES = ["sit_time", "stand_time", "break_time"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const POSTURE_STATES = ["Sitting", "Standing"] as const;
export type PostureState = (typeof POSTURE_STATES)[number];

export const SESSION_MODES = ["Work", "Break", "Focus"] as const;
export type SessionMode = (typeof SESSION_MODES)[number];

export const SESSION_MODE_ACTIONS = ["start", "end"] as const;
export type SessionModeAction = (typeof SESSION_MODE_ACTIONS)[number];

export const MEETING_EVENT_ACTIONS = ["start", "end"] as const;
export type MeetingEventAction = (typeof MEETING_EVENT_ACTIONS)[number];

export type ActivityLog = {
  id: number;
  type: ActivityType;
  durationMinutes: number | null;
  occurredAt: string;
  source: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StateEvent = {
  id: number;
  state: PostureState;
  occurredAt: string;
  source: string;
  notes: string | null;
  createdAt: string;
};

export type SessionModeEvent = {
  id: number;
  mode: SessionMode;
  action: SessionModeAction;
  occurredAt: string;
  source: string;
  notes: string | null;
  createdAt: string;
};

export type MeetingEvent = {
  id: number;
  action: MeetingEventAction;
  occurredAt: string;
  source: string;
  notes: string | null;
  createdAt: string;
};

export type CalendarBusyBlock = {
  id: number;
  calendarId: string;
  startAt: string;
  endAt: string;
  summary: string | null;
  source: string;
  createdAt: string;
};

export type Chore = {
  id: number;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Settings = {
  id: number;
  sittingDurationMinutes: number;
  standingDurationMinutes: number;
  maxStandTimeMinutes: number;
  breakFrequencyMinutes: number;
  wellnessThresholdPercent: number;
  householdTask: string;
  updatedAt: string;
};
