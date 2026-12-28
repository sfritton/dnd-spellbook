import fs from 'node:fs';
import path from 'node:path';

import {
  convertSpellNameSearchNewlinesToSeparators,
  filterSpellsByNameQuery,
  insertPastedSpellNameSearchText,
  normalizeSpellNameSearchFieldValue,
  parseSpellNameSearchTerms,
  resolveSpellNameSearchTerms,
  SPELL_NAME_SEARCH_PARAGRAPH_SEPARATOR,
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

const ACID_OR_WARD_TITLES = [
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
];

const PASTED_CHARACTER_SHEET = `Cantrips Known: Guidance, Sacred Flame, Spare the Dying, Thaumaturgy, Toll the Dead


Prepared Spells
1st Level (2 slots): Bless, Cure Wounds, Guiding Bolt, Shield of Faith`;

const PASTED_CHARACTER_SHEET_SPELLS = [
  'Guidance',
  'Sacred Flame',
  'Spare the Dying',
  'Thaumaturgy',
  'Toll the Dead',
  'Bless',
  'Cure Wounds',
  'Guiding Bolt',
  'Shield of Faith',
];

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

  it('verifies ¶ is absent from every spell title in data/', () => {
    expect(SPELL_NAME_SEARCH_PARAGRAPH_SEPARATOR).toBe('¶');
    expect(SPELL_TITLES.some((title) => title.includes('¶'))).toBe(false);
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
    expect(parseSpellNameSearchTerms('¶\n\r')).toEqual([]);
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

  it('treats ¶, \\n, and \\r as primary separators', () => {
    expect(parseSpellNameSearchTerms('Guidance¶Toll the Dead')).toEqual([
      'Guidance',
      'Toll the Dead',
    ]);
    expect(parseSpellNameSearchTerms('Guidance\nToll the Dead')).toEqual([
      'Guidance',
      'Toll the Dead',
    ]);
    expect(parseSpellNameSearchTerms('Guidance\r\nToll the Dead')).toEqual([
      'Guidance',
      'Toll the Dead',
    ]);
    expect(parseSpellNameSearchTerms('Guidance\rToll the Dead')).toEqual([
      'Guidance',
      'Toll the Dead',
    ]);
  });
});

describe('paste newline conversion', () => {
  it.each([
    ['\r\n', 'Guidance\r\nToll the Dead', 'Guidance¶Toll the Dead'],
    ['\r', 'Guidance\rToll the Dead', 'Guidance¶Toll the Dead'],
    ['\n', 'Guidance\nToll the Dead', 'Guidance¶Toll the Dead'],
  ])('converts %s newlines to ¶', (_label, pasted, expected) => {
    expect(convertSpellNameSearchNewlinesToSeparators(pasted)).toBe(expected);
  });

  it('inserts converted paste text at the current selection range', () => {
    expect(
      insertPastedSpellNameSearchText({
        currentValue: 'acid ward',
        pastedText: 'Toll the Dead\nBless',
        selectionStart: 5,
        selectionEnd: 5,
      }),
    ).toEqual({
      value: 'acid Toll the Dead¶Blessward',
      caret: 5 + 'Toll the Dead¶Bless'.length,
    });

    expect(
      insertPastedSpellNameSearchText({
        currentValue: 'acid, ward',
        pastedText: 'Guidance\r\nBless',
        selectionStart: 0,
        selectionEnd: 4,
      }),
    ).toEqual({
      value: 'Guidance¶Bless, ward',
      caret: 'Guidance¶Bless'.length,
    });
  });
});

describe('onChange newline normalization', () => {
  const simulateMobileImeInsertion = (insertedText: string, caret = insertedText.length) =>
    normalizeSpellNameSearchFieldValue(insertedText, caret);

  it.each([
    ['\r\n', 'Guidance\r\nToll the Dead', 'Guidance¶Toll the Dead'],
    ['\r', 'Guidance\rToll the Dead', 'Guidance¶Toll the Dead'],
    ['\n', 'Guidance\nToll the Dead', 'Guidance¶Toll the Dead'],
  ])('converts %s from onChange when onPaste never fires', (_label, fieldValue, expected) => {
    const normalized = simulateMobileImeInsertion(fieldValue);

    expect(normalized.value).toBe(expected);
    expect(normalized.value).not.toMatch(/[\r\n]/);
    expect(normalized.caret).toBe(expected.length);
    expect(matchingTitles(normalized.value).slice().sort()).toEqual(
      ['Guidance', 'Toll the Dead'].sort(),
    );
  });

  it('adjusts the caret when \\r\\n collapses from 2 characters to 1', () => {
    expect(normalizeSpellNameSearchFieldValue('a\r\nb', 0)).toEqual({ value: 'a¶b', caret: 0 });
    expect(normalizeSpellNameSearchFieldValue('a\r\nb', 1)).toEqual({ value: 'a¶b', caret: 1 });
    expect(normalizeSpellNameSearchFieldValue('a\r\nb', 2)).toEqual({ value: 'a¶b', caret: 2 });
    expect(normalizeSpellNameSearchFieldValue('a\r\nb', 3)).toEqual({ value: 'a¶b', caret: 2 });
    expect(normalizeSpellNameSearchFieldValue('a\r\nb', 4)).toEqual({ value: 'a¶b', caret: 3 });
    expect(normalizeSpellNameSearchFieldValue('Guidance\r\nToll the Dead\r\nBless', 10)).toEqual({
      value: 'Guidance¶Toll the Dead¶Bless',
      caret: 9,
    });
  });

  it('leaves the caret unchanged when \\n or \\r is already one character', () => {
    expect(normalizeSpellNameSearchFieldValue('Guidance\nToll the Dead', 9)).toEqual({
      value: 'Guidance¶Toll the Dead',
      caret: 9,
    });
    expect(normalizeSpellNameSearchFieldValue('Guidance\rToll the Dead', 9)).toEqual({
      value: 'Guidance¶Toll the Dead',
      caret: 9,
    });
  });

  it("matches all 9 spells from Micah's multi-line snippet inserted through onChange", () => {
    const normalized = simulateMobileImeInsertion(PASTED_CHARACTER_SHEET);

    expect(normalized.value).toContain('¶');
    expect(normalized.value).not.toMatch(/[\r\n]/);
    expect(normalized.value).toContain('Toll the Dead');
    expect(normalized.caret).toBe(normalized.value.length);

    const titles = matchingTitles(normalized.value);
    expect(titles).toEqual(expect.arrayContaining(PASTED_CHARACTER_SHEET_SPELLS));
    expect(PASTED_CHARACTER_SHEET_SPELLS.every((title) => titles.includes(title))).toBe(true);
    expect(titles).toContain('Toll the Dead');
    expect(PASTED_CHARACTER_SHEET_SPELLS).toHaveLength(9);
  });
});

describe('colon fallback', () => {
  it('keeps ":" as a literal character when the term matches spell titles', () => {
    expect(matchingTitles(':').slice().sort()).toEqual(
      ['Power Word: Heal', 'Power Word: Kill', 'Power Word: Pain', 'Power Word: Stun'].sort(),
    );
    expect(matchingTitles(':')).toHaveLength(4);

    expect(matchingTitles(' : pain')).toEqual(['Power Word: Pain']);
    expect(matchingTitles('Power Word: Kill')).toEqual(['Power Word: Kill']);
  });

  it('falls back to splitting on ":" when a colon term matches no spells', () => {
    expect(matchingTitles('acid : ward').slice().sort()).toEqual(
      ACID_OR_WARD_TITLES.slice().sort(),
    );
    expect(matchingTitles('acid : ward')).toHaveLength(10);
  });

  it('resolves colon fallback per primary-separated term', () => {
    expect(resolveSpellNameSearchTerms('Power Word: Kill, acid : ward', SPELLS)).toEqual([
      'Power Word: Kill',
      'acid',
      'ward',
    ]);

    const titles = matchingTitles('Power Word: Kill, acid : ward');
    expect(titles).toEqual(expect.arrayContaining(['Power Word: Kill', ...ACID_OR_WARD_TITLES]));
    expect(titles).toHaveLength(11);
    expect(titles).not.toContain('Power Word: Heal');
    expect(titles).not.toContain('Power Word: Pain');
    expect(titles).not.toContain('Power Word: Stun');
  });
});

describe('filterSpellsByNameQuery', () => {
  it('returns no spells for empty, whitespace-only, or only-separator queries', () => {
    expect(matchingTitles('')).toEqual([]);
    expect(matchingTitles('   ')).toEqual([]);
    expect(matchingTitles(',')).toEqual([]);
    expect(matchingTitles(' ,;|+& ')).toEqual([]);
    expect(matchingTitles('¶\n')).toEqual([]);
  });

  it.each([
    ...SPELL_NAME_SEARCH_SEPARATORS,
  ])('treats %s as a multi-term OR separator', (separator) => {
    const titles = matchingTitles(`acid${separator}ward`);
    expect(titles).toEqual(expect.arrayContaining(ACID_OR_WARD_TITLES));
    expect(titles).toHaveLength(10);
  });

  it('returns every acid or ward match for "acid, ward" against data/', () => {
    const titles = matchingTitles('acid, ward').slice().sort();

    expect(titles).toEqual(ACID_OR_WARD_TITLES.slice().sort());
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

  it('matches ¶-separated and newline-separated spell names', () => {
    expect(matchingTitles('Guidance¶Toll the Dead').slice().sort()).toEqual(
      ['Guidance', 'Toll the Dead'].sort(),
    );
    expect(matchingTitles('Guidance\nToll the Dead').slice().sort()).toEqual(
      ['Guidance', 'Toll the Dead'].sort(),
    );
    expect(matchingTitles('Guidance\r\nToll the Dead').slice().sort()).toEqual(
      ['Guidance', 'Toll the Dead'].sort(),
    );
  });

  it('matches all 9 spells from a pasted multi-line character sheet', () => {
    const converted = convertSpellNameSearchNewlinesToSeparators(PASTED_CHARACTER_SHEET);
    expect(converted).toContain('¶');
    expect(converted).not.toMatch(/[\r\n]/);

    const titles = matchingTitles(converted);
    expect(titles).toEqual(expect.arrayContaining(PASTED_CHARACTER_SHEET_SPELLS));
    expect(PASTED_CHARACTER_SHEET_SPELLS.every((title) => titles.includes(title))).toBe(true);

    const rawNewlineTitles = matchingTitles(PASTED_CHARACTER_SHEET);
    expect(rawNewlineTitles).toEqual(expect.arrayContaining(PASTED_CHARACTER_SHEET_SPELLS));
  });
});
