import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import {
  SectionHeading,
  SubHeading,
  DocParagraph,
  DocList,
  DocListItem,
  TipBox,
} from '../HelpShared';

export function HelpGeneral() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <div>
      <SectionHeading
        title={isEn ? 'General, Appearance & Startup' : 'Allgemein, Erscheinungsbild & Startverhalten'}
        subtitle={
          isEn
            ? 'Customize theme mode, startup view, folder/photo persistence, compare defaults, language, and stack behavior.'
            : 'Passe Design-Modus, Startansicht, Ordner-/Foto-Persistenz, Vergleichs-Standard, Sprache und Stapel-Verhalten an.'
        }
      />

      <SubHeading title={isEn ? 'Appearance & Language' : 'Erscheinungsbild & Sprache'} />
      <DocList>
        <DocListItem label={isEn ? 'Appearance (Dark, Light & System):' : 'Erscheinungsbild (Dunkel, Hell & System):'}>
          {isEn
            ? 'Under Settings → General, choose between Dark (Default), Light, and System. System mode automatically follows your operating system theme, including the native window title bar.'
            : 'Unter Einstellungen → Allgemein wählst Du zwischen Dunkel (Standard), Hell und System. Der System-Modus folgt automatisch dem Betriebssystem-Design inkl. nativer Fenster-Titelleiste.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Language & Native Menus (EN / DE):' : 'Sprache & native Menüs (DE / EN):'}>
          {isEn
            ? 'Switch between English and German at the top of Settings. Both the app interface and the native OS application menu bar update live.'
            : 'Wechsle ganz oben in den Einstellungen zwischen Deutsch und Englisch. Sowohl die Oberfläche als auch die native Betriebssystem-Menüleiste werden sofort live umgestellt.'}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'Startup & Persistence' : 'Startverhalten & Persistenz'} />
      <DocList>
        <DocListItem label={isEn ? 'Remember Last Folder & Photo (Default: OFF):' : 'Letzten Ordner & Foto merken (Standard: AUS):'}>
          {isEn
            ? 'When enabled, RapidReady automatically reopens the last selected subfolder (expanding its parent folders in the sidebar tree) and selects the last active photo on startup. If the folder or photo was deleted or moved, RapidReady falls back cleanly without error.'
            : 'Wenn aktiviert, öffnet RapidReady nach einem Neustart automatisch wieder den zuletzt ausgewählten Unterordner (inkl. Aufklappen übergeordneter Ordner im Baum) und selektiert das zuletzt aktive Foto. Fehlt der Ordner oder das Foto, fällt die App still auf die Standardansicht zurück.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Remember Last Library View (Default: OFF):' : 'Letzte Bibliotheksansicht merken (Standard: AUS):'}>
          {isEn
            ? 'Restores the last used view mode (Grid, Calendar, Loupe, or Full-Window) on startup — intentionally using the borderless in-app Full-Window rather than OS fullscreen, with automatic fallback to Grid if the archive is empty or offline.'
            : 'Stellt nach einem Neustart die zuletzt genutzte Ansicht (Raster, Kalender, Lupe oder Vollbildfenster) wieder her — bewusst als randloses In-App-Vollbildfenster (kein OS-Fullscreen) und mit automatischem Fallback auf das Raster, falls das Archiv leer oder offline ist.'}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'Viewing Defaults' : 'Anzeige-Standards'} />
      <DocList>
        <DocListItem label={isEn ? 'Default Preview for RAW+JPEG Stacks:' : 'Standard-Vorschau bei RAW+JPEG-Stapeln:'}>
          {isEn
            ? 'Choose whether stacked RAW+JPEG pairs default to RAW (Default) or JPEG / Derivative (preferring developed subfolder derivatives over companion camera JPEGs) across Grid, Filmstrip, Inspector, Loupe, and Fullscreen.'
            : 'Lege fest, ob gestapelte RAW+JPEG-Paare standardmäßig als RAW (Standard) oder als JPEG / Derivat (entwickelte Unterordner-Derivate vor Kamera-JPEG) in Raster, Filmstreifen, Inspektor, Lupe und Vollbild angezeigt werden.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Default Reference Pin in Compare View:' : 'Standard-Referenz-Pin in der Vergleichsansicht:'}>
          {isEn
            ? 'When enabled under Settings → General, the Compare View keeps the left reference photo pinned by default so arrow keys step through candidates in the other slot. You can always toggle the pin live inside Compare View.'
            : 'Wenn unter Einstellungen → Allgemein aktiviert, hält die Vergleichsansicht standardmäßig das linke Referenzfoto fixiert, sodass Du mit den Pfeiltasten rechts durch die Kandidaten blätterst. Der Pin lässt sich in der Vergleichsansicht jederzeit direkt umschalten.'}
        </DocListItem>
      </DocList>

      <DocParagraph className="mt-3 text-txt-tertiary">
        {isEn
          ? 'Note: Changes take effect immediately and are stored locally for future launches.'
          : 'Hinweis: Alle Änderungen greifen sofort und werden lokal für künftige Programmstarts gespeichert.'}
      </DocParagraph>

      <TipBox title={isEn ? 'Always Start in Import Mode' : 'Immer im Import-Modus starten'}>
        {isEn
          ? 'If you primarily ingest new SD cards when launching RapidReady, enable "Always start in Import Mode" under Settings → General.'
          : 'Wenn Du beim Starten von RapidReady meistens direkt neue SD-Karten einliest, aktiviere unter Einstellungen → Allgemein die Option „Immer im Import-Modus starten“.'}
      </TipBox>
    </div>
  );
}
