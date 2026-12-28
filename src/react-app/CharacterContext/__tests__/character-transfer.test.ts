import {
  buildCharacterExport,
  CHARACTER_EXPORT_FORMAT,
  CHARACTER_EXPORT_VERSION,
  findCharacterImportConflicts,
  formatImportSuccessMessage,
  getCharacterExportFilename,
  getDefaultCharacterStatus,
  getDefaultSpellLists,
  getKnownSpellIds,
  parseCharacterImportText,
  planCharacterImport,
  serializeCharacterExport,
  validateImportFile,
} from '../character-transfer';
import type { Character, StoredCharactersItem } from '../types';

const KNOWN_SPELL_IDS = getKnownSpellIds();

const makeSpell = (
  id: string,
  extras: Partial<Character['spellLists'][number][number]> = {},
): Character['spellLists'][number][number] => ({
  id,
  title: extras.title ?? id,
  url: extras.url ?? `http://dnd5e.wikidot.com/spell:${id}`,
  level: extras.level ?? 0,
  isPrepared: extras.isPrepared ?? false,
  isAlwaysPrepared: extras.isAlwaysPrepared ?? false,
});

const makeCharacter = (overrides: Partial<Character> = {}): Character => {
  const spellLists = getDefaultSpellLists();
  spellLists[0] = [makeSpell('guidance', { title: 'Guidance', isPrepared: true })];
  spellLists[1] = [
    makeSpell('bless', { title: 'Bless', level: 1, isPrepared: true }),
    makeSpell('cure-wounds', {
      title: 'Cure Wounds',
      level: 1,
      isAlwaysPrepared: true,
      isPrepared: true,
    }),
  ];

  const status = getDefaultCharacterStatus();
  status.hp = { name: 'HP', current: 18, maximum: 22 };
  status.spellSlots[0] = { name: '1st-Level', current: 2, maximum: 4 };
  status.characterClassMap = { cleric: { maxSpellLevel: 3, maxSpellsPrepared: 6 } };
  status.abilities = [{ name: 'Channel Divinity', current: 1, maximum: 2 }];

  return {
    id: overrides.id ?? 'char-1',
    name: 'name' in overrides ? overrides.name : 'Mira',
    spellLists: overrides.spellLists ?? spellLists,
    status: overrides.status ?? status,
  };
};

const makeStored = (
  characters: Character[],
  currentCharacterId = characters[0]?.id ?? '',
): StoredCharactersItem => ({
  characters: Object.fromEntries(characters.map((character) => [character.id, character])),
  currentCharacterId,
});

