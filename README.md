# Wellness Hub

Wellness Hub is a local-first posture, work, break, meeting, and focus tracking system. It is designed to help track how much time is spent sitting, standing, working, taking breaks, attending meetings, and staying focused during the day.

The project combines a local API server, a Chrome Extension, and a dashboard. The extension is used for day-to-day tracking and reminders, while the dashboard turns the raw events into wellness analytics and gamification.

## Project Structure

```text
.
├── server      # Express + SQLite local API
├── extension   # Chrome Extension MV3 popup and service worker
└── dashboard   # React dashboard for analytics and gamification
```

## What It Tracks

- Sitting and standing state changes.
- Work Mode and Break Mode sessions.
- Focus Mode duration, which can run with Work Mode.
- Adhoc meeting time from a manual toggle.
- Planned meeting time from Google Calendar FreeBusy sync.
- Daily and weekly wellness analytics.
- Household chore stakes based on the daily wellness score.

## Core Behavior

- Posture reminders notify when it is time to stand or sit.
- Focus Mode suppresses Wellness Hub notifications.
- Work Mode and Break Mode are mutually exclusive.
- Focus Mode can run with Work Mode, but turns off automatically when Break Mode starts.
- Notifications auto-close after 5 seconds.
- Dashboard refreshes analytics and shows today plus a weekly graph.

## Tech Stack

- Backend: Node.js, Express, TypeScript, SQLite, `better-sqlite3`
- Extension: Chrome Manifest V3, React, Vite, TypeScript, Tailwind CSS
- Dashboard: React, Vite, TypeScript, Tailwind CSS, Recharts
- Calendar: Google Calendar FreeBusy API with local OAuth

## Local Setup

Install dependencies for each app:

```bash
npm --prefix server install
npm --prefix extension install
npm --prefix dashboard install
```

Start the API server:

```bash
npm --prefix server run dev
```

Start the dashboard:

```bash
npm --prefix dashboard run dev
```

The dashboard runs at:

```text
http://127.0.0.1:5174/
```

The API server runs at:

```text
http://localhost:4141/
```

## Chrome Extension

Build the extension:

```bash
npm --prefix extension run build
```

Then load it in Chrome:

1. Open `chrome://extensions`.
2. Enable Developer Mode.
3. Click Load unpacked.
4. Select `extension/dist`.

After rebuilding the extension, reload it from `chrome://extensions` so the latest popup and service worker code is active.

## Google Calendar Setup

Calendar sync is optional. To enable it, create `server/.env`:

```bash
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:4141/api/calendar/oauth/callback
DASHBOARD_URL=http://127.0.0.1:5174/
```

Then restart the server and use the dashboard's Connect Google Calendar button. Once connected, Calendar busy blocks sync automatically every 30 minutes.

## Dashboard Features

- Today's Work Time
- Today's Focus Time
- Total Break Time
- Current Posture
- Standing Ratio
- Weekly Work, Focus, and Meeting graph
- Break consistency heatmap
- Meeting load summary
- Wellness Score
- Husband Stake chore message
- Chores CRUD configuration
- Google Calendar connection status

## Data Storage

All tracking data is stored locally in SQLite. The database file is created at the repository root as `data.db`.

Tracked data includes:

- Activity logs
- Posture state events
- Session mode events
- Meeting events
- Google OAuth tokens
- Calendar busy blocks
- Chores
- Settings

## Useful Commands

Build everything:

```bash
npm --prefix server run build
npm --prefix extension run build
npm --prefix dashboard run build
```

Run the server typecheck/build:

```bash
npm --prefix server run build
```

Run the dashboard production build:

```bash
npm --prefix dashboard run build
```

## Current Status

Wellness Hub currently supports manual local tracking, posture reminders, notification suppression during Focus Mode, Google Calendar FreeBusy sync, dashboard analytics, weekly charts, and configurable household chore stakes.
