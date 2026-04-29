import { addDays, endOfDay, startOfDay } from "date-fns";
import { google } from "googleapis";
import { calendarBusyBlocks, googleTokens } from "../db.js";

const SCOPES = ["https://www.googleapis.com/auth/calendar.readonly"];

const getOAuthClient = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ?? "http://localhost:4141/api/calendar/oauth/callback";

  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required for Calendar sync.");
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
};

const isConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const hasStoredTokens = () => {
  const tokens = googleTokens.get();
  return Boolean(tokens?.refresh_token || tokens?.access_token);
};

const getAuthorizedClient = () => {
  const client = getOAuthClient();
  const tokens = googleTokens.get();

  if (!tokens?.refresh_token && !tokens?.access_token) {
    throw new Error("Google Calendar is not connected. Visit /api/calendar/oauth/url first.");
  }

  client.setCredentials({
    access_token: tokens.access_token ?? undefined,
    refresh_token: tokens.refresh_token ?? undefined,
    scope: tokens.scope ?? undefined,
    token_type: tokens.token_type ?? undefined,
    expiry_date: tokens.expiry_date ?? undefined,
  });

  client.on("tokens", (updatedTokens) => {
    googleTokens.save({
      access_token: updatedTokens.access_token ?? null,
      refresh_token: updatedTokens.refresh_token ?? null,
      scope: updatedTokens.scope ?? null,
      token_type: updatedTokens.token_type ?? null,
      expiry_date: updatedTokens.expiry_date ?? null,
    });
  });

  return client;
};

export const calendarService = {
  getStatus() {
    return {
      configured: isConfigured(),
      connected: hasStoredTokens(),
      syncIntervalMinutes: 30,
    };
  },

  getAuthUrl() {
    const client = getOAuthClient();
    return client.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: SCOPES,
    });
  },

  async handleOAuthCallback(code: string) {
    const client = getOAuthClient();
    const { tokens } = await client.getToken(code);

    googleTokens.save({
      access_token: tokens.access_token ?? null,
      refresh_token: tokens.refresh_token ?? null,
      scope: tokens.scope ?? null,
      token_type: tokens.token_type ?? null,
      expiry_date: tokens.expiry_date ?? null,
    });

    return { connected: true };
  },

  async syncIfConnected(days = 7) {
    if (!isConfigured() || !hasStoredTokens()) {
      return { skipped: true, reason: "Google Calendar is not configured or connected." };
    }

    const blocks = await this.syncBusyBlocks(days);
    return { skipped: false, blocks };
  },

  async syncBusyBlocks(days = 7) {
    const client = getAuthorizedClient();
    const calendar = google.calendar({ version: "v3", auth: client });
    const from = startOfDay(new Date());
    const to = endOfDay(addDays(from, Math.max(days - 1, 0)));
    const calendarId = "primary";

    const response = await calendar.freebusy.query({
      requestBody: {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        items: [{ id: calendarId }],
      },
    });

    const busy = response.data.calendars?.[calendarId]?.busy ?? [];
    const blocks = busy
      .filter((block): block is { start: string; end: string } => Boolean(block.start && block.end))
      .map((block) => ({
        startAt: block.start,
        endAt: block.end,
        summary: "Google Calendar Busy",
        source: "google-calendar",
      }));

    return calendarBusyBlocks.replaceRange({
      calendarId,
      from: from.toISOString(),
      to: to.toISOString(),
      blocks,
    });
  },

  listBusyBlocks(from?: string, to?: string) {
    return calendarBusyBlocks.list({ from, to });
  },
};
