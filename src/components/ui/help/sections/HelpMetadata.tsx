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
  InfoBox,
} from '../HelpShared';

export function HelpMetadata() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <div>
      <SectionHeading
        title={isEn ? 'Metadata, Rights, Dates & GPS' : 'Metadaten, Rechte, Datum & GPS'}
        subtitle={
          isEn
            ? 'EXIF camera parameters, editorial metadata & rights, non-destructive capture date correction, interactive OpenStreetMap geotagging, and batch tags — synchronized in .rrdata and XMP sidecars.'
            : 'EXIF-Kameradaten, redaktionelle Metadaten & Rechte, zerstörungsfreie Aufnahmedatum-Korrektur, interaktives OpenStreetMap-Geotagging und Batch-Tags — synchron gesichert in .rrdata- und XMP-Sidecars.'
        }
      />

      <SubHeading title={isEn ? 'Inspector, Keywords & Editorial Data' : 'Inspektor, Stichwörter & Redaktion'} />
      <DocList>
        <DocListItem label={isEn ? 'File Inspector (Right Sidebar):' : 'Datei-Inspektor (Rechte Leiste):'}>
          {isEn
            ? 'Shows all photographic parameters at a glance: camera model, lens name, aperture, shutter speed, ISO sensitivity, focal length, and capture date.'
            : 'Zeigt alle fotografischen Parameter auf einen Blick: Kameramodell, Objektivbezeichnung, Blende, Verschlusszeit, ISO-Empfindlichkeit, Brennweite und Aufnahmezeitpunkt.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Keywords (Bulk & Batch Tagging):' : 'Stichwörter (Bulk- & Batch-Tagging):'}>
          {isEn ? (
            <>
              Type or paste multiple comma-separated tags at once (e.g.{' '}
              <code>holiday, sun, beach</code> + <Kbd keys={['Enter']} />): RapidReady
              automatically trims spaces, skips empty entries, and deduplicates case-insensitively.
              Autocomplete filters dynamically by the segment after the last comma, and tags apply
              cleanly to single photos, multi-selections, and RAW+JPG stacks.
            </>
          ) : (
            <>
              Mehrere Tags lassen sich in einem Zug per Komma getrennt eingeben oder aus der
              Zwischenablage einfügen (z. B. <code>urlaub, sonne, strand</code> +{' '}
              <Kbd keys={['Enter']} />): Leerzeichen werden automatisch getrimmt, leere Einträge
              entfernt und Duplikate case-insensitiv bereinigt. Das Autocomplete filtert gezielt
              nach dem Segment hinter dem letzten Komma und funktioniert für Einzelbilder, komplette
              Mehrfachauswahlen sowie RAW+JPG-Stacks.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Editorial Metadata & Rights:' : 'Redaktionelle Metadaten & Rechte:'}>
          {isEn ? (
            <>
              Non-destructively edit <strong>Title</strong>, <strong>Description</strong>,{' '}
              <strong>Artist / Creator</strong>, <strong>Copyright</strong> (supporting the dynamic{' '}
              <code>{'{year}'}</code> macro), and <strong>Usage Terms</strong> — for single photos
              or entire batches (showing <code>&lt;different values&gt;</code> when mixed).
              Configure permanent defaults in <strong>Settings</strong> and optionally pre-fill them
              during <strong>Import Step 2</strong>.
            </>
          ) : (
            <>
              Bearbeite <strong>Titel</strong>, <strong>Beschreibung</strong>,{' '}
              <strong>Fotograf / Urheber</strong>, <strong>Copyright-Vermerk</strong> (mit
              dynamischem <code>{'{year}'}</code>-Makro) und <strong>Nutzungsrechte</strong>{' '}
              absolut zerstörungsfrei — einzeln oder im Batch (mit{' '}
              <code>&lt;unterschiedliche Werte&gt;</code>-Anzeige). Hinterlege dauerhafte
              Stammdaten in den <strong>Einstellungen</strong> und übernimm sie geschützt in{' '}
              <strong>Import Schritt 2</strong>.
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'Capture Date Correction & GPS' : 'Aufnahmedatum-Korrektur & GPS'} />
      <DocList>
        <DocListItem label={isEn ? 'GPS & Interactive Map:' : 'GPS & Interaktive Karte:'}>
          {isEn ? (
            <>
              Expand the <strong>OpenStreetMap mini-map preview</strong> directly inside the
              Inspector (with zoom controls and offline fallback). Click the mini-map to open the{' '}
              <strong>internal Map Viewer</strong>, switch seamlessly to{' '}
              <strong>Edit Location</strong>, or launch Google Maps / OpenStreetMap externally as
              configured in Settings. Click the pencil icon to open the unified{' '}
              <strong>Location Editor</strong> with combined{' '}
              <strong>place search &amp; coordinate input</strong> (search cities, addresses, or
              POIs, or paste Google/Apple Maps links &amp; DMS/DD/DMM coordinates), a draggable map
              pin, <strong>multi-selection candidate pins</strong> for 1-click transfer across
              selected photos, and <strong>Remove GPS</strong>. Use the{' '}
              <strong>Copy Location</strong> button next to the coordinates to copy them to your
              clipboard.
            </>
          ) : (
            <>
              Klappe die separate <strong>OpenStreetMap-Mini-Karten-Vorschau</strong> direkt im
              Inspektor auf (inklusive Zoom-Buttons und Offline-Fallback). Ein Klick auf die
              Mini-Karte öffnet den <strong>internen Karten-Viewer</strong> mit nahtlosem Wechsel zu{' '}
              <strong>Standort bearbeiten</strong> oder dem externen Link zu Google Maps /
              OpenStreetMap (konfigurierbar in den Einstellungen). Über das Stift-Symbol öffnest Du
              den <strong>Standort-Editor</strong> mit kombinierter{' '}
              <strong>Ortssuche &amp; Koordinatenzeile</strong> (Städte/Adressen/POIs suchen oder
              Google-/Apple-Maps-Links bzw. DMS/DD/DMM-Koordinaten einfügen), verschiebbarem Pin,{' '}
              <strong>Kandidaten-Pins bei Mehrfachauswahl</strong> zum 1-Klick-Übernehmen auf alle
              markierten Fotos sowie <strong>GPS entfernen</strong>. Über das{' '}
              <strong>Kopieren-Icon</strong> neben den Koordinaten kopierst Du sie direkt in die
              Zwischenablage.
            </>
          )}
        </DocListItem>
        <DocListItem
          label={
            isEn
              ? 'Capture Date Honesty & Archive Relocation:'
              : 'Aufnahmedatum-Korrektur & Archiv-Umzug:'
          }
        >
          {isEn ? (
            <>
              Correct missing or wrong capture dates non-destructively via{' '}
              <strong>Set Date (Scan)</strong> for analog scans or <strong>Time Shift (±)</strong>{' '}
              for out-of-sync multi-camera clocks — stored safely in <code>.rrdata</code> /{' '}
              <code>.xmp</code> sidecars without touching original files. With{' '}
              <strong>1-Click Archive Relocation</strong>, move corrected photos cleanly into their
              matching archive date folder.
            </>
          ) : (
            <>
              Korrigiere fehlende oder verstellte Aufnahmezeiten zerstörungsfrei über{' '}
              <strong>Datum setzen (Scan)</strong> für analoge Scans oder{' '}
              <strong>Zeitversatz (±)</strong> für asynchrone Kamerauhren — sicher gespeichert in{' '}
              <code>.rrdata</code>-/<code>.xmp</code>-Sidecars ohne Veränderung der Originaldateien.
              Per <strong>1-Klick-Archiv-Umzug</strong> verschiebst Du korrigierte Fotos direkt in
              den passenden Datumsordner.
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'XMP & .rrdata Sidecar Synchronization' : 'XMP- & .rrdata-Sidecar-Synchronisation'} />
      <DocParagraph>
        {isEn ? (
          <>
            RapidReady features full bidirectional sidecar synchronization supporting both native{' '}
            <code>.rrdata</code> and industry-standard Adobe <code>.xmp</code> files. Ratings, color
            labels, orientation, flags, editorial fields, capture date overrides, and GPS
            coordinates are preserved non-destructively without touching existing RAW development
            parameters (such as Lightroom <code>crs:*</code> or darktable history). Automatic Single
            Source of Truth (SSoT) resolution relies on filesystem timestamps (<code>mtime</code>),
            ensuring seamless roundtrips across Adobe Lightroom, Capture One, darktable, and Bridge
            — including Olympus <code>.ORF</code> and Capture One <code>.DNG</code>.
          </>
        ) : (
          <>
            RapidReady bietet volle, bidirektionale Sidecar-Synchronisation sowohl für native{' '}
            <code>.rrdata</code>- als auch für Industriestandard-Adobe-<code>.xmp</code>-Dateien.
            Bewertungen, Farblabels, Bildorientierung, Flags, Redaktionsdaten, Datums-Korrekturen
            und GPS-Koordinaten werden absolut zerstörungsfrei gepatcht, ohne vorhandene
            RAW-Entwicklungsparameter (wie Lightroom <code>crs:*</code> oder darktable-Verlaufsstapel)
            zu verändern. Dank automatischer Single Source of Truth (SSoT) via Dateizeitstempel (
            <code>mtime</code>) arbeiten Adobe Lightroom, Capture One, darktable und Bridge nahtlos
            Hand in Hand — inklusive voller Unterstützung für Olympus <code>.ORF</code> und Capture
            One <code>.DNG</code>.
          </>
        )}
      </DocParagraph>

      <SubHeading
        title={isEn ? 'Embedded XMP (Read-Only Fallback)' : 'Eingebettetes XMP (Read-Only Fallback)'}
      />
      <DocParagraph>
        {isEn ? (
          <>
            When a photo does not yet have its own <code>.rrdata</code> or <code>.xmp</code>{' '}
            sidecar, RapidReady automatically reads existing embedded XMP metadata (star ratings,
            picks/rejects, color labels, keywords including hierarchical Lightroom tags,
            title/description/creator/copyright/usage terms, and GPS) from{' '}
            <strong>JPEG, TIFF/DNG/RAW, PNG, CR3/HEIC/AVIF/MP4, and WebP</strong>.
          </>
        ) : (
          <>
            Besitzt ein Foto noch kein eigenes <code>.rrdata</code>- oder <code>.xmp</code>-Sidecar,
            liest RapidReady vorhandene eingebettete XMP-Daten (Sterne, Picks/Rejects, Farblabels,
            Schlagwörter inkl. hierarchischer Lightroom-Tags,
            Titel/Beschreibung/Urheber/Copyright/Lizenz sowie GPS) automatisch aus{' '}
            <strong>JPEG, TIFF/DNG/RAW, PNG, CR3/HEIC/AVIF/MP4 und WebP</strong> aus.
          </>
        )}
      </DocParagraph>
      <DocList>
        <DocListItem label={isEn ? '100% Non-Destructive:' : '100 % Non-Destructive:'}>
          {isEn ? (
            <>
              Original files are <strong>never</strong> modified. The Inspector transparently
              displays an{' '}
              <span className="px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-400 border border-violet-500/30 font-mono text-[10px]">
                Embedded XMP
              </span>{' '}
              badge whenever metadata originates from the image file itself.
            </>
          ) : (
            <>
              Originaldateien werden <strong>niemals</strong> verändert. Im Inspektor zeigt das
              Badge{' '}
              <span className="px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-400 border border-violet-500/30 font-mono text-[10px]">
                Eingebettet (XMP)
              </span>{' '}
              transparent an, woher die Daten stammen.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Seamless Carry-Over on First Edit:' : 'Nahtlose Übernahme beim ersten Edit:'}>
          {isEn ? (
            <>
              As soon as you change a rating, tag, or metadata field in RapidReady, all existing
              embedded values are carried over automatically into your new <code>.rrdata</code> /{' '}
              <code>.xmp</code> sidecar — leaving the original untouched.
            </>
          ) : (
            <>
              Sobald Du im Archiv zum ersten Mal eine Bewertung, ein Tag oder ein Metadatum änderst,
              übernimmt RapidReady alle vorhandenen eingebetteten Werte automatisch in Dein neues{' '}
              <code>.rrdata</code>-/<code>.xmp</code>-Sidecar — die Originaldatei bleibt unberührt.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'One-Time Background Indexing:' : 'Einmalige Katalog-Indexierung:'}>
          {isEn
            ? 'Embedded XMP is indexed once per file into the local catalog database so ratings, colors, and tags appear immediately in the Grid and archive filters (zero extra NAS reads on subsequent startups).'
            : 'Im Hintergrund werden eingebettete XMP-Daten pro Datei genau einmal in die lokale Katalog-Datenbank übernommen, sodass Sterne, Farben und Schlagwörter direkt im Grid und in den Archiv-Filtern erscheinen (0 Extra-NAS-Zugriffe bei Folgestarts).'}
        </DocListItem>
      </DocList>

      <TipBox
        title={
          isEn
            ? 'Seamless Integration with Lightroom, darktable & Capture One'
            : 'Nahtlose Zusammenarbeit mit Lightroom, darktable & Capture One'
        }
      >
        {isEn
          ? 'With configurable sidecar modes (RapidRAW, Dual-Sync, and Standard XMP) and naming conventions (STD vs DT), Adobe Lightroom, Adobe Bridge, Capture One, and darktable recognize your ratings, color codes, tags, rights, and GPS coordinates directly.'
          : 'Dank konfigurierbarer Sidecar-Modi (RapidRAW, Dual-Sync und Standard-XMP) sowie flexibler Dateinamenskonventionen (STD vs DT) erkennen Adobe Lightroom, Adobe Bridge, Capture One und darktable Deine vergebenen Sterne, Farbcodes, Stichwörter, Rechte und GPS-Daten sofort.'}
      </TipBox>

      <InfoBox title={isEn ? 'Fast Tag Filtering in Filter Bar' : 'Schnelle Tag-Filterung in der Filterleiste'}>
        {isEn
          ? 'Use the filter bar in the top center to filter your library by existing tags. Clicking a keyword instantly isolates all matching images.'
          : 'Über die Filterleiste oben in der Mitte kannst Du die Ansicht nach vorhandenen Tags filtern. Ein Klick auf ein Schlagwort isoliert sofort alle Bilder dieses Themas.'}
      </InfoBox>
    </div>
  );
}
