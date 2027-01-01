// GPX files for GPS watches and phone apps (Garmin, OS Maps, Komoot, Gaia…): a waypoint on each summit,
// and the route as a track where the data has one (Mountain.route.line).
import type { Mountain } from "./types";

// Kept here rather than imported from icons.ts, which needs Leaflet and a browser.
const DIFFICULTY_NAME: Record<string, string> = { easy: "Easy", moderate: "Moderate", challenging: "Challenging", serious: "Serious", technical: "Technical" };

const x = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

export function gpxFor(title: string, peaks: Mountain[], linkFor: (m: Mountain) => string): string {
  const wpts = peaks.map((m, i) => {
    const desc = [
      `${Math.round(m.heightM)} m`,
      m.difficulty ? DIFFICULTY_NAME[m.difficulty] : "Not rated",
      m.normalRoute?.typicalHours ? `Normal route ${m.normalRoute.typicalHours}${/hour|day/i.test(m.normalRoute.typicalHours) ? "" : " hours"}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    return (
      `  <wpt lat="${m.lat.toFixed(6)}" lon="${m.lon.toFixed(6)}">\n` +
      `    <ele>${Math.round(m.heightM)}</ele>\n` +
      `    <name>${x(peaks.length > 1 ? `${i + 1}. ${m.name}` : m.name)}</name>\n` +
      `    <desc>${x(desc)}. AI-drafted or estimated information: check a guidebook and forecast.</desc>\n` +
      `    <link href="${x(linkFor(m))}"><text>Mountain Map</text></link>\n` +
      `    <sym>Summit</sym>\n` +
      `  </wpt>`
    );
  });
  const trks = peaks
    .filter((m) => (m.route?.line?.length ?? 0) > 1)
    .map(
      (m) =>
        `  <trk>\n    <name>${x(`${m.name}: estimated route`)}</name>\n    <trkseg>\n` +
        m.route!.line!.map(([lat, lon, ele]) => `      <trkpt lat="${lat}" lon="${lon}">${ele != null ? `<ele>${Math.round(ele)}</ele>` : ""}</trkpt>`).join("\n") +
        `\n    </trkseg>\n  </trk>`,
    );
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<gpx version="1.1" creator="Mountain Map" xmlns="http://www.topografix.com/GPX/1/1">\n` +
    `  <metadata><name>${x(title)}</name><time>${new Date().toISOString()}</time></metadata>\n` +
    [...wpts, ...trks].join("\n") +
    `\n</gpx>\n`
  );
}

/** Save text or a picture as a file. */
export function downloadFile(name: string, type: string, data: string | Blob) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileSafe = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "peaks";
