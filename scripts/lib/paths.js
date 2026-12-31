import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const p = (...parts) => path.join(ROOT, ...parts);
export const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
export const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
};
export function loadCountryConfig(iso) {
  const all = readJson(p("data/countries.json"), []);
  const cfg = all.find((c) => c.iso === iso);
  if (!cfg) throw new Error(`No entry for "${iso}" in data/countries.json`);
  return cfg;
}
