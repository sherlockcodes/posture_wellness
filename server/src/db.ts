import Database from "better-sqlite3";
import path from "node:path";
import {
  ACTIVITY_TYPES,
  ActivityLog,
  ActivityType,
  CalendarBusyBlock,
  Chore,
  MEETING_EVENT_ACTIONS,
  MeetingEvent,
  MeetingEventAction,
  POSTURE_STATES,
  PostureState,
  SESSION_MODE_ACTIONS,
  SESSION_MODES,
  Settings,
  SessionMode,
  SessionModeAction,
  SessionModeEvent,
  StateEvent,
} from "./types.js";

const dbPath = path.join(process.cwd(), "data.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const nowIso = () => new Date().toISOString();

db.exec(`
  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('sit_time', 'stand_time', 'break_time')),
    duration_minutes INTEGER,
    occurred_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'extension',
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS state_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    state TEXT NOT NULL CHECK (state IN ('Sitting', 'Standing')),
    occurred_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'extension',
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS session_mode_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mode TEXT NOT NULL CHECK (mode IN ('Work', 'Break', 'Focus')),
    action TEXT NOT NULL CHECK (action IN ('start', 'end')),
    occurred_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'extension',
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meeting_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL CHECK (action IN ('start', 'end')),
    occurred_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'extension',
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS google_tokens (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    access_token TEXT,
    refresh_token TEXT,
    scope TEXT,
    token_type TEXT,
    expiry_date INTEGER,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS calendar_busy_blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    calendar_id TEXT NOT NULL,
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    summary TEXT,
    source TEXT NOT NULL DEFAULT 'google-calendar',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    sitting_duration_minutes INTEGER NOT NULL,
    standing_duration_minutes INTEGER NOT NULL,
    max_stand_time_minutes INTEGER NOT NULL DEFAULT 60,
    break_frequency_minutes INTEGER NOT NULL,
    wellness_threshold_percent INTEGER NOT NULL,
    household_task TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    is_default INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

const sessionModeTableSql = db
  .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'session_mode_events'")
  .get() as { sql: string } | undefined;

if (sessionModeTableSql?.sql.includes("'Work', 'Break'")) {
  db.exec(`
    ALTER TABLE session_mode_events RENAME TO session_mode_events_old;

    CREATE TABLE session_mode_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mode TEXT NOT NULL CHECK (mode IN ('Work', 'Break', 'Focus')),
      action TEXT NOT NULL CHECK (action IN ('start', 'end')),
      occurred_at TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'extension',
      notes TEXT,
      created_at TEXT NOT NULL
    );

    INSERT INTO session_mode_events (id, mode, action, occurred_at, source, notes, created_at)
    SELECT id, mode, action, occurred_at, source, notes, created_at
    FROM session_mode_events_old;

    DROP TABLE session_mode_events_old;
  `);
}

try {
  db.prepare("ALTER TABLE settings ADD COLUMN max_stand_time_minutes INTEGER NOT NULL DEFAULT 60").run();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.includes("duplicate column name")) {
    throw error;
  }
}

db.prepare(
  `
    INSERT OR IGNORE INTO settings (
      id,
      sitting_duration_minutes,
      standing_duration_minutes,
      break_frequency_minutes,
      wellness_threshold_percent,
      household_task,
      updated_at
    ) VALUES (1, 45, 15, 60, 80, 'dishes', ?)
  `,
).run(nowIso());

const defaultChores = [
  "Dish Disco Reset",
  "Laundry Mountain Rescue",
  "Bathroom Boss Battle",
  "Grocery Quest Run",
  "Kitchen Counter Clean Sweep",
  "Vacuum Victory Lap",
  "Trash Dragon Takedown",
  "Meal Prep Power Hour",
  "Bedsheet Boss Swap",
  "Dust Bunny Hunt",
];

const seedChores = db.transaction(() => {
  const existing = db.prepare("SELECT COUNT(*) AS count FROM chores").get() as { count: number };
  if (existing.count > 0) {
    return;
  }

  const timestamp = nowIso();
  const insert = db.prepare(
    `
      INSERT INTO chores (name, is_default, is_active, created_at, updated_at)
      VALUES (?, ?, 1, ?, ?)
    `,
  );

  defaultChores.forEach((name, index) => {
    insert.run(name, index === 0 ? 1 : 0, timestamp, timestamp);
  });
});

seedChores();

type ActivityLogRow = {
  id: number;
  type: ActivityType;
  duration_minutes: number | null;
  occurred_at: string;
  source: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type StateEventRow = {
  id: number;
  state: PostureState;
  occurred_at: string;
  source: string;
  notes: string | null;
  created_at: string;
};

type SessionModeEventRow = {
  id: number;
  mode: SessionMode;
  action: SessionModeAction;
  occurred_at: string;
  source: string;
  notes: string | null;
  created_at: string;
};

type MeetingEventRow = {
  id: number;
  action: MeetingEventAction;
  occurred_at: string;
  source: string;
  notes: string | null;
  created_at: string;
};

type CalendarBusyBlockRow = {
  id: number;
  calendar_id: string;
  start_at: string;
  end_at: string;
  summary: string | null;
  source: string;
  created_at: string;
};

type GoogleTokenRow = {
  id: number;
  access_token: string | null;
  refresh_token: string | null;
  scope: string | null;
  token_type: string | null;
  expiry_date: number | null;
  updated_at: string;
};

type ChoreRow = {
  id: number;
  name: string;
  is_default: number;
  is_active: number;
  created_at: string;
  updated_at: string;
};

type SettingsRow = {
  id: number;
  sitting_duration_minutes: number;
  standing_duration_minutes: number;
  max_stand_time_minutes: number;
  break_frequency_minutes: number;
  wellness_threshold_percent: number;
  household_task: string;
  updated_at: string;
};

const toActivityLog = (row: ActivityLogRow): ActivityLog => ({
  id: row.id,
  type: row.type,
  durationMinutes: row.duration_minutes,
  occurredAt: row.occurred_at,
  source: row.source,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toStateEvent = (row: StateEventRow): StateEvent => ({
  id: row.id,
  state: row.state,
  occurredAt: row.occurred_at,
  source: row.source,
  notes: row.notes,
  createdAt: row.created_at,
});

const toSessionModeEvent = (row: SessionModeEventRow): SessionModeEvent => ({
  id: row.id,
  mode: row.mode,
  action: row.action,
  occurredAt: row.occurred_at,
  source: row.source,
  notes: row.notes,
  createdAt: row.created_at,
});

const toMeetingEvent = (row: MeetingEventRow): MeetingEvent => ({
  id: row.id,
  action: row.action,
  occurredAt: row.occurred_at,
  source: row.source,
  notes: row.notes,
  createdAt: row.created_at,
});

const toCalendarBusyBlock = (row: CalendarBusyBlockRow): CalendarBusyBlock => ({
  id: row.id,
  calendarId: row.calendar_id,
  startAt: row.start_at,
  endAt: row.end_at,
  summary: row.summary,
  source: row.source,
  createdAt: row.created_at,
});

const toSettings = (row: SettingsRow): Settings => ({
  id: row.id,
  sittingDurationMinutes: row.sitting_duration_minutes,
  standingDurationMinutes: row.standing_duration_minutes,
  maxStandTimeMinutes: row.max_stand_time_minutes,
  breakFrequencyMinutes: row.break_frequency_minutes,
  wellnessThresholdPercent: row.wellness_threshold_percent,
  householdTask: row.household_task,
  updatedAt: row.updated_at,
});

const toChore = (row: ChoreRow): Chore => ({
  id: row.id,
  name: row.name,
  isDefault: Boolean(row.is_default),
  isActive: Boolean(row.is_active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const isActivityType = (value: unknown): value is ActivityType =>
  typeof value === "string" && ACTIVITY_TYPES.includes(value as ActivityType);

export const isPostureState = (value: unknown): value is PostureState =>
  typeof value === "string" && POSTURE_STATES.includes(value as PostureState);

export const isSessionMode = (value: unknown): value is SessionMode =>
  typeof value === "string" && SESSION_MODES.includes(value as SessionMode);

export const isSessionModeAction = (value: unknown): value is SessionModeAction =>
  typeof value === "string" && SESSION_MODE_ACTIONS.includes(value as SessionModeAction);

export const isMeetingEventAction = (value: unknown): value is MeetingEventAction =>
  typeof value === "string" && MEETING_EVENT_ACTIONS.includes(value as MeetingEventAction);

export const activityLogs = {
  list(filters: { type?: ActivityType; limit?: number } = {}) {
    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (filters.type) {
      clauses.push("type = @type");
      params.type = filters.type;
    }

    const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
    params.limit = limit;

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `
          SELECT * FROM activity_logs
          ${where}
          ORDER BY occurred_at DESC, id DESC
          LIMIT @limit
        `,
      )
      .all(params) as ActivityLogRow[];

    return rows.map(toActivityLog);
  },

  get(id: number) {
    const row = db.prepare("SELECT * FROM activity_logs WHERE id = ?").get(id) as
      | ActivityLogRow
      | undefined;
    return row ? toActivityLog(row) : null;
  },

  create(input: {
    type: ActivityType;
    durationMinutes?: number | null;
    occurredAt?: string;
    source?: string;
    notes?: string | null;
  }) {
    const timestamp = nowIso();
    const result = db
      .prepare(
        `
          INSERT INTO activity_logs (
            type,
            duration_minutes,
            occurred_at,
            source,
            notes,
            created_at,
            updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        input.type,
        input.durationMinutes ?? null,
        input.occurredAt ?? timestamp,
        input.source ?? "extension",
        input.notes ?? null,
        timestamp,
        timestamp,
      );

    return this.get(Number(result.lastInsertRowid));
  },

  update(
    id: number,
    input: Partial<{
      type: ActivityType;
      durationMinutes: number | null;
      occurredAt: string;
      source: string;
      notes: string | null;
    }>,
  ) {
    const existing = this.get(id);
    if (!existing) {
      return null;
    }

    db.prepare(
      `
        UPDATE activity_logs
        SET
          type = ?,
          duration_minutes = ?,
          occurred_at = ?,
          source = ?,
          notes = ?,
          updated_at = ?
        WHERE id = ?
      `,
    ).run(
      input.type ?? existing.type,
      input.durationMinutes === undefined ? existing.durationMinutes : input.durationMinutes,
      input.occurredAt ?? existing.occurredAt,
      input.source ?? existing.source,
      input.notes === undefined ? existing.notes : input.notes,
      nowIso(),
      id,
    );

    return this.get(id);
  },

  delete(id: number) {
    const result = db.prepare("DELETE FROM activity_logs WHERE id = ?").run(id);
    return result.changes > 0;
  },
};

