/** Five-level summer difficulty, easiest first. */
export type Difficulty = "easy" | "moderate" | "challenging" | "serious" | "technical";
export const DIFFICULTIES: Difficulty[] = ["easy", "moderate", "challenging", "serious", "technical"];

/** Specialist gear a route needs, beyond normal hillwalking kit. */
export type GearKey = "helmet" | "viaFerrata" | "crampons" | "rope";
export const GEAR_KEYS: GearKey[] = ["helmet", "viaFerrata", "crampons", "rope"];

export interface NormalRoute {
  start: string;
  parking: string;
  distanceKm: number | null;
  ascentM: number | null;
  typicalHours: string;
  description: string;
}

export interface Link {
  label: string;
  url: string;
}

export interface Mountain {
  id: string;
  name: string;
  heightM: number;
  heightFt: number;
  prominenceM: number | null;
  lat: number;
  lon: number;
  region: string;
  difficulty: Difficulty | null;
  difficultyReason: string;
  summary: string;
  normalRoute: NormalRoute;
  gear: { summer: string[]; winter: string[] };
  bestMonths: string[];
  seasonNotes: string;
  hazards: string[];
  nearestTown: string;
  links: Link[];
  contentSource: "ai-drafted" | "verified" | "generated" | "none";
  /** Route fields filled from the automatic route estimate rather than drafted content. */
  estimated?: ("distanceKm" | "ascentM" | "typicalHours")[];
  /** What the estimate is, e.g. "Shortest mapped route from Lisleibane, out and back". */
  estimateBasis?: string;
  /** Specialist gear needed in summer (empty: walking gear only). */
  gearNeeded: GearKey[];
  lastUpdated: string;
}

export interface CountryConfig {
  iso: string;
  name: string;
  minHeightFt: number | null;
  minHeightM: number | null;
  minProminenceM?: number | null;
  source: string;
  notes: string;
  attribution?: string;
  /** Optional, from the data build: lets the world view show counts without loading each country. */
  peakCount?: number;
  /** Optional name for the set of peaks, e.g. "Munros and Furths", used in progress wording. */
  groupName?: string;
  /** Optional heading the world view groups this country under (default: its continent). */
  area?: string;
}
