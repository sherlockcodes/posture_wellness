import {
  ActivityLogInput,
  MeetingEventInput,
  SessionModeEventInput,
  StateInput,
  WellnessSettings,
} from "./types";

const API_BASE_URL = "http://localhost:4141";

const request = async <T>(path: string, options?: RequestInit): Promise<T> => {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    ...options,
  });

  if (!response.ok) {
    throw new Error(`Wellness Hub API error: ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json()) as { data: T };
  return payload.data;
};

export const api = {
  getSettings() {
    return request<WellnessSettings>("/api/settings");
  },

  saveSettings(settings: Partial<WellnessSettings>) {
    return request<WellnessSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(settings),
    });
  },

  getCurrentState() {
    return request<StateInput>("/api/state/current");
  },

  saveState(input: StateInput) {
    return request<StateInput>("/api/state", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  createActivityLog(input: ActivityLogInput) {
    return request<ActivityLogInput>("/api/activity-logs", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  createSessionModeEvent(input: SessionModeEventInput) {
    return request<SessionModeEventInput>("/api/session-mode-events", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  createMeetingEvent(input: MeetingEventInput) {
    return request<MeetingEventInput>("/api/meeting-events", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};
