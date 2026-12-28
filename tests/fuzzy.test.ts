import { describe, expect, it } from 'vitest';
import {
  damerauLevenshtein,
  findSpellingDuplicates,
  smartMatchList,
  spanishPhoneticPhrase,
} from '../shared/fuzzy';

const SAMPLE_CATEGORIES = [
  { id: 'c1', name: 'Domicilios y Salidas a Comer' },
  { id: 'c2', name: 'Servicios y Vivienda' },
  { id: 'c3', name: 'Educación y Carrera' },
  { id: 'c4', name: 'Compras, Ocio y Suscripciones' },
  { id: 'c5', name: 'Imprevistos y Otros' },
  { id: 'c6', name: 'Alimentación Base' },
];

const SAMPLE_SUBCATEGORIES = [
  { id: 's1', name: 'Domicilios' },
  { id: 's2', name: 'Energía Enel' },
  { id: 's3', name: 'Restaurantes Fin de Semana' },
  { id: 's4', name: 'Cafés, Helados y Antojos' },
  { id: 's5', name: 'Jardín / Colegio Emmanuel' },
  { id: 's6', name: 'Mercado Principal' },
];

describe('Spanish fuzzy search and phonetic spelling duplicate guard', () => {
  it('folds common Spanish phonetic mistakes consistently', () => {
    expect(spanishPhoneticPhrase('Domisilios')).toBe(spanishPhoneticPhrase('Domicilios'));
    expect(spanishPhoneticPhrase('Servisios y Bivienda')).toBe(spanishPhoneticPhrase('Servicios y Vivienda'));
    expect(spanishPhoneticPhrase('Enerjia Enel')).toBe(spanishPhoneticPhrase('Energía Enel'));
    expect(spanishPhoneticPhrase('Inprebistos')).toBe(spanishPhoneticPhrase('Imprevistos'));
    expect(spanishPhoneticPhrase('Aorro')).toBe(spanishPhoneticPhrase('Ahorro'));
    expect(spanishPhoneticPhrase('Elados')).toBe(spanishPhoneticPhrase('Helados'));
    expect(spanishPhoneticPhrase('Colejio')).toBe(spanishPhoneticPhrase('Colegio'));
    expect(spanishPhoneticPhrase('Rapi')).toBe(spanishPhoneticPhrase('Rappi'));
  });

  it('computes Damerau-Levenshtein distance with adjacent transpositions', () => {
    expect(damerauLevenshtein('meracdo', 'mercado')).toBe(1);
    expect(damerauLevenshtein('restuarante', 'restaurante')).toBe(1);
  });

  it('finds categories and subcategories even with spelling errors and typos', () => {
    expect(smartMatchList('domisilio', SAMPLE_CATEGORIES, (c) => c.name)[0]?.item.id).toBe('c1');
    expect(smartMatchList('servisios', SAMPLE_CATEGORIES, (c) => c.name)[0]?.item.id).toBe('c2');
    expect(smartMatchList('educasion', SAMPLE_CATEGORIES, (c) => c.name)[0]?.item.id).toBe('c3');
    expect(smartMatchList('suscripsiones', SAMPLE_CATEGORIES, (c) => c.name)[0]?.item.id).toBe('c4');
    expect(smartMatchList('inprebistos', SAMPLE_CATEGORIES, (c) => c.name)[0]?.item.id).toBe('c5');

    expect(smartMatchList('enerjia', SAMPLE_SUBCATEGORIES, (s) => s.name)[0]?.item.id).toBe('s2');
    expect(smartMatchList('restuarantes', SAMPLE_SUBCATEGORIES, (s) => s.name)[0]?.item.id).toBe('s3');
    expect(smartMatchList('elados', SAMPLE_SUBCATEGORIES, (s) => s.name)[0]?.item.id).toBe('s4');
    expect(smartMatchList('colejio', SAMPLE_SUBCATEGORIES, (s) => s.name)[0]?.item.id).toBe('s5');
    expect(smartMatchList('meracdo', SAMPLE_SUBCATEGORIES, (s) => s.name)[0]?.item.id).toBe('s6');
  });

  it('blocks strict duplicates caused by accents, phonetic mistakes, plurals, or typos', () => {
    const dup1 = findSpellingDuplicates('Domisilios', SAMPLE_SUBCATEGORIES, (s) => s.name);
    expect(dup1.strict?.item.id).toBe('s1');
    expect(dup1.strict?.reason).toBe('phonetic');

    const dup2 = findSpellingDuplicates('domicilio', SAMPLE_SUBCATEGORIES, (s) => s.name);
    expect(dup2.strict?.item.id).toBe('s1');

    const dup3 = findSpellingDuplicates('Enerjia Enel', SAMPLE_SUBCATEGORIES, (s) => s.name);
    expect(dup3.strict?.item.id).toBe('s2');

    const dup4 = findSpellingDuplicates('Domicilo', SAMPLE_SUBCATEGORIES, (s) => s.name);
    expect(dup4.strict?.item.id).toBe('s1');
    expect(dup4.strict?.reason).toBe('typo');

    const dup5 = findSpellingDuplicates('Meracdo Principal', SAMPLE_SUBCATEGORIES, (s) => s.name);
    expect(dup5.strict?.item.id).toBe('s6');
  });

  it('warns on close overlap without falsely blocking genuinely new categories', () => {
    // "Domisilios" overlaps strongly with "Domicilios y Salidas a Comer" -> warns as similar
    const overlap = findSpellingDuplicates('Domisilios', SAMPLE_CATEGORIES, (c) => c.name);
    expect(overlap.similar.some((m) => m.item.id === 'c1')).toBe(true);

    // Genuinely new category "Mascotas" has no duplicate or false warning
    const fresh = findSpellingDuplicates('Mascotas', SAMPLE_CATEGORIES, (c) => c.name);
    expect(fresh.strict).toBeNull();
    expect(fresh.similar).toHaveLength(0);

    // Short distinct words ("Casa" vs "Cama") must not trigger strict duplicate block
    const shortDistinct = findSpellingDuplicates('Cama', [{ id: 'x', name: 'Casa' }], (x) => x.name);
    expect(shortDistinct.strict).toBeNull();
  });
});
