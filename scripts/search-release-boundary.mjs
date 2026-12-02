import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Search Console dates follow Pacific calendar days, not a deployment's UTC date.
export function searchReleaseBoundary(timestamp) {
  if (typeof timestamp !== "string" || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp)) {
    throw new Error("Release timestamp must include an explicit timezone");
  }
  const instant = new Date(timestamp);
  if (!Number.isFinite(instant.getTime())) throw new Error("Invalid release timestamp");
  const timezone = "America/Los_Angeles";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant).map(({ type, value }) => [type, value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  // Advance a calendar date, not 24 hours from the release across a DST boundary.
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return {
    release_utc: instant.toISOString(), reporting_timezone: timezone,
    release_date: date, release_local_time: `${parts.hour}:${parts.minute}:${parts.second}`,
    first_full_post_release_date: next.toISOString().slice(0, 10),
    qualification: "Conservatively exclude the release calendar day. A later complete final data window and ordinary crawl evidence are still needed; this is not causal evidence.",
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(searchReleaseBoundary(process.argv[2]), null, 2));
}
