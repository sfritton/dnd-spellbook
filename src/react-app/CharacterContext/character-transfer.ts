import { CLASS_NAME_MAP } from '../../constants/classes';
import { spellDetails } from '../../constants/spell-details';
import type { ClassId } from '../../types';
import type { Ability, CharacterClassMap, CharacterStatus } from '../AbilityContext/types';
import type { SpellSummaryData } from '../SpellListContext/types';
import { formatSpellLevel } from '../util';
import type { Character, StoredCharactersItem } from './types';

export const CHARACTER_EXPORT_FORMAT = 'dnd-spellbook-characters';
export const CHARACTER_EXPORT_VERSION = 1;
export const SPELL_LIST_LEVEL_COUNT = 10;
export const SPELL_SLOT_COUNT = 9;

const CLASS_IDS = new Set(Object.keys(CLASS_NAME_MAP));

export type CharacterExportScope = 'current' | 'all';

export interface CharacterExportFile {
  format: typeof CHARACTER_EXPORT_FORMAT;
  version: typeof CHARACTER_EXPORT_VERSION;
  exportedAt: string;
  currentCharacterId: string;
  characters: Character[];
}

export interface CharacterImportWarning {
  characterName: string;
  message: string;
}

export interface ParsedCharacterImport {
  characters: Character[];
  currentCharacterId: string | undefined;
  warnings: CharacterImportWarning[];
}

export type ParseCharacterImportResult =
  | { ok: true; data: ParsedCharacterImport }
  | { ok: false; error: string };

export type CharacterConflictStrategy = 'overwrite' | 'copy';

export interface CharacterImportConflict {
  id: string;
  importedName: string;
  existingName: string;
}

export interface CharacterNameCollision {
  importedName: string;
  existingName: string;
}

