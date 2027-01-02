// Writes a real page for every peak and country into dist/, after `vite build`, so shared links show a
// proper preview in chat apps and search engines can find each mountain. Chat apps and crawlers don't
// run the map's code and never see the part of a URL after "#", so each page is a copy of the app's
// index.html with that peak's title, description, preview tags and a short plain-text summary. In a
// browser the app starts as usual and opens the peak (see routeFromPath in src/router.ts).
//
//   node deploy/pages.mjs [dist] [site-url]
//   site-url defaults to https://tomb655.github.io/mountain-map/ (must end in "/").
import fs from "node:fs";
import path from "node:path";

const DIST = process.argv[2] ?? "dist";
const SITE = process.argv[3] ?? process.env.SITE_URL ?? "https://tomb655.github.io/mountain-map/";
const BASE = new URL(SITE).pathname; // "/mountain-map/"

const DIFFICULTY = {
  easy: "Easy: a good path all the way",
  moderate: "Moderate: steep or rough mountain paths",
  challenging: "Challenging: rough or pathless ground, hands in places",
  serious: "Serious: scrambling, exposure or via ferrata",
  technical: "Technical: glacier travel or roped climbing",
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n = (x) => Math.round(x).toLocaleString("en-GB");
const firstSentence = (s) => (String(s ?? "").match(/^.*?[.!?](?=\s|$)/)?.[0] ?? String(s ?? "")).trim();
function clip(s, max) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}
const heightText = (m) => `${n(m.heightM)} m / ${n(m.heightFt)} ft`;
/** "4-5" -> "4-5 hours", as the map's panel shows it; text that already has a unit is kept. */
const hoursText = (v) => (/day|hour|week|min/i.test(String(v)) ? String(v) : String(v).replace(/^(\d[\d.,–-]*)/, "$1 hours"));

const template = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
if (template.includes('class="static-page"')) throw new Error(`${DIST}/index.html has already been processed: run vite build first.`);
const countries = JSON.parse(fs.readFileSync(new URL("../data/countries.json", import.meta.url), "utf8"));
const withData = countries.filter((c) => fs.existsSync(path.join(DIST, "data", `${c.iso}.json`)));

// Links in the built page that are relative to the site root ("manifest.webmanifest") would break one
// or two folders down, so they're made absolute.
const absolute = (html) => html.replace(/\b(href|src)="(?![a-z][a-z0-9+.-]*:|\/|#)([^"]*)"/gi, `$1="${BASE}$2"`);

const STATIC_CSS =
  // Shown only without scripts: the map's own colours and type (the app's stylesheet is on the page).
  "<style>.js .static-page{display:none}.static-page{position:relative;z-index:3000;max-width:40rem;margin:72px auto 24px;" +
  "padding:16px 20px;background:var(--panel,#fff);color:var(--ink,#1c2733);border:1px solid var(--line,#e2e7eb);border-radius:14px;line-height:1.55}" +
  ".static-page a{color:var(--link,#1d4ed8)}" +
  ".static-page ul{columns:2}</style>";

/** A preview-sized picture of a peak's Commons photo (Commons serves 960 px; see thumbUrl in src/util.ts). */
function previewImage(photo) {
  const src = photo?.url;
  if (!src || !/^https:\/\//.test(src)) return null;
  const m = src.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/);
  if (!m || /\.(svg|tiff?)$/i.test(m[4])) return photo.thumb || src;
  return `${m[1]}/thumb/${m[2]}/${m[3]}/${m[4]}/960px-${m[4]}`;
}

/** A copy of the app's page with its own head and a plain summary for readers that don't run scripts. */
// Structured data for search engines (schema.org JSON-LD); "<" escaped so it can't end the script.
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
const crumbs = (items) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
});

