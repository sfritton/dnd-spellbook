import { type ChangeEventHandler, useCallback, useRef, useState } from 'react';

import { useCharacterContext } from '../CharacterContext';
import {
  buildCharacterExport,
  type CharacterConflictStrategy,
  type CharacterExportScope,
  type CharacterImportConflict,
  formatImportSuccessMessage,
  getCharacterExportFilename,
  type ParsedCharacterImport,
  parseCharacterImportText,
  planCharacterImport,
  serializeCharacterExport,
  validateImportFile,
} from '../CharacterContext/character-transfer';
import { IconDownload } from '../icons/IconDownload';
import { IconUpload } from '../icons/IconUpload';
import { classNames } from '../util';
import styles from './index.module.css';

type TransferStatus = {
  kind: 'success' | 'error' | 'info';
  message: string;
};

const downloadJsonFile = (filename: string, contents: string) => {
  const blob = new Blob([contents], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export const CharacterBackup = () => {
  const { characters, currentCharacterId, currentCharacter, replaceCharacters } =
    useCharacterContext();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<TransferStatus>();
  const [pendingImport, setPendingImport] = useState<ParsedCharacterImport>();
  const [idConflicts, setIdConflicts] = useState<CharacterImportConflict[]>([]);

  const exportCharacters = useCallback(
    (scope: CharacterExportScope) => {
      const stored = { characters, currentCharacterId };
      const payload = buildCharacterExport({ stored, scope });

      if (payload.characters.length === 0) {
        setStatus({ kind: 'error', message: 'There is no character to export yet.' });
        return;
      }

      const filename = getCharacterExportFilename({
        scope,
        characterName: currentCharacter?.name,
        exportedAt: payload.exportedAt,
      });

      downloadJsonFile(filename, serializeCharacterExport(payload));
      setPendingImport(undefined);
      setIdConflicts([]);
      setStatus({
        kind: 'success',
        message:
          scope === 'current'
            ? `Exported ${filename}.`
            : payload.characters.length === 1
              ? `Exported 1 character to ${filename}.`
              : `Exported ${payload.characters.length} characters to ${filename}.`,
      });
    },
    [characters, currentCharacterId, currentCharacter?.name],
  );

  const applyImport = useCallback(
    (parsed: ParsedCharacterImport, conflictStrategy?: CharacterConflictStrategy) => {
      const plan = planCharacterImport({
        existing: { characters, currentCharacterId },
        incoming: parsed.characters,
        incomingCurrentId: parsed.currentCharacterId,
        conflictStrategy,
      });

      if ('needsConflictResolution' in plan) {
        setPendingImport(parsed);
        setIdConflicts(plan.idConflicts);
        setStatus({
          kind: 'info',
          message:
            plan.idConflicts.length === 1
              ? `${plan.idConflicts[0].existingName} already uses this character's saved ID. Overwrite that character, import a copy, or cancel.`
              : `${plan.idConflicts.length} imported characters already exist in this spellbook. Overwrite them, import copies, or cancel.`,
        });
        return;
      }

      replaceCharacters(plan.nextState);
      setPendingImport(undefined);
      setIdConflicts([]);
      setStatus({
        kind: 'success',
        message: formatImportSuccessMessage({ plan, warnings: parsed.warnings }),
      });
    },
    [characters, currentCharacterId, replaceCharacters],
  );

  const handleImportFile = useCallback<ChangeEventHandler<HTMLInputElement>>(
    async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';

      if (!file) return;

      const fileError = validateImportFile({ name: file.name, type: file.type });
      if (fileError) {
        setPendingImport(undefined);
        setIdConflicts([]);
        setStatus({ kind: 'error', message: fileError });
        return;
      }

      try {
        const text = await file.text();
        const parsed = parseCharacterImportText(text);

        if (!parsed.ok) {
          setPendingImport(undefined);
          setIdConflicts([]);
          setStatus({ kind: 'error', message: parsed.error });
          return;
        }

        applyImport(parsed.data);
      } catch {
        setPendingImport(undefined);
        setIdConflicts([]);
        setStatus({
          kind: 'error',
          message: 'The selected file could not be read.',
        });
      }
    },
    [applyImport],
  );

  const handleConflictChoice = useCallback(
    (conflictStrategy: CharacterConflictStrategy) => {
      if (!pendingImport) return;
      applyImport(pendingImport, conflictStrategy);
    },
    [applyImport, pendingImport],
  );

  const handleCancelImport = useCallback(() => {
    setPendingImport(undefined);
    setIdConflicts([]);
    setStatus({
      kind: 'info',
      message: 'Import cancelled. Existing characters were left unchanged.',
    });
  }, []);

  return (
    <section className={styles.backup}>
      <h4>Character backup</h4>
      <p>
        Export characters to a JSON file, or import a file to restore or share a spellbook. Existing
        characters stay in place unless you confirm an overwrite.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className="secondary"
          data-testid="export-current-character"
          onClick={() => exportCharacters('current')}
        >
          <IconDownload />
          <span>Export this character</span>
        </button>
        <button
          type="button"
          className="secondary"
          data-testid="export-all-characters"
          onClick={() => exportCharacters('all')}
        >
          <IconDownload />
          <span>Export all characters</span>
        </button>
        <button
          type="button"
          data-testid="import-characters"
          onClick={() => fileInputRef.current?.click()}
        >
          <IconUpload />
          <span>Import characters</span>
        </button>
        <input
          ref={fileInputRef}
          className={styles.fileInput}
          data-testid="import-file-input"
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
        />
      </div>
      {idConflicts.length > 0 ? (
        <div className={styles.conflict} data-testid="import-conflict">
          <p>
            {idConflicts.length === 1
              ? `${idConflicts[0].existingName} already uses this character's saved ID.`
              : 'These saved characters already exist:'}
          </p>
          {idConflicts.length > 1 ? (
            <ul>
              {idConflicts.map((conflict) => (
                <li key={conflict.id}>
                  {conflict.importedName} matches {conflict.existingName}
                </li>
              ))}
            </ul>
          ) : null}
          <div className={styles.conflictActions}>
            <button
              type="button"
              data-testid="import-overwrite"
              onClick={() => handleConflictChoice('overwrite')}
            >
              Overwrite
            </button>
            <button
              type="button"
              className="secondary"
              data-testid="import-copy"
              onClick={() => handleConflictChoice('copy')}
            >
              Import as copy
            </button>
            <button
              type="button"
              className="secondary"
              data-testid="import-cancel"
              onClick={handleCancelImport}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {status && idConflicts.length === 0 ? (
        <p
          className={classNames(styles.status, {
            [styles.success]: status.kind === 'success',
            [styles.error]: status.kind === 'error',
            [styles.info]: status.kind === 'info',
          })}
          data-testid="character-transfer-status"
          role={status.kind === 'error' ? 'alert' : 'status'}
        >
          {status.message}
        </p>
      ) : null}
    </section>
  );
};
