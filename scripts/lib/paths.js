import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const p = (...parts) => path.join(ROOT, ...parts);
export const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
export const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Indented for readable diffs, but arrays of plain numbers (route points) stay on one line.
  const text = JSON.stringify(data, null, 2).replace(/\[\s+(-?[\d.eE+-]+(?:,\s+-?[\d.eE+-]+)*)\s+\]/g, (_, nums) => `[${nums.split(/,\s+/).join(", ")}]`);
  fs.writeFileSync(file, text + "\n");
};
export function loadCountryConfig(iso) {
  const all = readJson(p("data/countries.json"), []);
  const cfg = all.find((c) => c.iso === iso);
  if (!cfg) throw new Error(`No entry for "${iso}" in data/countries.json`);
  return cfg;
}
