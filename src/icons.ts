import L from "leaflet";
import type { Difficulty } from "./types";

export const DIFFICULTY_COLOUR: Record<Difficulty | "none", string> = {
  green: "#16a34a",
  yellow: "#eab308",
  red: "#dc2626",
  none: "#6b7280",
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  green: "Straightforward hillwalk on a path",
  yellow: "Rough, steep, pathless or long and remote; easy hands-on scrambling at most",
  red: "Serious scrambling, exposure or technical sections",
};

const cache = new Map<string, L.DivIcon>();

/**
 * Inline SVG peak (triangle with a snow cap), coloured by difficulty. Estimated peaks (outlined from
 * map data, not written up) are drawn paler with a dashed outline.
 */
export function peakIcon(difficulty: Difficulty | null, estimated = false): L.DivIcon {
  const key = `${difficulty ?? "none"}${estimated ? "-est" : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fill = DIFFICULTY_COLOUR[difficulty ?? "none"];
  const svg =
    `<svg viewBox="0 0 24 22" width="22" height="20" aria-hidden="true">` +
    `<path d="M12 1.5 L22.5 20.5 H1.5 Z" fill="${fill}" fill-opacity="${estimated ? 0.55 : 1}" stroke="#111827" stroke-width="1.4" stroke-linejoin="round"${estimated ? ' stroke-dasharray="2.5 1.8"' : ""}/>` +
    `<path d="M12 1.5 L15.6 8 L13.6 7 L12 8.6 L10.2 7 L8.4 8 Z" fill="#fff" opacity="0.9"/>` +
    `</svg>`;
  const icon = L.divIcon({
    html: svg,
    className: `peak-icon peak-${difficulty ?? "none"}${estimated ? " peak-estimated" : ""}`,
    iconSize: [22, 20],
    iconAnchor: [11, 19],
    tooltipAnchor: [0, -6],
  });
  cache.set(key, icon);
  return icon;
}
