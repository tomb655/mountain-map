// Works out which specialist gear a mountain's route needs in summer, from its difficulty and the
// summer gear list. Optional items ("advisable", "if ...", "can help", "consider") don't count.
// Keys: helmet, viaFerrata, crampons, rope. An empty list means walking gear only.
const OPTIONAL = /advisable|\bif\b|can help|consider|T4\+|\bon rocky\b|cable-protected/i;

export function gearNeeded(m) {
  const lines = m.gear?.summer ?? [];
  const need = new Set();
  for (const line of lines) {
    if (/via ferrata/i.test(line)) need.add("viaFerrata");
    else if (/\b(rope|harness)\b/i.test(line) && !OPTIONAL.test(line)) need.add("rope");
    if (/crampon/i.test(line) && !OPTIONAL.test(line)) need.add("crampons");
    if (/helmet/i.test(line) && !OPTIONAL.test(line)) need.add("helmet");
  }
  if (m.difficulty === "serious" || m.difficulty === "technical") need.add("helmet");
  return ["helmet", "viaFerrata", "crampons", "rope"].filter((k) => need.has(k));
}
