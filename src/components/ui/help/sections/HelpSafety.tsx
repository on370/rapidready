import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import { useSettingsStore, getRawDeveloperDisplayName } from '../../../../stores/settingsStore';
import {
  SectionHeading,
  SubHeading,
  DocList,
  DocListItem,
  Kbd,
  TipBox,
  InfoBox,
} from '../HelpShared';

export function HelpSafety() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);
  const { rawDeveloper, customRawDeveloperPath, shortcutPreset } = useSettingsStore();
  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);
  const openKeys = shortcutPreset === 'darktable' ? ['Shift', 'R'] : ['R'];

  return (
    <div>
      <SectionHeading
        title={
          isEn
            ? 'File Management, Safety & RAW Link'
            : 'Dateiverwaltung, Sicherheit & RAW-Link'
        }
        subtitle={
          isEn
            ? `Safety guardrails preventing data loss, native operating system trash, and seamless handover to ${devName}.`
            : `Sicherheits-Guardrails vor Datenverlust, echter Betriebssystem-Papierkorb und nahtlose Übergabe an ${devName}.`
        }
      />

      <SubHeading title={isEn ? 'Deletion Protection & Recovery' : 'Löschschutz & Wiederherstellung'} />
      <DocList>
        <DocListItem label={isEn ? 'True System Recycle Bin:' : 'Echter System-Papierkorb:'}>
          {isEn
            ? 'When you delete photos or folders in RapidReady, they are never irrevocably purged from disk. Instead, RAW files, JPEGs, and their XMP sidecars are moved to your operating system trash (Windows Recycle Bin or macOS Trash).'
            : 'Wenn Du Fotos oder Ordner in RapidReady löschst, werden sie nicht unwiderruflich von der Festplatte getilgt. Stattdessen wandern die RAW-Dateien, JPEGs und ihre XMP-Sidecars in den regulären Papierkorb Deines Betriebssystems (Windows Papierkorb bzw. macOS Trash).'}
        </DocListItem>
        <DocListItem label={isEn ? 'Safety Guardrails:' : 'Sicherheits-Guardrails:'}>
          {isEn
            ? 'Before any delete operation, RapidReady checks whether the path is a protected system directory (e.g. Desktop, Documents, root drive, or Windows folders). Such locations can never be deleted by accident.'
            : 'RapidReady prüft vor jedem Löschvorgang, ob es sich um geschützte Systemordner (z. B. Desktop, Dokumente, Stammverzeichnisse oder Windows-Ordner) handelt. Solche Pfade können niemals versehentlich gelöscht werden.'}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'External Handover' : 'Übergabe an externe Programme'} />
      <DocList>
        <DocListItem label={isEn ? `Direct Link to ${devName}:` : `Direktlink zu ${devName}:`}>
          {isEn ? (
            <>
              Press <Kbd keys={openKeys} /> at any time to open the currently selected photo directly in{' '}
              <strong>{devName}</strong> for seamless editing.
            </>
          ) : (
            <>
              Drücke jederzeit die Taste <Kbd keys={openKeys} />, um das aktuell ausgewählte Foto sofort in{' '}
              <strong>{devName}</strong> zu öffnen und nahtlos weiterzubearbeiten.
            </>
          )}
        </DocListItem>
        <DocListItem
          label={
            isEn
              ? 'Show in Explorer / Finder / File Manager:'
              : 'Im Explorer / Finder / Dateimanager anzeigen:'
          }
        >
          {isEn ? (
            <>
              Press <Kbd keys={['Cmd', 'Shift', 'F']} /> (or right-click) to open your system file manager
              with the selected photo pre-highlighted.
            </>
          ) : (
            <>
              Mit der Tastenkombination <Kbd keys={['Cmd', 'Shift', 'F']} /> (oder per Rechtsklick) öffnest Du
              den Dateimanager Deines Betriebssystems mit direkt markierter Bilddatei.
            </>
          )}
        </DocListItem>
      </DocList>

      <TipBox title={isEn ? 'Safe Recovery from the Recycle Bin' : 'Sicherer Rückweg aus dem Papierkorb'}>
        {isEn
          ? 'If you ever delete photos by mistake, simply open your Windows Recycle Bin or macOS Trash and choose "Restore". Photos and their metadata sidecars return to their exact original folder.'
          : 'Solltest Du versehentlich Fotos gelöscht haben, öffne einfach den Windows-Papierkorb bzw. macOS-Papierkorb und wähle „Wiederherstellen“. Die Fotos und deren Metadaten-Sidecars landen wieder an ihrem ursprünglichen Platz.'}
      </TipBox>

      <InfoBox title={isEn ? 'Multi-Selection in Folder Tree' : 'Mehrfachauswahl im Verzeichnisbaum'}>
        {isEn ? (
          <>
            In the library folder tree, hold <Kbd keys={['Cmd']} /> to select multiple non-contiguous
            folders at once, or use <Kbd keys={['Shift']} /> to select a contiguous range.
          </>
        ) : (
          <>
            Im Bibliotheks-Ordnerbaum kannst Du mit gedrückter <Kbd keys={['Cmd']} />-Taste mehrere beliebige
            Ordner gleichzeitig auswählen oder mit <Kbd keys={['Shift']} /> einen zusammenhängenden
            Bereich markieren.
          </>
        )}
      </InfoBox>
    </div>
  );
}