export const stateEvents = {
  list(filters: { from?: string; to?: string; limit?: number } = {}) {
    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (filters.from) {
      clauses.push("occurred_at >= @from");
      params.from = filters.from;
    }

    if (filters.to) {
      clauses.push("occurred_at <= @to");
      params.to = filters.to;
    }

    const limit = Math.min(Math.max(filters.limit ?? 2000, 1), 10000);
    params.limit = limit;
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `
          SELECT * FROM state_events
          ${where}
          ORDER BY occurred_at ASC, id ASC
          LIMIT @limit
        `,
      )
      .all(params) as StateEventRow[];

    return rows.map(toStateEvent);
  },

  current() {
    const row = db
      .prepare("SELECT * FROM state_events ORDER BY occurred_at DESC, id DESC LIMIT 1")
      .get() as StateEventRow | undefined;

    return row ? toStateEvent(row) : null;
  },

  create(input: {
    state: PostureState;
    occurredAt?: string;
    source?: string;
    notes?: string | null;
  }) {
    const timestamp = nowIso();
    const result = db
      .prepare(
        `
          INSERT INTO state_events (state, occurred_at, source, notes, created_at)
          VALUES (?, ?, ?, ?, ?)
        `,
      )
      .run(
        input.state,
        input.occurredAt ?? timestamp,
        input.source ?? "extension",
        input.notes ?? null,
        timestamp,
      );

    const row = db.prepare("SELECT * FROM state_events WHERE id = ?").get(result.lastInsertRowid) as
      | StateEventRow
      | undefined;
    return row ? toStateEvent(row) : null;
  },
};

