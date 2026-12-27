import { useLayoutEffect, useRef, useState } from 'react';

import allSpells from '../../../../constants/spells/all.json';
import { IconSearch } from '../../../icons/IconSearch';
import { SpellSummary } from '../../../SpellSummary';
import { classNames } from '../../../util';
import styles from './index.module.css';
import {
  filterSpellsByNameQuery,
  insertPastedSpellNameSearchText,
  pastedSpellNameSearchTextHasNewlines,
} from './spell-name-search';

const allSpellsFlat = allSpells.flat();

export const SearchBar = () => {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const caretAfterPasteRef = useRef<number | null>(null);

  const matchingSpells = filterSpellsByNameQuery(allSpellsFlat, value);

  const showDropdown = matchingSpells.length > 0;

  useLayoutEffect(() => {
    const input = inputRef.current;
    const caret = caretAfterPasteRef.current;
    if (caret === null || !input || input.value !== value) return;

    caretAfterPasteRef.current = null;
    input.setSelectionRange(caret, caret);
  }, [value]);

  return (
    <div className={styles.searchBar}>
      <div className={styles.searchWrapper}>
        <label htmlFor="search-bar" className="hidden">
          Find spells by name
        </label>
        <input
          ref={inputRef}
          type="text"
          id="search-bar"
          placeholder="Find spells by name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onPaste={(e) => {
            const pastedText = e.clipboardData.getData('text');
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
              input.setSelectionRange(caret, caret);
              return;
            }

            caretAfterPasteRef.current = caret;
            setValue(nextValue);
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
