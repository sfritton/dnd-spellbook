import { useState } from 'react';

import allSpells from '../../../../constants/spells/all.json';
import { IconSearch } from '../../../icons/IconSearch';
import { SpellSummary } from '../../../SpellSummary';
import { classNames } from '../../../util';
import styles from './index.module.css';
import { filterSpellsByNameQuery } from './spell-name-search';

const allSpellsFlat = allSpells.flat();

export const SearchBar = () => {
  const [value, setValue] = useState('');

  const matchingSpells = filterSpellsByNameQuery(allSpellsFlat, value);

  const showDropdown = matchingSpells.length > 0;

  return (
    <div className={styles.searchBar}>
      <div className={styles.searchWrapper}>
        <label htmlFor="search-bar" className="hidden">
          Find spells by name
        </label>
        <input
          type="text"
          id="search-bar"
          placeholder="Find spells by name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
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
