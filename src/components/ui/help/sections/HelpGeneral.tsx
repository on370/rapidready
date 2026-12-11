import { useTranslation } from 'react-i18next';
import { SectionHeading, FeatureCard, TipBox } from '../HelpShared';
import { Palette, FolderOpen, Monitor, Globe, Layers } from 'lucide-react';

export function HelpGeneral() {
  const { i18n } = useTranslation();
  const isEn = i18n.language?.startsWith('en');

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading
        title={isEn ? 'General, Appearance & Startup' : 'Allgemein, Erscheinungsbild & Startverhalten'}
        subtitle={
          isEn
            ? 'Customize theme mode, startup view, folder/photo persistence, language, and stack defaults.'
            : 'Passe Design-Modus, Startansicht, Ordner-/Foto-Persistenz, Sprache und Stapel-Standard an.'
        }
      />

      <div className="grid grid-cols-1 gap-3">
        <FeatureCard
          icon={<Palette className="w-4 h-4" />}
          title={isEn ? 'Appearance (Dark, Light & System)' : 'Erscheinungsbild (Dunkel, Hell & System)'}
        >
          {isEn
            ? 'Under Settings → General, choose between Dark (Default), Light, and System. System mode automatically follows your operating system theme, including the native window title bar.'
            : 'Unter Einstellungen → Allgemein wählst Du zwischen Dunkel (Standard), Hell und System. Der System-Modus folgt automatisch dem Betriebssystem-Design inkl. nativer Fenster-Titelleiste.'}
        </FeatureCard>

        <FeatureCard
          icon={<FolderOpen className="w-4 h-4" />}
          title={
            isEn
              ? 'Remember Last Folder & Photo (Default: OFF)'
              : 'Letzten Ordner & Foto merken (Standard: AUS)'
          }
        >
          {isEn
            ? 'When enabled, RapidReady automatically reopens the last selected subfolder (expanding its parent folders in the sidebar tree) and selects the last active photo on startup. If the folder or photo was deleted or moved, RapidReady falls back cleanly without error.'
            : 'Wenn aktiviert, öffnet RapidReady nach einem Neustart automatisch wieder den zuletzt ausgewählten Unterordner (inkl. Aufklappen übergeordneter Ordner im Baum) und selektiert das zuletzt aktive Foto. Fehlt der Ordner oder das Foto, fällt die App still auf die Standardansicht zurück.'}
        </FeatureCard>

        <FeatureCard
          icon={<Monitor className="w-4 h-4" />}
          title={
            isEn
              ? 'Remember Last Library View (Default: OFF)'
              : 'Letzte Bibliotheksansicht merken (Standard: AUS)'
          }
        >
          {isEn
            ? 'Restores the last used view mode (Grid, Loupe, or Full-Window) on startup — intentionally using the borderless in-app Full-Window rather than OS fullscreen, with automatic fallback to Grid if the archive is empty or offline.'
            : 'Stellt nach einem Neustart die zuletzt genutzte Ansicht (Raster, Lupe oder Vollbildfenster) wieder her — bewusst als randloses In-App-Vollbildfenster (kein OS-Fullscreen) und mit automatischem Fallback auf das Raster, falls das Archiv leer oder offline ist.'}
        </FeatureCard>

        <FeatureCard
          icon={<Layers className="w-4 h-4" />}
          title={
            isEn
              ? 'Default Preview for RAW+JPEG Stacks'
              : 'Standard-Vorschau bei RAW+JPEG-Stapeln'
          }
        >
          {isEn
            ? 'Choose whether stacked RAW+JPEG pairs default to RAW (Default) or JPEG / Derivative (preferring developed subfolder derivatives over companion camera JPEGs) across Grid, Filmstrip, Inspector, Loupe, and Fullscreen.'
            : 'Lege fest, ob gestapelte RAW+JPEG-Paare standardmäßig als RAW (Standard) oder als JPEG / Derivat (entwickelte Unterordner-Derivate vor Kamera-JPEG) in Raster, Filmstreifen, Inspektor, Lupe und Vollbild angezeigt werden.'}
        </FeatureCard>

        <FeatureCard
          icon={<Globe className="w-4 h-4" />}
          title={isEn ? 'Language & Native Menus (EN / DE)' : 'Sprache & native Menüs (DE / EN)'}
        >
          {isEn
            ? 'Switch between English and German at the top of Settings. Both the app interface and the native OS application menu bar update live.'
            : 'Wechsle ganz oben in den Einstellungen zwischen Deutsch und Englisch. Sowohl die Oberfläche als auch die native Betriebssystem-Menüleiste werden sofort live umgestellt.'}
        </FeatureCard>
      </div>

      <TipBox title={isEn ? 'Tip: Always Start in Import Mode' : 'Tipp: Immer im Import-Modus starten'}>
        {isEn
          ? 'If you primarily ingest new SD cards when launching RapidReady, enable "Always start in Import Mode" under Settings → General.'
          : 'Wenn Du beim Starten von RapidReady meistens direkt neue SD-Karten einliest, aktiviere unter Einstellungen → Allgemein die Option „Immer im Import-Modus starten“.'}
      </TipBox>
    </div>
  );
}
