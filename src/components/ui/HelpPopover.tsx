import { useState, useRef, useEffect } from 'react';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../i18n';
import { modSymbol, shiftSymbol, revealLabel } from '../../utils/platform';
import { useSettingsStore, getRawDeveloperDisplayName } from '../../stores/settingsStore';

interface HelpPopoverProps {
  viewMode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen';
}

export function HelpPopover({ viewMode }: HelpPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const { t, i18n } = useTranslation('help');
  const isEn = !isGermanLang(i18n);
  const { shortcutPreset, rawDeveloper, customRawDeveloperPath } = useSettingsStore();
  const isDarktable = shortcutPreset === 'darktable';
  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  return (
    <div className="relative" ref={popoverRef}>
      <button 
        className={`p-1.5 rounded-full transition-colors ${isOpen ? 'bg-accent/20 text-accent' : 'text-txt-tertiary hover:text-txt-secondary hover:bg-app-hover'}`}
        onClick={() => setIsOpen(!isOpen)}
        title={t('tooltip.helpTitle')}
      >
        <Info className="w-4 h-4" />
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 mt-2 w-72 bg-app-card border border-app-border rounded-xl shadow-2xl z-50 overflow-hidden text-left">
          <div className="px-4 py-3 border-b border-app-border bg-app-panel/50">
            <h4 className="text-sm font-semibold text-txt-primary">
              {viewMode === 'loupe'
                ? t('tooltip.loupe')
                : viewMode === 'compare'
                ? t('tooltip.compare')
                : t('tooltip.grid')}
            </h4>
          </div>
          <div className="p-4 space-y-2.5">
            {viewMode === 'compare' ? (
              <>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.switchSlot')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">Tab</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.zoomInOut')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">Scroll / Z</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.resetZoom')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isEn ? 'Double-Click' : 'Doppelklick'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.pickReject')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isDarktable ? 'P / R,X / U' : 'P / X / U'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.rateImage')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">1-5 / 0</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.focusPeaking', 'Focus Peaking')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{shiftSymbol}F</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.afPoints')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">A</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.undoCulling')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}Z</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.grid')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">G / C / Esc</span>
                </div>
              </>
            ) : viewMode === 'loupe' ? (
              <>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.zoomInOut')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">Scroll / Z</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.resetZoom')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isEn ? 'Double-Click' : 'Doppelklick'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.panImage')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{t('tooltip.panKey', 'Drag')}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.rateImage')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">1-5 / 0</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.pickReject')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isDarktable ? 'P / R,X / U' : 'P / X / U'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.colorLabels')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isDarktable ? '6-9 / F2-F5' : '6-9'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.rotateCw')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}R / .</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.rotateCcw')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}L / ,</span>
                </div>
                <div className="flex justify-between items-center text-xs gap-3">
                  <span 
                    className="text-txt-secondary truncate min-w-0" 
                    title={t('shortcuts.actions.openInDev', { dev: devName, defaultValue: isEn ? `Open in ${devName}` : `In ${devName} öffnen` })}
                  >
                    {t('shortcuts.actions.openInDev', { dev: devName, defaultValue: isEn ? `Open in ${devName}` : `In ${devName} öffnen` })}
                  </span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary shrink-0">
                    {isDarktable ? `${shiftSymbol}R` : 'R'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.next')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">→ / J / {t('tooltip.spaceKey', 'Space')}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.prev')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">← / K / ⇧{t('tooltip.spaceKey', 'Space')}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.prevNextFolder', isEn ? 'Prev / Next Folder' : 'Vorheriger / Nächster Ordner')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">↑ / ↓</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.histogram', 'Live-Histogramm')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">H</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.focusPeaking', 'Focus Peaking')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{shiftSymbol}F</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.afPoints', isEn ? 'Toggle AF Focus Points' : 'AF-Messfeld an/aus')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">A</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.fullscreenSlideshow', 'Vollfenster & Diashow')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">F</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.compare', isEn ? 'Compare View' : 'Vergleichsansicht')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">C</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.calendar')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">M</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.grid')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">G / Esc</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.loupe')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">E / Enter</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.selectAll')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}A</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.toggleInSelection')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}{t('shortcuts.click')}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.selectRange')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{shiftSymbol}{t('shortcuts.click')}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.addRangeToSelection')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}{shiftSymbol}{t('shortcuts.click')}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.rateImage')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">1-5 / 0</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.pickReject')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isDarktable ? 'P / R,X / U' : 'P / X / U'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.colorLabels')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{isDarktable ? '6-9 / F2-F5' : '6-9'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.rotateCw')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}R / .</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.rotateCcw')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}L / ,</span>
                </div>
                <div className="flex justify-between items-center text-xs gap-3">
                  <span 
                    className="text-txt-secondary truncate min-w-0" 
                    title={t('shortcuts.actions.openInDev', { dev: devName, defaultValue: isEn ? `Open in ${devName}` : `In ${devName} öffnen` })}
                  >
                    {t('shortcuts.actions.openInDev', { dev: devName, defaultValue: isEn ? `Open in ${devName}` : `In ${devName} öffnen` })}
                  </span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary shrink-0">
                    {isDarktable ? `${shiftSymbol}R` : 'R'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{revealLabel({ finder: t('shortcuts.actions.showInFinder'), explorer: t('shortcuts.actions.showInExplorer'), fileManager: t('shortcuts.actions.showInFileManager') })}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}{shiftSymbol}F</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('tooltip.navigate')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">← / → / J / K</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.histogram', 'Live-Histogramm')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">H</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.focusPeaking', 'Focus Peaking')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{shiftSymbol}F</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.afPoints', isEn ? 'Toggle AF Focus Points' : 'AF-Messfeld an/aus')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">A</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.fullscreenSlideshow', 'Vollfenster & Diashow')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">F</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.compare', isEn ? 'Compare View' : 'Vergleichsansicht')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">C</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.calendar')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">M</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.quickSearch')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}F / /</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.exportSelected')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">{modSymbol}{shiftSymbol}E</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-txt-secondary">{t('shortcuts.actions.deselectOrAllPhotos', 'Gesamtes Archiv / Deselect')}</span>
                  <span className="font-mono bg-app-deepest border border-app-border px-1.5 py-0.5 rounded text-txt-primary">Esc</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
