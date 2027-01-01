// Picks a mountain's "normal route" from the routes Camptocamp.org lists for its summit, and
// turns its grade into this site's five difficulty levels. Camptocamp content is CC BY-SA:
// only facts (grades, height gain, route names) and a link are used.
const HIKE = { T1: 1, T2: 2, T3: 3, T4: 4, T5: 5, T6: 6 };
const ALPINE = ["F", "F+", "PD-", "PD", "PD+", "AD-", "AD", "AD+", "D-", "D", "D+", "TD-", "TD", "TD+", "ED-", "ED", "ED+", "ED1", "ED2", "ED3", "ED4", "ED5", "ED6", "ED7", "ABO"];
// Long-distance trails list every summit they pass, with no grade or gain for the summit itself.
const TREK = /transversal|trail|traverse of|haute route|via alpina|tour du|rundweg|höhenweg|slovenian mountain|slovene/i;

export const hikeNum = (r) => HIKE[(r.hiking ?? "").slice(0, 2)] ?? null;
const alpineNum = (r) => {
  const i = ALPINE.indexOf((r.alpine ?? "").trim());
  return i < 0 ? null : i;
};

/** Returns { route, level, kind } for the easiest graded summer route, or null. */
export function pickNormalRoute(entry, heightM = 9000) {
  // Multi-day traverses report the whole trip's gain; drop figures no single ascent could have.
  const routes = (entry?.routes ?? [])
    .filter((r) => !TREK.test(r.title))
    .map((r) => (r.gainM != null && r.gainM > Math.min(heightM, 3500) ? { ...r, gainM: null } : r));
  // Above 6,000 m a hiking-graded route is a trek past the mountain (the Manaslu circuit), not an ascent.
  const hikes = routes
    .filter((r) => heightM < 6000 && r.activities.includes("hiking") && hikeNum(r))
    .sort((a, b) => hikeNum(a) - hikeNum(b) || (a.gainM == null) - (b.gainM == null) || (a.gainM ?? 0) - (b.gainM ?? 0));
  // Prefer a plain ascent to a multi-summit traverse of the same or harder grade.
  const TRAVERSE = /travers|überschreitung|uberschreitung|traversata|>>|→/i;
  const plain = hikes.filter((r) => !TRAVERSE.test(r.title));
  if (plain.length) return { route: plain[0], kind: "hiking", n: routes.length };
  if (hikes.length) return { route: hikes[0], kind: "hiking", n: routes.length };
  const climbs = routes
    .filter((r) => r.activities.some((a) => ["mountain_climbing", "snow_ice_mixed"].includes(a)) && alpineNum(r) != null)
    .sort((a, b) => alpineNum(a) - alpineNum(b));
  if (climbs.length) return { route: climbs[0], kind: "alpine", n: routes.length };
  const ferrata = routes.filter((r) => r.activities.includes("via_ferrata"));
  if (ferrata.length) return { route: ferrata[0], kind: "ferrata", n: routes.length };
  return null;
}

const routeName = (r) => (r.title ? `"${r.title}"` : "the listed route");

/** [difficulty, reason, gradeText] for the picked route. */
export function gradeOf(pick) {
  const r = pick.route;
  const ferrata = r.activities.includes("via_ferrata");
  if (pick.kind === "hiking") {
    const t = hikeNum(r);
    const g = r.hiking;
    const level = t >= 6 ? "technical" : t >= 4 || ferrata ? "serious" : t === 3 ? "challenging" : t === 2 ? "moderate" : "easy";
    const words = { 1: "a hiking path", 2: "a mountain path", 3: "a demanding mountain path", 4: "an alpine route with scrambling", 5: "a demanding alpine route", 6: "a difficult alpine route" }[t];
    return [level, `The easiest route listed on Camptocamp, ${routeName(r)}, is graded ${g} on the SAC hiking scale: ${words}${ferrata ? ", with via ferrata sections" : ""}.`, g];
  }
  if (pick.kind === "alpine") {
    return ["technical", `Camptocamp lists no hiking route: the easiest, ${routeName(r)}, is a mountaineering route graded ${r.alpine}, needing rope and alpine skills.`, r.alpine];
  }
  return ["serious", `The route listed on Camptocamp, ${routeName(r)}, is a via ferrata${r.viaFerrata ? ` graded ${r.viaFerrata}` : ""}.`, r.viaFerrata ?? "via ferrata"];
}
