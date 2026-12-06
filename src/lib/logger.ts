import "server-only";
import type { LogLevel } from "@prisma/client";
import { runInBackground } from "./background";
import { prisma } from "./db";

type LogInput = {
  level: LogLevel;
  source: string;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
  userId?: string | null;
  context?: Record<string, unknown>;
};

/** Writes a structured application log line to stdout and (best effort) the AppLog table. */
export function log(input: LogInput) {
  const line = { ts: new Date().toISOString(), ...input };
  if (process.env.NODE_ENV !== "test") {
    const fn = input.level === "ERROR" ? console.error : input.level === "WARN" ? console.warn : console.log;
    fn(JSON.stringify(line));
  }
  if (input.level === "DEBUG") return;
  runInBackground(
    prisma.appLog.create({
      data: {
        level: input.level,
        source: input.source,
        message: input.message.slice(0, 2000),
        requestId: input.requestId,
        method: input.method,
        path: input.path,
        statusCode: input.statusCode,
        durationMs: input.durationMs,
        userId: input.userId ?? undefined,
        context: (input.context ?? {}) as object,
      },
    }),
  );
}
