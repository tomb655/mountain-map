// ISO 3166 alpha-2 codes by continent (UN geoscheme, with Russia, Cyprus and Turkey placed as most
// hill-goers would look for them). Used to group the world view's country list; a country config can
// override it with an `area` field.
const TABLE: Record<string, string> = {
  Europe:
    "AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK",
  Asia:
    "AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE",
  Africa:
    "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RW SC SD SL SN SO SS ST SZ TD TG TN TZ UG ZA ZM ZW",
  "North America":
    "AG BB BS BZ CA CR CU DM DO GD GL GT HN HT JM KN LC MX NI PA PR SV TT US VC",
  "South America": "AR BO BR CL CO EC FK GF GY PE PY SR UY VE",
  Oceania: "AU FJ FM KI MH NC NR NZ PG PW SB TO TV VU WS",
  Antarctica: "AQ",
};

const BY_ISO = new Map<string, string>();
for (const [area, codes] of Object.entries(TABLE)) for (const c of codes.split(" ")) BY_ISO.set(c, area);

export const AREA_ORDER = Object.keys(TABLE);

export function areaOf(iso: string, override?: string): string {
  return override || BY_ISO.get(iso) || "Other";
}