export interface CharacterImportPlan {
  nextState: StoredCharactersItem;
  importedCount: number;
  overwrittenCount: number;
  copiedCount: number;
  replacedBlankRoster: boolean;
  idConflicts: CharacterImportConflict[];
  nameCollisions: CharacterNameCollision[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export const getDefaultSpellLists = (): SpellSummaryData[][] =>
  Array.from({ length: SPELL_LIST_LEVEL_COUNT }, () => []);

export const getDefaultCharacterStatus = (): CharacterStatus => ({
  hp: { name: 'HP', current: 0, maximum: 0 },
  tempHp: { name: 'temp HP', current: 0, maximum: 0 },
  spellSlots: Array.from({ length: SPELL_SLOT_COUNT }, (_, index) => ({
    name: formatSpellLevel(index + 1),
    current: 0,
    maximum: 0,
  })),
  abilities: [],
  characterClassMap: {},
});

export const getKnownSpellIds = (): Set<string> => new Set(Object.keys(spellDetails));

export const slugifyCharacterName = (name: string | undefined): string => {
  const slug = (name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'unnamed-character';
};

export const getCharacterDisplayName = (name: string | undefined): string =>
  name?.trim() ? name.trim() : 'Unnamed Character';

export const formatExportDate = (exportedAt: string): string => exportedAt.slice(0, 10);

export const getCharacterExportFilename = ({
  scope,
  characterName,
  exportedAt,
}: {
  scope: CharacterExportScope;
  characterName?: string;
  exportedAt: string;
}): string => {
  if (scope === 'current') {
    return `dnd-spellbook-character-${slugifyCharacterName(characterName)}.json`;
  }

  return `dnd-spellbook-characters-${formatExportDate(exportedAt)}.json`;
};

export const serializeCharacterExport = (payload: CharacterExportFile): string =>
  `${JSON.stringify(payload, null, 2)}\n`;

const cloneCharacter = (character: Character): Character =>
  JSON.parse(JSON.stringify(character)) as Character;

export const buildCharacterExport = ({
  stored,
  scope,
  exportedAt = new Date().toISOString(),
}: {
  stored: StoredCharactersItem;
  scope: CharacterExportScope;
  exportedAt?: string;
}): CharacterExportFile => {
  const currentCharacter = stored.characters[stored.currentCharacterId];
  const characters =
    scope === 'current'
      ? currentCharacter
        ? [cloneCharacter(currentCharacter)]
        : []
      : Object.values(stored.characters)
          .filter((character): character is Character => Boolean(character))
          .map(cloneCharacter);

  return {
    format: CHARACTER_EXPORT_FORMAT,
    version: CHARACTER_EXPORT_VERSION,
    exportedAt,
    currentCharacterId:
      scope === 'current'
        ? (currentCharacter?.id ?? stored.currentCharacterId)
        : stored.currentCharacterId,
    characters,
  };
};

export const isBlankCharacter = (character: Character | undefined): boolean => {
  if (!character) return true;
  if (character.name?.trim()) return false;
  if (character.spellLists.some((spells) => spells.length > 0)) return false;
  if (character.status.abilities.length > 0) return false;
  if (Object.keys(character.status.characterClassMap).length > 0) return false;
  if (character.status.hp.current !== 0 || character.status.hp.maximum !== 0) return false;
  if (character.status.tempHp.current !== 0) return false;
  if (character.status.spellSlots.some((slot) => slot.current !== 0 || slot.maximum !== 0)) {
    return false;
  }

  return true;
};

export const isBlankRoster = (stored: StoredCharactersItem): boolean => {
  const characters = Object.values(stored.characters).filter((character): character is Character =>
    Boolean(character),
  );

  return characters.length === 1 && isBlankCharacter(characters[0]);
};

export const validateImportFile = ({
  name,
  type,
}: {
  name: string;
  type: string;
}): string | undefined => {
  const lowerName = name.toLowerCase();
  const hasJsonExtension = lowerName.endsWith('.json');
  const hasJsonMime = type === '' || type === 'application/json' || type === 'text/json';

  if (!hasJsonExtension) {
    return 'Please choose a .json character file exported from this spellbook.';
  }

  if (!hasJsonMime) {
    return 'That file is not a JSON character export.';
  }

  return undefined;
};

const parseAbilityMaximum = (value: unknown): '' | number | undefined => {
  if (value === '') return '';
  if (isFiniteNumber(value)) return value;
  return undefined;
};

const parseAbility = (value: unknown, fallbackName: string): Ability | undefined => {
  if (!isRecord(value)) return undefined;

  const maximum = parseAbilityMaximum(value.maximum);
  if (maximum === undefined) return undefined;
  if (!isFiniteNumber(value.current)) return undefined;

  return {
    name: typeof value.name === 'string' && value.name.trim() ? value.name : fallbackName,
    current: value.current,
    maximum,
  };
};

const parseCharacterClassMap = (value: unknown): CharacterClassMap | undefined => {
  if (value === undefined) return {};
  if (!isRecord(value)) return undefined;

  const characterClassMap: CharacterClassMap = {};

  for (const [classId, classMaximums] of Object.entries(value)) {
    if (!CLASS_IDS.has(classId) || classMaximums == null) continue;
    if (!isRecord(classMaximums)) return undefined;

    const maxSpellLevel = parseAbilityMaximum(classMaximums.maxSpellLevel);
    const maxSpellsPrepared = parseAbilityMaximum(classMaximums.maxSpellsPrepared);
    if (maxSpellLevel === undefined || maxSpellsPrepared === undefined) return undefined;

    characterClassMap[classId as ClassId] = { maxSpellLevel, maxSpellsPrepared };
  }

  return characterClassMap;
};

const parseCharacterStatus = (value: unknown): CharacterStatus | undefined => {
  if (!isRecord(value)) return undefined;

  const hp = parseAbility(value.hp, 'HP');
  const tempHp = parseAbility(value.tempHp, 'temp HP');
  if (!hp || !tempHp) return undefined;
  if (!Array.isArray(value.spellSlots) || !Array.isArray(value.abilities)) return undefined;

  const defaults = getDefaultCharacterStatus();
  const spellSlots = defaults.spellSlots.map((fallback, index) => {
    const parsed = parseAbility(value.spellSlots[index], fallback.name);
    return parsed ?? fallback;
  });

  const abilities: Ability[] = [];
  for (const [index, ability] of value.abilities.entries()) {
    const parsed = parseAbility(ability, `Ability ${index + 1}`);
    if (!parsed) return undefined;
    abilities.push(parsed);
  }

  const characterClassMap = parseCharacterClassMap(value.characterClassMap);
  if (!characterClassMap) return undefined;

  return { hp, tempHp, spellSlots, abilities, characterClassMap };
};

const parseSpellEntry = (
  value: unknown,
  knownSpellIds: Set<string>,
): { spell?: SpellSummaryData; unknownId?: string; invalid?: boolean } => {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim()) {
    return { invalid: true };
  }

  if (!knownSpellIds.has(value.id)) {
    return { unknownId: value.id };
  }

  const details = spellDetails[value.id];
  const level = isFiniteNumber(value.level) ? value.level : details.level;
  if (level < 0 || level >= SPELL_LIST_LEVEL_COUNT) return { invalid: true };

  return {
    spell: {
      id: value.id,
      title: typeof value.title === 'string' && value.title.trim() ? value.title : details.title,
      url:
        typeof value.url === 'string' && value.url.trim()
          ? value.url
          : `http://dnd5e.wikidot.com/spell:${value.id}`,
      level,
      isPrepared: Boolean(value.isPrepared),
      isAlwaysPrepared: Boolean(value.isAlwaysPrepared),
    },
  };
};

const parseSpellLists = (
  value: unknown,
  knownSpellIds: Set<string>,
  characterName: string,
  warnings: CharacterImportWarning[],
): SpellSummaryData[][] | undefined => {
  if (!Array.isArray(value)) return undefined;

  const spellLists = getDefaultSpellLists();
  const seenIds = new Set<string>();

  for (const levelList of value) {
    if (!Array.isArray(levelList)) return undefined;

    for (const entry of levelList) {
      const parsed = parseSpellEntry(entry, knownSpellIds);

      if (parsed.unknownId) {
        warnings.push({
          characterName,
          message: `Skipped unknown spell "${parsed.unknownId}".`,
        });
        continue;
      }

      if (parsed.invalid || !parsed.spell) {
        warnings.push({
          characterName,
          message: 'Skipped a spell entry that was missing required fields.',
        });
        continue;
      }

      if (seenIds.has(parsed.spell.id)) continue;

      seenIds.add(parsed.spell.id);
      spellLists[parsed.spell.level].push(parsed.spell);
    }
  }

  return spellLists;
};

const parseCharacter = (
  value: unknown,
  knownSpellIds: Set<string>,
  warnings: CharacterImportWarning[],
): Character | string => {
  if (!isRecord(value)) return 'A character entry was not an object.';

  const name = typeof value.name === 'string' ? value.name : undefined;
  const characterName = getCharacterDisplayName(name);
  const status = parseCharacterStatus(value.status);
  if (!status) return `${characterName} is missing valid HP, spell slots, or class details.`;

  const spellLists = parseSpellLists(value.spellLists, knownSpellIds, characterName, warnings);
  if (!spellLists) return `${characterName} is missing a valid spell list.`;

  const id = typeof value.id === 'string' && value.id.trim() ? value.id : crypto.randomUUID();

  return {
    id,
    name,
    spellLists,
    status,
  };
};

const charactersFromUnknown = (value: unknown): unknown[] | undefined => {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return undefined;

  return Object.values(value);
};

export const parseCharacterImportText = (
  text: string,
  knownSpellIds: Set<string> = getKnownSpellIds(),
): ParseCharacterImportResult => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }

