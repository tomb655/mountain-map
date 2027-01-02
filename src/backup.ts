// Backups. Climbs, notes, the trip and settings live only in this browser, so: one file with all of it
// (Settings → Backup), a way to read it back in on another device, and a gentle reminder after a few
// changes since the last backup.
import { downloadFile } from "./util";

const STATE_KEY = "mountain-map-backup-v1";
/** Changes to climbs or the trip before the first reminder, and between "Not now" and the next one. */
const FIRST = 5;
const AGAIN = 15;
/** Kept out of a backup: things only about this visit or this device's first-run state. */
const SKIP = new Set([STATE_KEY, "mountain-map-tip-v1", "mountain-map-recent-v1"]);

interface State {
  at?: string; // last backup, ISO time
  changes: number; // changes since then
  remindAt: number; // show the reminder when changes reaches this
}

function readState(): State {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as State | null;
    if (s && typeof s.changes === "number") return { ...s, remindAt: s.remindAt ?? FIRST };
  } catch {
    /* start afresh */
  }
  return { changes: 0, remindAt: FIRST };
}
function writeState(s: State) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
  } catch {
    /* full or blocked */
  }
}

export interface BackupFile {
  app: "mountain-map";
  version: 1;
  savedAt: string;
  data: Record<string, string>;
}

export function makeBackup(now = new Date()): BackupFile {
  const data: Record<string, string> = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith("mountain-map-") && !SKIP.has(k)) data[k] = localStorage.getItem(k) ?? "";
  return { app: "mountain-map", version: 1, savedAt: now.toISOString(), data };
}

/** Checks a file is one of ours; returns it, or a reason it isn't. */
export function readBackup(text: string): BackupFile | string {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return "That file isn't a Mountain Map backup.";
  }
  const b = j as Partial<BackupFile>;
  if (b?.app !== "mountain-map" || typeof b.data !== "object" || !b.data) return "That file isn't a Mountain Map backup.";
  if (b.version !== 1) return "That backup is from a newer version of Mountain Map. Reload the page and try again.";
  for (const [k, v] of Object.entries(b.data)) if (!k.startsWith("mountain-map-") || typeof v !== "string") return "That backup is damaged.";
  return b as BackupFile;
}

export function downloadBackup() {
  const b = makeBackup();
  downloadFile(`mountain-map-backup-${b.savedAt.slice(0, 10)}.json`, "application/json", JSON.stringify(b, null, 1));
  writeState({ at: b.savedAt, changes: 0, remindAt: FIRST });
  hideReminder();
  renderLast();
}

const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

// ---------- Settings: Backup ----------
const last = document.getElementById("backup-last");
const fileInput = document.getElementById("backup-file") as HTMLInputElement | null;
const msg = document.getElementById("backup-msg");
function renderLast() {
  if (!last) return;
  const s = readState();
  last.textContent = s.at ? `Last backup: ${dateText(s.at)}` : "No backup made in this browser yet.";
}
renderLast();
document.getElementById("backup-save")?.addEventListener("click", downloadBackup);
document.getElementById("backup-restore")?.addEventListener("click", () => fileInput?.click());
fileInput?.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  fileInput.value = "";
  if (!f || !msg) return;
  const b = readBackup(await f.text());
  if (typeof b === "string") {
    msg.textContent = b;
    return;
  }
  if (!confirm(`Replace the climbs, notes, trip and settings in this browser with the backup from ${dateText(b.savedAt)}? This can't be undone.`)) return;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("mountain-map-") && !SKIP.has(k)) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(b.data)) localStorage.setItem(k, v);
    writeState({ at: b.savedAt, changes: 0, remindAt: FIRST });
  } catch {
    msg.textContent = "Couldn't restore: this browser isn't letting the site save anything.";
    return;
  }
  location.href = location.pathname;
});

// ---------- The reminder ----------
const reminder = document.createElement("div");
reminder.id = "backup-reminder";
reminder.className = "backup-reminder";
reminder.setAttribute("role", "region");
reminder.setAttribute("aria-label", "Backup reminder");
reminder.hidden = true;
reminder.innerHTML =
  `<p>Your climbs and trip are only saved in this browser. Download a backup to keep them safe or move them to another device.</p>` +
  `<div class="backup-btns"><button type="button" class="primary" data-b="save">Download backup</button><button type="button" data-b="later">Not now</button></div>`;
document.body.appendChild(reminder);
reminder.addEventListener("click", (e) => {
  const act = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-b]")?.dataset.b;
  if (act === "save") downloadBackup();
  if (act === "later") {
    const s = readState();
    writeState({ ...s, remindAt: s.changes + AGAIN });
    hideReminder();
  }
});
function hideReminder() {
  const had = reminder.contains(document.activeElement);
  reminder.hidden = true;
  if (had) (document.getElementById("settings-btn") as HTMLElement | null)?.focus();
}

function changed() {
  const s = readState();
  s.changes += 1;
  writeState(s);
  // Not in automated tests, where it would cover what they click.
  if (s.changes >= s.remindAt && !navigator.webdriver) reminder.hidden = false;
}
addEventListener("climbedchange", changed);
addEventListener("tripchange", changed);
