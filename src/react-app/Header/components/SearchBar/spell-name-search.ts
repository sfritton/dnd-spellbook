/**
 * Non-space characters that split "Find spells by name" into OR terms.
 *
 * Chosen because none of them appear in any spell title in data/.
 * Characters that do appear in spell names must never be separators:
 * apostrophe ('), parentheses (()), hyphen (-), slash (/), and colon (:).
 */
export const SPELL_NAME_SEARCH_SEPARATORS = [',', ';', '|', '+', '&'] as const;

const SEPARATOR_PATTERN = new RegExp(
  `[${SPELL_NAME_SEARCH_SEPARATORS.map((separator) =>
    separator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  ).join('')}]`,
);

const escapeRegExp = (value: string) => {
  // @ts-expect-error -- RegExp.escape exists: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp/escape
  if (typeof RegExp.escape === 'function') return RegExp.escape(value) as string;

  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

export const parseSpellNameSearchTerms = (query: string): string[] =>
  query
    .split(SEPARATOR_PATTERN)
    .map((term) => term.trim())
    .filter((term) => term.length > 0);

export const spellNameMatchesTerm = (title: string, term: string): boolean =>
  Boolean(title.match(new RegExp(escapeRegExp(term), 'i')));

export const spellNameMatchesQuery = (title: string, query: string): boolean => {
  const terms = parseSpellNameSearchTerms(query);

  if (terms.length === 0) return false;

  return terms.some((term) => spellNameMatchesTerm(title, term));
};

export const filterSpellsByNameQuery = <T extends { title: string }>(
  spells: T[],
  query: string,
): T[] => spells.filter(({ title }) => spellNameMatchesQuery(title, query));
