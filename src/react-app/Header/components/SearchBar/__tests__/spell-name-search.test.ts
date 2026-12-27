import fs from 'node:fs';
import path from 'node:path';

import {
  filterSpellsByNameQuery,
  parseSpellNameSearchTerms,
  SPELL_NAME_SEARCH_SEPARATORS,
  spellNameMatchesQuery,
} from '../spell-name-search';

const SPELLS_DIR = path.join(process.cwd(), 'data', 'spells');

const loadSpellTitlesFromData = (): string[] =>
  fs
    .readdirSync(SPELLS_DIR)
    .filter((fileName) => fileName.endsWith('.json'))
    .map((fileName) => {
      const spell = JSON.parse(fs.readFileSync(path.join(SPELLS_DIR, fileName), 'utf8')) as {
        title: string;
      };
      return spell.title;
    });

const SPELL_TITLES = loadSpellTitlesFromData();
const SPELLS = SPELL_TITLES.map((title) => ({ title }));

const matchingTitles = (query: string) =>
  filterSpellsByNameQuery(SPELLS, query).map(({ title }) => title);

describe('spell name search separators', () => {
  it('documents a non-empty separator set', () => {
    expect(SPELL_NAME_SEARCH_SEPARATORS.length).toBeGreaterThan(0);
  });

  it('does not use any character that appears in a spell name in data/', () => {
    const charactersInSpellNames = new Set(
      SPELL_TITLES.flatMap((title) => [...title].filter((char) => !/[A-Za-z0-9 ]/.test(char))),
    );

    for (const separator of SPELL_NAME_SEARCH_SEPARATORS) {
      expect(charactersInSpellNames.has(separator)).toBe(false);
    }
  });

  it('asserts none of the chosen separator characters appear in any spell name in data/', () => {
    for (const title of SPELL_TITLES) {
      for (const separator of SPELL_NAME_SEARCH_SEPARATORS) {
        expect(title.includes(separator)).toBe(false);
      }
    }
  });
});

describe('parseSpellNameSearchTerms', () => {
  it('returns no terms for empty or whitespace-only input', () => {
    expect(parseSpellNameSearchTerms('')).toEqual([]);
    expect(parseSpellNameSearchTerms('   ')).toEqual([]);
    expect(parseSpellNameSearchTerms('\t\n')).toEqual([]);
  });

  it('returns no terms when the query is only separators', () => {
    expect(parseSpellNameSearchTerms(',')).toEqual([]);
    expect(parseSpellNameSearchTerms(' , ; | + & ')).toEqual([]);
  });

  it.each([
    ...SPELL_NAME_SEARCH_SEPARATORS,
  ])('splits on %s and drops empty terms from leading, trailing, and repeated separators', (separator) => {
    expect(
      parseSpellNameSearchTerms(`${separator} acid ${separator}${separator} ward${separator} `),
    ).toEqual(['acid', 'ward']);
  });

  it('keeps spaces and in-name punctuation inside a single term', () => {
    expect(parseSpellNameSearchTerms('Power Word: Kill')).toEqual(['Power Word: Kill']);
    expect(parseSpellNameSearchTerms("Melf's Acid Arrow")).toEqual(["Melf's Acid Arrow"]);
    expect(parseSpellNameSearchTerms('Green-Flame Blade')).toEqual(['Green-Flame Blade']);
    expect(parseSpellNameSearchTerms('Enlarge/Reduce')).toEqual(['Enlarge/Reduce']);
    expect(parseSpellNameSearchTerms('On/Off (UA)')).toEqual(['On/Off (UA)']);
  });
});

describe('filterSpellsByNameQuery', () => {
  it('returns no spells for empty, whitespace-only, or only-separator queries', () => {
    expect(matchingTitles('')).toEqual([]);
    expect(matchingTitles('   ')).toEqual([]);
    expect(matchingTitles(',')).toEqual([]);
    expect(matchingTitles(' ,;|+& ')).toEqual([]);
  });

  it.each([
    ...SPELL_NAME_SEARCH_SEPARATORS,
  ])('treats %s as a multi-term OR separator', (separator) => {
    const titles = matchingTitles(`acid${separator}ward`);
    expect(titles).toEqual(
      expect.arrayContaining([
        'Acid Splash',
        'Acid Stream (UA)',
        "Melf's Acid Arrow",
        'Blade Ward',
        'Death Ward',
        'Glyph of Warding',
        'Guards and Wards',
        'Primordial Ward',
        'Warding Bond',
        'Warding Wind',
      ]),
    );
    expect(titles).toHaveLength(10);
  });

  it('returns every acid or ward match for "acid, ward" against data/', () => {
    const titles = matchingTitles('acid, ward').slice().sort();

    expect(titles).toEqual(
      [
        'Acid Splash',
        'Acid Stream (UA)',
        'Blade Ward',
        'Death Ward',
        'Glyph of Warding',
        'Guards and Wards',
        "Melf's Acid Arrow",
        'Primordial Ward',
        'Warding Bond',
        'Warding Wind',
      ].sort(),
    );
    expect(titles).toHaveLength(10);
  });

  it('handles trailing, leading, and repeated separators around acid and ward', () => {
    expect(matchingTitles('acid, ').slice().sort()).toEqual(
      ['Acid Splash', 'Acid Stream (UA)', "Melf's Acid Arrow"].sort(),
    );
    expect(matchingTitles(', acid ,, ward')).toEqual(matchingTitles('acid, ward'));
  });

  it('still matches spell names that contain colon, apostrophe, hyphen, slash, or parentheses', () => {
    expect(matchingTitles('Power Word:').slice().sort()).toEqual([
      'Power Word: Heal',
      'Power Word: Kill',
      'Power Word: Pain',
      'Power Word: Stun',
    ]);
    expect(matchingTitles("Melf's").slice().sort()).toEqual([
      "Melf's Acid Arrow",
      "Melf's Minute Meteors",
    ]);
    expect(matchingTitles('Green-Flame')).toEqual(['Green-Flame Blade']);
    expect(matchingTitles('Enlarge/Reduce')).toEqual(['Enlarge/Reduce']);
    expect(matchingTitles('On/Off')).toEqual(['On/Off (UA)']);
    expect(matchingTitles('Acid Stream (UA)')).toEqual(['Acid Stream (UA)']);
  });

  it('preserves case-insensitive substring matching for a single term', () => {
    expect(matchingTitles('ACID')).toEqual(matchingTitles('acid'));
    expect(spellNameMatchesQuery('Glyph of Warding', 'ward')).toBe(true);
    expect(spellNameMatchesQuery('Fireball', 'acid')).toBe(false);
  });
});
