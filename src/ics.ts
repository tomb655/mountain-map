// A calendar file (.ics) for a trip: one all-day event per peak that has a day set, with the height,
// the normal route's time and a link to the peak's page. Any calendar app can import it.
import type { Mountain } from "./types";

export interface IcsPeak {
  id: string;
  name: string;
  heightM: number;
  day: string; // YYYY-MM-DD
  hours?: string;
  url: string;
}

/** Text as iCalendar wants it: backslash, semicolon, comma and newlines escaped. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lines longer than 75 octets are folded onto continuation lines starting with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const nextDay = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
const compact = (d: string) => d.replace(/-/g, "");

export function icsFor(peaks: IcsPeak[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mountain Map//Trip//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const p of peaks) {
    const desc = [`${Math.round(p.heightM)} m`, p.hours ? `Normal route: ${p.hours}` : "", p.url].filter(Boolean).join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${p.id}-${compact(p.day)}@mountain-map`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(p.day)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(p.day))}`,
      `SUMMARY:${esc(`${p.name} (${Math.round(p.heightM)} m)`)}`,
      `DESCRIPTION:${esc(desc)}`,
      `URL:${p.url}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export const hoursOf = (m: Mountain) => {
  const h = m.normalRoute?.typicalHours;
  return h ? `${h}${/hour|day/i.test(h) ? "" : " hours"}` : undefined;
};