  if (!isRecord(parsed) && !Array.isArray(parsed)) {
    return { ok: false, error: 'That file does not contain character data.' };
  }

  const warnings: CharacterImportWarning[] = [];
  let rawCharacters: unknown[] | undefined;
  let currentCharacterId: string | undefined;

  if (Array.isArray(parsed)) {
    rawCharacters = parsed;
  } else if (parsed.format !== undefined || parsed.version !== undefined) {
    if (parsed.format !== CHARACTER_EXPORT_FORMAT) {
      return {
        ok: false,
        error: 'That file is not a D&D Spellbook character export.',
      };
    }

    if (parsed.version !== CHARACTER_EXPORT_VERSION) {
      return {
        ok: false,
        error:
          typeof parsed.version === 'number' && parsed.version > CHARACTER_EXPORT_VERSION
            ? 'This file was exported by a newer version of the spellbook.'
            : 'This character file uses an unsupported format version.',
      };
    }

    rawCharacters = Array.isArray(parsed.characters)
      ? parsed.characters
      : parsed.character
        ? [parsed.character]
        : undefined;
    currentCharacterId =
      typeof parsed.currentCharacterId === 'string' ? parsed.currentCharacterId : undefined;
  } else if (parsed.characters !== undefined) {
    rawCharacters = charactersFromUnknown(parsed.characters);
    currentCharacterId =
      typeof parsed.currentCharacterId === 'string' ? parsed.currentCharacterId : undefined;
  } else if (parsed.character !== undefined) {
    rawCharacters = [parsed.character];
  } else if (parsed.spellLists !== undefined || parsed.status !== undefined) {
    rawCharacters = [parsed];
  }

  if (!rawCharacters || rawCharacters.length === 0) {
    return { ok: false, error: 'That file does not contain any characters to import.' };
  }

  const characters: Character[] = [];
  const seenIds = new Set<string>();

  for (const rawCharacter of rawCharacters) {
    const parsedCharacter = parseCharacter(rawCharacter, knownSpellIds, warnings);
    if (typeof parsedCharacter === 'string') {
      return { ok: false, error: parsedCharacter };
    }

    if (seenIds.has(parsedCharacter.id)) {
      parsedCharacter.id = crypto.randomUUID();
    }

    seenIds.add(parsedCharacter.id);
    characters.push(parsedCharacter);
  }

  return {
    ok: true,
    data: {
      characters,
      currentCharacterId,
      warnings,
    },
  };
};

