import { Router } from "express";
import {
  activityLogs,
  choresStore,
  isActivityType,
  isMeetingEventAction,
  isPostureState,
  isSessionMode,
  isSessionModeAction,
  meetingEvents,
  sessionModeEvents,
  settingsStore,
  stateEvents,
} from "./db.js";
import { analyticsService } from "./services/analyticsService.js";
import { calendarService } from "./services/calendarService.js";

export const router = Router();

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const asId = (value: string) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

router.get("/health", (_req, res) => {
  res.json({ ok: true, service: "wellness-hub-server" });
});

router.get("/api/activity-logs", (req, res) => {
  const type = req.query.type;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;

  if (type !== undefined && !isActivityType(type)) {
    return res.status(400).json({ error: "Invalid activity log type." });
  }

  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
    return res.status(400).json({ error: "Limit must be a positive integer." });
  }

  return res.json({
    data: activityLogs.list({ type, limit }),
  });
});

router.post("/api/activity-logs", (req, res) => {
  const { type, durationMinutes, occurredAt, source, notes } = req.body ?? {};

  if (!isActivityType(type)) {
    return res.status(400).json({ error: "type must be sit_time, stand_time, or break_time." });
  }

  if (
    durationMinutes !== undefined &&
    durationMinutes !== null &&
    !isPositiveInteger(durationMinutes)
  ) {
    return res.status(400).json({ error: "durationMinutes must be a positive integer." });
  }

  const created = activityLogs.create({
    type,
    durationMinutes,
    occurredAt,
    source,
    notes,
  });

  return res.status(201).json({ data: created });
});

router.get("/api/activity-logs/:id", (req, res) => {
  const id = asId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid activity log id." });
  }

  const log = activityLogs.get(id);
  if (!log) {
    return res.status(404).json({ error: "Activity log not found." });
  }

  return res.json({ data: log });
});

router.patch("/api/activity-logs/:id", (req, res) => {
  const id = asId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid activity log id." });
  }

  const { type, durationMinutes, occurredAt, source, notes } = req.body ?? {};

  if (type !== undefined && !isActivityType(type)) {
    return res.status(400).json({ error: "Invalid activity log type." });
  }

  if (
    durationMinutes !== undefined &&
    durationMinutes !== null &&
    !isPositiveInteger(durationMinutes)
  ) {
    return res.status(400).json({ error: "durationMinutes must be a positive integer." });
  }

  const updated = activityLogs.update(id, {
    type,
    durationMinutes,
    occurredAt,
    source,
    notes,
  });

  if (!updated) {
    return res.status(404).json({ error: "Activity log not found." });
  }

  return res.json({ data: updated });
});

router.delete("/api/activity-logs/:id", (req, res) => {
  const id = asId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid activity log id." });
  }

  const deleted = activityLogs.delete(id);
  if (!deleted) {
    return res.status(404).json({ error: "Activity log not found." });
  }

  return res.status(204).send();
});

router.get("/api/state/current", (_req, res) => {
  const current = stateEvents.current();
  return res.json({
    data: current ?? {
      state: "Sitting",
      occurredAt: null,
      source: "default",
      notes: "No state has been recorded yet.",
    },
  });
});

router.post("/api/state", (req, res) => {
  const { state, occurredAt, source, notes } = req.body ?? {};

  if (!isPostureState(state)) {
    return res.status(400).json({ error: "state must be Sitting or Standing." });
  }

  const event = stateEvents.create({ state, occurredAt, source, notes });
  return res.status(201).json({ data: event });
});

router.get("/api/session-mode-events", (req, res) => {
  const mode = req.query.mode;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;

  if (mode !== undefined && !isSessionMode(mode)) {
    return res.status(400).json({ error: "mode must be Work or Break." });
  }

  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
    return res.status(400).json({ error: "Limit must be a positive integer." });
  }

  return res.json({
    data: sessionModeEvents.list({ mode, limit }),
  });
});

router.get("/api/session-mode/current", (_req, res) => {
  res.json({ data: sessionModeEvents.current() });
});

router.post("/api/session-mode-events", (req, res) => {
  const { mode, action, occurredAt, source, notes } = req.body ?? {};

  if (!isSessionMode(mode)) {
    return res.status(400).json({ error: "mode must be Work or Break." });
  }

  if (!isSessionModeAction(action)) {
    return res.status(400).json({ error: "action must be start or end." });
  }

  const event = sessionModeEvents.create({ mode, action, occurredAt, source, notes });
  return res.status(201).json({ data: event });
});

router.get("/api/meeting-events", (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : undefined;

  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
    return res.status(400).json({ error: "Limit must be a positive integer." });
  }

  return res.json({
    data: meetingEvents.list({ limit }),
  });
});

router.get("/api/meeting/current", (_req, res) => {
  res.json({ data: meetingEvents.current() });
});

router.post("/api/meeting-events", (req, res) => {
  const { action, occurredAt, source, notes } = req.body ?? {};

  if (!isMeetingEventAction(action)) {
    return res.status(400).json({ error: "action must be start or end." });
  }

  const event = meetingEvents.create({ action, occurredAt, source, notes });
  return res.status(201).json({ data: event });
});

