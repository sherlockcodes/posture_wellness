export type PostureState = "Sitting" | "Standing";
export type SessionMode = "Work" | "Break" | "Focus" | null;
export type ActivityType = "sit_time" | "stand_time" | "break_time";

export type WellnessSettings = {
  sittingDurationMinutes: number;
  standingDurationMinutes: number;
  maxStandTimeMinutes: number;
  breakFrequencyMinutes: number;
  wellnessThresholdPercent: number;
  householdTask: string;
};

export type ActivityLogInput = {
  type: ActivityType;
  durationMinutes?: number;
  occurredAt?: string;
  source?: string;
  notes?: string;
};

export type StateInput = {
  state: PostureState;
  occurredAt?: string;
  source?: string;
  notes?: string;
};

export type SessionModeEventInput = {
  mode: Exclude<SessionMode, null>;
  action: "start" | "end";
  occurredAt?: string;
  source?: string;
  notes?: string;
};

export type MeetingEventInput = {
  action: "start" | "end";
  occurredAt?: string;
  source?: string;
  notes?: string;
};
