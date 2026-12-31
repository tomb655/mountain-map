// Applies route estimates from data/routes/<ISO>.json (made by scripts/estimate-routes.js) to built
// mountains:
//   - Drafted mountains: empty distance, ascent and typical-time fields are filled from the estimate,
//     and listed in m.estimated so the app can mark them as estimates.
//   - Mountains with no drafted content get a short outline generated from the map data
//     (contentSource "generated"): difficulty from the SAC grades of the mapped paths, start,
//     parking, nearest village, time, season and hazards.
const SAC_LABEL = ["ungraded", "T1 (hiking)", "T2 (mountain hiking)", "T3 (demanding mountain hiking)", "T4 (alpine hiking)", "T5 (demanding alpine hiking)", "T6 (difficult alpine hiking)"];
const round = (v, step) => Math.round(v / step) * step;
const half = (v) => Math.max(0.5, Math.round(v * 2) / 2);
const fmtNum = (v) => (Number.isInteger(v) ? v.toLocaleString("en-GB") : v.toLocaleString("en-GB", { maximumFractionDigits: 1 }));

export function naismithHours(distanceKm, ascentM) {
  const h = distanceKm / 5 + ascentM / 600;
  const lo = half(h), hi = half(h * 1.3);
  return lo === hi ? `${lo}` : `${lo}-${hi}`;
}

function startText(est) {
  const s = est.start;
  const near = est.nearestPlace ? `near ${est.nearestPlace.name}` : "";
  if (s.kind === "lift") return s.name ? `${s.name} lift station` : `a lift station ${near}`.trim();
  if (s.kind === "rail") return s.name ? `${s.name} railway station` : `a railway station ${near}`.trim();
  if (s.parking) return s.parking;
  return s.name ? `${s.name}${near ? `, ${near}` : ""}` : `the road end ${near}`.trim();
}

function parkingText(est) {
  const s = est.start;
  if (s.kind === "lift") return "At the lift's valley station (check the lift's timetable)";
  if (s.kind === "rail") return "Not needed: the route starts at a railway station";
  return s.parking ? s.parking : "No named car park is mapped at the start: check local signs";
}

// Five levels from the SAC grades on the route: T1 easy, T2 moderate, T3 challenging, T4-T5 or a
// via ferrata serious, T6 technical. Long pathless sections count as challenging, or technical above
// 3,000 m (likely glacier or rock climbing). Ungraded paths above 2,000 m count as challenging.
function difficultyFor(m, est) {
  const off = est.offPathM, sac = est.maxSac, high = m.heightM >= 3000;
  const offText = fmtNum(round(off, 50));
  if (sac >= 6) return ["technical", `The hardest path on the shortest mapped route is graded ${SAC_LABEL[6]} on the SAC scale: climbing and glacier skills needed.`];
  if (off > 300 && high) return ["technical", `No mapped path reaches the summit: the last ${offText} m cross pathless high-alpine ground, which may mean glacier or rock climbing.`];
  if (est.viaFerrata) return ["serious", "The shortest mapped route includes a via ferrata (fixed cables and ladders)."];
  if (sac >= 4) return ["serious", `The hardest path on the shortest mapped route is graded ${SAC_LABEL[sac]} on the SAC scale: exposed, with hands needed.`];
  if (sac === 3) return ["challenging", `The hardest path on the shortest mapped route is graded ${SAC_LABEL[3]} on the SAC scale: steep and exposed in places.`];
  if (off > 300) return ["challenging", `No mapped path reaches the summit: the last ${offText} m are pathless, rough ground.`];
  if (sac === 0 && m.heightM >= 2000) return ["challenging", "The paths on this route have no SAC grade in OpenStreetMap, so the difficulty is uncertain: treat it as demanding."];
  if (sac === 2) return ["moderate", `Mapped paths graded ${SAC_LABEL[2]} lead to the summit.`];
  if (sac === 1) return ["easy", `Mapped paths graded ${SAC_LABEL[1]} lead to the summit.`];
  return ["moderate", "Mapped footpaths without an SAC grade lead to the summit."];
}

