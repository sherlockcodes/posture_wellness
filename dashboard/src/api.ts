const API_BASE_URL = "http://localhost:4141";

export type TodayAnalytics = {
  date: string;
  workMinutes: number;
  focusMinutes: number;
  breakMinutes: number;
  sittingMinutes: number;
  standingMinutes: number;
  adhocMeetingMinutes: number;
  plannedMeetingMinutes: number;
  meetingMinutes: number;
  currentPosture: "Sitting" | "Standing";
  currentSessionMode: "Work" | "Break" | null;
  currentFocusActive: boolean;
  standingRatio: number;
  wellnessScore: number;
  heavilyPacked: boolean;
  settings: {
    wellnessThresholdPercent: number;
    householdTask: string;
  };
  stake: {
    goalMet: boolean;
    threshold: number;
    householdTask: string;
    message: string;
  };
};

export type WeeklyAnalytics = {
  from: string;
  to: string;
  days: Array<{
    date: string;
    workMinutes: number;
    focusMinutes: number;
    meetingMinutes: number;
    breakCount: number;
    heavilyPacked: boolean;
  }>;
};

export type CalendarStatus = {
  configured: boolean;
  connected: boolean;
  syncIntervalMinutes: number;
};

export type Chore = {
  id: number;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

const request = async <T>(path: string, options?: RequestInit): Promise<T> => {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: options?.body ? { "Content-Type": "application/json" } : undefined,
    ...options,
  });

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json()) as { data: T };
  return payload.data;
};

export const api = {
  getToday() {
    return request<TodayAnalytics>("/api/analytics/today");
  },

  getWeekly() {
    return request<WeeklyAnalytics>("/api/analytics/weekly");
  },

  getCalendarStatus() {
    return request<CalendarStatus>("/api/calendar/status");
  },

  getCalendarAuthUrl() {
    return request<{ url: string }>("/api/calendar/oauth/url");
  },

  syncCalendar() {
    return request<unknown[]>("/api/calendar/sync?days=7", { method: "POST" });
  },

  getChores() {
    return request<Chore[]>("/api/chores");
  },

  createChore(name: string) {
    return request<Chore>("/api/chores", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },

  updateChore(id: number, input: Partial<Pick<Chore, "name" | "isActive">>) {
    return request<Chore>(`/api/chores/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  deleteChore(id: number) {
    return request<void>(`/api/chores/${id}`, { method: "DELETE" });
  },

  setDefaultChore(id: number) {
    return request<Chore>(`/api/chores/${id}/default`, { method: "PUT" });
  },
};