function page({ title, description, canonical, body, type = "website", image = null, imageAlt = "", lang = "en", alternates = [], jsonld = null }) {
  const head = [
    ...alternates.map(([l, href]) => `<link rel="alternate" hreflang="${l}" href="${esc(href)}" />`),
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:site_name" content="Mountain Map" />`,
    `<meta property="og:type" content="${type}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    ...(image
      ? [`<meta property="og:image" content="${esc(image)}" />`, `<meta property="og:image:alt" content="${esc(imageAlt)}" />`]
      : [
          `<meta property="og:image" content="${SITE}og-image.png" />`,
          `<meta property="og:image:width" content="1200" />`,
          `<meta property="og:image:height" content="630" />`,
          `<meta property="og:image:alt" content="Mountain Map: peaks coloured by difficulty on a topographic map" />`,
        ]),
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...(jsonld ? [ld({ "@context": "https://schema.org", "@graph": jsonld })] : []),
    `<script>document.documentElement.classList.add("js")</script>`,
    STATIC_CSS,
  ].join("\n    ");
  return absolute(template)
    .replace(/<h1 class="brand">([\s\S]*?)<\/h1>/, '<p class="brand">$1</p>') // the page's own heading is its one h1
    .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
    .replace(/<title>[^<]*<\/title>/, head)
    .replace("</body>", `  <article class="static-page">${body}</article>\n  </body>`);
}

function write(rel, html) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

const urls = [SITE, `${SITE}about.html`, `${SITE}about.de.html`, `${SITE}about.fr.html`, `${SITE}about.it.html`];

// Country pages in four languages (peak pages stay English: three more copies of 12,900 pages would
// roughly quadruple the site). Country names come from the browser-standard Intl list.
const COUNTRY_LANGS = ["en", "de", "fr", "it"];
function countryName(c, l) {
  if (l === "en") return c.name;
  const base = new Intl.DisplayNames([l], { type: "region" }).of(c.iso) ?? c.name;
  const extra = c.name.match(/\s\((.+)\)$/)?.[1];
  const part = { Caucasus: { de: "Kaukasus", fr: "Caucase", it: "Caucaso" } }[extra]?.[l] ?? extra;
  return part ? `${base} (${part})` : base;
}
const COUNTRY_WORDS = {
  en: {
    peaks: "peaks",
    title: (name, count, peaks) => `Mountains of ${name}: ${count} ${peaks} – Mountain Map`,
    h1: (name) => `Mountains of ${name}`,
    description: (count, peaks, name, rule, top) => `${count} ${peaks} in ${name}${rule ? ` over ${rule}` : ""}, from ${top}. Difficulty, normal routes, gear and summit forecasts for each.`,
    open: (name) => `Open ${name} on the map`,
    about: "About and safety",
  },
  de: {
    peaks: "Gipfel",
    title: (name, count, peaks) => `Berge: ${name}, ${count} ${peaks} – Mountain Map`,
    h1: (name) => `Berge: ${name}`,
    description: (count, peaks, name, rule, top) => `${count} ${peaks} (${name})${rule ? ` über ${rule}` : ""}, darunter ${top}. Schwierigkeit, Normalweg, Ausrüstung und Gipfelwetter für jeden.`,
    open: (name) => `${name} auf der Karte öffnen`,
    about: "Über die Seite und Sicherheit",
    auto: "Automatisch übersetzt. Gipfelnamen und Routenbeschreibungen sind auf Englisch.",
  },
  fr: {
    peaks: "sommets",
    title: (name, count, peaks) => `Montagnes : ${name}, ${count} ${peaks} – Mountain Map`,
    h1: (name) => `Montagnes : ${name}`,
    description: (count, peaks, name, rule, top) => `${count} ${peaks} (${name})${rule ? ` au-dessus de ${rule}` : ""}, dont ${top}. Difficulté, voie normale, matériel et météo au sommet pour chacun.`,
    open: (name) => `Ouvrir ${name} sur la carte`,
    about: "À propos et sécurité",
    auto: "Traduction automatique. Les noms des sommets et les descriptions d'itinéraires sont en anglais.",
  },
  it: {
    peaks: "cime",
    title: (name, count, peaks) => `Montagne: ${name}, ${count} ${peaks} – Mountain Map`,
    h1: (name) => `Montagne: ${name}`,
    description: (count, peaks, name, rule, top) => `${count} ${peaks} (${name})${rule ? ` sopra i ${rule}` : ""}, tra cui ${top}. Difficoltà, via normale, attrezzatura e meteo in vetta per ciascuna.`,
    open: (name) => `Apri ${name} sulla mappa`,
    about: "Informazioni e sicurezza",
    auto: "Traduzione automatica. I nomi delle cime e le descrizioni degli itinerari sono in inglese.",
  },
};
let peaks = 0;

for (const c of withData) {
  const all = JSON.parse(fs.readFileSync(path.join(DIST, "data", `${c.iso}.json`), "utf8"));
  const list = [...all].sort((a, b) => b.heightM - a.heightM);
  // "over 3,000 ft" reads well only for a single height; a country with a mixed rule (ruleLabel) leaves it out.
  const rule = c.ruleLabel ? "" : c.minHeightFt ? `${n(c.minHeightFt)} ft` : c.minHeightM ? `${n(c.minHeightM)} m` : "";
  const group = c.groupName ?? "peaks";

  const sameTitle = new Map();
  for (const m of list) sameTitle.set(`${m.name}, ${n(m.heightM)} m`, (sameTitle.get(`${m.name}, ${n(m.heightM)} m`) ?? 0) + 1);
  for (const m of list) {
    const canonical = `${SITE}p/${encodeURIComponent(m.id)}/`;
    const where = [m.region, c.name].filter(Boolean).join(", ");
    const base = `${m.name}, ${n(m.heightM)} m`;
    const title = `${sameTitle.get(base) > 1 && m.region ? `${base}, ${m.region}` : base} – ${c.name} – Mountain Map`;
    const grade = m.difficulty ? `${DIFFICULTY[m.difficulty]}.` : "";
    const time = m.normalRoute?.typicalHours ? ` Normal route ${hoursText(m.normalRoute.typicalHours)}.` : "";
    const description = clip(
      `${m.name} (${heightText(m)}), ${where}. ${grade}${time} ${firstSentence(m.summary)} Route, gear, hazards and summit forecast.`.replace(/\s+/g, " ").trim(),
      160,
    );
    const body =
      `<h1>${esc(m.name)}</h1><p>${esc(heightText(m))} · ${esc(where)}</p>` +
      (grade ? `<p><strong>${esc(grade)}</strong></p>` : "") +
      (m.summary ? `<p>${esc(m.summary)}</p>` : "") +
      (m.photo?.page
        ? `<p><a href="${esc(m.photo.page)}">Photo${m.photo.author ? `: ${esc(m.photo.author.replace(/\.\s*$/, ""))}` : ""}${m.photo.license ? `, ${esc(m.photo.license)}` : ""}</a>, via Wikimedia Commons</p>`
        : "") +
      (m.normalRoute?.description ? `<h2>Normal route</h2><p>${esc(m.normalRoute.description)}</p>` : "") +
      `<p><a href="${BASE}#/${c.iso}/${encodeURIComponent(m.id)}">Open ${esc(m.name)} on the map</a> · ` +
      `<a href="${BASE}c/${c.iso}/">All ${esc(group)} in ${esc(c.name)}</a> · <a href="${BASE}about.html">About and safety</a></p>`;
    const image = previewImage(m.photo);
    const jsonld = [
      {
        "@type": "Mountain",
        "@id": `${canonical}#peak`,
        name: m.name,
        description,
        url: canonical,
        geo: { "@type": "GeoCoordinates", latitude: m.lat, longitude: m.lon, elevation: `${Math.round(m.heightM)} m` },
        containedInPlace: { "@type": "Country", name: c.name },
        ...(image ? { image } : {}),
      },
      crumbs([["Mountain Map", SITE], [c.name, `${SITE}c/${c.iso}/`], [m.name, canonical]]),
    ];
    write(`p/${m.id}/index.html`, page({ title, description, canonical, body, type: "article", image, imageAlt: image ? `${m.name}` : "", jsonld }));
    urls.push(canonical);
    peaks++;
  }

  const top = list.slice(0, 3).map((m) => `${m.name} (${n(m.heightM)} m)`).join(", ");
  const urlOf = (l) => `${SITE}${l === "en" ? "" : `${l}/`}c/${c.iso}/`;
  const alternates = [...COUNTRY_LANGS.map((l) => [l, urlOf(l)]), ["x-default", urlOf("en")]];
  for (const l of COUNTRY_LANGS) {
    const w = COUNTRY_WORDS[l];
    const name = countryName(c, l);
    const peaksWord = l === "en" ? group : w.peaks;
    const count = list.length.toLocaleString(l === "en" ? "en-GB" : l);
    const title = w.title(name, count, peaksWord);
    const description = clip(w.description(count, peaksWord, name, rule, top), 160);
    const body =
      `<h1>${esc(w.h1(name))}</h1><p>${esc(description)}</p>` +
      (l === "en" ? "" : `<p><em>${esc(w.auto)}</em></p>`) +
      `<p><a href="${BASE}#/${c.iso}">${esc(w.open(name))}</a> · <a href="${BASE}${l === "en" ? "about.html" : `about.${l}.html`}">${esc(w.about)}</a></p>` +
      `<ul>${list.map((m) => `<li><a href="${BASE}p/${encodeURIComponent(m.id)}/">${esc(m.name)}</a> ${n(m.heightM)} m</li>`).join("")}</ul>`;
    const jsonld = [
      { "@type": "CollectionPage", name: title, description, url: urlOf(l), inLanguage: l, about: { "@type": "Country", name } },
      crumbs([["Mountain Map", SITE], [name, urlOf(l)]]),
    ];
    write(`${l === "en" ? "" : `${l}/`}c/${c.iso}/index.html`, page({ title, description, canonical: urlOf(l), body, lang: l, alternates, jsonld }));
    urls.push(urlOf(l));
  }
}

