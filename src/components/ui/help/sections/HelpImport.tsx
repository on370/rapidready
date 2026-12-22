import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import {
  SectionHeading,
  SubHeading,
  DocParagraph,
  DocList,
  DocListItem,
  DocTable,
  StepRow,
  TipBox,
  InfoBox,
} from '../HelpShared';

export function HelpImport() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <div>
      <SectionHeading
        title={isEn ? 'Fast Import & Folder Profiles' : 'Schneller Import & Ordner-Profile'}
        subtitle={
          isEn
            ? 'Ingest photos from memory cards or hard drives, organize by date, optionally write a second backup copy, and assign directly to collections.'
            : 'Fotos von Speicherkarten oder Festplatten einlesen, nach Datum ordnen, optional eine zweite Sicherungskopie anlegen und direkt Sammlungen zuweisen.'
        }
      />

      <SubHeading title={isEn ? 'The 3-Step Import Workflow' : 'Der 3-Schritte-Import-Workflow'} />
      <div className="divide-y divide-app-border/40 my-1">
        <StepRow
          step={1}
          title={isEn ? 'Select Source & Scan' : 'Quelle auswählen & scannen'}
          description={
            isEn
              ? 'Connected SD cards and USB drives are automatically detected in the left sidebar. Alternatively, browse any folder on your computer. A single click starts the fast preview scan.'
              : 'Eingesteckte SD-Karten und USB-Sticks werden in der linken Leiste automatisch erkannt. Alternativ kannst Du jeden beliebigen Ordner Deines Computers durchsuchen. Ein Klick startet den schnellen Vorschauscan.'
          }
        />
        <StepRow
          step={2}
          title={isEn ? 'Destination Structure & Album' : 'Zielstruktur & Album festlegen'}
          description={
            isEn
              ? 'Choose your target folder on your hard drive, the folder date pattern (e.g. Year/Date), an optional backup drive, and an album to add the photos to.'
              : 'Wähle das Zielverzeichnis auf Deiner Festplatte, das Ordner-Datumsformat (z. B. Jahr/Datum), optional ein zweites Sicherungsziel und ein Zielalbum.'
          }
        />
        <StepRow
          step={3}
          title={isEn ? 'Run Import & Confirmation' : 'Import ausführen & Bestätigung'}
          description={
            isEn
              ? 'Photos and their matching RAW sidecar files are safely copied. Once completed, you have direct access to the imported photos or can jump straight into the target album.'
              : 'Die Bilder und deren RAW-Begleitdateien werden sicher kopiert. Nach Abschluss hast Du direkten Zugriff auf die importierten Fotos oder kannst sofort in das Zielalbum wechseln.'
          }
        />
      </div>

      <SubHeading title={isEn ? 'Import Capabilities' : 'Wichtige Import-Funktionen'} />
      <DocList>
        <DocListItem label={isEn ? 'Automatic Media Detection:' : 'Automatische Medien-Erkennung:'}>
          {isEn
            ? 'RapidReady monitors the system for newly connected memory cards and cameras. Free and used storage space is clearly displayed.'
            : 'RapidReady überwacht das System auf neu angeschlossene Speicherkarten und Kameras. Freier und belegter Speicherplatz werden übersichtlich dargestellt.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Reusable Import Profiles:' : 'Wiederverwendbare Import-Profile:'}>
          {isEn
            ? 'Save your preferred destination paths and date formats as profiles (e.g. "Sony A7 IV – Client Jobs" or "Vacation & Travel"). One click restores all parameters.'
            : 'Speichere Deine bevorzugten Zielpfade und Datumsformate als Profil ab (z. B. „Sony A7 IV – Aufträge“ oder „Urlaub & Reise“). Ein Klick stellt alle Parameter wieder her.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Direct Collection Assignment:' : 'Direkte Sammlungs-Zuweisung:'}>
          {isEn
            ? 'Assign imported photos to an existing album right during ingest, or create a new album on the fly.'
            : 'Weise importierte Fotos direkt beim Einlesen einem bestehenden Album zu oder erstelle on-the-fly ein neues Album.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Smart "Last Import" Collection:' : 'Sammlung „Letzter Import“:'}>
          {isEn
            ? 'Regardless of target folder or album assignment, RapidReady always tracks the photos from your most recent import in an automatic virtual collection.'
            : 'Unabhängig von Zielordner oder Sammlungszuweisung merkt sich RapidReady stets die Fotos des letzten Imports in einer automatischen virtuellen Sammlung.'}
        </DocListItem>
      </DocList>

      <SubHeading
        title={isEn ? 'Second Copy / Backup Destination' : 'Zweite Kopie / Backup-Ziel'}
        badge="v0.9"
      />
      <DocParagraph>
        {isEn
          ? 'During import, you can optionally mirror every file to a second destination drive or folder in the exact same single-read pass — your SD card is only read once, saving time and wear.'
          : 'Beim Import lässt sich optional ein zweites Zielverzeichnis bzw. Laufwerk aktivieren. Jede Datei wird im selben Single-Read-Durchgang parallel mitgeschrieben — die SD-Karte wird also nur ein einziges Mal gelesen.'}
      </DocParagraph>
      <DocList>
        <DocListItem label={isEn ? 'Three Folder Modes:' : 'Drei Ordner-Modi:'}>
          {isEn
            ? 'Match the primary destination structure, store in a dated "Import YYYY-MM-DD" folder, or use a custom token pattern (including {type} and {ext}).'
            : 'Wähle zwischen gleicher Struktur wie Primärziel, einem datierten Ordner „Import YYYY-MM-DD“ oder einem eigenen Token-Muster (inkl. {type} und {ext}).'}
        </DocListItem>
        <DocListItem label={isEn ? 'Strict Fault Isolation:' : 'Strikte Fehlerisolation:'}>
          {isEn
            ? 'If the backup drive disconnects, runs full, or encounters a write error, RapidReady logs a clear warning — your primary import always continues safely without aborting.'
            : 'Fehler auf dem Backup-Laufwerk (z. B. voll oder getrennt) werden sauber als Warnung protokolliert, brechen Deinen primären Import aber niemals ab.'}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'Folder Pattern Tokens (Custom Pattern)' : 'Ordner-Muster-Tokens (Eigenes Muster)'} />
      <DocTable
        headers={['Token', isEn ? 'Description' : 'Bedeutung']}
        rows={[
          {
            cells: [
              <code key="t" className="text-accent font-mono text-[12px] whitespace-nowrap">{'{year} {month} {day}'}</code>,
              isEn ? 'Shooting date (e.g. 2026 / 07 / 14)' : 'Aufnahmedatum (z. B. 2026 / 07 / 14)',
            ],
          },
          {
            cells: [
              <code key="t" className="text-accent font-mono text-[12px]">{'{camera}'}</code>,
              isEn ? 'Camera model from EXIF (e.g. Canon_EOS_R8)' : 'Kameramodell aus EXIF (z. B. Canon_EOS_R8)',
            ],
          },
          {
            cells: [
              <code key="t" className="text-accent font-mono text-[12px]">{'{type}'}</code>,
              isEn ? 'Media group: RAW, JPG, VID, or fallback extension' : 'Mediengruppe: RAW, JPG, VID, sonst Endung',
            ],
          },
          {
            cells: [
              <code key="t" className="text-accent font-mono text-[12px]">{'{ext}'}</code>,
              isEn ? 'Uppercase file extension (e.g. CR3, ARW, JPG, MP4)' : 'Dateiendung in Großbuchstaben (z. B. CR3, ARW, JPG, MP4)',
            ],
          },
        ]}
      />

      <TipBox title={isEn ? 'RAW + JPEG & Sidecars as a Unit' : 'RAW + JPEG & Sidecars als Einheit'}>
        {isEn
          ? 'If your camera shoots RAW and JPEG simultaneously or XMP sidecars already exist, RapidReady always treats these matching files as a single logical unit. No metadata file is ever lost during import and copying.'
          : 'Wenn Deine Kamera RAW und JPEG gleichzeitig aufnimmt oder bereits XMP-Sidecar-Dateien existieren, behandelt RapidReady diese zusammengehörigen Dateien immer als logische Einheit. Beim Importieren und Kopieren geht keine Metadaten-Datei verloren.'}
      </TipBox>

      <InfoBox title={isEn ? 'Notice on Windows Default Picture Folder' : 'Hinweis bei Windows-Standardordner'}>
        {isEn
          ? 'If the default "Pictures" folder is selected as the import target, RapidReady displays a subtle hint. You can permanently dismiss this warning using the close button if this is your desired main directory.'
          : 'Wenn als Importziel der Standardordner „Bilder“ aktiv ist, weist RapidReady dezent darauf hin. Du kannst diesen Hinweis über das kleine Kreuz dauerhaft ausblenden, falls dies Dein gewünschter Hauptordner ist.'}
      </InfoBox>
    </div>
  );
}
