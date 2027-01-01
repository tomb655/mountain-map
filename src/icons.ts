import L from "leaflet";
import type { Difficulty, GearKey } from "./types";

// Colours follow the ski-piste convention, easiest to hardest: green, blue, amber, red, black.
export const DIFFICULTY_COLOUR: Record<Difficulty | "none", string> = {
  easy: "#16a34a",
  moderate: "#2563eb",
  challenging: "#f59e0b",
  serious: "#dc2626",
  technical: "#111827",
  none: "#6b7280",
};

export const DIFFICULTY_NAME: Record<Difficulty, string> = {
  easy: "Easy",
  moderate: "Moderate",
  challenging: "Challenging",
  serious: "Serious",
  technical: "Technical",
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "Good path all the way, no steep or exposed ground",
  moderate: "Steep or rough mountain paths; sure footing needed",
  challenging: "Rough, pathless or remote ground, exposed in places; occasional use of hands",
  serious: "Scrambling, exposure, fixed cables or via ferrata; a slip could be serious",
  technical: "Glacier travel or roped climbing: mountaineering skills, rope and specialist gear",
};

export const GEAR_NAME: Record<GearKey, string> = {
  helmet: "Helmet",
  viaFerrata: "Via ferrata set",
  crampons: "Crampons and ice axe",
  rope: "Rope and harness",
};

const cache = new Map<string, L.DivIcon>();

/** Dots along the base, one per level (easy 1 ... technical 5), so difficulty doesn't rely on colour. */
export const DIFFICULTY_DOTS: Record<Difficulty, number> = { easy: 1, moderate: 2, challenging: 3, serious: 4, technical: 5 };

/** The peak drawing itself, used for map markers and the key. */
export function peakSvg(difficulty: Difficulty | null, estimated = false, climbed = false, width = 22, height = 20): string {
  const fill = DIFFICULTY_COLOUR[difficulty ?? "none"];
  const dots = difficulty ? DIFFICULTY_DOTS[difficulty] : 0;
  const gap = 3.1;
  const x0 = 12 - ((dots - 1) * gap) / 2;
  return (
    `<svg viewBox="0 0 24 22" width="${width}" height="${height}" aria-hidden="true">` +
    `<path d="M12 1.5 L22.5 20.5 H1.5 Z" fill="${fill}" fill-opacity="${estimated ? 0.7 : 1}" stroke="#111827" stroke-width="1.4" stroke-linejoin="round"${estimated ? ' stroke-dasharray="2.5 1.8"' : ""}/>` +
    `<path d="M12 1.5 L15.6 8 L13.6 7 L12 8.6 L10.2 7 L8.4 8 Z" fill="#fff" opacity="0.9"/>` +
    Array.from({ length: dots }, (_, i) => `<circle cx="${(x0 + i * gap).toFixed(2)}" cy="16.4" r="1.25" fill="#fff" stroke="#111827" stroke-width="0.6"/>`).join("") +
    // Climbed: a white disc with a green tick, top right.
    (climbed
      ? `<circle cx="19.5" cy="5.5" r="5" fill="#fff" stroke="#15803d" stroke-width="1.4"/><path d="M17.2 5.6 L19 7.4 L21.9 3.9" fill="none" stroke="#15803d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
      : "") +
    `</svg>`
  );
}

/**
 * Inline SVG peak (triangle with a snow cap), coloured by difficulty and marked with 1-5 dots. Estimated
 * peaks (outlined from map data, not written up) are drawn paler with a dashed outline.
 */
export function peakIcon(difficulty: Difficulty | null, estimated = false, climbed = false): L.DivIcon {
  const key = `${difficulty ?? "none"}${estimated ? "-est" : ""}${climbed ? "-done" : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const icon = L.divIcon({
    html: peakSvg(difficulty, estimated, climbed),
    className: `peak-icon peak-${difficulty ?? "none"}${estimated ? " peak-estimated" : ""}${climbed ? " peak-climbed" : ""}`,
    iconSize: [22, 20],
    iconAnchor: [11, 19],
    tooltipAnchor: [0, -6],
  });
  cache.set(key, icon);
  return icon;
}
