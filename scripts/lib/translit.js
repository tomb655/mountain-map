// Latin transliteration for peak names written in Cyrillic (Bulgarian Streamlined System, plus
// Macedonian and Serbian letters) or Greek
// (ELOT 743, simplified; υ after a consonant stays y), so names on an English-language map are readable and searchable.

const BG = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya",
  // Russian letters, for border summits named in Russian.
  ы: "y", э: "e", ё: "yo",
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

// Ukrainian (national system of 2010; word-initial є ї й ю я are ye yi y yu ya).
const UK = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i",
  й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh",
  ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu", я: "ia",
};
const UK_INITIAL = { є: "ye", ї: "yi", й: "y", ю: "yu", я: "ya" };

// Armenian (BGN/PCGN, simplified): ե is ye and ո is vo at the start of a word; ու is u.
const HY = {
  ա: "a", բ: "b", գ: "g", դ: "d", ե: "e", զ: "z", է: "e", ը: "y", թ: "t", ժ: "zh", ի: "i", լ: "l", խ: "kh",
  ծ: "ts", կ: "k", հ: "h", ձ: "dz", ղ: "gh", ճ: "ch", մ: "m", յ: "y", ն: "n", շ: "sh", ո: "o", չ: "ch", պ: "p",
  ջ: "j", ռ: "r", ս: "s", վ: "v", տ: "t", ր: "r", ց: "ts", փ: "p", ք: "k", և: "ev", օ: "o", ֆ: "f",
};

// Georgian (national system of 2002, without the apostrophes that mark ejectives, as maps usually write it).
const KA = {
  ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t", ი: "i", კ: "k", ლ: "l", მ: "m", ნ: "n",
  ო: "o", პ: "p", ჟ: "zh", რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k", ღ: "gh", ყ: "q", შ: "sh", ჩ: "ch",
  ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh", ჯ: "j", ჰ: "h",
};

function capitalise(out, src) {
  return src === src.toLowerCase() ? out : out.charAt(0).toUpperCase() + out.slice(1);
}

export function transliterate(name, lang) {
  if (!name) return name;
  if (lang && /[\u0400-\u04FF]/.test(name)) {
    // "-ия" at the end of a word is "-ia" in the Streamlined System (София -> Sofia).
    name = name.replace(/[\u0400-\u04FF]+/g, (word) => {
      if (lang === "uk") {
        let out = "";
        [...word.toLowerCase()].forEach((ch, i) => (out += (i === 0 && UK_INITIAL[ch]) || (UK[ch] ?? BG[ch] ?? ch)));
        return capitalise(out, word);
      }
      const south = lang === "sr" || lang === "mk";
      const lower = south ? word.toLowerCase() : word.toLowerCase().replace(/ия$/, "\u0001");
      let out = "";
      for (const ch of lower) out += ch === "\u0001" ? "ia" : (south ? SR[ch] : BG[ch]) ?? BG[ch] ?? ch;
      return capitalise(out, word);
    });
  }
  if (lang && /[\u0370-\u03FF\u1F00-\u1FFF]/.test(name)) {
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
  if (lang && /[\u0531-\u0587]/.test(name)) {
    name = name.replace(/[\u0531-\u0587]+/g, (word) => {
      const lw = word.toLowerCase().split("ու").join("\u0001");
      let out = "";
      [...lw].forEach((ch, i) => {
        if (ch === "\u0001") out += "u";
        else if (i === 0 && ch === "ե") out += "ye";
        else if (i === 0 && ch === "ո") out += "vo";
        else out += HY[ch] ?? ch;
      });
      return capitalise(out, word);
    });
  }
  if (lang && /[\u10A0-\u10FF]/.test(name)) {
    // Georgian script has no capitals: capitalise each transliterated word.
    name = name.replace(/[\u10A0-\u10FF]+/g, (word) => {
      let out = "";
      for (const ch of word) out += KA[ch] ?? ch;
      return out.charAt(0).toUpperCase() + out.slice(1);
    });
  }
  return name;
}
