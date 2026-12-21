import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import {
  SectionHeading,
  SubHeading,
  DocParagraph,
  DocList,
  DocListItem,
  DocTable,
  Kbd,
  TipBox,
} from '../HelpShared';

export function HelpExport() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <div>
      <SectionHeading
        title={
          isEn
            ? 'Export Engine (Photo Book, Web & Selection)'
            : 'Export-Engine (Fotobuch, Web & Auswahl)'
        }
        subtitle={
          isEn
            ? 'Export collections or any direct selection as real files, sequentially numbered, and enforce exact order using synthetic linear EXIF timestamps.'
            : 'Sammlungen oder beliebige Auswahl direkt als echte Dateien exportieren, fortlaufend nummerieren und per EXIF-Zeitsynthese die exakte Reihenfolge erzwingen.'
        }
      />

      <SubHeading
        title={isEn ? 'Export Selection Directly' : 'Auswahl direkt exportieren'}
        badge="v0.9"
      />
      <DocParagraph>
        {isEn ? (
          <>
            You no longer need to create a collection first to export photos. Select one or more
            images and open the export dialog via the right-click context menu, the toolbar{' '}
            <strong>Share</strong> menu, or <Kbd keys={['Cmd', 'Shift', 'E']} />.
          </>
        ) : (
          <>
            Für einen schnellen Export musst Du keine Sammlung mehr anlegen. Markiere ein oder
            mehrere Fotos und öffne den Export-Dialog über das Rechtsklick-Kontextmenü, das{' '}
            <strong>Teilen</strong>-Menü in der Toolbar oder per <Kbd keys={['Cmd', 'Shift', 'E']} />.
          </>
        )}
      </DocParagraph>
      <DocList>
        <DocListItem label={isEn ? 'Same Export Dialog:' : 'Identischer Export-Dialog:'}>
          {isEn
            ? 'All format, resolution, JPEG quality, metadata, and sequential naming options work identically to collection exports.'
            : 'Alle Optionen für Größe, JPEG-Qualität, Metadaten und Sequenz-Benennung funktionieren exakt wie beim Sammlungs-Export.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Smart RAW+JPEG Stacks & Videos:' : 'Smarte RAW+JPEG-Stapel & Videos:'}>
          {isEn
            ? 'For RAW+JPEG stacks, RapidReady automatically exports exactly one optimal JPEG/derivative per stack (never duplicates). Video files in the selection are skipped cleanly.'
            : 'Bei RAW+JPEG-Stapeln exportiert RapidReady automatisch genau ein optimales JPEG bzw. Derivat pro Stapel (keine Duplikate). Videos in der Auswahl werden sauber übersprungen.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Export with RapidRAW Edits:' : 'Export mit RapidRAW-Bearbeitungen:'}>
          {isEn ? (
            <>
              With <strong>Apply RapidRAW edits</strong>, RapidRAW renders the photos with their edits in the
              background, one photo at a time (for RAW+JPEG stacks, the RAW). Destination, size, JPEG quality
              and naming work as usual; you can choose whether to keep the metadata. The option only appears
              when RapidRAW (1.6.0 or newer) is set as your RAW developer and installed. If the export stops
              because of a GPU error, set the processing backend in RapidRAW&apos;s settings to Auto and
              restart RapidRAW.
            </>
          ) : (
            <>
              Mit <strong>„RapidRAW-Bearbeitungen übernehmen“</strong> rendert RapidRAW die Fotos im
              Hintergrund nacheinander mit Deinen Bearbeitungen (bei RAW+JPEG-Stapeln das RAW). Zielordner,
              Größe, JPEG-Qualität und Benennung funktionieren wie gewohnt, die Metadaten kannst Du wahlweise
              behalten. Die Option erscheint nur, wenn RapidRAW (ab 1.6.0) als RAW-Entwickler eingestellt
              und installiert ist. Bricht der Export wegen eines GPU-Fehlers ab, stelle in den
              RapidRAW-Einstellungen das Verarbeitungs-Backend auf „Auto“ und starte RapidRAW neu.
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading title={isEn ? 'Naming, Presets & Quality' : 'Benennung, Größen & Qualität'} />
      <DocList>
        <DocListItem label={isEn ? 'Custom Order as File Sequence:' : 'Manuelle Reihenfolge als Sequenz:'}>
          {isEn ? (
            <>
              Export with sequential numbering (e.g. <code>001_Vacation.jpg</code> or{' '}
              <code>0001_IMG_4821.jpg</code>). RapidReady automatically calculates the required
              padding (<code>001–999</code> or <code>0001–9999</code>) based on the photo count.
            </>
          ) : (
            <>
              Exportiere mit fortlaufender Nummerierung (z. B. <code>001_Urlaub.jpg</code> oder{' '}
              <code>0001_IMG_4821.jpg</code>). RapidReady ermittelt die benötigten Stellen (
              <code>001–999</code> bzw. <code>0001–9999</code>) vollautomatisch passend zur
              Fotoanzahl.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'JPEG Quality Control:' : 'JPEG-Qualitätskontrolle:'}>
          {isEn
            ? 'When resizing, use the slider to finely tune JPEG compression quality (default: 90%) to balance file size and sharpness.'
            : 'Bei der Verkleinerung bestimmst Du per Schieberegler stufenlos die gewünschte JPEG-Qualität (Standard: 90%) für die optimale Balance aus Dateigröße und Schärfe.'}
        </DocListItem>
      </DocList>

      <DocTable
        headers={[isEn ? 'Preset' : 'Vorgabe', isEn ? 'Size & Use Case' : 'Größe & Zweck']}
        rows={[
          {
            cells: [
              <strong key="p" className="text-txt-primary">{isEn ? 'Full Resolution' : 'Volle Auflösung'}</strong>,
              isEn ? 'Lossless copy for print & archiving' : 'Verlustfreie Kopie für Druck & Archiv',
            ],
          },
          {
            cells: [
              <strong key="p" className="text-txt-primary">4K Ultra HD</strong>,
              isEn ? '3840 px long edge for TV & large displays' : '3840 px lange Kante für TV & Displays',
            ],
          },
          {
            cells: [
              <strong key="p" className="text-txt-primary">Web Standard</strong>,
              isEn ? '2048 px long edge for cloud & WordPress' : '2048 px lange Kante für Cloud & WordPress',
            ],
          },
          {
            cells: [
              <strong key="p" className="text-txt-primary">{isEn ? 'Compact' : 'Kompakt'}</strong>,
              isEn ? '1024 px long edge for email & chat' : '1024 px lange Kante für E-Mail & Chat',
            ],
          },
        ]}
      />

      <SubHeading title={isEn ? 'Why Linear EXIF Time Synthesis (+10s) Matters' : 'Warum lineare EXIF-Zeitsynthese (+10s) entscheidend ist'} />
      <DocParagraph>
        {isEn ? (
          <>
            Many photo book layout tools (e.g. CEWE, Pixum, Saal Digital) and cloud photo services
            (Apple Photos, Google Photos, web galleries) <strong>ignore file names</strong> and
            strictly sort photos by internal EXIF capture timestamps. If you manually rearranged
            photos, those tools would otherwise destroy your curation.
          </>
        ) : (
          <>
            Viele Fotobuch-Assistenten (z. B. CEWE, Pixum, Saal Digital) und Cloud-Dienste (Apple
            Fotos, Google Fotos, Web-Galerien) <strong>ignorieren Dateinamen</strong> und sortieren
            Fotos grundsätzlich nach dem internen EXIF-Aufnahmedatum. Eine manuelle Reihenfolge
            würde dort sonst verloren gehen.
          </>
        )}
      </DocParagraph>
      <DocParagraph className="mt-2">
        {isEn ? (
          <>
            With <strong>&quot;Generate Linear EXIF Timestamps&quot;</strong> enabled, RapidReady
            writes strictly ascending capture timestamps in 10-second intervals into every exported
            file — keeping your exact curated order intact across every program and cloud album.
          </>
        ) : (
          <>
            Mit aktivierter Option <strong>„Lineare EXIF-Aufnahmedaten erzeugen“</strong> schreibt
            RapidReady in 10-Sekunden-Schritten streng aufsteigende Aufnahmezeiten in jede
            exportierte Datei — so bleibt Deine kuratierte Reihenfolge in allen Programmen und
            Cloud-Alben exakt erhalten.
          </>
        )}
      </DocParagraph>

      <TipBox title={isEn ? 'Live Filename Preview' : 'Live-Dateinamen-Vorschau'}>
        {isEn ? (
          <>
            Directly in the export dialog, you see a live preview of the first two generated
            filenames (e.g. <code>1. Photobook_001.jpg • 2. Photobook_002.jpg</code>) before
            clicking Start.
          </>
        ) : (
          <>
            Direkt im Export-Dialog siehst Du eine Live-Vorschau der ersten beiden Dateinamen (z. B.{' '}
            <code>1. Fotobuch_001.jpg • 2. Fotobuch_002.jpg</code>), bevor Du den Export startest.
          </>
        )}
      </TipBox>
    </div>
  );
}