export const sessionModeEvents = {
  list(filters: { mode?: SessionMode; from?: string; to?: string; limit?: number } = {}) {
    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (filters.mode) {
      clauses.push("mode = @mode");
      params.mode = filters.mode;
    }

    if (filters.from) {
      clauses.push("occurred_at >= @from");
      params.from = filters.from;
    }

    if (filters.to) {
      clauses.push("occurred_at <= @to");
      params.to = filters.to;
    }

    const limit = Math.min(Math.max(filters.limit ?? 2000, 1), 10000);
    params.limit = limit;

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `
          SELECT * FROM session_mode_events
          ${where}
          ORDER BY occurred_at ASC, id ASC
          LIMIT @limit
        `,
      )
      .all(params) as SessionModeEventRow[];

    return rows.map(toSessionModeEvent);
  },

  current() {
    const row = db
      .prepare("SELECT * FROM session_mode_events ORDER BY occurred_at DESC, id DESC LIMIT 1")
      .get() as SessionModeEventRow | undefined;

    if (!row || row.action === "end") {
      return null;
    }

    return toSessionModeEvent(row);
  },

  create(input: {
    mode: SessionMode;
    action: SessionModeAction;
    occurredAt?: string;
    source?: string;
    notes?: string | null;
  }) {
    const timestamp = nowIso();
    const result = db
      .prepare(
        `
          INSERT INTO session_mode_events (mode, action, occurred_at, source, notes, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        input.mode,
        input.action,
        input.occurredAt ?? timestamp,
        input.source ?? "extension",
        input.notes ?? null,
        timestamp,
      );

    const row = db
      .prepare("SELECT * FROM session_mode_events WHERE id = ?")
      .get(result.lastInsertRowid) as SessionModeEventRow | undefined;
    return row ? toSessionModeEvent(row) : null;
  },
};

export const meetingEvents = {
  list(filters: { from?: string; to?: string; limit?: number } = {}) {
    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (filters.from) {
      clauses.push("occurred_at >= @from");
      params.from = filters.from;
    }

    if (filters.to) {
      clauses.push("occurred_at <= @to");
      params.to = filters.to;
    }

    const limit = Math.min(Math.max(filters.limit ?? 2000, 1), 10000);
    params.limit = limit;
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `
          SELECT * FROM meeting_events
          ${where}
          ORDER BY occurred_at ASC, id ASC
          LIMIT @limit
        `,
      )
      .all(params) as MeetingEventRow[];

    return rows.map(toMeetingEvent);
  },

  current() {
    const row = db
      .prepare("SELECT * FROM meeting_events ORDER BY occurred_at DESC, id DESC LIMIT 1")
      .get() as MeetingEventRow | undefined;

    if (!row || row.action === "end") {
      return null;
    }

    return toMeetingEvent(row);
  },

  create(input: {
    action: MeetingEventAction;
    occurredAt?: string;
    source?: string;
    notes?: string | null;
  }) {
    const timestamp = nowIso();
    const result = db
      .prepare(
        `
          INSERT INTO meeting_events (action, occurred_at, source, notes, created_at)
          VALUES (?, ?, ?, ?, ?)
        `,
      )
      .run(
        input.action,
        input.occurredAt ?? timestamp,
        input.source ?? "extension",
        input.notes ?? null,
        timestamp,
      );

    const row = db
      .prepare("SELECT * FROM meeting_events WHERE id = ?")
      .get(result.lastInsertRowid) as MeetingEventRow | undefined;
    return row ? toMeetingEvent(row) : null;
  },
};

export const googleTokens = {
  get() {
    return db.prepare("SELECT * FROM google_tokens WHERE id = 1").get() as GoogleTokenRow | undefined;
  },

  save(tokens: Partial<Omit<GoogleTokenRow, "id" | "updated_at">>) {
    const existing = this.get();
    const updatedAt = nowIso();

    db.prepare(
      `
        INSERT INTO google_tokens (
          id, access_token, refresh_token, scope, token_type, expiry_date, updated_at
        ) VALUES (1, @accessToken, @refreshToken, @scope, @tokenType, @expiryDate, @updatedAt)
        ON CONFLICT(id) DO UPDATE SET
          access_token = excluded.access_token,
          refresh_token = COALESCE(excluded.refresh_token, google_tokens.refresh_token),
          scope = excluded.scope,
          token_type = excluded.token_type,
          expiry_date = excluded.expiry_date,
          updated_at = excluded.updated_at
      `,
    ).run({
      accessToken: tokens.access_token ?? existing?.access_token ?? null,
      refreshToken: tokens.refresh_token ?? existing?.refresh_token ?? null,
      scope: tokens.scope ?? existing?.scope ?? null,
      tokenType: tokens.token_type ?? existing?.token_type ?? null,
      expiryDate: tokens.expiry_date ?? existing?.expiry_date ?? null,
      updatedAt,
    });

    return this.get();
  },
};

export const calendarBusyBlocks = {
  list(filters: { from?: string; to?: string } = {}) {
    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (filters.from) {
      clauses.push("end_at >= @from");
      params.from = filters.from;
    }

    if (filters.to) {
      clauses.push("start_at <= @to");
      params.to = filters.to;
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `
          SELECT * FROM calendar_busy_blocks
          ${where}
          ORDER BY start_at ASC, id ASC
        `,
      )
      .all(params) as CalendarBusyBlockRow[];

    return rows.map(toCalendarBusyBlock);
  },

  replaceRange(input: {
    calendarId: string;
    from: string;
    to: string;
    blocks: Array<{ startAt: string; endAt: string; summary?: string | null; source?: string }>;
  }) {
    const timestamp = nowIso();
    const replace = db.transaction(() => {
      db.prepare(
        "DELETE FROM calendar_busy_blocks WHERE calendar_id = ? AND end_at >= ? AND start_at <= ?",
      ).run(input.calendarId, input.from, input.to);

      const insert = db.prepare(
        `
          INSERT INTO calendar_busy_blocks (calendar_id, start_at, end_at, summary, source, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      );

      for (const block of input.blocks) {
        insert.run(
          input.calendarId,
          block.startAt,
          block.endAt,
          block.summary ?? null,
          block.source ?? "google-calendar",
          timestamp,
        );
      }
    });

    replace();
    return this.list({ from: input.from, to: input.to });
  },
};