const findNameCollisions = (
  existing: StoredCharactersItem,
  incoming: Character[],
): CharacterNameCollision[] => {
  const existingNames = new Map<string, string>();

  for (const character of Object.values(existing.characters)) {
    if (!character?.name?.trim()) continue;
    existingNames.set(character.name.trim().toLowerCase(), getCharacterDisplayName(character.name));
  }

  const collisions: CharacterNameCollision[] = [];

  for (const character of incoming) {
    const importedName = character.name?.trim();
    if (!importedName) continue;

    const existingName = existingNames.get(importedName.toLowerCase());
    if (!existingName) continue;

    collisions.push({
      importedName: getCharacterDisplayName(character.name),
      existingName,
    });
  }

  return collisions;
};

export const findCharacterImportConflicts = (
  existing: StoredCharactersItem,
  incoming: Character[],
): CharacterImportConflict[] =>
  incoming.flatMap((character) => {
    const existingCharacter = existing.characters[character.id];
    if (!existingCharacter) return [];

    return [
      {
        id: character.id,
        importedName: getCharacterDisplayName(character.name),
        existingName: getCharacterDisplayName(existingCharacter.name),
      },
    ];
  });

const copyCharacter = (character: Character): Character => ({
  ...cloneCharacter(character),
  id: crypto.randomUUID(),
  name: character.name?.trim() ? `${character.name.trim()} (imported copy)` : character.name,
});

export const planCharacterImport = ({
  existing,
  incoming,
  incomingCurrentId,
  conflictStrategy,
}: {
  existing: StoredCharactersItem;
  incoming: Character[];
  incomingCurrentId?: string;
  conflictStrategy?: CharacterConflictStrategy;
}):
  | CharacterImportPlan
  | { needsConflictResolution: true; idConflicts: CharacterImportConflict[] } => {
  const replacedBlankRoster = isBlankRoster(existing);
  const idConflicts = replacedBlankRoster ? [] : findCharacterImportConflicts(existing, incoming);

  if (idConflicts.length > 0 && !conflictStrategy) {
    return { needsConflictResolution: true, idConflicts };
  }

  const nextCharacters: Record<string, Character | undefined> = replacedBlankRoster
    ? {}
    : { ...existing.characters };

  let overwrittenCount = 0;
  let copiedCount = 0;
  const importedIds: string[] = [];

  for (const character of incoming) {
    const cloned = cloneCharacter(character);
    const hasConflict = Boolean(nextCharacters[cloned.id]);

    if (hasConflict && conflictStrategy === 'copy') {
      const copied = copyCharacter(cloned);
      nextCharacters[copied.id] = copied;
      importedIds.push(copied.id);
      copiedCount += 1;
      continue;
    }

    if (hasConflict && conflictStrategy === 'overwrite') {
      overwrittenCount += 1;
    }

    nextCharacters[cloned.id] = cloned;
    importedIds.push(cloned.id);
  }

  const importedCurrentId =
    incomingCurrentId && nextCharacters[incomingCurrentId] ? incomingCurrentId : importedIds[0];

  const keepCurrentCharacter =
    !replacedBlankRoster &&
    Boolean(existing.characters[existing.currentCharacterId]) &&
    !(
      conflictStrategy === 'overwrite' &&
      idConflicts.some((conflict) => conflict.id === existing.currentCharacterId)
    );

  const currentCharacterId = keepCurrentCharacter
    ? existing.currentCharacterId
    : (importedCurrentId ?? Object.keys(nextCharacters)[0] ?? '');

  return {
    nextState: {
      characters: nextCharacters,
      currentCharacterId,
    },
    importedCount: incoming.length,
    overwrittenCount,
    copiedCount,
    replacedBlankRoster,
    idConflicts,
    nameCollisions: replacedBlankRoster ? [] : findNameCollisions(existing, incoming),
  };
};

export const formatImportSuccessMessage = ({
  plan,
  warnings,
}: {
  plan: CharacterImportPlan;
  warnings: CharacterImportWarning[];
}): string => {
  const parts = [
    plan.importedCount === 1
      ? 'Imported 1 character.'
      : `Imported ${plan.importedCount} characters.`,
  ];

  if (plan.overwrittenCount > 0) {
    parts.push(
      plan.overwrittenCount === 1
        ? 'Overwrote 1 existing character.'
        : `Overwrote ${plan.overwrittenCount} existing characters.`,
    );
  }

  if (plan.copiedCount > 0) {
    parts.push(
      plan.copiedCount === 1
        ? 'Imported 1 character as a copy.'
        : `Imported ${plan.copiedCount} characters as copies.`,
    );
  }

  if (plan.nameCollisions.length > 0) {
    const names = [...new Set(plan.nameCollisions.map(({ importedName }) => importedName))];
    parts.push(
      names.length === 1
        ? `A character named ${names[0]} was already in this spellbook.`
        : `These names were already in this spellbook: ${names.join(', ')}.`,
    );
  }

  if (warnings.length > 0) {
    parts.push(
      warnings.length === 1
        ? warnings[0].message
        : `${warnings.length} spell entries were skipped.`,
    );
  }

  return parts.join(' ');
};