describe('character export', () => {
  const exportedAt = '2026-12-28T01:26:00.000Z';
  const mira = makeCharacter();
  const unnamed = makeCharacter({ id: 'char-2', name: undefined });
  const stored = makeStored([mira, unnamed], mira.id);

  it('builds a versioned payload for the current character', () => {
    const payload = buildCharacterExport({ stored, scope: 'current', exportedAt });

    expect(payload).toEqual({
      format: CHARACTER_EXPORT_FORMAT,
      version: CHARACTER_EXPORT_VERSION,
      exportedAt,
      currentCharacterId: mira.id,
      characters: [mira],
    });
  });

  it('builds a versioned payload for every character', () => {
    const payload = buildCharacterExport({ stored, scope: 'all', exportedAt });

    expect(payload.format).toBe(CHARACTER_EXPORT_FORMAT);
    expect(payload.version).toBe(1);
    expect(payload.exportedAt).toBe(exportedAt);
    expect(payload.currentCharacterId).toBe(mira.id);
    expect(payload.characters.map(({ id }) => id)).toEqual([mira.id, unnamed.id]);
  });

  it('pretty-prints JSON with a trailing newline', () => {
    const payload = buildCharacterExport({ stored, scope: 'current', exportedAt });
    const serialized = serializeCharacterExport(payload);

    expect(serialized.endsWith('\n')).toBe(true);
    expect(serialized).toContain('\n  "format": "dnd-spellbook-characters"');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('uses a slug filename for one character and a dated filename for all characters', () => {
    expect(
      getCharacterExportFilename({
        scope: 'current',
        characterName: 'Mira the Bold',
        exportedAt,
      }),
    ).toBe('dnd-spellbook-character-mira-the-bold.json');

    expect(
      getCharacterExportFilename({
        scope: 'current',
        characterName: undefined,
        exportedAt,
      }),
    ).toBe('dnd-spellbook-character-unnamed-character.json');

    expect(getCharacterExportFilename({ scope: 'all', exportedAt })).toBe(
      'dnd-spellbook-characters-2026-12-28.json',
    );
  });
});

describe('character import parsing', () => {
  const mira = makeCharacter();
  const stored = makeStored([mira]);

  it('round-trips a current-character export', () => {
    const payload = buildCharacterExport({
      stored,
      scope: 'current',
      exportedAt: '2026-12-28T01:26:00.000Z',
    });
    const parsed = parseCharacterImportText(serializeCharacterExport(payload), KNOWN_SPELL_IDS);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.characters).toHaveLength(1);
    expect(parsed.data.characters[0]).toMatchObject({
      id: mira.id,
      name: 'Mira',
    });
    expect(parsed.data.characters[0].spellLists[0][0]).toMatchObject({
      id: 'guidance',
      isPrepared: true,
    });
    expect(parsed.data.characters[0].spellLists[1].map(({ id }) => id)).toEqual([
      'bless',
      'cure-wounds',
    ]);
    expect(parsed.data.characters[0].status.hp).toEqual({ name: 'HP', current: 18, maximum: 22 });
    expect(parsed.data.characters[0].status.characterClassMap.cleric).toEqual({
      maxSpellLevel: 3,
      maxSpellsPrepared: 6,
    });
    expect(parsed.data.warnings).toEqual([]);
  });

  it('round-trips a multi-character export', () => {
    const other = makeCharacter({ id: 'char-2', name: 'Borin' });
    const payload = buildCharacterExport({
      stored: makeStored([mira, other], other.id),
      scope: 'all',
      exportedAt: '2026-12-28T01:26:00.000Z',
    });
    const parsed = parseCharacterImportText(serializeCharacterExport(payload), KNOWN_SPELL_IDS);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.currentCharacterId).toBe(other.id);
    expect(parsed.data.characters.map(({ name }) => name)).toEqual(['Mira', 'Borin']);
  });

  it('accepts a single-character wrapper and a bare character object', () => {
    const wrapped = parseCharacterImportText(
      JSON.stringify({
        format: CHARACTER_EXPORT_FORMAT,
        version: 1,
        exportedAt: '2026-12-28T01:26:00.000Z',
        character: mira,
      }),
      KNOWN_SPELL_IDS,
    );
    const bare = parseCharacterImportText(JSON.stringify(mira), KNOWN_SPELL_IDS);

    expect(wrapped.ok).toBe(true);
    expect(bare.ok).toBe(true);
    if (!wrapped.ok || !bare.ok) return;

    expect(wrapped.data.characters[0].id).toBe(mira.id);
    expect(bare.data.characters[0].name).toBe('Mira');
  });

  it('accepts the stored localStorage characters shape', () => {
    const parsed = parseCharacterImportText(JSON.stringify(stored), KNOWN_SPELL_IDS);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.currentCharacterId).toBe(mira.id);
    expect(parsed.data.characters[0].id).toBe(mira.id);
  });

  it('rejects malformed JSON', () => {
    expect(parseCharacterImportText('{nope', KNOWN_SPELL_IDS)).toEqual({
      ok: false,
      error: 'That file is not valid JSON.',
    });
  });

  it('rejects the wrong file type before parsing', () => {
    expect(validateImportFile({ name: 'notes.txt', type: 'text/plain' })).toBe(
      'Please choose a .json character file exported from this spellbook.',
    );
    expect(validateImportFile({ name: 'character.json', type: 'image/png' })).toBe(
      'That file is not a JSON character export.',
    );
    expect(
      validateImportFile({ name: 'character.json', type: 'application/json' }),
    ).toBeUndefined();
  });

  it('rejects an unknown format, unsupported version, and missing character fields', () => {
    expect(
      parseCharacterImportText(
        JSON.stringify({ format: 'other-app', version: 1, characters: [mira] }),
        KNOWN_SPELL_IDS,
      ),
    ).toEqual({
      ok: false,
      error: 'That file is not a D&D Spellbook character export.',
    });

    expect(
      parseCharacterImportText(
        JSON.stringify({
          format: CHARACTER_EXPORT_FORMAT,
          version: 99,
          characters: [mira],
        }),
        KNOWN_SPELL_IDS,
      ),
    ).toEqual({
      ok: false,
      error: 'This file was exported by a newer version of the spellbook.',
    });

    expect(
      parseCharacterImportText(
        JSON.stringify({
          format: CHARACTER_EXPORT_FORMAT,
          version: 1,
          characters: [{ id: 'broken', name: 'Broken' }],
        }),
        KNOWN_SPELL_IDS,
      ),
    ).toEqual({
      ok: false,
      error: 'Broken is missing valid HP, spell slots, or class details.',
    });
  });

  it('skips unknown spell IDs and keeps the rest of the character', () => {
    const spellLists = getDefaultSpellLists();
    spellLists[0] = [
      makeSpell('guidance', { title: 'Guidance' }),
      makeSpell('not-a-real-spell', { title: 'Mystery' }),
    ];
    const character = makeCharacter({ spellLists });
    const parsed = parseCharacterImportText(
      serializeCharacterExport(
        buildCharacterExport({
          stored: makeStored([character]),
          scope: 'current',
          exportedAt: '2026-12-28T01:26:00.000Z',
        }),
      ),
      KNOWN_SPELL_IDS,
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.characters[0].spellLists[0].map(({ id }) => id)).toEqual(['guidance']);
    expect(parsed.data.warnings).toEqual([
      { characterName: 'Mira', message: 'Skipped unknown spell "not-a-real-spell".' },
    ]);
  });
});