export const choresStore = {
  list() {
    const rows = db
      .prepare("SELECT * FROM chores ORDER BY is_default DESC, is_active DESC, name ASC")
      .all() as ChoreRow[];
    return rows.map(toChore);
  },

  get(id: number) {
    const row = db.prepare("SELECT * FROM chores WHERE id = ?").get(id) as ChoreRow | undefined;
    return row ? toChore(row) : null;
  },

  getDefault() {
    const row = db
      .prepare("SELECT * FROM chores WHERE is_default = 1 AND is_active = 1 ORDER BY id ASC LIMIT 1")
      .get() as ChoreRow | undefined;
    return row ? toChore(row) : null;
  },

  create(input: { name: string }) {
    const timestamp = nowIso();
    const hasDefault = Boolean(this.getDefault());
    const result = db
      .prepare(
        `
          INSERT INTO chores (name, is_default, is_active, created_at, updated_at)
          VALUES (?, ?, 1, ?, ?)
        `,
      )
      .run(input.name, hasDefault ? 0 : 1, timestamp, timestamp);

    return this.get(Number(result.lastInsertRowid));
  },

  update(id: number, input: Partial<{ name: string; isActive: boolean }>) {
    const existing = this.get(id);
    if (!existing) {
      return null;
    }

    const nextActive = input.isActive ?? existing.isActive;
    db.prepare(
      `
        UPDATE chores
        SET name = ?, is_active = ?, updated_at = ?
        WHERE id = ?
      `,
    ).run(input.name ?? existing.name, nextActive ? 1 : 0, nowIso(), id);

    if (!nextActive && existing.isDefault) {
      const replacement = db
        .prepare("SELECT * FROM chores WHERE id != ? AND is_active = 1 ORDER BY name ASC LIMIT 1")
        .get(id) as ChoreRow | undefined;
      if (replacement) {
        this.setDefault(replacement.id);
      }
    }

    return this.get(id);
  },

  delete(id: number) {
    const existing = this.get(id);
    if (!existing) {
      return false;
    }

    const result = db.prepare("DELETE FROM chores WHERE id = ?").run(id);

    if (existing.isDefault) {
      const replacement = db
        .prepare("SELECT * FROM chores WHERE is_active = 1 ORDER BY name ASC LIMIT 1")
        .get() as ChoreRow | undefined;
      if (replacement) {
        this.setDefault(replacement.id);
      }
    }

    return result.changes > 0;
  },

  setDefault(id: number) {
    const existing = this.get(id);
    if (!existing || !existing.isActive) {
      return null;
    }

    const setDefault = db.transaction(() => {
      db.prepare("UPDATE chores SET is_default = 0").run();
      db.prepare("UPDATE chores SET is_default = 1, updated_at = ? WHERE id = ?").run(nowIso(), id);
    });

    setDefault();
    return this.get(id);
  },
};

export const settingsStore = {
  get() {
    const row = db.prepare("SELECT * FROM settings WHERE id = 1").get() as SettingsRow;
    return toSettings(row);
  },

  update(input: Partial<Omit<Settings, "id" | "updatedAt">>) {
    const existing = this.get();
    const updatedAt = nowIso();

    db.prepare(
      `
        UPDATE settings
        SET
          sitting_duration_minutes = ?,
          standing_duration_minutes = ?,
          max_stand_time_minutes = ?,
          break_frequency_minutes = ?,
          wellness_threshold_percent = ?,
          household_task = ?,
          updated_at = ?
        WHERE id = 1
      `,
    ).run(
      input.sittingDurationMinutes ?? existing.sittingDurationMinutes,
      input.standingDurationMinutes ?? existing.standingDurationMinutes,
      input.maxStandTimeMinutes ?? existing.maxStandTimeMinutes,
      input.breakFrequencyMinutes ?? existing.breakFrequencyMinutes,
      input.wellnessThresholdPercent ?? existing.wellnessThresholdPercent,
      input.householdTask ?? existing.householdTask,
      updatedAt,
    );

    return this.get();
  },
};
