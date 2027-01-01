// The interface in German, French or Italian. Peak names, route descriptions and other data stay in
// English. Translations are machine-drafted; corrections are welcome through "Report a problem".
//
// Rather than threading t() through every template, a MutationObserver swaps any text node or label
// attribute whose whole text is a known English string (or matches a pattern below), as the page draws
// it. English visitors pay nothing: the observer only runs when another language is chosen.

export type Lang = "en" | "de" | "fr" | "it";
export const LANGS: { code: Lang; name: string }[] = [
  { code: "en", name: "English" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "it", name: "Italiano" },
];
const KEY = "mountain-map-lang-v1";

const INDEX: Record<Lang, number> = { en: 0, de: 1, fr: 2, it: 3 };

let lang: Lang = "en";
export const currentLang = () => lang;

function pick(): Lang {
  const saved = localStorage.getItem(KEY) as Lang | null;
  if (saved && saved in INDEX) return saved;
  // Arrived from a translated country page (/de/c/CH/): use its language.
  const fromPage = location.pathname.match(/\/(de|fr|it)\/c\/[A-Za-z]{2,3}\//)?.[1] as Lang | undefined;
  if (fromPage) return fromPage;
  const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
  return (nav in INDEX ? nav : "en") as Lang;
}

let dict = new Map<string, string>();
let PATTERNS: typeof import("./i18n-words").PATTERNS = [];
let words: Promise<typeof import("./i18n-words")> | null = null;
function tr(text: string): string | undefined {
  const hit = dict.get(text);
  if (hit !== undefined) return hit;
  if (!/\d|Loading/.test(text)) return undefined;
  for (const [re, out] of PATTERNS) if (re.test(text)) return text.replace(re, out[lang as Exclude<Lang, "en">]);
  return undefined;
}

/** Translate a string in code (for text the observer can't see, such as the share picture). */
export const t = (english: string) => (lang === "en" ? english : tr(english) ?? english);

const ATTRS = ["aria-label", "placeholder", "title"];
const SKIP = ".leaflet-map-pane, [lang='en'], script, style";

// What each translated node said in English, so the language can be changed back without a reload.
const textWas = new WeakMap<Text, { en: string; out: string }>();
const attrWas = new WeakMap<Element, Map<string, { en: string; out: string }>>();
const touched = new Set<WeakRef<Node>>();

function textNode(n: Text) {
  const raw = n.data;
  const was = textWas.get(n);
  if (was && raw === was.out) return; // our own translation
  const s = raw.trim();
  if (s.length < 2 || s.length > 400) return;
  const out = tr(s);
  if (out !== undefined && out !== s) {
    const next = raw.replace(s, out);
    textWas.set(n, { en: raw, out: next });
    touched.add(new WeakRef(n));
    n.data = next;
  }
}
function element(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const was = attrWas.get(el)?.get(a);
    if (was && v === was.out) continue;
    const out = tr(v.trim());
    if (out !== undefined && out !== v) {
      if (!attrWas.has(el)) attrWas.set(el, new Map());
      attrWas.get(el)!.set(a, { en: v, out });
      touched.add(new WeakRef(el));
      el.setAttribute(a, out);
    }
  }
}
function restoreEnglish() {
  for (const ref of touched) {
    const n = ref.deref();
    if (!n) continue;
    if (n instanceof Text) {
      const was = textWas.get(n);
      if (was && n.data === was.out) n.data = was.en;
      textWas.delete(n);
    } else if (n instanceof Element) {
      for (const [a, was] of attrWas.get(n) ?? []) if (n.getAttribute(a) === was.out) n.setAttribute(a, was.en);
      attrWas.delete(n);
    }
  }
  touched.clear();
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    const p = root.parentElement;
    if (p && !p.closest(SKIP)) textNode(root as Text);
    return;
  }
  if (!(root instanceof Element) || root.closest(SKIP)) return;
  element(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n instanceof Element && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = it.nextNode(); n; n = it.nextNode()) n.nodeType === Node.TEXT_NODE ? textNode(n as Text) : element(n as Element);
}

let observer: MutationObserver | null = null;

/** Point "About" links at the About page in this language (about.html, about.de.html, …). */
function aboutLinks(l: Lang, root: ParentNode = document) {
  for (const a of root.querySelectorAll<HTMLAnchorElement>("a[href*='about']")) {
    const href = a.getAttribute("href")!;
    const m = href.match(/^(.*?)about(?:\.(?:de|fr|it))?\.html$/);
    if (m) a.setAttribute("href", `${m[1]}${l === "en" ? "about.html" : `about.${l}.html`}`);
  }
}

/** Show the interface in a language, now and on later visits. */
export function setLang(l: Lang, save = true) {
  if (save) localStorage.setItem(KEY, l);
  restoreEnglish();
  lang = l;
  document.documentElement.lang = l;
  const note = document.getElementById("lang-note");
  if (note) note.hidden = l === "en";
  aboutLinks(l);
  if (l === "en") return;
  // The tables are a separate file, so English visitors never download them.
  words ??= import("./i18n-words");
  void words.then((w) => {
    if (lang !== l) return;
    dict = new Map(w.WORDS.map((x) => [x[0], x[INDEX[l]]]));
    PATTERNS = w.PATTERNS;
    walk(document.body);
    watch();
  });
}

function watch() {
  observer ??= new MutationObserver((records) => {
    if (lang === "en") return;
    for (const r of records) {
      if (r.type === "childList")
        r.addedNodes.forEach((n) => {
          walk(n);
          if (n instanceof Element) aboutLinks(lang, n);
        });
      else if (r.type === "characterData") walk(r.target);
      else if (r.type === "attributes") element(r.target as Element);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** Call once, before the app draws. */
export function initI18n() {
  const sel = document.getElementById("lang") as HTMLSelectElement | null;
  const l = pick();
  if (sel) {
    sel.innerHTML = LANGS.map((x) => `<option value="${x.code}" lang="${x.code}"${x.code === l ? " selected" : ""}>${x.name}</option>`).join("");
    // Applied in place, so arrowing through the choices (which fires change on some systems) is harmless.
    sel.addEventListener("change", () => setLang(sel.value as Lang));
  }
  setLang(l, false);
}
