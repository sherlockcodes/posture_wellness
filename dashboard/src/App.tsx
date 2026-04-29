import { format, formatDistanceToNowStrict } from "date-fns";
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Coffee,
  Focus,
  ListChecks,
  Gauge,
  RefreshCcw,
  Star,
  Trash2,
  Unplug,
  Trophy,
  UserRoundCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CalendarStatus, Chore, TodayAnalytics, WeeklyAnalytics, api } from "./api";

const formatMinutes = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);

  if (hours === 0) {
    return `${mins}m`;
  }

  return `${hours}h ${mins}m`;
};

function MetricCard({
  icon,
  label,
  value,
  detail,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-950/70 p-5 shadow-2xl shadow-cyan-950/20">
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-400">{label}</span>
        <div className="rounded-2xl bg-teal-400/10 p-3 text-teal-300">{icon}</div>
      </div>
      <p className="mt-4 text-3xl font-bold text-white">{value}</p>
      <p className="mt-2 text-sm text-slate-500">{detail}</p>
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const clamped = Math.min(Math.max(score, 0), 100);
  return (
    <div
      className="grid h-40 w-40 place-items-center rounded-full"
      style={{
        background: `conic-gradient(#2dd4bf ${clamped * 3.6}deg, rgba(30,41,59,0.9) 0deg)`,
      }}
    >
      <div className="grid h-32 w-32 place-items-center rounded-full bg-slate-950">
        <div className="text-center">
          <p className="text-4xl font-black text-white">{Math.round(score)}%</p>
          <p className="text-xs uppercase tracking-[0.2em] text-teal-300">Score</p>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [today, setToday] = useState<TodayAnalytics | null>(null);
  const [weekly, setWeekly] = useState<WeeklyAnalytics | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<CalendarStatus | null>(null);
  const [chores, setChores] = useState<Chore[]>([]);
  const [newChoreName, setNewChoreName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const load = async () => {
    try {
      const [todayData, weeklyData, calendarStatusData, choresData] = await Promise.all([
        api.getToday(),
        api.getWeekly(),
        api.getCalendarStatus(),
        api.getChores(),
      ]);
      setToday(todayData);
      setWeekly(weeklyData);
      setCalendarStatus(calendarStatusData);
      setChores(choresData);
      setLastRefresh(new Date());
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load analytics.");
    }
  };

  const connectGoogleCalendar = async () => {
    try {
      const { url } = await api.getCalendarAuthUrl();
      window.location.href = url;
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : "Unable to connect Google Calendar.");
    }
  };

  const syncGoogleCalendar = async () => {
    try {
      await api.syncCalendar();
      await load();
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Unable to sync Google Calendar.");
    }
  };

  const addChore = async () => {
    const name = newChoreName.trim();
    if (!name) {
      return;
    }

    await api.createChore(name);
    setNewChoreName("");
    await load();
  };

  const renameChore = async (chore: Chore, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === chore.name) {
      return;
    }

    await api.updateChore(chore.id, { name: trimmed });
    await load();
  };

  const deleteChore = async (id: number) => {
    await api.deleteChore(id);
    await load();
  };

  const setDefaultChore = async (id: number) => {
    await api.setDefaultChore(id);
    await load();
  };

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const chartData = useMemo(
    () =>
      weekly?.days.map((day) => ({
        ...day,
        label: format(new Date(`${day.date}T00:00:00`), "EEE"),
        workHours: Number((day.workMinutes / 60).toFixed(2)),
        focusHours: Number((day.focusMinutes / 60).toFixed(2)),
        meetingHours: Number((day.meetingMinutes / 60).toFixed(2)),
      })) ?? [],
    [weekly],
  );

  if (!today || !weekly) {
    return (
      <main className="grid min-h-screen place-items-center p-8">
        <div className="rounded-3xl border border-slate-800 bg-slate-950/80 p-8 text-center">
          <Activity className="mx-auto text-teal-300" size={40} />
          <p className="mt-4 text-xl font-semibold">Loading Wellness Hub analytics...</p>
          {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8">
      <header className="mx-auto flex max-w-7xl items-center justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.35em] text-teal-300">Wellness Hub</p>
          <h1 className="mt-2 text-5xl font-black text-white">Wellness Insights</h1>
          <p className="mt-3 text-slate-400">
            Local-first analytics for work, meetings, posture, breaks, and the weekend stake.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-teal-300"
            onClick={() => void connectGoogleCalendar()}
            type="button"
          >
            <CalendarClock size={16} />
            {calendarStatus?.connected ? "Reconnect Calendar" : "Connect Google Calendar"}
          </button>
          <button
            className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-teal-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!calendarStatus?.connected}
            onClick={() => void syncGoogleCalendar()}
            type="button"
          >
            <Unplug size={16} />
            Sync Calendar
          </button>
          <button
            className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-teal-300"
            onClick={() => void load()}
            type="button"
          >
            <RefreshCcw size={16} />
            Refresh
          </button>
        </div>
      </header>

      <section className="mx-auto mt-6 max-w-7xl rounded-3xl border border-slate-800 bg-slate-950/70 p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.2em] text-teal-300">Google Calendar</p>
            <p className="mt-2 text-slate-300">
              {calendarStatus?.connected
                ? `Connected. Busy blocks auto-sync every ${calendarStatus.syncIntervalMinutes} minutes.`
                : calendarStatus?.configured
                  ? "Configured but not connected. Use Connect Google Calendar."
                  : "Not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before connecting."}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-sm ${
              calendarStatus?.connected
                ? "bg-teal-300/10 text-teal-200"
                : "bg-amber-300/10 text-amber-200"
            }`}
          >
            {calendarStatus?.connected ? "Auto-sync on" : "Not connected"}
          </span>
        </div>
      </section>

      <section className="mx-auto mt-8 grid max-w-7xl grid-cols-5 gap-5">
        <MetricCard
          detail="Tracked through Work Mode"
          icon={<Briefcase size={24} />}
          label="Today's Work Time"
          value={formatMinutes(today.workMinutes)}
        />
        <MetricCard
          detail={today.currentFocusActive ? "Active now, notifications muted" : "Tracked through Focus Mode"}
          icon={<Focus size={24} />}
          label="Today's Focus Time"
          value={formatMinutes(today.focusMinutes)}
        />
        <MetricCard
          detail="Break Mode sessions"
          icon={<Coffee size={24} />}
          label="Total Break Time"
          value={formatMinutes(today.breakMinutes)}
        />
        <MetricCard
          detail="Latest extension state"
          icon={<UserRoundCheck size={24} />}
          label="Current Posture"
          value={today.currentPosture}
        />
        <MetricCard
          detail={`${formatMinutes(today.standingMinutes)} standing / ${formatMinutes(today.sittingMinutes)} sitting`}
          icon={<Gauge size={24} />}
          label="Standing Ratio"
          value={`${today.standingRatio}%`}
        />
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl grid-cols-[1.5fr_1fr] gap-6">
        <div className="rounded-3xl border border-slate-800 bg-slate-950/70 p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-white">Weekly Summary</h2>
              <p className="text-sm text-slate-500">Work Time vs Meeting Time vs Focus Mode</p>
            </div>
            <CalendarClock className="text-teal-300" />
          </div>
          <div className="h-80">
            <ResponsiveContainer height="100%" width="100%">
              <BarChart data={chartData}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis dataKey="label" stroke="#94a3b8" />
                <YAxis stroke="#94a3b8" />
                <Tooltip
                  contentStyle={{ background: "#020617", border: "1px solid #334155", borderRadius: 16 }}
                  formatter={(value: number) => [`${value}h`, ""]}
                />
                <Bar dataKey="workHours" fill="#2dd4bf" name="Work" radius={[10, 10, 0, 0]} stackId="a" />
                <Bar dataKey="focusHours" fill="#a78bfa" name="Focus" radius={[10, 10, 0, 0]} stackId="a" />
                <Bar dataKey="meetingHours" fill="#60a5fa" name="Meetings" radius={[10, 10, 0, 0]} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {weekly.days
              .filter((day) => day.heavilyPacked)
              .map((day) => (
                <span
                  className="inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1 text-xs text-amber-200"
                  key={day.date}
                >
                  <AlertTriangle size={14} />
                  {format(new Date(`${day.date}T00:00:00`), "EEE")} heavily packed
                </span>
              ))}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-slate-950/70 p-6">
          <h2 className="text-2xl font-bold text-white">Break Consistency</h2>
          <p className="text-sm text-slate-500">Frequency across the last 7 days</p>
          <div className="mt-6 grid grid-cols-7 gap-2">
            {weekly.days.map((day) => (
              <div key={day.date} className="text-center">
                <div
                  className={`h-20 rounded-2xl border ${
                    day.breakCount >= 3
                      ? "border-teal-300 bg-teal-300/70"
                      : day.breakCount > 0
                        ? "border-teal-300/40 bg-teal-300/25"
                        : "border-slate-700 bg-slate-800"
                  }`}
                />
                <p className="mt-2 text-xs text-slate-400">{format(new Date(`${day.date}T00:00:00`), "EEE")}</p>
                <p className="text-xs text-slate-500">{day.breakCount} breaks</p>
              </div>
            ))}
          </div>
          <div className="mt-8 rounded-3xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Meeting Load</p>
            <p className="mt-2 text-3xl font-bold text-white">{formatMinutes(today.meetingMinutes)}</p>
            <p className="mt-1 text-sm text-slate-500">
              {formatMinutes(today.plannedMeetingMinutes)} planned / {formatMinutes(today.adhocMeetingMinutes)} adhoc
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-6 grid max-w-7xl grid-cols-[auto_1fr] gap-6 rounded-3xl border border-slate-800 bg-slate-950/80 p-7">
        <ScoreRing score={today.wellnessScore} />
        <div className="flex flex-col justify-center">
          <div className="flex items-center gap-3">
            {today.stake.goalMet ? (
              <CheckCircle2 className="text-teal-300" size={30} />
            ) : (
              <Trophy className="text-amber-300" size={30} />
            )}
            <h2 className="text-3xl font-black text-white">Husband Stake</h2>
          </div>
          <p className="mt-4 text-xl text-slate-200">{today.stake.message}</p>
          <p className="mt-3 text-sm text-slate-500">
            Threshold: {today.stake.threshold}% · Last refreshed{" "}
            {lastRefresh ? formatDistanceToNowStrict(lastRefresh, { addSuffix: true }) : "just now"}
          </p>
        </div>
      </section>

      <section className="mx-auto mt-6 max-w-7xl rounded-3xl border border-slate-800 bg-slate-950/80 p-7">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <ListChecks className="text-teal-300" size={28} />
              <h2 className="text-3xl font-black text-white">Chores Configuration</h2>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              Pick the default weekend stake chore or add your own catchy task.
            </p>
          </div>
          <span className="rounded-full bg-teal-300/10 px-3 py-1 text-sm text-teal-200">
            {chores.find((chore) => chore.isDefault)?.name ?? "No default selected"}
          </span>
        </div>

        <div className="mt-6 flex gap-3">
          <input
            className="flex-1 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-white outline-none transition focus:border-teal-300"
            onChange={(event) => setNewChoreName(event.target.value)}
            placeholder="Add a chore, e.g. Fridge Tetris Reset"
            value={newChoreName}
          />
          <button
            className="rounded-2xl bg-teal-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-teal-300"
            onClick={() => void addChore()}
            type="button"
          >
            Add Chore
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          {chores.map((chore) => (
            <div
              className={`rounded-2xl border p-4 ${
                chore.isDefault
                  ? "border-teal-300 bg-teal-300/10"
                  : "border-slate-800 bg-slate-900/70"
              }`}
              key={chore.id}
            >
              <div className="flex items-center gap-3">
                <input
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  defaultValue={chore.name}
                  onBlur={(event) => void renameChore(chore, event.target.value)}
                />
                <button
                  className={`rounded-xl p-2 transition ${
                    chore.isDefault
                      ? "bg-teal-300 text-slate-950"
                      : "bg-slate-800 text-slate-300 hover:text-teal-200"
                  }`}
                  onClick={() => void setDefaultChore(chore.id)}
                  title="Set as default chore"
                  type="button"
                >
                  <Star size={18} />
                </button>
                <button
                  className="rounded-xl bg-slate-800 p-2 text-slate-300 transition hover:text-rose-300"
                  onClick={() => void deleteChore(chore.id)}
                  title="Delete chore"
                  type="button"
                >
                  <Trash2 size={18} />
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {chore.isDefault ? "Default weekend stake chore" : "Available chore option"}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
