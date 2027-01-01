// Latin transliteration for peak names written in Cyrillic (Bulgarian Streamlined System, plus
// Macedonian and Serbian letters) or Greek
// (ELOT 743, simplified; υ after a consonant stays y), so names on an English-language map are readable and searchable.

const BG = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya",
  // Macedonian and Serbian letters, for border summits named in those languages.
  ј: "j", ќ: "kj", ѓ: "gj", љ: "lj", њ: "nj", ѕ: "dz", џ: "dzh", ћ: "c", ђ: "dj",
};

const EL_PAIRS = [
  ["ου", "ou"], ["ού", "ou"], ["αι", "ai"], ["αί", "ai"], ["ει", "ei"], ["εί", "ei"], ["οι", "oi"], ["οί", "oi"],
  ["γκ", "g"], ["γγ", "ng"], ["τσ", "ts"], ["τζ", "tz"],
];
const EL = {
  α: "a", ά: "a", β: "v", γ: "g", δ: "d", ε: "e", έ: "e", ζ: "z", η: "i", ή: "i", θ: "th", ι: "i", ί: "i",
  ϊ: "i", ΐ: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", ό: "o", π: "p", ρ: "r", σ: "s", ς: "s",
  τ: "t", υ: "y", ύ: "y", ϋ: "y", ΰ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o", ώ: "o",
};

// Serbian and Macedonian Latin (Gaj's alphabet; Macedonian ќ ѓ as ḱ ǵ simplified to kj gj).
const SR = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "đ", е: "e", ж: "ž", з: "z", и: "i", ј: "j", к: "k", л: "l",
  љ: "lj", м: "m", н: "n", њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "ć", у: "u", ф: "f", х: "h",
  ц: "c", ч: "č", џ: "dž", ш: "š", ќ: "kj", ѓ: "gj", ѕ: "dz",
};

function capitalise(out, src) {
  return src === src.toLowerCase() ? out : out.charAt(0).toUpperCase() + out.slice(1);
}

export function transliterate(name, lang) {
  if (!name) return name;
  if (lang && /[\u0400-\u04FF]/.test(name)) {
    // "-ия" at the end of a word is "-ia" in the Streamlined System (София -> Sofia).
    name = name.replace(/[\u0400-\u04FF]+/g, (word) => {
      const south = lang === "sr" || lang === "mk";
      const lower = south ? word.toLowerCase() : word.toLowerCase().replace(/ия$/, "\u0001");
      let out = "";
      for (const ch of lower) out += ch === "\u0001" ? "ia" : (south ? SR[ch] : BG[ch]) ?? BG[ch] ?? ch;
      return capitalise(out, word);
    });
  }
  if (lang === "el" && /[\u0370-\u03FF\u1F00-\u1FFF]/.test(name)) {
    name = name.replace(/[\u0370-\u03FF\u1F00-\u1FFF]+/g, (word) => {
      let lower = word.normalize("NFC").toLowerCase();
      // μπ and ντ are b and d at the start of a word, mb and nd inside it (Όλυμπος -> Olympos).
      // αυ, ευ, ηυ are av, ev, iv, but af, ef, if before a voiceless consonant or at the end (Παρασκευή -> Paraskevi).
      lower = lower.replace(/([αάεέηή])[υύ](?=[θκξπστφχψ]|$)/g, (_, v) => EL[v] + "f").replace(/([αάεέηή])[υύ]/g, (_, v) => EL[v] + "v");
      lower = lower.replace(/^μπ/, "b").replace(/^ντ/, "d").split("μπ").join("mb").split("ντ").join("nd");
      for (const [g, l] of EL_PAIRS) lower = lower.split(g).join(l);
      let out = "";
      for (const ch of lower) out += EL[ch] ?? ch;
      return capitalise(out, word);
    });
  }
  return name;
}
