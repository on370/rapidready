import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import {
  SectionHeading,
  SubHeading,
  DocParagraph,
  DocList,
  DocListItem,
  Kbd,
  TipBox,
} from '../HelpShared';

export function HelpArchive() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <div>
      <SectionHeading
        title={
          isEn
            ? 'Archive, Scanning & High-Speed Cache'
            : 'Archiv, Scan & High-Speed-Cache'
        }
        subtitle={
          isEn
            ? "Understand RapidReady's two-phase architecture, background SSD caching, and smart archive synchronization."
            : 'Verstehe RapidReadys zweistufige Architektur, den SSD-Cache und die Synchronisierungs-Optionen des Archivs.'
        }
      />

      <SubHeading
        title={
          isEn
            ? 'Two-Phase Architecture (Discovery vs. Caching)'
            : 'Zweistufige Architektur (Dateiscan vs. Cache-Aufbau)'
        }
      />
      <DocParagraph>
        {isEn
          ? 'RapidReady decouples file discovery from thumbnail rendering so you never have to wait before you can start culling:'
          : 'RapidReady trennt die Dateierfassung strikt vom Rendern der Vorschaubilder, damit Du ohne Wartezeit sofort mit dem Sichten beginnen kannst:'}
      </DocParagraph>
      <DocList>
        <DocListItem
          label={isEn ? 'Phase 1 — Instant File Discovery:' : 'Phase 1 — Blitzschneller Dateiscan:'}
        >
          {isEn
            ? 'RapidReady scans your directories at maximum storage speed. Discovered photos appear in the grid immediately and can be reviewed, flagged, and rated right away while the scanner continues in the background.'
            : 'RapidReady liest Verzeichnisse rasend schnell ein. Gefundene Fotos erscheinen sofort im Grid und können sofort gesichtet, bewertet und markiert werden, noch während der Scanner im Hintergrund weiterläuft.'}
        </DocListItem>
        <DocListItem
          label={isEn ? 'Phase 2 — Local High-Speed SSD Cache:' : 'Phase 2 — Lokaler SSD-Cache:'}
        >
          {isEn ? (
            <>
              In the background, high-resolution preview thumbnails and EXIF metadata are indexed
              into a local SQLite database on your internal SSD. Once cached, subsequent launches
              are instantaneous and grid scrolling maintains 60–120 FPS —{' '}
              <strong>even if your NAS is asleep or an external drive is disconnected</strong>.
            </>
          ) : (
            <>
              Parallel werden hochauflösende Thumbnails und EXIF-Metadaten auf die lokale interne
              SSD in eine SQLite-Datenbank geschrieben. Das dauert beim ersten Mal auf großen
              RAW-Archiven etwas, sorgt aber dafür, dass spätere Starts verzögerungsfrei sind und
              das Scrollen mit 60–120 FPS funktioniert —{' '}
              <strong>
                selbst wenn das NAS im Ruhezustand schläft oder die externe Platte getrennt ist
              </strong>
              .
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'Configuring the Disk Cache' : 'Festplatten-Cache konfigurieren'} />
      <DocList>
        <DocListItem
          label={
            isEn
              ? 'Move Cache Location (Settings → Disk Cache):'
              : 'Speicherort verlagern (Einstellungen → Festplatten-Cache):'
          }
        >
          {isEn ? (
            <>
              You can move the cache from your system drive to any fast internal drive (SSD);
              network drives and NAS shares are blocked automatically. When switching, choose
              between <em>Move existing cache</em> (runs in the background after restart while the
              app stays usable) and <em>Start with an empty cache</em>.
            </>
          ) : (
            <>
              Der Cache kann von der Systemplatte auf jedes schnelle interne Laufwerk (SSD) verlegt
              werden (Netzlaufwerke/NAS werden automatisch geblockt). Beim Wechsel wählst Du
              zwischen <em>Vorhandenen Cache verschieben</em> (läuft nach Neustart im Hintergrund,
              die App bleibt nutzbar) und <em>Mit leerem Cache beginnen</em>.
            </>
          )}
        </DocListItem>
        <DocListItem
          label={
            isEn
              ? 'Maximum Cache Size (1–500 GB / Unlimited):'
              : 'Maximale Cache-Größe (1–500 GB / Unbegrenzt):'
          }
        >
          {isEn
            ? 'Prevents large archives from filling up your SSD. When the limit is exceeded, the oldest large previews are automatically removed first, followed by the oldest thumbnails (LRU), and regenerated from the originals on demand.'
            : 'Verhindert, dass große Archive die SSD füllen. Bei Überschreitung werden automatisch zuerst die ältesten großen Vorschauen und danach die ältesten Vorschaubilder entfernt (LRU) und bei Bedarf aus den Originalen neu erzeugt.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Clear Cache:' : 'Cache leeren:'}>
          {isEn
            ? 'Deletes only cached thumbnails and previews — your photos, ratings, and sidecar files (.rrdata / .xmp) remain 100% untouched.'
            : 'Löscht nur Vorschaubilder und Vorschauen — Fotos, Bewertungen und Sidecar-Dateien (.rrdata / .xmp) bleiben zu 100 % unberührt.'}
        </DocListItem>
      </DocList>
      <DocParagraph className="text-txt-tertiary mt-1">
        {isEn
          ? 'Grid thumbnails are stored at a compact 720 px resolution, saving significant disk space while keeping scrolling smooth.'
          : 'Grid-Thumbnails werden kompakt mit maximal 720 px gespeichert — das spart deutlich Speicherplatz und sorgt für flüssiges Scrollen.'}
      </DocParagraph>

      <SubHeading title={isEn ? 'Archive Refresh & Sync Menu' : 'Das Aktualisierungs-Menü'} />
      <DocParagraph>
        {isEn
          ? 'Click the circular refresh icon next to ARCHIVE in the left sidebar to access three targeted update modes:'
          : 'Über das kreisförmige Symbol neben ARCHIV in der linken Seitenleiste stehen drei gezielte Aktualisierungs-Aktionen bereit:'}
      </DocParagraph>
      <DocList>
        <DocListItem
          label={
            <>
              {isEn ? 'Refresh Current Folder' : 'Aktuellen Ordner aktualisieren'}
              <Kbd keys={['F5']} />:
            </>
          }
        >
          {isEn
            ? 'Checks only the currently viewed folder for new, modified, or deleted files (e.g. right after exporting or copying new shots into that folder).'
            : 'Prüft nur den momentan geöffneten Ordner auf neue oder gelöschte Dateien (z. B. wenn gerade ein Karten-Export hineinkopiert wurde).'}
        </DocListItem>
        <DocListItem
          label={
            <>
              {isEn ? 'Synchronize Entire Archive (Delta Sync)' : 'Gesamtes Archiv synchronisieren (Delta-Sync)'}
              <Kbd keys={['Shift', 'F5']} />:
            </>
          }
        >
          {isEn
            ? 'A fast delta sync across your entire archive tree. Reconciles directory changes, new photos, and deleted items without re-rendering existing cached thumbnails.'
            : 'Schneller Delta-Sync über das gesamte Archiv. Gleicht Dateiänderungen, neue Fotos und gelöschte Dateien ab, ohne bestehende Thumbnails neu zu rendern.'}
        </DocListItem>
        <DocListItem
          label={
            isEn
              ? 'Completely Rebuild Archive Index & Cache:'
              : 'Archiv-Index & Cache vollständig neu aufbauen:'
          }
        >
          {isEn
            ? 'Purges the local database and rebuilds all index entries and thumbnails from scratch. Recommended if files were reorganized outside RapidReady or after resolving disk corruption.'
            : 'Bereinigt den Cache komplett und baut Index sowie Vorschauen von Grund auf neu auf (z. B. bei Dateibeschädigungen oder umfassender externer Reorganisation).'}
        </DocListItem>
      </DocList>

      <TipBox
        title={
          isEn
            ? 'Optimized for NAS & Network Drives'
            : 'Optimiert für NAS- & Netzwerkspeicher'
        }
      >
        {isEn
          ? "By separating file discovery and caching all thumbnails onto your local internal SSD, RapidReady eliminates network bottlenecks. Once cached, scrolling through your library is buttery-smooth with zero network latency — and your NAS drives won't have to spin up for every single image you view."
          : 'Durch die Trennung in schnellen Dateiscan und die lokale SSD-Speicherung aller Thumbnails ist RapidReady ideal für langsame NAS-Verbindungen. Nach dem Cache-Aufbau scrollst Du absolut flüssig ohne Netzwerklatenz durch Tausende Bilder — und das NAS muss beim Scrollen nicht mehr für jedes einzelne Foto aufgeweckt werden.'}
      </TipBox>
    </div>
  );
}