describe('character import merge', () => {
  const mira = makeCharacter();
  const blank = makeCharacter({
    id: 'blank',
    name: undefined,
    spellLists: getDefaultSpellLists(),
    status: getDefaultCharacterStatus(),
  });

  it('replaces a blank starter roster without treating it as a conflict', () => {
    const incoming = makeCharacter({ id: 'imported', name: 'Imported' });
    const plan = planCharacterImport({
      existing: makeStored([blank], blank.id),
      incoming: [incoming],
      incomingCurrentId: incoming.id,
    });

    expect('needsConflictResolution' in plan).toBe(false);
    if ('needsConflictResolution' in plan) return;

    expect(plan.replacedBlankRoster).toBe(true);
    expect(Object.keys(plan.nextState.characters)).toEqual(['imported']);
    expect(plan.nextState.currentCharacterId).toBe('imported');
  });

  it('adds a new character without removing existing ones', () => {
    const incoming = makeCharacter({ id: 'char-2', name: 'Borin' });
    const plan = planCharacterImport({
      existing: makeStored([mira], mira.id),
      incoming: [incoming],
    });

    expect('needsConflictResolution' in plan).toBe(false);
    if ('needsConflictResolution' in plan) return;

    expect(Object.keys(plan.nextState.characters).sort()).toEqual(['char-1', 'char-2']);
    expect(plan.nextState.currentCharacterId).toBe(mira.id);
    expect(plan.nextState.characters['char-1']?.name).toBe('Mira');
  });

  it('requires confirmation when an imported ID already exists', () => {
    const incoming = makeCharacter({ name: 'Mira Updated' });
    const conflicts = findCharacterImportConflicts(makeStored([mira]), [incoming]);
    const plan = planCharacterImport({
      existing: makeStored([mira]),
      incoming: [incoming],
    });

    expect(conflicts).toEqual([
      { id: 'char-1', importedName: 'Mira Updated', existingName: 'Mira' },
    ]);
    expect(plan).toEqual({
      needsConflictResolution: true,
      idConflicts: conflicts,
    });
  });

  it('overwrites only after the overwrite strategy is chosen', () => {
    const incoming = makeCharacter({ name: 'Mira Updated' });
    const plan = planCharacterImport({
      existing: makeStored([mira]),
      incoming: [incoming],
      conflictStrategy: 'overwrite',
    });

    expect('needsConflictResolution' in plan).toBe(false);
    if ('needsConflictResolution' in plan) return;

    expect(plan.overwrittenCount).toBe(1);
    expect(plan.nextState.characters['char-1']?.name).toBe('Mira Updated');
    expect(formatImportSuccessMessage({ plan, warnings: [] })).toContain(
      'Overwrote 1 existing character.',
    );
  });

  it('imports a colliding character as a copy without changing the original', () => {
    const incoming = makeCharacter({ name: 'Mira' });
    const plan = planCharacterImport({
      existing: makeStored([mira]),
      incoming: [incoming],
      conflictStrategy: 'copy',
    });

    expect('needsConflictResolution' in plan).toBe(false);
    if ('needsConflictResolution' in plan) return;

    const ids = Object.keys(plan.nextState.characters);
    const copiedId = ids.find((id) => id !== 'char-1');
    expect(ids).toHaveLength(2);
    expect(plan.nextState.characters['char-1']?.name).toBe('Mira');
    expect(copiedId).toBeDefined();
    expect(plan.nextState.characters[copiedId ?? '']?.name).toBe('Mira (imported copy)');
    expect(plan.copiedCount).toBe(1);
  });

  it('keeps both characters when only the name collides', () => {
    const incoming = makeCharacter({ id: 'char-2', name: 'Mira' });
    const plan = planCharacterImport({
      existing: makeStored([mira]),
      incoming: [incoming],
    });

    expect('needsConflictResolution' in plan).toBe(false);
    if ('needsConflictResolution' in plan) return;

    expect(Object.keys(plan.nextState.characters).sort()).toEqual(['char-1', 'char-2']);
    expect(plan.nameCollisions).toEqual([{ importedName: 'Mira', existingName: 'Mira' }]);
    expect(formatImportSuccessMessage({ plan, warnings: [] })).toContain(
      'A character named Mira was already in this spellbook.',
    );
  });
});