router.get("/api/analytics/today", (_req, res) => {
  res.json({ data: analyticsService.getToday() });
});

router.get("/api/analytics/weekly", (_req, res) => {
  res.json({ data: analyticsService.getWeekly() });
});

router.get("/api/analytics/timeline", (req, res) => {
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  res.json({ data: analyticsService.getTimeline(date) });
});

router.get("/api/calendar/oauth/url", (req, res) => {
  try {
    res.json({ data: { url: calendarService.getAuthUrl() } });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Calendar auth failed." });
  }
});

router.get("/api/calendar/status", (_req, res) => {
  res.json({ data: calendarService.getStatus() });
});

router.get("/api/calendar/oauth/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : null;

  if (!code) {
    return res.status(400).send("Missing Google OAuth code.");
  }

  try {
    await calendarService.handleOAuthCallback(code);
    void calendarService.syncIfConnected(7).catch((error) => {
      console.error("Initial Google Calendar sync failed:", error);
    });
    return res.redirect(process.env.DASHBOARD_URL ?? "http://127.0.0.1:5174/");
  } catch (error) {
    return res
      .status(400)
      .send(error instanceof Error ? error.message : "Google Calendar callback failed.");
  }
});

router.post("/api/calendar/sync", async (req, res) => {
  const days = req.query.days ? Number(req.query.days) : 7;

  if (!Number.isInteger(days) || days < 1 || days > 31) {
    return res.status(400).json({ error: "days must be an integer from 1 to 31." });
  }

  try {
    const blocks = await calendarService.syncBusyBlocks(days);
    return res.json({ data: blocks });
  } catch (error) {
    return res
      .status(400)
      .json({ error: error instanceof Error ? error.message : "Google Calendar sync failed." });
  }
});

router.get("/api/calendar/busy-blocks", (req, res) => {
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;

  res.json({ data: calendarService.listBusyBlocks(from, to) });
});

router.get("/api/chores", (_req, res) => {
  res.json({ data: choresStore.list() });
});

router.post("/api/chores", (req, res) => {
  const { name } = req.body ?? {};

  if (!isNonEmptyString(name)) {
    return res.status(400).json({ error: "name is required." });
  }

  try {
    const chore = choresStore.create({ name: name.trim() });
    return res.status(201).json({ data: chore });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Unable to create chore." });
  }
});

router.patch("/api/chores/:id", (req, res) => {
  const id = asId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid chore id." });
  }

  const { name, isActive } = req.body ?? {};

  if (name !== undefined && !isNonEmptyString(name)) {
    return res.status(400).json({ error: "name must be a non-empty string." });
  }

  if (isActive !== undefined && typeof isActive !== "boolean") {
    return res.status(400).json({ error: "isActive must be a boolean." });
  }

  try {
    const chore = choresStore.update(id, {
      name: name?.trim(),
      isActive,
    });

    if (!chore) {
      return res.status(404).json({ error: "Chore not found." });
    }

    return res.json({ data: chore });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Unable to update chore." });
  }
});

router.delete("/api/chores/:id", (req, res) => {
  const id = asId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid chore id." });
  }

  const deleted = choresStore.delete(id);
  if (!deleted) {
    return res.status(404).json({ error: "Chore not found." });
  }

  return res.status(204).send();
});

router.put("/api/chores/:id/default", (req, res) => {
  const id = asId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid chore id." });
  }

  const chore = choresStore.setDefault(id);
  if (!chore) {
    return res.status(404).json({ error: "Active chore not found." });
  }

  return res.json({ data: chore });
});

router.get("/api/settings", (_req, res) => {
  res.json({ data: settingsStore.get() });
});

router.put("/api/settings", (req, res) => {
  const {
    sittingDurationMinutes,
    standingDurationMinutes,
    maxStandTimeMinutes,
    breakFrequencyMinutes,
    wellnessThresholdPercent,
    householdTask,
  } = req.body ?? {};

  const durationFields = {
    sittingDurationMinutes,
    standingDurationMinutes,
    maxStandTimeMinutes,
    breakFrequencyMinutes,
  };

  for (const [field, value] of Object.entries(durationFields)) {
    if (value !== undefined && !isPositiveInteger(value)) {
      return res.status(400).json({ error: `${field} must be a positive integer.` });
    }
  }

  if (
    wellnessThresholdPercent !== undefined &&
    (!Number.isInteger(wellnessThresholdPercent) ||
      wellnessThresholdPercent < 1 ||
      wellnessThresholdPercent > 100)
  ) {
    return res.status(400).json({ error: "wellnessThresholdPercent must be 1-100." });
  }

  if (householdTask !== undefined && typeof householdTask !== "string") {
    return res.status(400).json({ error: "householdTask must be a string." });
  }

  const updated = settingsStore.update({
    sittingDurationMinutes,
    standingDurationMinutes,
    maxStandTimeMinutes,
    breakFrequencyMinutes,
    wellnessThresholdPercent,
    householdTask,
  });

  return res.json({ data: updated });
});
