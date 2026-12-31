export type Difficulty = "green" | "yellow" | "red";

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
}
