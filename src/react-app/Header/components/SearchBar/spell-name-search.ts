/**
 * Non-space characters that split "Find spells by name" into OR terms.
 *
 * Chosen because none of them appear in any spell title in data/.
 * Characters that do appear in spell names must never be primary separators:
 * apostrophe ('), parentheses (()), hyphen (-), slash (/), and colon (:).
 *
 * Newlines are converted to ¶ on paste and on change because mobile IMEs can
 * insert multi-line clipboard text without firing paste, and because a
 * single-line field should display one separator character per line break.
 * ¶, \n, and \r are primary separators so a pasted multi-line list still splits.
 */
export const SPELL_NAME_SEARCH_PARAGRAPH_SEPARATOR = '¶';

export const SPELL_NAME_SEARCH_SEPARATORS = [
  ',',
  ';',
  '|',
  '+',
  '&',
  SPELL_NAME_SEARCH_PARAGRAPH_SEPARATOR,
  '\n',
  '\r',
] as const;

const SEPARATOR_PATTERN = new RegExp(
  `[${SPELL_NAME_SEARCH_SEPARATORS.map((separator) =>
    separator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  ).join('')}]`,
);

const NEWLINE_PATTERN = /\r\n|\r|\n/;

const escapeRegExp = (value: string) => {
  // @ts-expect-error -- RegExp.escape exists: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp/escape
  if (typeof RegExp.escape === 'function') return RegExp.escape(value) as string;

  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

export const pastedSpellNameSearchTextHasNewlines = (text: string): boolean =>
  NEWLINE_PATTERN.test(text);

export const convertSpellNameSearchNewlinesToSeparators = (text: string): string =>
  text.replace(/\r\n|\r|\n/g, SPELL_NAME_SEARCH_PARAGRAPH_SEPARATOR);

/**
 * Convert newlines in a search-field value and map the caret onto the result.
 * `\r\n` collapses from 2 characters to 1, so a caret after that pair moves left
 * by one for every such pair that started before the original caret.
 */
export const normalizeSpellNameSearchFieldValue = (
  fieldValue: string,
  caret: number,
): { value: string; caret: number } => {
  const clampedCaret = Math.max(0, Math.min(caret, fieldValue.length));
  let value = '';
  let nextCaret = 0;
  let index = 0;

  while (index < fieldValue.length) {
    const isCrLf = fieldValue[index] === '\r' && fieldValue[index + 1] === '\n';
    const isNewline = isCrLf || fieldValue[index] === '\r' || fieldValue[index] === '\n';
    const consumed = isCrLf ? 2 : 1;
    const produced = isNewline ? SPELL_NAME_SEARCH_PARAGRAPH_SEPARATOR : fieldValue[index];

    value += produced;

    if (clampedCaret >= index + consumed) {
      nextCaret += produced.length;
    } else if (clampedCaret > index) {
      // Caret landed between `\r` and `\n`; place it after the converted ¶.
      nextCaret += produced.length;
    }

    index += consumed;
  }

  return { value, caret: nextCaret };
};

export const insertPastedSpellNameSearchText = ({
  currentValue,
  pastedText,
  selectionStart,
  selectionEnd,
}: {
  currentValue: string;
  pastedText: string;
  selectionStart: number;
  selectionEnd: number;
}): { value: string; caret: number } => {
  const inserted = convertSpellNameSearchNewlinesToSeparators(pastedText);
  const rangeStart = Math.min(selectionStart, selectionEnd);
  const rangeEnd = Math.max(selectionStart, selectionEnd);
  const start = Math.max(0, Math.min(rangeStart, currentValue.length));
  const end = Math.max(start, Math.min(rangeEnd, currentValue.length));

  return {
    value: `${currentValue.slice(0, start)}${inserted}${currentValue.slice(end)}`,
    caret: start + inserted.length,
  };
};

export const parseSpellNameSearchTerms = (query: string): string[] =>
  query
    .split(SEPARATOR_PATTERN)
    .map((term) => term.trim())
    .filter((term) => term.length > 0);

export const spellNameMatchesTerm = (title: string, term: string): boolean =>
  Boolean(title.match(new RegExp(escapeRegExp(term), 'i')));

/**
 * Keep ":" as a literal character when the term matches any spell in `spells`.
 * If a colon-containing term matches nothing, split it on ":" and OR the pieces.
 *
 * The literal-match check uses the spell list being searched so a query is
 * evaluated against the same pool the results come from. SearchBar searches
 * the full catalog, which is also the list used by the unit tests.
 */
export const resolveSpellNameSearchTerms = <T extends { title: string }>(
  query: string,
  spells: T[],
): string[] =>
  parseSpellNameSearchTerms(query).flatMap((term) => {
    if (!term.includes(':')) return [term];

    const hasLiteralMatch = spells.some(({ title }) => spellNameMatchesTerm(title, term));
    if (hasLiteralMatch) return [term];

    const colonTerms = term
      .split(':')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    return colonTerms.length > 0 ? colonTerms : [term];
  });

export const spellNameMatchesQuery = (title: string, query: string): boolean => {
  const terms = parseSpellNameSearchTerms(query);

  if (terms.length === 0) return false;

  return terms.some((term) => spellNameMatchesTerm(title, term));
};

export const filterSpellsByNameQuery = <T extends { title: string }>(
  spells: T[],
  query: string,
): T[] => {
  const terms = resolveSpellNameSearchTerms(query, spells);

  if (terms.length === 0) return [];

  return spells.filter(({ title }) => terms.some((term) => spellNameMatchesTerm(title, term)));
};
