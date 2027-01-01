import { pickNormalRoute, gradeOf, hikeNum } from "./camptocamp.js";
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

export function applyEstimate(m, est, presets, c2c) {
  const pick = pickNormalRoute(c2c, m.heightM);
  // More than 20 km each way is a multi-day expedition, not a usable normal-route estimate.
  if (est?.status === "ok" && est.oneWayKm > 20) est = { status: "too-long", nearestPlace: est.nearestPlace };
  // A road to (almost) the summit, such as an old military road, gives a useless 0 km "route".
  if (est?.status === "ok" && est.oneWayKm < 0.3) est = { status: "summit-road", nearestPlace: est.nearestPlace };
  // The estimated route as a line for the map and an elevation profile ([lat, lon, eleM], start to summit).
  if (est?.status === "ok" && est.line?.length > 1) m.route = { line: est.line };
  if (c2c?.url) m.links = [...(m.links ?? []), { label: pick ? `Routes on Camptocamp (${pick.n})` : "Camptocamp", url: c2c.url }];
  if (!est || est.status !== "ok") {
    const generated = m.contentSource === "none";
    if (pick && generated) outlineFromCamptocamp(m, pick, presets);
    else if (generated && presets && Object.keys(presets).length) basicsOnly(m, presets);
    // No usable route, but the nearest settlement to the summit is still worth showing.
    if (generated && !m.nearestTown && est?.nearestPlace) m.nearestTown = est.nearestPlace.name;
    return m;
  }
  const r = m.normalRoute;
  const estimated = [];
  const distanceKm = est.distanceKm < 10 ? +est.distanceKm.toFixed(1) : Math.round(est.distanceKm);
  const ascentM = Math.max(10, round(est.ascentM, 10));
  if (r.distanceKm == null) (r.distanceKm = distanceKm), estimated.push("distanceKm");
  if (r.ascentM == null) (r.ascentM = ascentM), estimated.push("ascentM");
  if (!r.typicalHours) (r.typicalHours = naismithHours(est.distanceKm, est.ascentM)), estimated.push("typicalHours");

  if (m.contentSource === "none") {
    // The normal route is the easiest: if a graded OSM path reaches the summit and is easier than
    // anything Camptocamp lists (it often lists only harder variants), the OSM grade wins.
    const osmOnPath = est.offPathM < 100 && est.maxSac > 0;
    const pickLevel = pick ? (pick.kind === "hiking" ? hikeNum(pick.route) : 7) : null;
    const useC2c = pick && !(osmOnPath && est.maxSac < pickLevel);
    let [difficulty, reason] = useC2c ? gradeOf(pick) : difficultyFor(m, est);
    [difficulty, reason] = glacierCheck(m, difficulty, reason);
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
      `. Return the same way.` +
      (pick ? ` ${c2cSentence(pick)}` : "") +
      ` Check a guidebook or local advice for the usual route and its current conditions before you go.`;
    const preset = gearPreset(presets, difficulty, m);
    m.gear = { summer: [...preset.summer], winter: [...preset.winter] };
    if (est.viaFerrata || pick?.route.activities.includes("via_ferrata")) m.gear.summer.unshift("Via ferrata set (harness, lanyard with energy absorbers) and helmet");
    m.bestMonths = m.heightM >= 3000 ? ["Jul", "Aug", "Sep"] : m.heightM >= 2500 ? ["Jul", "Aug", "Sep"] : ["Jun", "Jul", "Aug", "Sep"];
    m.seasonNotes = "Snow can lie on high paths into July and return from October; check current conditions locally.";
    m.hazards = ["Afternoon thunderstorms in summer: start early", "Steep ground, and old snow patches into early summer"];
    if (m.heightM >= 3000 || difficulty === "technical") m.hazards.push("Glaciers and crevasses on some approaches above about 3,000 m");
    if (est.maxSac >= 4 || difficulty === "serious") m.hazards.push("Exposed sections where a slip could be serious");
    if (est.viaFerrata) m.hazards.push("Via ferrata: needs a via ferrata set and helmet");
    highAltitude(m);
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

function c2cSentence(pick) {
  const r = pick.route;
  const grade = r.hiking ?? r.alpine ?? r.viaFerrata;
  return `Camptocamp lists ${pick.n} route${pick.n === 1 ? "" : "s"} on this summit; the easiest is "${r.title}"${grade ? ` (${grade}` : ""}${r.gainM ? `${grade ? ", " : " ("}${fmtNum(r.gainM)} m of ascent)` : grade ? ")" : ""}.`;
}

// For peaks with no mapped route to the summit but a graded route on Camptocamp.
function outlineFromCamptocamp(m, pick, presets) {
  const [difficulty, reason] = glacierCheck(m, ...gradeOf(pick));
  const r = pick.route;
  m.difficulty = difficulty;
  m.difficultyReason = reason;
  m.summary = `${m.name} is a ${fmtNum(Math.round(m.heightM))} m peak in the ${m.region || "mountains"}` + (m.prominenceM != null ? `, with about ${fmtNum(m.prominenceM)} m of prominence.` : ".");
  m.normalRoute.start = r.title ? `Start of the "${r.title}" route (see Camptocamp)` : "See Camptocamp";
  if (r.gainM) {
    m.normalRoute.ascentM = r.gainM;
  }
  m.normalRoute.description = `Outline from route data, not a described route. ${c2cSentence(pick)} See Camptocamp for the route's start, description and recent conditions reports.`;
  const preset = gearPreset(presets, difficulty, m);
  m.gear = { summer: [...preset.summer], winter: [...preset.winter] };
  if (r.activities.includes("via_ferrata")) m.gear.summer.unshift("Via ferrata set (harness, lanyard with energy absorbers) and helmet");
  m.bestMonths = m.heightM >= 2500 ? ["Jul", "Aug", "Sep"] : ["Jun", "Jul", "Aug", "Sep"];
  m.seasonNotes = "Snow can lie on high paths into July and return from October; check current conditions locally.";
  m.hazards = ["Afternoon thunderstorms in summer: start early", "Steep ground, and old snow patches into early summer"];
  if (m.heightM >= 3000 || difficulty === "technical") m.hazards.push("Glaciers and crevasses on some approaches above about 3,000 m");
  if (difficulty === "serious") m.hazards.push("Exposed sections where a slip could be serious");
  highAltitude(m);
  m.contentSource = "generated";
  m.lastUpdated = new Date().toISOString().slice(0, 10);
}

// Himalayan heights: the seasons fall either side of the monsoon, altitude is the main hazard, and any
// summit over 7,000 m is a high-altitude expedition whatever the route.
// The Nepal Himalaya is climbed either side of the monsoon; the Karakoram, Pamir and Tian Shan,
// north of the monsoon's reach, in summer.
const HIGH_SEASON = {
  NP: { months: ["Apr", "May", "Oct", "Nov"], notes: "Climbing seasons are spring (April-May) and autumn (October-November), either side of the monsoon; winter is extremely cold." },
  PK: { months: ["Jun", "Jul", "Aug"], notes: "Climbing season is June to August; the rest of the year is stormy and extremely cold." },
  KG: { months: ["Jul", "Aug"], notes: "Climbing season is July and August, when base camps are open." },
  TJ: { months: ["Jul", "Aug"], notes: "Climbing season is July and August, when base camps are open." },
};
// South of the equator and in the tropics the Alpine July-September season is wrong at any height.
const COUNTRY_SEASON = {
  PE: { months: ["May", "Jun", "Jul", "Aug", "Sep"], notes: "The dry season (May-September) is the climbing season; December to March is wet, with heavy snow and cloud." },
  BO: { months: ["May", "Jun", "Jul", "Aug", "Sep"], notes: "The dry season (May-September) is the climbing season; December to March is wet and stormy." },
  EC: { months: ["Dec", "Jan", "Jun", "Jul", "Aug"], notes: "Climbable all year, but December-January and June-August are usually the most settled; check volcanic activity first." },
  CL: { months: ["Dec", "Jan", "Feb", "Mar"], notes: "Climbing season is the southern summer, December to March; winter (June-September) brings deep snow and severe cold." },
  AR: { months: ["Dec", "Jan", "Feb", "Mar"], notes: "Climbing season is the southern summer, December to March; winter (June-September) brings deep snow and severe cold." },
  NZ: { months: ["Dec", "Jan", "Feb", "Mar"], notes: "The main alpine season is the southern summer, December to March; the weather changes fast, so watch the MetService mountain forecast. Winter (June-September) brings deep snow and avalanche danger." },
  CO: { months: ["Dec", "Jan", "Feb"], notes: "December to February is the main dry season; June to August is a second, less reliable window. Check access and volcanic activity before going." },
  UG: { months: ["Jun", "Jul", "Aug", "Dec", "Jan", "Feb"], notes: "The drier months, June to August and December to February, are best; the rains (March-May and September-November) make the Rwenzori bogs very deep." },
  MX: { months: ["Nov", "Dec", "Jan", "Feb", "Mar"], notes: "The dry season, November to March, is the climbing season; summer afternoons bring storms and lightning. Check volcanic activity (Popocatépetl is closed)." },
};
function highAltitude(m) {
  const local = COUNTRY_SEASON[m.id.slice(0, 2)];
  if (local) (m.bestMonths = [...local.months]), (m.seasonNotes = local.notes);
  // Above 5,000 m even a track or hiking path is a serious day: thin air, cold and altitude sickness.
  if (m.heightM >= 5000 && (m.difficulty === "easy" || m.difficulty === "moderate")) {
    m.difficulty = "challenging";
    m.difficultyReason = (m.difficultyReason ? m.difficultyReason + " " : "") + "Rated challenging because of the altitude: above 5,000 m, even an easy path needs acclimatisation and good fitness.";
    if (!m.hazards?.some((h) => /altitude/i.test(h))) (m.hazards ??= []).unshift("High altitude: acclimatise first and turn back at signs of altitude sickness");
  }
  if (m.heightM < 6000) return;
  const season = local ?? HIGH_SEASON[m.id.slice(0, 2)] ?? HIGH_SEASON.NP;
  m.bestMonths = [...season.months];
  m.seasonNotes = season.notes;
  m.hazards = ["Extreme altitude: acclimatise slowly and descend at the first signs of altitude sickness", "Glaciers, crevasses, avalanches and serac fall", "Climbing permits and a licensed agency are usually required"];
  if (m.heightM >= 7000) {
    m.difficulty = "technical";
    m.difficultyReason = (m.difficultyReason ? m.difficultyReason + " " : "") + "Above 7,000 m every ascent is a high-altitude expedition: glacier and snow climbing, fixed ropes, high camps and weeks of acclimatisation.";
  }
}

// No usable mapped route and no graded Camptocamp route: fill the general fields, but leave the
// difficulty unrated rather than guess it.
function basicsOnly(m, presets) {
  const high = m.heightM >= 3000;
  m.summary = `${m.name} is a ${fmtNum(Math.round(m.heightM))} m peak in the ${m.region || "mountains"}` + (m.prominenceM != null ? `, with about ${fmtNum(m.prominenceM)} m of prominence.` : ".");
  m.normalRoute.description = "No known route: no mapped path comes within 1.5 km of the summit, and no graded route was found on Camptocamp. It is probably pathless, remote, or a climbing or glacier objective. Check a local guidebook or hut warden before attempting it.";
  const preset = (high && presets.highalpine) || presets.alpinehike || presets.alps || Object.values(presets).find((v) => v && v.summer);
  if (preset) m.gear = { summer: [...preset.summer], winter: [...preset.winter] };
  m.bestMonths = m.heightM >= 2500 ? ["Jul", "Aug", "Sep"] : ["Jun", "Jul", "Aug", "Sep"];
  m.seasonNotes = "Snow can lie on high ground into July and return from October; check current conditions locally.";
  m.hazards = ["Pathless, possibly loose or exposed ground", "Afternoon thunderstorms in summer: start early"];
  if (high) m.hazards.push("Glaciers and crevasses on some approaches above about 3,000 m");
  m.difficulty = null;
  m.difficultyReason = "";
  highAltitude(m);
  m.contentSource = "generated";
  m.lastUpdated = new Date().toISOString().slice(0, 10);
}

// Above about 3,300 m in the Alps a route graded "serious" (T4-T5) usually crosses glaciers or
// permanent snow, which needs rope, crampons and crevasse skills: treat it as technical. The line is
// higher in the Caucasus (about 3,600 m) and on Ararat's ice cap (about 4,500 m).
const GLACIER_M = { CH: 3300, AT: 3300, IT: 3300, FR: 3300, SI: 3300, DE: 3300, LI: 3300, GE: 3600, RU: 3600, AZ: 3600, TR: 4500, NP: 5500, PK: 5500, KG: 4500, TJ: 4800, IR: 5000, KE: 4800, PE: 5000, BO: 5000, EC: 4800, CL: 5200, AR: 5200, NZ: 2200, CO: 4800, UG: 4600, MX: 5000 };
function glacierCheck(m, difficulty, reason) {
  const line = GLACIER_M[m.id.split("-")[0]];
  if (difficulty === "serious" && line && m.heightM >= line) {
    return ["technical", `${reason} Above ${line.toLocaleString("en-GB")} m, routes usually cross glaciers or permanent snow: expect to need rope, crampons and crevasse-rescue skills.`];
  }
  return [difficulty, reason];
}
