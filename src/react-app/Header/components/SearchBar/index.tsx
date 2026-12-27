import { useLayoutEffect, useRef, useState } from 'react';

import allSpells from '../../../../constants/spells/all.json';
import { IconSearch } from '../../../icons/IconSearch';
import { SpellSummary } from '../../../SpellSummary';
import { classNames } from '../../../util';
import styles from './index.module.css';
import {
  filterSpellsByNameQuery,
  insertPastedSpellNameSearchText,
  normalizeSpellNameSearchFieldValue,
  pastedSpellNameSearchTextHasNewlines,
} from './spell-name-search';

const allSpellsFlat = allSpells.flat();

const scrollSearchCaretIntoView = (field: HTMLTextAreaElement, caret: number) => {
  field.setSelectionRange(caret, caret);

  const computed = window.getComputedStyle(field);
  const mirror = document.createElement('span');
  mirror.textContent = field.value.slice(0, caret);
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.whiteSpace = 'pre';
  mirror.style.font = computed.font || `${computed.fontSize} ${computed.fontFamily}`;
  mirror.style.letterSpacing = computed.letterSpacing;
  document.body.appendChild(mirror);
  const caretOffset = mirror.getBoundingClientRect().width;
  mirror.remove();

  const paddingLeft = Number.parseFloat(computed.paddingLeft) || 0;
  const paddingRight = Number.parseFloat(computed.paddingRight) || 0;
  const visibleWidth = Math.max(0, field.clientWidth - paddingLeft - paddingRight);
  const caretInView = caretOffset - field.scrollLeft;

  if (caretInView > visibleWidth) {
    field.scrollLeft = caretOffset - visibleWidth;
  } else if (caretInView < 0) {
    field.scrollLeft = Math.max(0, caretOffset);
  }
};

export const SearchBar = () => {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const caretAfterPasteRef = useRef<number | null>(null);

  const matchingSpells = filterSpellsByNameQuery(allSpellsFlat, value);

  const showDropdown = matchingSpells.length > 0;

  useLayoutEffect(() => {
    const input = inputRef.current;
    const caret = caretAfterPasteRef.current;
    if (caret === null || !input || input.value !== value) return;

    caretAfterPasteRef.current = null;
    scrollSearchCaretIntoView(input, caret);
  }, [value]);

  return (
    <div className={styles.searchBar}>
      <div className={styles.searchWrapper}>
        <label htmlFor="search-bar" className="hidden">
          Find spells by name
        </label>
        <textarea
          ref={inputRef}
          id="search-bar"
          rows={1}
          wrap="off"
          enterKeyHint="search"
          placeholder="Find spells by name"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            const fieldValue = e.target.value;
            if (!pastedSpellNameSearchTextHasNewlines(fieldValue)) {
              setValue(fieldValue);
              return;
            }

            const caret = e.target.selectionStart ?? fieldValue.length;
            const { value: nextValue, caret: nextCaret } = normalizeSpellNameSearchFieldValue(
              fieldValue,
              caret,
            );

            caretAfterPasteRef.current = nextCaret;
            setValue(nextValue);
          }}
          onPaste={(e) => {
            const pastedText =
              e.clipboardData.getData('text/plain') || e.clipboardData.getData('text');
            if (!pastedSpellNameSearchTextHasNewlines(pastedText)) return;

            e.preventDefault();

            const input = e.currentTarget;
            const { value: nextValue, caret } = insertPastedSpellNameSearchText({
              currentValue: value,
              pastedText,
              selectionStart: input.selectionStart ?? value.length,
              selectionEnd: input.selectionEnd ?? value.length,
            });

            if (nextValue === value) {
              scrollSearchCaretIntoView(input, caret);
              return;
            }

            caretAfterPasteRef.current = caret;
            setValue(nextValue);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
        <IconSearch />
      </div>
      <ul
        className={classNames(styles.dropdown, 'parchment', 'overlay', {
          [styles.open]: showDropdown,
        })}
      >
        {showDropdown
          ? matchingSpells.map((spell) => <SpellSummary key={spell.id} {...spell} showLevel />)
          : null}
      </ul>
    </div>
  );
};
