/**
 * Smart Spanish fuzzy search & phonetic spelling-duplicate guard.
 * Shared across frontend (live combobox & inline duplicate guard) and backend (D1 API validation).
 */

const SPANISH_STOP_WORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'o', 'u', 'en', 'a', 'por', 'para', 'con']);

/** Lowercase, remove accents/diacritics and punctuation, collapse spaces. */
export function normalizeSpanish(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Phonetic key tailored for common Spanish / Colombian spelling mistakes:
 * - Silent h: ahorro <-> aorro, helado <-> elado, hogar <-> ogar
 * - v / b: servicios <-> serbicios, vivienda <-> bivienda, imprevistos <-> inprebistos
 * - s / c(e,i) / z: domicilios <-> domisilios/domizilios, educacion <-> educasion, suscripciones <-> suscripsiones
 * - ll / y: pollo <-> poyo, calle <-> caye
 * - qu(e,i) / k / c: parqueadero <-> parkeadero, kilo <-> quilo
 * - g(e,i) / j(e,i): colegio <-> colejio, energia <-> enerjia, emergencia <-> emerjencia
 * - nb / np -> mb / mp: conpras <-> compras, inprebistos <-> imprevistos
 * - Collapsed repeated letters: rappi <-> rapi, mercadoo <-> mercado
 * - Singularized plural endings on words >= 5 chars: domicilios <-> domicilio
 */
export function spanishPhoneticToken(token: string): string {
  let w = normalizeSpanish(token).replace(/\s+/g, '');
  if (!w) return '';

  // Remove silent 'h' (except 'ch')
  w = w.replace(/ch/g, 'XCHX');
  w = w.replace(/h/g, '');
  w = w.replace(/XCHX/g, 'ch');

  // nb/np -> mb/mp
  w = w.replace(/n([bpv])/g, 'm$1');

  // v -> b
  w = w.replace(/v/g, 'b');

  // ll -> y
  w = w.replace(/ll/g, 'y');

  // gue/gui -> ge/gi (hard g)
  w = w.replace(/gu([ei])/g, 'g$1');

  // ge/gi -> je/ji (soft g == j)
  w = w.replace(/g([ei])/g, 'j$1');

  // que/qui -> ke/ki
  w = w.replace(/qu([ei])/g, 'k$1');

  // seseo: z -> s, c before e/i -> s
  w = w.replace(/z/g, 's');
  w = w.replace(/c([ei])/g, 's$1');

  // remaining c / q -> k
  w = w.replace(/[cq]/g, 'k');

  // x -> ks or s at start
  w = w.replace(/^x/, 's');

  // collapse repeated letters (rappi -> rapi, carro -> caro, ee -> e)
  w = w.replace(/(.)\1+/g, '$1');

  // basic singularization for Spanish plurals on longer words
  if (w.length >= 5 && w.endsWith('es') && /[bcdfghjklmnpqrstvwxyz]es$/.test(w)) {
    w = w.slice(0, -2);
  } else if (w.length >= 5 && w.endsWith('s')) {
    w = w.slice(0, -1);
  }

  return w;
}

export function spanishPhoneticPhrase(raw: string): string {
  const norm = normalizeSpanish(raw);
  if (!norm) return '';
  return norm
    .split(' ')
    .map(spanishPhoneticToken)
    .filter(Boolean)
    .join(' ');
}

function significantTokens(raw: string): string[] {
  const norm = normalizeSpanish(raw);
  if (!norm) return [];
  const all = norm.split(' ').filter(Boolean);
  const filtered = all.filter((t) => !SPANISH_STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : all;
}

/** Optimal String Alignment (Damerau-Levenshtein) distance: supports adjacent transpositions. */
export function damerauLevenshtein(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost); // transposition
      }
      dp[i][j] = val;
    }
  }
  return dp[la][lb];
}

