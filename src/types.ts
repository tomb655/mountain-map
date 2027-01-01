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
  /** Optional: what the link is, so the panel can pick the forecast and group the rest. */
  kind?: "forecast" | "wiki" | "guidebook" | "hut" | "webcam" | "other";
}

/** Optional: a photo of the peak from Wikimedia Commons, with its credit. */
export interface Photo {
  url: string;
  thumb?: string;
  author?: string;
  license?: string;
  /** The file's page on Commons, for the credit link. */
  page?: string;
}

export interface Mountain {
  /** Split data only: which details file holds this peak's full record (see CountryConfig.split). */
  detail?: number;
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
  /** Optional: the date (YYYY-MM-DD) the site owner checked this peak's route and found it right (from review mode). */
  checkedOn?: string;
  /** Route fields filled from the automatic route estimate rather than drafted content. */
  estimated?: ("distanceKm" | "ascentM" | "typicalHours")[];
  /** What the estimate is, e.g. "Shortest mapped route from Lisleibane, out and back". */
  estimateBasis?: string;
  /** Optional, full records only. */
  photo?: Photo;
  /**
   * Optional, full records only: the estimated route as [lat, lon, eleM] points, summit last, simplified
   * to about 10 m. Drawn on the map with an elevation profile, and exported as a GPX track.
   */
  route?: { line?: [number, number, number][] };
  /** Specialist gear needed in summer (empty: walking gear only). */
  gearNeeded: GearKey[];
  lastUpdated: string;
}

export interface CountryConfig {
  iso: string;
  name: string;
  minHeightFt: number | null;
  /** Optional: the height part of the inclusion rule as shown, when one height doesn't describe it (e.g. "3,000 ft+ (England 800 m+)"). */
  ruleLabel?: string;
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
  /**
   * Optional: the country's data is split. `data/<ISO>.lite.json` holds one light row per peak (what the
   * map, list, filters and search need, plus `detail`, a chunk number), and `data/<ISO>.details-<n>.json`
   * holds the full peaks of chunk n as { [id]: Mountain }. Without it, `data/<ISO>.json` is loaded whole.
   */
  split?: boolean;
}
