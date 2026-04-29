import cors from "cors";
import "dotenv/config";
import express, { ErrorRequestHandler } from "express";
import { router } from "./routes.js";
import { calendarService } from "./services/calendarService.js";

const app = express();
const port = Number(process.env.PORT ?? 4141);

app.use(
  cors({
    origin: true,
  }),
);
app.use(express.json());
app.use((req, res, next) => {
  const startedAt = Date.now();

  res.on("finish", () => {
    const durationMs = Date.now() - startedAt;
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms`,
    );
  });

  next();
});
app.use(router);

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Unexpected server error." });
};

app.use(errorHandler);

app.listen(port, () => {
  console.log(`Wellness Hub server listening on http://localhost:${port}`);
});

const syncCalendar = () => {
  void calendarService
    .syncIfConnected(7)
    .then((result) => {
      if (!result.skipped) {
        console.log(`[${new Date().toISOString()}] Google Calendar auto-sync complete`);
      }
    })
    .catch((error) => {
      console.error("Google Calendar auto-sync failed:", error);
    });
};

syncCalendar();
setInterval(syncCalendar, 30 * 60 * 1000);
