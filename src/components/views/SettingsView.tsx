import { useTranslation } from "react-i18next";
import { isGermanLang } from "../../i18n";
import { Settings, Folder, Plus, Globe, Settings2, Trash2, Edit2, Check, MapPin, Sparkles, RefreshCw, ArrowUpRight, CheckCircle2, AlertCircle, ChevronDown, Compass, ShieldAlert, FileCode2, Copyright, HardDrive } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useSettingsStore } from "../../stores/settingsStore";
import { useDialogStore } from "../../stores/dialogStore";
import { useLibraryUIStore } from "../../stores/libraryUIStore";
import { useUpdateStore } from "../../stores/updateStore";
import { useOnboardingStore } from "../../stores/onboardingStore";
import { isCurrentBeta } from "../../services/updateService";
import buildInfo from "../../build-info.json";
import { SidecarSettingsCard } from "./settings/SidecarSettingsCard";
import { EditorialSettingsCard } from "./settings/EditorialSettingsCard";
import { CacheSettingsCard } from "./settings/CacheSettingsCard";
import { SettingsNavSidebar } from "./settings/SettingsNavSidebar";


function EditableItem({ 
  icon: Icon, 
  name, 
  subtitle, 
  onSave, 
  onRemove 
}: { 
  icon: any, 
  name: string, 
  subtitle: string, 
  onSave: (val: string) => void, 
  onRemove: () => void 
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [val, setVal] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleSave = () => {
    if (val.trim()) {
      onSave(val.trim());
    } else {
      setVal(name);
    }
    setIsEditing(false);
  };

  return (
    <div className="px-5 py-3 flex items-center gap-3 hover:bg-app-hover transition-colors group">
      <Icon className="w-4 h-4 text-txt-tertiary flex-shrink-0" />
      <div className="flex-1 min-w-0 flex flex-col">
        {isEditing ? (
          <input 
            ref={inputRef}
            type="text" 
            value={val} 
            onChange={e => setVal(e.target.value)}
            onBlur={handleSave}
            onKeyDown={e => { if(e.key === 'Enter') handleSave(); if(e.key === 'Escape') { setVal(name); setIsEditing(false); } }}
            className="bg-app-deepest border border-app-border rounded px-1.5 py-0.5 text-sm text-txt-primary focus:outline-none focus:border-accent"
          />
        ) : (
          <span className="text-sm font-medium text-txt-primary block truncate">{name}</span>
        )}
        <span className="text-xs text-txt-tertiary block truncate mt-0.5">{subtitle}</span>
      </div>
      
      {!isEditing && (
        <button onClick={() => setIsEditing(true)} className="p-1.5 rounded-lg text-txt-tertiary hover:text-txt-primary hover:bg-app-border/50 opacity-0 group-hover:opacity-100 transition-all">
          <Edit2 className="w-4 h-4" />
        </button>
      )}
      {isEditing && (
        <button onClick={handleSave} className="p-1.5 rounded-lg text-accent hover:bg-accent/10 transition-all">
          <Check className="w-4 h-4" />
        </button>
      )}
      
      <button onClick={onRemove} className="p-1.5 rounded-lg text-txt-tertiary hover:text-danger hover:bg-danger/10 transition-colors opacity-0 group-hover:opacity-100">
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
}

export function SettingsView({ isActive = true }: { isActive?: boolean }) {
  const { t, i18n } = useTranslation('settings');
  const { t: tOnboarding } = useTranslation('onboarding');
  const { invertScrollZoom, setInvertScrollZoom, comparePinFirst, setComparePinFirst } = useLibraryUIStore();
  const {
    /* Unconnected/dummy toggles hidden for MVP:
    autoDetect, setAutoDetect,
    verifyCopy, setVerifyCopy,
    deleteSource, setDeleteSource,
    launchSystem, setLaunchSystem,
    openRapidRaw, setOpenRapidRaw,
    */
    startupView, setStartupView,
    rememberLastFolder, setRememberLastFolder,
    rememberLastViewMode, setRememberLastViewMode,
    theme, setTheme,
    shortcutPreset, setShortcutPreset,
    stackDefaultMaster, setStackDefaultMaster,
    enableFolderDeletion, setEnableFolderDeletion,
    allowDirectFolderDeletion, setAllowDirectFolderDeletion,
    gpsMapProvider, setGpsMapProvider,
    checkForUpdates, setCheckForUpdates,
    includeBetaUpdates, setIncludeBetaUpdates,
    locations, addLocation, removeLocation, updateLocation,
    presets, addPreset, removePreset, updatePreset
  } = useSettingsStore();
  const { isChecking, lastCheckResult, checkNow } = useUpdateStore();

  const handleRemoveLocation = async (loc: { id: string; name: string }) => {
    const confirmed = await useDialogStore.getState().confirmDestructive({
      title: t('locations.deleteConfirmTitle', { defaultValue: 'Archiv-Standort entfernen?' }),
      message: t('locations.deleteConfirmMessage', {
        name: loc.name,
        defaultValue: `Möchtest du den Archiv-Standort „${loc.name}“ wirklich aus RapidReady entfernen?\n\n(Die physischen Dateien auf der Festplatte bleiben unverändert erhalten).`,
      }),
      confirmLabel: t('locations.deleteConfirmButton', { defaultValue: 'Standort entfernen' }),
      cancelLabel: t('locations.deleteCancelButton', { defaultValue: 'Abbrechen' }),
    });
    if (confirmed) {
      removeLocation(loc.id);
    }
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const scrollEndTimerRef = useRef<number | null>(null);
  const [activeSection, setActiveSection] = useState<string>('settings-language');

  const releaseProgrammaticLock = useCallback(() => {
    if (scrollEndTimerRef.current !== null) {
      window.clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = null;
    }
    isProgrammaticScrollRef.current = false;
  }, []);

  const navSections = [
    { id: 'settings-language', label: t('nav.language'), icon: <Globe className="w-3.5 h-3.5" /> },
    { id: 'settings-locations', label: t('nav.locations'), icon: <Folder className="w-3.5 h-3.5" /> },
    { id: 'settings-presets', label: t('nav.presets'), icon: <Settings2 className="w-3.5 h-3.5" /> },
    { id: 'settings-general', label: t('nav.general'), icon: <Settings className="w-3.5 h-3.5" /> },
    { id: 'settings-sidecar', label: t('nav.sidecar'), icon: <FileCode2 className="w-3.5 h-3.5" /> },
    { id: 'settings-editorial', label: t('nav.editorial'), icon: <Copyright className="w-3.5 h-3.5" /> },
    { id: 'settings-cache', label: t('nav.cache'), icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'settings-safety', label: t('nav.safety'), icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'settings-gps', label: t('nav.gps'), icon: <MapPin className="w-3.5 h-3.5" /> },
    { id: 'settings-updates', label: t('nav.updates'), icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'settings-tour', label: t('nav.tour'), icon: <Compass className="w-3.5 h-3.5" /> },
  ];

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const sectionIds = [
      'settings-language',
      'settings-locations',
      'settings-presets',
      'settings-general',
      'settings-sidecar',
      'settings-editorial',
      'settings-cache',
      'settings-safety',
      'settings-gps',
      'settings-updates',
      'settings-tour',
    ];

    const handleScroll = () => {
      if (isProgrammaticScrollRef.current) {
        if (scrollEndTimerRef.current !== null) {
          window.clearTimeout(scrollEndTimerRef.current);
        }
        scrollEndTimerRef.current = window.setTimeout(releaseProgrammaticLock, 150);
        return;
      }
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 24) {
        setActiveSection(sectionIds[sectionIds.length - 1]);
        return;
      }
      const containerTop = container.getBoundingClientRect().top;
      let current = sectionIds[0];
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - containerTop <= 120) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    const handleScrollEnd = () => {
      releaseProgrammaticLock();
    };

    const handleUserScrollGesture = () => {
      if (isProgrammaticScrollRef.current) {
        releaseProgrammaticLock();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        isProgrammaticScrollRef.current &&
        ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)
      ) {
        releaseProgrammaticLock();
      }
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    container.addEventListener('scrollend', handleScrollEnd);
    container.addEventListener('wheel', handleUserScrollGesture, { passive: true });
    container.addEventListener('pointerdown', handleUserScrollGesture, { passive: true });
    container.addEventListener('touchstart', handleUserScrollGesture, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      container.removeEventListener('scroll', handleScroll);
      container.removeEventListener('scrollend', handleScrollEnd);
      container.removeEventListener('wheel', handleUserScrollGesture);
      container.removeEventListener('pointerdown', handleUserScrollGesture);
      container.removeEventListener('touchstart', handleUserScrollGesture);
      window.removeEventListener('keydown', handleKeyDown);
      releaseProgrammaticLock();
    };
  }, [releaseProgrammaticLock]);

  const handleSelectSection = (id: string) => {
    isProgrammaticScrollRef.current = true;
    if (scrollEndTimerRef.current !== null) {
      window.clearTimeout(scrollEndTimerRef.current);
    }
    scrollEndTimerRef.current = window.setTimeout(releaseProgrammaticLock, 250);
    setActiveSection(id);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <SettingsNavSidebar
        sections={navSections}
        activeId={activeSection}
        onSelect={handleSelectSection}
      />
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto p-8 space-y-6">
        <div id="settings-language" className="scroll-mt-6 flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-app-card border border-app-border flex items-center justify-center">
              <Settings className="w-6 h-6 text-txt-secondary" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-txt-primary">{t('title')}</h2>
              <p className="text-sm text-txt-secondary">{t('subtitle')}</p>
            </div>
          </div>
          
          <div className="relative flex items-center gap-2 bg-app-card border border-app-border rounded-lg px-3 py-1.5 hover:border-app-border-hover transition-colors">
            <Globe className="w-4 h-4 text-txt-tertiary flex-shrink-0" />
            <select 
              className="bg-app-card text-sm text-txt-primary focus:outline-none cursor-pointer appearance-none pr-6 font-medium"
              value={isGermanLang(i18n) ? 'de' : 'en'}
              onChange={(e) => i18n.changeLanguage(e.target.value)}
            >
              <option value="en">English</option>
              <option value="de">Deutsch</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-txt-tertiary absolute right-2.5 pointer-events-none" />
          </div>
        </div>

        {/* Archive Locations Section */}
        <div id="settings-locations" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-app-border">
            <h3 className="text-sm font-semibold text-txt-primary">{t('locations.title')}</h3>
            <p className="text-xs text-txt-secondary mt-0.5">{t('locations.subtitle')}</p>
          </div>
          <div className="divide-y divide-app-border">
            {locations.length === 0 ? (
              <div className="px-5 py-4 text-sm text-txt-tertiary text-center">{t('locations.noLocations')}</div>
            ) : (
              locations.map((loc) => (
                <EditableItem 
                  key={loc.id}
                  icon={Folder}
                  name={loc.name}
                  subtitle={loc.path}
                  onSave={(newName) => updateLocation(loc.id, newName)}
                  onRemove={() => handleRemoveLocation(loc)}
                />
              ))
            )}
          </div>
          <div className="px-5 py-3 border-t border-app-border">
            <button 
              onClick={async () => {
                const selected = await open({ directory: true });
                if (selected && typeof selected === 'string') {
                  const defaultName = selected.split('/').pop() || selected;
                  addLocation({ id: Date.now().toString(), name: defaultName, path: selected });
                }
              }}
              className="flex items-center gap-2 text-xs font-semibold text-txt-secondary hover:text-accent transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('locations.add')}
            </button>
          </div>
        </div>

        {/* Import Presets Section */}
        <div id="settings-presets" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-app-border">
            <h3 className="text-sm font-semibold text-txt-primary">{t('presets.title')}</h3>
            <p className="text-xs text-txt-secondary mt-0.5">{t('presets.subtitle')}</p>
          </div>
          <div className="divide-y divide-app-border">
            {presets.length === 0 ? (
              <div className="px-5 py-4 text-sm text-txt-tertiary text-center">{t('presets.noPresets')}</div>
            ) : (
              presets.map((preset) => (
                <EditableItem 
                  key={preset.id}
                  icon={Settings2}
                  name={preset.name}
                  subtitle={`Mode: ${preset.structureMode}`}
                  onSave={(newName) => updatePreset(preset.id, { name: newName })}
                  onRemove={() => removePreset(preset.id)}
                />
              ))
            )}
          </div>
          <div className="px-5 py-3 border-t border-app-border">
            <button 
              onClick={() => {
                addPreset({ 
                  id: Date.now().toString(), 
                  name: "New Workflow", 
                  locationId: null,
                  structureMode: 'date',
                  dateFormat: '{year}/{year}-{month}-{day}',
                  customPattern: '{year}/{year}-{month}-{day}',
                  projectName: '',
                });
              }}
              className="flex items-center gap-2 text-xs font-semibold text-txt-secondary hover:text-accent transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('presets.add')}
            </button>
          </div>
        </div>

        {/* General Settings */}
        <div id="settings-general" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-app-border">
            <h3 className="text-sm font-semibold text-txt-primary">{t('general.title')}</h3>
          </div>
          <div className="divide-y divide-app-border">
            {/* Hidden for MVP: autoDetect, verifyCopy, deleteSource
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.autoDetect.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.autoDetect.desc')}</p>
              </div>
              <div className={`toggle-track ${autoDetect ? 'on' : ''}`} onClick={() => setAutoDetect(!autoDetect)}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.verifyCopy.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.verifyCopy.desc')}</p>
              </div>
              <div className={`toggle-track ${verifyCopy ? 'on' : ''}`} onClick={() => setVerifyCopy(!verifyCopy)}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.deleteSource.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.deleteSource.desc')}</p>
              </div>
              <div className={`toggle-track ${deleteSource ? 'on' : ''}`} onClick={() => setDeleteSource(!deleteSource)}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.startupView.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.startupView.desc')}</p>
              </div>
              <div className={`toggle-track ${startupView === 'import' ? 'on' : ''}`} onClick={() => setStartupView(startupView === 'import' ? 'library' : 'import')}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.rememberLastFolder.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.rememberLastFolder.desc')}</p>
              </div>
              <div className={`toggle-track ${rememberLastFolder ? 'on' : ''}`} onClick={() => setRememberLastFolder(!rememberLastFolder)}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.rememberLastViewMode.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.rememberLastViewMode.desc')}</p>
              </div>
              <div className={`toggle-track ${rememberLastViewMode ? 'on' : ''}`} onClick={() => setRememberLastViewMode(!rememberLastViewMode)}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            {/* Hidden for MVP: launchSystem
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.launchSystem.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.launchSystem.desc')}</p>
              </div>
              <div className={`toggle-track ${launchSystem ? 'on' : ''}`} onClick={() => setLaunchSystem(!launchSystem)}>
                <div className="toggle-knob"></div>
              </div>
            </div>
            */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.invertScrollZoom.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.invertScrollZoom.desc')}</p>
              </div>
              <div className={`toggle-track ${invertScrollZoom ? 'on' : ''}`} onClick={() => setInvertScrollZoom(!invertScrollZoom)}>
                <div className="toggle-knob"></div>
              </div>
            </div>

            {/* Compare View: Pin first photo as reference */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.comparePinFirst.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.comparePinFirst.desc')}</p>
              </div>
              <div className={`toggle-track ${comparePinFirst ? 'on' : ''}`} onClick={() => setComparePinFirst(!comparePinFirst)}>
                <div className="toggle-knob"></div>
              </div>
            </div>

            {/* Appearance / Theme */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.appearance.title', 'Erscheinungsbild')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.appearance.desc', 'Wähle zwischen dunklem und hellem Design oder folge dem System.')}</p>
              </div>
              <div className="relative flex items-center">
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as 'dark' | 'light' | 'system')}
                  className="bg-app-deepest border border-app-border rounded-lg px-3 py-1.5 text-xs text-txt-primary focus:outline-none focus:border-accent cursor-pointer appearance-none pr-7 font-medium"
                >
                  <option value="system">{t('general.appearance.system', 'System')}</option>
                  <option value="dark">{t('general.appearance.dark', 'Dunkel')}</option>
                  <option value="light">{t('general.appearance.light', 'Hell')}</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-txt-tertiary absolute right-2.5 pointer-events-none" />
              </div>
            </div>

            {/* Shortcut Preset */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('general.shortcutPreset.title', 'Tastaturkürzel-Schema')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.shortcutPreset.desc', 'Wähle zwischen dem Lightroom-Standard oder darktable-kompatiblen Shortcuts.')}</p>
              </div>
              <div className="relative flex items-center">
                <select
                  value={shortcutPreset}
                  onChange={(e) => setShortcutPreset(e.target.value as 'lightroom' | 'darktable')}
                  className="bg-app-deepest border border-app-border rounded-lg px-3 py-1.5 text-xs text-txt-primary focus:outline-none focus:border-accent cursor-pointer appearance-none pr-7 font-medium"
                >
                  <option value="lightroom">{t('general.shortcutPreset.lightroom', 'Lightroom (Standard)')}</option>
                  <option value="darktable">{t('general.shortcutPreset.darktable', 'darktable')}</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-txt-tertiary absolute right-2.5 pointer-events-none" />
              </div>
            </div>

            {/* Default Preview for RAW+JPEG Stacks */}
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-txt-primary">{t('general.stackDefaultMaster.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('general.stackDefaultMaster.desc')}</p>
              </div>
              <div className="flex items-center bg-app-deepest border border-app-border rounded-lg p-0.5 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setStackDefaultMaster('raw')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    stackDefaultMaster === 'raw'
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-txt-secondary hover:text-txt-primary'
                  }`}
                >
                  {t('general.stackDefaultMaster.raw')}
                </button>
                <button
                  type="button"
                  onClick={() => setStackDefaultMaster('jpeg')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    stackDefaultMaster === 'jpeg'
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-txt-secondary hover:text-txt-primary'
                  }`}
                >
                  {t('general.stackDefaultMaster.jpeg')}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Sidecar Format & Coexistence (.rrdata / .xmp) */}
        <div id="settings-sidecar" className="scroll-mt-6">
          <SidecarSettingsCard />
        </div>

        {/* Standard Metadata & Copyright (Editorial) */}
        <div id="settings-editorial" className="scroll-mt-6">
          <EditorialSettingsCard />
        </div>

        {/* Disk cache: location, size limit, clear */}
        <div id="settings-cache" className="scroll-mt-6">
          <CacheSettingsCard isActive={isActive} />
        </div>

        {/* Data Safety & File Operations */}
        <div id="settings-safety" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-app-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-txt-secondary" />
              <div>
                <h3 className="text-sm font-semibold text-txt-primary">{t('fileOps.title', 'Datensicherheit & Dateioperationen')}</h3>
                <p className="text-xs text-txt-secondary mt-0.5">{t('fileOps.subtitle', 'Sicherheitsbarrieren für das Löschen und Verwalten von Verzeichnissen')}</p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-app-border">
            {/* Switch 1: Ordner-Löschfunktionen aktivieren */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div className="max-w-md">
                <p className="text-sm text-txt-primary">{t('fileOps.enableFolderDeletion.title', 'Ordner-Löschfunktionen aktivieren')}</p>
                <p className="text-xs text-txt-tertiary mt-0.5">{t('fileOps.enableFolderDeletion.desc', 'Ermöglicht das Vormerken oder Löschen kompletter Ordner in der Seitenleiste. Im deaktivierten Zustand sind Löschoptionen für Verzeichnisse vollständig geschützt.')}</p>
              </div>
              <div 
                className={`toggle-track ${enableFolderDeletion ? 'on' : ''}`} 
                onClick={() => setEnableFolderDeletion(!enableFolderDeletion)}
              >
                <div className="toggle-knob"></div>
              </div>
            </div>

            {/* Switch 2: Direktes Löschen ohne Vormerkung erlauben */}
            <div className={`px-5 py-4 flex items-center justify-between transition-opacity ${
              !enableFolderDeletion ? 'opacity-40 cursor-not-allowed select-none' : ''
            }`}>
              <div className="max-w-md">
                <p className="text-sm text-txt-primary">{t('fileOps.allowDirectFolderDeletion.title', 'Direktes Löschen ohne Vormerkung erlauben')}</p>
                <p className="text-xs text-txt-tertiary mt-0.5">{t('fileOps.allowDirectFolderDeletion.desc', 'Wenn aktiv, löscht das Kontextmenü einen Ordner sofort nach Bestätigung. Standardmäßig werden Ordner im sicheren 2-Stufen-Verfahren zuerst zum Löschen vorgemerkt.')}</p>
              </div>
              <div 
                className={`toggle-track ${(enableFolderDeletion && allowDirectFolderDeletion) ? 'on' : ''} ${
                  !enableFolderDeletion ? 'pointer-events-none' : 'cursor-pointer'
                }`} 
                onClick={() => {
                  if (enableFolderDeletion) {
                    setAllowDirectFolderDeletion(!allowDirectFolderDeletion);
                  }
                }}
              >
                <div className="toggle-knob"></div>
              </div>
            </div>
          </div>
        </div>

        {/* View GPS Location in */}
        <div id="settings-gps" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-app-border flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-txt-primary flex items-center gap-2">
                <MapPin className="w-4 h-4 text-txt-secondary" />
                {t('gps.title')}
              </h3>
              <p className="text-xs text-txt-secondary mt-0.5">{t('gps.subtitle')}</p>
            </div>
          </div>
          <div className="p-5 space-y-3">
            <label className="flex items-center gap-3 cursor-pointer group select-none">
              <input
                type="radio"
                name="gpsMapProvider"
                value="google"
                checked={gpsMapProvider === 'google'}
                onChange={() => setGpsMapProvider('google')}
                className="w-4 h-4 text-accent border-app-border focus:ring-accent focus:ring-offset-0 bg-transparent cursor-pointer accent-accent"
              />
              <span className="text-sm text-txt-primary group-hover:text-accent transition-colors font-medium">
                {t('gps.googleMaps')}
              </span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer group select-none">
              <input
                type="radio"
                name="gpsMapProvider"
                value="osm"
                checked={gpsMapProvider === 'osm'}
                onChange={() => setGpsMapProvider('osm')}
                className="w-4 h-4 text-accent border-app-border focus:ring-accent focus:ring-offset-0 bg-transparent cursor-pointer accent-accent"
              />
              <span className="text-sm text-txt-primary group-hover:text-accent transition-colors font-medium">
                {t('gps.openStreetMap')}
              </span>
            </label>
          </div>
        </div>

        {/* Software Updates Section */}
        <div id="settings-updates" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-app-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-txt-secondary" />
              <div>
                <h3 className="text-sm font-semibold text-txt-primary">{t('updates.title')}</h3>
                <p className="text-xs text-txt-secondary mt-0.5">{t('updates.subtitle')}</p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-txt-tertiary bg-app-deepest px-2 py-0.5 rounded border border-app-border">
              v{buildInfo.version} (Build {buildInfo.buildNumber})
            </span>
          </div>

          <div className="divide-y divide-app-border">
            {/* Switch 1: Automatically check for updates */}
            <div className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-sm text-txt-primary">{t('updates.checkAutomatically.title')}</p>
                <p className="text-xs text-txt-tertiary">{t('updates.checkAutomatically.desc')}</p>
              </div>
              <div 
                className={`toggle-track ${checkForUpdates ? 'on' : ''}`} 
                onClick={() => setCheckForUpdates(!checkForUpdates)}
              >
                <div className="toggle-knob"></div>
              </div>
            </div>

            {/* Switch 2: Include beta releases */}
            <div className={`px-5 py-4 flex items-center justify-between transition-opacity ${
              (!checkForUpdates || !isCurrentBeta) ? 'opacity-40 cursor-not-allowed select-none' : ''
            }`}>
              <div>
                <p className="text-sm text-txt-primary">{t('updates.includeBeta.title')}</p>
                <p className="text-xs text-txt-tertiary">
                  {!isCurrentBeta 
                    ? t('updates.includeBeta.onlyBetaNotice') 
                    : t('updates.includeBeta.desc')}
                </p>
              </div>
              <div 
                className={`toggle-track ${(checkForUpdates && isCurrentBeta && includeBetaUpdates) ? 'on' : ''} ${
                  (!checkForUpdates || !isCurrentBeta) ? 'pointer-events-none' : 'cursor-pointer'
                }`} 
                onClick={() => {
                  if (checkForUpdates && isCurrentBeta) {
                    setIncludeBetaUpdates(!includeBetaUpdates);
                  }
                }}
              >
                <div className="toggle-knob"></div>
              </div>
            </div>

            {/* Manual Check Button & Result */}
            <div className="px-5 py-4 flex items-center justify-between bg-app-deepest/30">
              <div className="text-xs">
                {isChecking ? (
                  <span className="text-txt-secondary flex items-center gap-1.5 animate-pulse">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-accent" />
                    {t('updates.checking')}
                  </span>
                ) : lastCheckResult?.hasUpdate && lastCheckResult.latestRelease ? (
                  <div className="flex items-center gap-2">
                    <span className="text-amber-400 font-medium flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      {t('updates.updateAvailable', { tag: lastCheckResult.latestRelease.tag_name })}
                    </span>
                    <button
                      onClick={() => openUrl(lastCheckResult.latestRelease!.html_url)}
                      className="px-2 py-0.5 rounded text-[11px] font-semibold bg-accent text-white hover:bg-accent/90 transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <span>{t('updates.download')}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                ) : lastCheckResult && !lastCheckResult.hasUpdate && !lastCheckResult.error ? (
                  <span className="text-success flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('updates.upToDate', { version: buildInfo.version })}
                  </span>
                ) : lastCheckResult?.error ? (
                  <span className="text-danger flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {t('updates.checkError', { error: lastCheckResult.error })}
                  </span>
                ) : (
                  <span className="text-txt-tertiary">
                    {t('updates.currentVersion', { version: buildInfo.version, build: buildInfo.buildNumber })}
                  </span>
                )}
              </div>

              <button
                disabled={isChecking}
                onClick={() => checkNow(true)}
                className="px-3 py-1.5 rounded-lg border border-app-border hover:bg-app-hover text-xs font-medium text-txt-primary flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>{t('updates.checkNow')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Guided Tour Section */}
        <div id="settings-tour" className="scroll-mt-6 bg-app-card border border-app-border rounded-xl overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center flex-shrink-0">
                <Compass className="w-5 h-5 text-accent" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-txt-primary">{t('tour.title', tOnboarding('settings.title', 'Geführte Einführung'))}</h3>
                <p className="text-xs text-txt-secondary mt-0.5 max-w-xl">
                  {t('tour.description', tOnboarding('settings.description', 'Starte die interaktive Tour durch RapidReady jederzeit erneut, um alle Arbeitsbereiche und Tastenkürzel kennenzulernen.'))}
                </p>
              </div>
            </div>

            <button
              onClick={() => useOnboardingStore.getState().startTour('replay')}
              className="px-3.5 py-2 rounded-lg bg-app-panel hover:bg-app-hover border border-app-border hover:border-accent/40 text-xs font-semibold text-txt-primary hover:text-accent transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-98 flex-shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-accent" />
              <span>{t('tour.replayButton', tOnboarding('settings.replayButton', 'Tour erneut starten'))}</span>
            </button>
          </div>
        </div>

        </div>
      </div>
    </div>
  );
}
