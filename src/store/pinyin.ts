const TONE_CHAR_MAP: Record<string, { base: string; tone: number }> = {
  'ā': { base: 'a', tone: 1 },
  'á': { base: 'a', tone: 2 },
  'ǎ': { base: 'a', tone: 3 },
  'à': { base: 'a', tone: 4 },
  'ē': { base: 'e', tone: 1 },
  'é': { base: 'e', tone: 2 },
  'ě': { base: 'e', tone: 3 },
  'è': { base: 'e', tone: 4 },
  'ī': { base: 'i', tone: 1 },
  'í': { base: 'i', tone: 2 },
  'ǐ': { base: 'i', tone: 3 },
  'ì': { base: 'i', tone: 4 },
  'ō': { base: 'o', tone: 1 },
  'ó': { base: 'o', tone: 2 },
  'ǒ': { base: 'o', tone: 3 },
  'ò': { base: 'o', tone: 4 },
  'ū': { base: 'u', tone: 1 },
  'ú': { base: 'u', tone: 2 },
  'ǔ': { base: 'u', tone: 3 },
  'ù': { base: 'u', tone: 4 },
  'ǖ': { base: 'v', tone: 1 },
  'ǘ': { base: 'v', tone: 2 },
  'ǚ': { base: 'v', tone: 3 },
  'ǜ': { base: 'v', tone: 4 },
  'ü': { base: 'v', tone: 0 },
};

const TONE_MARKS_STRIP: Record<string, string> = {
  'ā': 'a', 'á': 'a', 'ǎ': 'a', 'à': 'a',
  'ē': 'e', 'é': 'e', 'ě': 'e', 'è': 'e',
  'ī': 'i', 'í': 'i', 'ǐ': 'i', 'ì': 'i',
  'ō': 'o', 'ó': 'o', 'ǒ': 'o', 'ò': 'o',
  'ū': 'u', 'ú': 'u', 'ǔ': 'u', 'ù': 'u',
  'ǖ': 'v', 'ǘ': 'v', 'ǚ': 'v', 'ǜ': 'v',
  'ü': 'v',
};

const PINYIN_INITIALS = [
  'zh', 'ch', 'sh',
  'b', 'p', 'm', 'f', 'd', 't', 'n', 'l',
  'g', 'k', 'h', 'j', 'q', 'x',
  'r', 'z', 'c', 's', 'y', 'w',
];

const VOWEL_RE = /[aeiouv]/;

/**
 * Converts a pinyin string containing diacritic tone marks OR numeric tones
 * into a canonical tone-numbered compact string (whitespace/punctuation stripped).
 * Example:
 *  - "nǐ hǎo"  -> "ni3hao3"
 *  - "ni3 hao3" -> "ni3hao3"
 *  - "nǚ" -> "nv3"
 *  - "nü3" -> "nv3"
 */
export function normalizePinyinAnswer(raw: string): string {
  if (!raw) return '';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/u:/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/[.,!?;:'"’‘\-_/()]/g, ' ');

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const out: string[] = [];

  for (const token of tokens) {
    // Process character by character, splitting at tone digits or when a new tone-bearing syllable completes
    let idx = 0;
    while (idx < token.length) {
      let syllable = '';
      let tone = 0;

      // Consume optional initial consonant(s)
      const rest = token.slice(idx);
      const initMatch = PINYIN_INITIALS.find((ini) => {
        if (!rest.startsWith(ini)) return false;
        const after = rest.slice(ini.length);
        // Ensure what follows is a vowel or end (avoid 'n'/'g' mid-word issues)
        return after.length > 0 && (VOWEL_RE.test(after[0]) || Object.prototype.hasOwnProperty.call(TONE_CHAR_MAP, after[0]));
      });
      if (initMatch) {
        syllable += initMatch;
        idx += initMatch.length;
      }

      // Consume vowels/finals
      while (idx < token.length) {
        const ch = token[idx];
        const mapped = TONE_CHAR_MAP[ch];
        if (mapped) {
          syllable += mapped.base;
          if (mapped.tone > 0) tone = mapped.tone;
          idx++;
        } else if (/[aeiouv]/.test(ch)) {
          syllable += ch;
          idx++;
        } else {
          break;
        }
      }

      // Consume trailing 'n', 'ng', or 'r' if NOT starting a next syllable
      if (idx < token.length) {
        if (token.slice(idx, idx + 2) === 'ng') {
          const afterNg = token[idx + 2];
          if (!afterNg || /[0-5]/.test(afterNg) || !VOWEL_RE.test(afterNg)) {
            syllable += 'ng';
            idx += 2;
          }
        } else if (token[idx] === 'n') {
          const afterN = token[idx + 1];
          if (!afterN || /[0-5]/.test(afterN) || (!VOWEL_RE.test(afterN) && !Object.prototype.hasOwnProperty.call(TONE_CHAR_MAP, afterN))) {
            syllable += 'n';
            idx += 1;
          }
        } else if (token[idx] === 'r' && (!token[idx + 1] || /[0-5]/.test(token[idx + 1]))) {
          syllable += 'r';
          idx += 1;
        }
      }

      // Consume explicit numeric tone digit 1..5
      if (idx < token.length && /[1-5]/.test(token[idx])) {
        const d = parseInt(token[idx], 10);
        tone = d === 5 ? 0 : d;
        idx++;
      }

      if (syllable.length > 0) {
        out.push(tone > 0 ? `${syllable}${tone}` : syllable);
      } else {
        // Fallback: consume unknown char so loop always advances
        out.push(token[idx]);
        idx++;
      }
    }
  }

  return out.join('');
}

export function stripPinyinTones(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/./g, (ch) => TONE_MARKS_STRIP[ch] || ch)
    .replace(/[1-5\s\-_'"]/g, '');
}

/**
 * Compares student pinyin input against accepted canonical variants.
 * Accepts both tone marks (nǐ hǎo) and tone numbers (ni3 hao3 / ni3hao3 / nv3).
 */
export function isPinyinMatch(studentInput: string, acceptedVariants: string[]): boolean {
  const normInput = normalizePinyinAnswer(studentInput);
  if (!normInput) return false;
  return acceptedVariants.some((variant) => {
    const normVar = normalizePinyinAnswer(variant);
    return normVar.length > 0 && normInput === normVar;
  });
}