function gearPreset(presets, diff, m) {
  if (presets[`generated-${diff}`]) return presets[`generated-${diff}`];
  if (diff === "technical" && presets.highalpine) return presets.highalpine;
  return presets.alpinehike ?? presets.alps ?? Object.values(presets).find((v) => v && v.summer) ?? { summer: [], winter: [] };
}

export function applyEstimate(m, est, presets) {
  if (!est || est.status !== "ok") return m;
  const r = m.normalRoute;
  const estimated = [];
  const distanceKm = est.distanceKm < 10 ? +est.distanceKm.toFixed(1) : Math.round(est.distanceKm);
  const ascentM = Math.max(10, round(est.ascentM, 10));
  if (r.distanceKm == null) (r.distanceKm = distanceKm), estimated.push("distanceKm");
  if (r.ascentM == null) (r.ascentM = ascentM), estimated.push("ascentM");
  if (!r.typicalHours) (r.typicalHours = naismithHours(est.distanceKm, est.ascentM)), estimated.push("typicalHours");

  if (m.contentSource === "none") {
    const [difficulty, reason] = difficultyFor(m, est);
    const climb = Math.max(0, round(m.heightM - est.startElevationM, 10));
    const place = est.nearestPlace?.name;
    m.difficulty = difficulty;
    m.difficultyReason = reason;
    m.summary =
      `${m.name} is a ${fmtNum(Math.round(m.heightM))} m peak in the ${m.region || "mountains"}` +
      (m.prominenceM != null ? `, with about ${fmtNum(m.prominenceM)} m of prominence.` : ".") +
      (place ? ` The nearest village to the start of its shortest mapped route is ${place}.` : " Its details here are estimated from map data.");
    const st = startText(est);
    r.start = st.charAt(0).toUpperCase() + st.slice(1);
    r.parking = parkingText(est);
    r.description =
      `Outline estimated from map data, not a described route. The shortest mapped route climbs about ${fmtNum(climb)} m over ${fmtNum(+est.oneWayKm.toFixed(1))} km from ${st} to the summit` +
      (est.offPathM > 100 ? `; the last ${fmtNum(round(est.offPathM, 50))} m are off any mapped path` : "") +
      `. Return the same way. Check a guidebook or local advice for the usual route and its current conditions before you go.`;
    const preset = gearPreset(presets, difficulty, m);
    m.gear = { summer: [...preset.summer], winter: [...preset.winter] };
    if (est.viaFerrata) m.gear.summer.unshift("Via ferrata set (harness, lanyard with energy absorbers) and helmet");
    m.bestMonths = m.heightM >= 3000 ? ["Jul", "Aug", "Sep"] : m.heightM >= 2500 ? ["Jul", "Aug", "Sep"] : ["Jun", "Jul", "Aug", "Sep"];
    m.seasonNotes = "Snow can lie on high paths into July and return from October; check current conditions locally.";
    m.hazards = ["Afternoon thunderstorms in summer: start early", "Steep ground, and old snow patches into early summer"];
    if (m.heightM >= 3000 || difficulty === "technical") m.hazards.push("Glaciers and crevasses on some approaches above about 3,000 m");
    if (est.maxSac >= 4) m.hazards.push("Exposed sections where a slip could be serious");
    if (est.viaFerrata) m.hazards.push("Via ferrata: needs a via ferrata set and helmet");
    m.nearestTown = place ?? "";
    m.contentSource = "generated";
    m.lastUpdated = new Date().toISOString().slice(0, 10);
  }
  if (estimated.length) {
    m.estimated = estimated;
    m.estimateBasis = `Shortest mapped route from ${startText(est)}, out and back`;
  }
  return m;
}
