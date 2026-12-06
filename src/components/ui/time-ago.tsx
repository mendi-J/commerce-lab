import { formatDateTime, timeAgo } from "@/lib/format";

/**
 * Relative time ("5m ago"). The server and the browser render it moments apart, so the text can
 * legitimately differ by a minute at hydration; suppressHydrationWarning accepts that one-node drift.
 */
export function TimeAgo({ date, className }: { date: string | Date; className?: string }) {
  const iso = typeof date === "string" ? date : date.toISOString();
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className={className} suppressHydrationWarning>
      {timeAgo(iso)}
    </time>
  );
}
