import { useMemo } from 'react';
import { HardDrive, FolderOpen, AlertTriangle, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { open } from '@tauri-apps/plugin-dialog';
import { useImportStore, BackupStructureMode } from '../../../../stores/importStore';
import { useSettingsStore } from '../../../../stores/settingsStore';
import { normalizePath } from '../../../../utils/image';

const BACKUP_TOKENS = ['{year}', '{month}', '{day}', '{camera}', '{type}', '{ext}'];

function formatTodayImportLabel(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `Import ${yyyy}-${mm}-${dd}`;
}

export function BackupDestinationCard() {
  const { t } = useTranslation('import');
  const {
    destinationDirectory,
    backupEnabled,
    backupDirectory,
    backupStructureMode,
    backupCustomPattern,
    setBackupEnabled,
    setBackupDirectory,
    setBackupStructureMode,
    setBackupCustomPattern,
    getEffectiveBackupTemplate,
  } = useImportStore();
  const locations = useSettingsStore((s) => s.locations);

  const todayLabel = useMemo(() => formatTodayImportLabel(), []);

  const alternativeLocations = useMemo(() => {
    const normPrimary = destinationDirectory ? normalizePath(destinationDirectory) : null;
    return locations.filter((loc) => !normPrimary || normalizePath(loc.path) !== normPrimary);
  }, [locations, destinationDirectory]);

  const isSameAsPrimary = Boolean(
    backupEnabled &&
      backupDirectory &&
      destinationDirectory &&
      normalizePath(backupDirectory) === normalizePath(destinationDirectory)
  );
  const isMissingDir = Boolean(backupEnabled && !backupDirectory);

  const handleBrowse = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: t('backup.browseTitle', 'Backup-Zielordner wählen'),
    });
    if (selected && typeof selected === 'string') {
      setBackupDirectory(selected);
    }
  };

  const handleInsertToken = (token: string) => {
    const current = backupCustomPattern;
    const sep = current.length > 0 && !current.endsWith('/') && !current.endsWith('-') ? '/' : '';
    setBackupCustomPattern(`${current}${sep}${token}`);
  };

  const resolvedPreviewExample = useMemo(() => {
    const tpl = getEffectiveBackupTemplate();
    const resolved = tpl
      .replace(/\{year\}/g, '2026')
      .replace(/\{month\}/g, '05')
      .replace(/\{day\}/g, '17')
      .replace(/\{camera\}/g, 'Sony_A7IV')
      .replace(/\{type\}/g, 'RAW')
      .replace(/\{ext\}/g, 'ARW')
      .replace(/^\/+|\/+$/g, '');
    const base = (backupDirectory || '<Backup>').replace(/[\\/]+$/, '');
    return resolved ? `${base}/${resolved}/IMG_0001.ARW` : `${base}/IMG_0001.ARW`;
  }, [backupDirectory, backupStructureMode, backupCustomPattern, getEffectiveBackupTemplate]);

  const modeOptions: Array<{ id: BackupStructureMode; label: string }> = [
    { id: 'same', label: t('backup.modeSame', 'Wie primäres Ziel') },
    { id: 'import_date', label: t('backup.modeImportDate', { date: todayLabel, defaultValue: todayLabel }) },
    { id: 'custom', label: t('backup.modeCustom', 'Eigenes Schema') },
  ];

  return (
    <div className="bg-app-card border border-app-border rounded-xl p-3.5 transition-all">
      {/* Header Row (1 compact line when collapsed) */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 border ${
              backupEnabled
                ? 'bg-accent/15 border-accent/30 text-accent'
                : 'bg-app-deepest border-app-border text-txt-tertiary'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-txt-primary truncate">
              {t('backup.title', 'Zweite Sicherungskopie (Backup)')}
            </p>
            <p className="text-[11px] text-txt-tertiary truncate">
              {t('backup.subtitle', 'Optionales zweites Ziel im gleichen Lesevorgang (Single-Read)')}
            </p>
          </div>
        </div>

        <div
          className={`toggle-track flex-shrink-0 ${backupEnabled ? 'on' : ''}`}
          onClick={() => setBackupEnabled(!backupEnabled)}
          role="switch"
          aria-checked={backupEnabled}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setBackupEnabled(!backupEnabled);
            }
          }}
        >
          <div className="toggle-knob" />
        </div>
      </div>

      {/* Expanded Backup Options */}
      {backupEnabled && (
        <div className="mt-3.5 pt-3.5 border-t border-app-border space-y-3">
          {/* Directory Picker */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <div
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-app-deepest border border-app-border text-xs font-mono text-txt-primary truncate"
                title={backupDirectory || undefined}
              >
                {backupDirectory || (
                  <span className="text-txt-tertiary font-sans">
                    {t('backup.noDirectory', 'Noch kein Backup-Ordner ausgewählt…')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleBrowse}
                className="px-3 py-1.5 rounded-lg bg-app-panel hover:bg-app-hover border border-app-border text-xs font-medium text-txt-primary flex items-center gap-1.5 transition-colors cursor-pointer flex-shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5 text-accent" />
                <span>{t('backup.chooseFolder', 'Ordner wählen')}</span>
              </button>
            </div>

            {/* Quick-pick configured Archive Locations (excluding primary destination) */}
            {alternativeLocations.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[10px] text-txt-tertiary mr-0.5">
                  {t('backup.quickLocations', 'Standorte:')}
                </span>
                {alternativeLocations.map((loc) => {
                  const isSelected =
                    backupDirectory && normalizePath(backupDirectory) === normalizePath(loc.path);
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => setBackupDirectory(loc.path)}
                      title={loc.path}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-accent/15 border-accent/35 text-accent'
                          : 'bg-app-deepest border-app-border text-txt-secondary hover:text-txt-primary hover:bg-app-hover'
                      }`}
                    >
                      <HardDrive className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate max-w-[140px]">{loc.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Validation Warning */}
          {(isMissingDir || isSameAsPrimary) && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-warning/10 border border-warning/30 text-warning-fg text-[11px] font-medium">
              <AlertTriangle className="w-3.5 h-3.5 text-warning flex-shrink-0" />
              <span>
                {isSameAsPrimary
                  ? t(
                      'backup.sameAsPrimaryWarning',
                      'Das Backup-Ziel darf nicht identisch mit dem primären Import-Ziel sein.'
                    )
                  : t(
                      'backup.missingDirWarning',
                      'Bitte wähle einen Zielordner für die zweite Sicherungskopie oder deaktiviere die Option.'
                    )}
              </span>
            </div>
          )}

          {/* Structure Mode Pills */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-txt-secondary">
              {t('backup.structureLabel', 'Ordnerstruktur für Backup')}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {modeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBackupStructureMode(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    backupStructureMode === opt.id
                      ? 'bg-accent/15 border-accent/35 text-accent'
                      : 'bg-app-deepest border-app-border text-txt-secondary hover:text-txt-primary hover:bg-app-hover'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Pattern Input + Tokens */}
          {backupStructureMode === 'custom' && (
            <div className="space-y-1.5">
              <input
                type="text"
                value={backupCustomPattern}
                onChange={(e) => setBackupCustomPattern(e.target.value)}
                placeholder="{year}/{year}-{month}-{day}"
                className="w-full px-3 py-1.5 rounded-lg bg-app-deepest border border-app-border focus:border-accent focus:outline-none text-xs font-mono text-txt-primary"
              />
              <div className="flex items-center gap-1.5 flex-wrap">
                {BACKUP_TOKENS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => handleInsertToken(tok)}
                    className="px-2 py-0.5 rounded bg-app-panel hover:bg-app-hover border border-app-border text-[10px] font-mono text-txt-secondary hover:text-accent transition-colors cursor-pointer"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Path Preview */}
          <div className="px-2.5 py-1.5 rounded-lg bg-app-deepest/80 border border-app-border/70 text-[11px] font-mono text-txt-secondary truncate" title={resolvedPreviewExample}>
            <span className="text-txt-tertiary font-sans mr-1.5">{t('backup.previewLabel', 'Vorschau:')}</span>
            {resolvedPreviewExample}
          </div>
        </div>
      )}
    </div>
  );
}