// The world page gets the same treatment in place, with links to every country for crawlers.
const total = withData.reduce((s, c) => s + (c.peakCount ?? 0), 0);
write(
  "index.html",
  page({
    title: "Mountain Map: routes, difficulty and summit forecasts for the world's high peaks",
    description: `A free map of ${n(total || peaks)} mountains in ${withData.length} countries: how hard each is, the normal route, the gear it needs, the best months and the forecast at the summit.`,
    canonical: SITE,
    body:
      `<h1>Mountain Map</h1><p>Routes, difficulty, gear and summit forecasts for ${n(peaks)} peaks in ${withData.length} countries.</p>` +
      `<ul>${withData.map((c) => `<li><a href="${BASE}c/${c.iso}/">${esc(c.name)}</a></li>`).join("")}</ul>` +
      `<p><a href="${BASE}about.html">About, data sources and safety</a></p>`,
    jsonld: [{ "@type": "WebSite", name: "Mountain Map", url: SITE, description: "Routes, difficulty, gear and summit forecasts for the world's high peaks." }],
  }),
);

// The About pages are plain files: give them their canonical address too.
for (const f of ["about.html", "about.de.html", "about.fr.html", "about.it.html"]) {
  const file = path.join(DIST, f);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, "utf8");
  if (!html.includes('rel="canonical"')) fs.writeFileSync(file, html.replace("<title>", `<link rel="canonical" href="${SITE}${f}" />\n    <title>`));
}

// Point search engines at the sitemap.
fs.writeFileSync(path.join(DIST, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);

fs.writeFileSync(
  path.join(DIST, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `<url><loc>${esc(u)}</loc></url>`).join("\n") +
    `\n</urlset>\n`,
);
console.log(`Wrote ${peaks.toLocaleString("en-GB")} peak pages, ${withData.length} country pages and sitemap.xml (${urls.length} URLs), with country pages in four languages.`);