export function similarityScore(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  const dist = damerauLevenshtein(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

export type FuzzyMatchType = 'exact' | 'prefix' | 'substring' | 'phonetic' | 'fuzzy';

export interface FuzzyMatch<T> {
  item: T;
  score: number;
  matchType: FuzzyMatchType;
}

function tokenMatchScore(qTok: string, qPhon: string, targetTok: string, targetPhon: string): number {
  if (!qTok || !targetTok) return 0;
  if (targetTok === qTok) return 1;
  if (targetTok.startsWith(qTok)) return 0.95;
  if (qTok.length >= 3 && targetTok.includes(qTok)) return 0.9;
  if (qPhon && targetPhon) {
    if (targetPhon === qPhon) return 0.93;
    if (qPhon.length >= 3 && targetPhon.startsWith(qPhon)) return 0.89;
    if (qPhon.length >= 4 && targetPhon.includes(qPhon)) return 0.85;
  }

  // Fuzzy edit distance on phonetic tokens (handles typos + phonetic swaps together!)
  const a = qPhon || qTok;
  const b = targetPhon || targetTok;
  if (a.length < 3 || b.length < 3) return 0;

  // Check prefix fuzzy match too (e.g. "domisilo" vs "domicilio" or "restuar" vs "restaurante")
  const bSlice = b.length > a.length + 2 ? b.slice(0, a.length + 1) : b;
  const dist = damerauLevenshtein(a, bSlice);
  const maxAllowed = a.length <= 4 ? 1 : a.length <= 8 ? 2 : 3;
  if (dist <= maxAllowed) {
    const sim = 1 - dist / Math.max(a.length, bSlice.length);
    if (sim >= 0.68) return Math.min(0.87, sim);
  }
  return 0;
}

/**
 * Smart Spanish search across any item list.
 * Supports accents, phonetic spelling mistakes (s/c/z, b/v, h, ll/y, j/g), plurals, and keyboard typos.
 */
export function smartMatchList<T>(
  query: string,
  items: T[],
  getText: (item: T) => string
): FuzzyMatch<T>[] {
  const qNorm = normalizeSpanish(query);
  if (!qNorm) {
    return items.map((item) => ({ item, score: 1, matchType: 'exact' }));
  }

  const qPhon = spanishPhoneticPhrase(qNorm);
  const qTokens = significantTokens(qNorm);
  const qTokenPairs = qTokens.map((t) => ({ raw: t, phon: spanishPhoneticToken(t) }));

  const results: FuzzyMatch<T>[] = [];

  for (const item of items) {
    const tNorm = normalizeSpanish(getText(item));
    if (!tNorm) continue;

    if (tNorm === qNorm) {
      results.push({ item, score: 1.0, matchType: 'exact' });
      continue;
    }
    if (tNorm.startsWith(qNorm)) {
      results.push({ item, score: 0.96, matchType: 'prefix' });
      continue;
    }
    if (tNorm.includes(qNorm)) {
      results.push({ item, score: 0.92, matchType: 'substring' });
      continue;
    }

    const tPhon = spanishPhoneticPhrase(tNorm);
    if (qPhon && tPhon) {
      if (tPhon === qPhon) {
        results.push({ item, score: 0.94, matchType: 'phonetic' });
        continue;
      }
      if (tPhon.includes(qPhon)) {
        results.push({ item, score: 0.89, matchType: 'phonetic' });
        continue;
      }
    }

    // Token-by-token smart matching (every query token should match some target token)
    const tTokens = significantTokens(tNorm);
    const tTokenPairs = tTokens.map((t) => ({ raw: t, phon: spanishPhoneticToken(t) }));

    let totalScore = 0;
    let matchedCount = 0;
    for (const qt of qTokenPairs) {
      let best = 0;
      for (const tt of tTokenPairs) {
        const s = tokenMatchScore(qt.raw, qt.phon, tt.raw, tt.phon);
        if (s > best) best = s;
      }
      if (best >= 0.68) {
        matchedCount++;
        totalScore += best;
      }
    }

    if (qTokenPairs.length > 0 && matchedCount === qTokenPairs.length) {
      const avg = totalScore / qTokenPairs.length;
      results.push({
        item,
        score: Number(avg.toFixed(3)),
        matchType: avg >= 0.88 ? 'phonetic' : 'fuzzy',
      });
      continue;
    }

    // Whole-phrase fuzzy fallback (e.g. missing space "enerjiaenel" vs "energia enel")
    const qCompact = qPhon.replace(/\s+/g, '');
    const tCompact = tPhon.replace(/\s+/g, '');
    if (qCompact.length >= 4 && tCompact.length >= 4) {
      const sim = similarityScore(qCompact, tCompact);
      if (sim >= 0.72) {
        results.push({ item, score: Number((sim * 0.9).toFixed(3)), matchType: 'fuzzy' });
      }
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

export interface DuplicateMatch<T> {
  item: T;
  name: string;
  reason: 'exact' | 'phonetic' | 'typo' | 'similar';
  score: number;
}

export interface DuplicateCheckResult<T> {
  /** True duplicate (exact, accent, phonetic, plural, or obvious typo) -> should block creation. */
  strict: DuplicateMatch<T> | null;
  /** Very similar existing items -> warn clearly and offer 1-click reuse. */
  similar: DuplicateMatch<T>[];
}

/**
 * Checks whether a candidate category/subcategory name duplicates an existing one due to
 * accents, phonetic Spanish spelling mistakes, plurals, or typos.
 */
export function findSpellingDuplicates<T>(
  candidate: string,
  existingItems: T[],
  getText: (item: T) => string
): DuplicateCheckResult<T> {
  const cNorm = normalizeSpanish(candidate);
  if (cNorm.length < 2) return { strict: null, similar: [] };

  const cPhon = spanishPhoneticPhrase(cNorm);
  const cCompact = cPhon.replace(/\s+/g, '');
  const cTokens = significantTokens(cNorm).map(spanishPhoneticToken).filter(Boolean);

  let bestStrict: DuplicateMatch<T> | null = null;
  const similar: DuplicateMatch<T>[] = [];

  for (const item of existingItems) {
    const rawName = getText(item);
    const eNorm = normalizeSpanish(rawName);
    if (!eNorm) continue;

    // 1. Exact normalized match (case/accents/spacing)
    if (cNorm === eNorm) {
      return {
        strict: { item, name: rawName, reason: 'exact', score: 1 },
        similar: [],
      };
    }

    const ePhon = spanishPhoneticPhrase(eNorm);
    const eCompact = ePhon.replace(/\s+/g, '');

    // 2. Exact Spanish phonetic match (handles s/c/z, b/v, h, ll/y, j/g, plurals, double letters)
    if (cPhon && ePhon && (cPhon === ePhon || cCompact === eCompact)) {
      const match: DuplicateMatch<T> = { item, name: rawName, reason: 'phonetic', score: 0.98 };
      if (!bestStrict || match.score > bestStrict.score) bestStrict = match;
      continue;
    }

    // 3. Obvious typo on full phonetic phrase (Damerau-Levenshtein)
    const dist = damerauLevenshtein(cCompact, eCompact);
    const maxLen = Math.max(cCompact.length, eCompact.length);
    const sim = maxLen > 0 ? 1 - dist / maxLen : 0;

    // Require length >= 5 for strict typo block so short distinct words like "casa" vs "cama" aren't blocked
    if (maxLen >= 5 && ((dist === 1 && sim >= 0.8) || (dist === 2 && maxLen >= 8 && sim >= 0.78))) {
      const match: DuplicateMatch<T> = { item, name: rawName, reason: 'typo', score: Number(sim.toFixed(3)) };
      if (!bestStrict || match.score > bestStrict.score) bestStrict = match;
      continue;
    }

    // 4. Close similarity warning (e.g. candidate matches primary word of an existing category like "Domisilios" vs "Domicilios y Salidas a Comer")
    const eTokens = significantTokens(eNorm).map(spanishPhoneticToken).filter(Boolean);
    let tokenHit = false;
    if (cTokens.length > 0 && eTokens.length > 0) {
      // Every significant token of the candidate matches (phonetically or <=1 edit) a significant token of existing
      const allMatched = cTokens.every((ct) =>
        ct.length >= 4 &&
        eTokens.some((et) => {
          if (ct === et) return true;
          const d = damerauLevenshtein(ct, et);
          return Math.max(ct.length, et.length) >= 5 && d <= 1;
        })
      );
      if (allMatched) tokenHit = true;
    }

    if (sim >= 0.72 || tokenHit) {
      similar.push({
        item,
        name: rawName,
        reason: 'similar',
        score: Number(Math.max(sim, tokenHit ? 0.82 : 0).toFixed(3)),
      });
    }
  }

  similar.sort((a, b) => b.score - a.score);
  return { strict: bestStrict, similar: similar.slice(0, 3) };
}
