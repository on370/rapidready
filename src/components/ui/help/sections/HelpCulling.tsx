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
  InfoBox,
} from '../HelpShared';

export function HelpCulling() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);

  return (
    <div>
      <SectionHeading
        title={isEn ? 'Culling & Fast Screening' : 'Culling & Schnelles Sichten'}
        subtitle={
          isEn
            ? 'Review, compare, search, and rate thousands of photos in record time — with non-destructive undo/redo and sidecar sync.'
            : 'Tausende Fotos in Rekordzeit sichten, vergleichen, durchsuchen und bewerten — mit Rückgängig/Wiederholen und Sidecar-Sync.'
        }
      />

      <SubHeading
        title={
          isEn
            ? 'The Traffic Light Principle (Picks & Rejects)'
            : 'Das Ampel-Prinzip (Picks & Rejects)'
        }
      />
      <DocParagraph>
        {isEn
          ? 'Instead of tediously comparing every photo, RapidReady uses the proven three-state culling principle:'
          : 'Statt mühsam jedes Foto zu vergleichen, nutzt RapidReady das bewährte Culling-Prinzip aus drei Zuständen:'}
      </DocParagraph>
      <DocTable
        headers={[isEn ? 'State' : 'Zustand', isEn ? 'Key' : 'Taste', isEn ? 'Meaning' : 'Bedeutung']}
        rows={[
          {
            cells: [
              <strong key="s" className="text-emerald-400">
                {isEn ? 'Pick (Keep)' : 'Pick (Auswahl)'}
              </strong>,
              <Kbd key="k" keys={['P']} />,
              isEn
                ? 'Marks favorites and keepers for further editing and export.'
                : 'Markiert Favoriten und gelungene Fotos für die Weiterverarbeitung.',
            ],
          },
          {
            cells: [
              <strong key="s" className="text-red-400">
                {isEn ? 'Reject (Discard)' : 'Reject (Ausschuss)'}
              </strong>,
              <Kbd key="k" keys={['X']} />,
              isEn
                ? 'Marks blurry or misexposed shots to review and purge in one click.'
                : 'Markiert unscharfe oder fehlbelichtete Bilder zum gesammelten Prüfen und Löschen.',
            ],
          },
          {
            cells: [
              <strong key="s" className="text-txt-primary">
                {isEn ? 'Neutral (Unflag)' : 'Neutral (Unflag)'}
              </strong>,
              <Kbd key="k" keys={['U']} />,
              isEn
                ? 'Clears any flag and resets the photo to its neutral state.'
                : 'Entfernt jede Flagge und setzt das Bild in den neutralen Zustand zurück.',
            ],
          },
        ]}
      />

      <SubHeading title={isEn ? 'Core Culling Workflow' : 'Zentrale Culling-Funktionen'} />
      <DocList>
        <DocListItem label={isEn ? 'Auto-Advance:' : 'Auto-Advance (Automatischer Sprung):'}>
          {isEn ? (
            <>
              When enabled in the top toolbar, RapidReady automatically advances to the next photo
              after any rating (<Kbd keys={['P']} />, <Kbd keys={['X']} />, or stars). Keep one hand
              on the keyboard and cull photos in seconds.
            </>
          ) : (
            <>
              Wenn in der oberen Werkzeugleiste aktiv, springt RapidReady nach jeder Bewertung (
              <Kbd keys={['P']} />, <Kbd keys={['X']} /> oder Sternen) automatisch zum nächsten
              Foto. So sichtest Du mit einer Hand auf der Tastatur im Sekundentakt.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Star Ratings (1–5) & Color Labels:' : 'Sterne (1–5) & Farbcodes:'}>
          {isEn ? (
            <>
              Assign star ratings with <Kbd keys={['1']} />–<Kbd keys={['5']} /> (or{' '}
              <Kbd keys={['0']} /> to reset) and color labels with <Kbd keys={['6']} /> (Red),{' '}
              <Kbd keys={['7']} /> (Yellow), <Kbd keys={['8']} /> (Green), <Kbd keys={['9']} />{' '}
              (Blue).
            </>
          ) : (
            <>
              Vergib Sterne mit <Kbd keys={['1']} />–<Kbd keys={['5']} /> (oder <Kbd keys={['0']} />{' '}
              zum Zurücksetzen) und Farbetiketten mit <Kbd keys={['6']} /> (Rot),{' '}
              <Kbd keys={['7']} /> (Gelb), <Kbd keys={['8']} /> (Grün), <Kbd keys={['9']} /> (Blau).
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Detail Loupe & Progressive Zoom:' : 'Detail-Lupe & progressiver Zoom:'}>
          {isEn ? (
            <>
              Press <Kbd keys={['E']} /> or <Kbd keys={['Enter']} /> to open the loupe. Click to
              jump to 100% sharpness check, drag to pan, scroll smoothly with{' '}
              <strong>progressive wheel-zoom steps</strong> starting from actual <em>Fit</em> scale,
              and <strong>double-click left</strong> to reset immediately to <em>Fit</em> (works in
              Loupe, Full Window, and Compare View).
            </>
          ) : (
            <>
              Drücke <Kbd keys={['E']} /> oder <Kbd keys={['Enter']} /> für die Vollbild-Lupe. Ein
              Klick schaltet auf 100-%-Schärfeprüfung, Ziehen verschiebt den Ausschnitt. Das Mausrad
              zoomt mit <strong>feinen, progressiven Schritten</strong> ab der tatsächlichen
              Einpassen-Größe (<em>Fit</em>), und ein <strong>Doppelklick links</strong> setzt sofort
              auf <em>Fit</em> zurück (in Lupe, Vollfenster und Vergleich).
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Calendar (M):' : 'Kalender (M):'}>
          {isEn ? (
            <>
              Press <Kbd keys={['M']} /> to see the photos in view month by month. Click a day to
              select its photos and show them in the grid, or double-click it to open the first one
              in Loupe. Search and filters apply here too.
            </>
          ) : (
            <>
              Drücke <Kbd keys={['M']} />, um die Fotos der aktuellen Ansicht Monat für Monat zu
              sehen. Ein Klick auf einen Tag wählt dessen Fotos aus und zeigt sie im Raster, ein
              Doppelklick öffnet das erste in der Lupe. Suche und Filter gelten auch hier.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Full Window & Slideshow (F):' : 'Vollfenster- & Diashow-Modus (F):'}>
          {isEn ? (
            <>
              Press <Kbd keys={['F']} /> to present photos across the full app window. Toggle an
              automatic slideshow with <Kbd keys={['Space']} /> (2s, 3s, 5s, 10s). HUD and cursor
              auto-hide after 2.5s. Rating keys (<Kbd keys={['P']} />, <Kbd keys={['X']} />,{' '}
              <Kbd keys={['1']} />–<Kbd keys={['5']} />) continue to work with glassmorphism
              feedback.
            </>
          ) : (
            <>
              Drücke <Kbd keys={['F']} /> für die Vollfenster-Darstellung. Mit{' '}
              <Kbd keys={['Space']} /> startest oder pausierst Du die Diashow (2s, 3s, 5s, 10s). HUD
              und Mauszeiger blenden sich nach 2,5 s aus; alle Culling-Tasten (<Kbd keys={['P']} />,{' '}
              <Kbd keys={['X']} />, <Kbd keys={['1']} />–<Kbd keys={['5']} />) funktionieren mit
              Glassmorphism-Feedback weiter.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Smart Filter Bar:' : 'Intelligente Filterleiste:'}>
          {isEn
            ? 'In the top filter bar, isolate "Picks", photos with 3+ stars, or specific color labels in one click — even across thousands of images.'
            : 'In der Filterleiste blendest Du mit einem Klick nur noch „Picks“, Bilder mit 3+ Sternen oder ein bestimmtes Farblabel ein — auch bei tausenden Fotos.'}
        </DocListItem>
      </DocList>

      <SubHeading
        title={isEn ? 'Side-by-Side Compare View' : 'Side-by-Side Vergleichsansicht'}
        badge="v0.9"
      />
      <DocParagraph>
        {isEn ? (
          <>
            Press <Kbd keys={['C']} /> to compare photos side by side in a <strong>2-up</strong> or{' '}
            <strong>2×2</strong> layout. By default, RapidReady shows the active photo with its
            neighbors — or directly compares 2–4 selected images.
          </>
        ) : (
          <>
            Drücke <Kbd keys={['C']} />, um Fotos nebeneinander im <strong>2er-</strong> oder{' '}
            <strong>2×2-Layout</strong> zu vergleichen. Standardmäßig zeigt RapidReady das aktive
            Foto samt Nachbarn — oder direkt 2–4 markierte Bilder.
          </>
        )}
      </DocParagraph>
      <DocList>
        <DocListItem label={isEn ? 'Synchronized 1:1 Zoom & Pan:' : 'Synchronisiertes 1:1 Zoomen & Verschieben:'}>
          {isEn
            ? 'Zoom and pan all slots together (toggleable at any time) and double-click left to reset to Fit.'
            : 'Zoome und verschiebe alle Slots gemeinsam (jederzeit umschaltbar) und setze per Doppelklick links auf Fit zurück.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Active Slot & Pin:' : 'Aktiver Slot & Referenz-Pin:'}>
          {isEn ? (
            <>
              Press <Kbd keys={['Tab']} /> to cycle the active slot. Enable the optional{' '}
              <strong>Reference Pin</strong> (default configurable in Settings) to keep the reference
              shot fixed while stepping through candidates, or use <strong>Swap (⇄)</strong> to
              exchange slots.
            </>
          ) : (
            <>
              Wechsle den aktiven Slot mit <Kbd keys={['Tab']} />. Mit dem optionalen{' '}
              <strong>Referenz-Pin</strong> (Standard in den Einstellungen konfigurierbar) bleibt
              ein Referenzfoto fixiert, während Du Kandidaten durchblätterst; <strong>Tauschen (⇄)</strong>{' '}
              vertauscht die Positionen.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Auto-Advance, Overlays & Filmstrip:' : 'Auto-Advance, Overlays & Filmstreifen:'}>
          {isEn ? (
            <>
              Marking a photo with <Kbd keys={['X']} /> (Reject) advances that slot automatically.
              Focus Peaking (<Kbd keys={['Shift', 'F']} />), AF focus points (<Kbd keys={['A']} />),
              and the bottom filmstrip work directly inside Compare View.
            </>
          ) : (
            <>
              Beim Verwerfen mit <Kbd keys={['X']} /> rückt der Slot automatisch zum nächsten Foto
              weiter. Focus Peaking (<Kbd keys={['Shift', 'F']} />), AF-Messfelder (
              <Kbd keys={['A']} />) und der Filmstreifen stehen direkt im Vergleich bereit.
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading
        title={isEn ? 'Quick Search & Browse By' : 'Schnellsuche & „Durchsuchen nach“'}
        badge="v0.9"
      />
      <DocParagraph>
        {isEn ? (
          <>
            Press <Kbd keys={['Cmd', 'F']} /> or <Kbd keys={['/']} /> to open the compact toolbar
            search bar. Plain words are combined with <strong>AND</strong> across filename, path,
            camera, lens, tags, title, and description. Wrap values containing spaces in quotes
            (e.g. <code>lens:&quot;24-70mm&quot;</code>).
          </>
        ) : (
          <>
            Drücke <Kbd keys={['Cmd', 'F']} /> oder <Kbd keys={['/']} />, um die schlanke Suchleiste
            in der Toolbar zu öffnen. Freitextbegriffe werden per <strong>UND</strong> über
            Dateiname, Pfad, Kamera, Objektiv, Schlagwörter, Titel und Beschreibung verknüpft. Werte
            mit Leerzeichen setzt Du in Anführungszeichen (z. B.{' '}
            <code>lens:&quot;24-70mm&quot;</code>).
          </>
        )}
      </DocParagraph>
      <DocTable
        headers={[isEn ? 'Prefix' : 'Präfix', isEn ? 'Example' : 'Beispiel', isEn ? 'Filters' : 'Filtert nach']}
        rows={[
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">camera:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">camera:&quot;Sony A7&quot;</code>,
              isEn ? 'Camera model' : 'Kameramodell',
            ],
          },
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">lens:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">lens:&quot;24-70mm&quot;</code>,
              isEn ? 'Lens model' : 'Objektivbezeichnung',
            ],
          },
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">iso:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">iso:&gt;=1600</code>,
              isEn ? 'Exact ISO, comparisons, or range (e.g. 800-3200)' : 'Exakte ISO, Vergleich oder Bereich (z. B. 800-3200)',
            ],
          },
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">tag: / kw:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">tag:sunset</code>,
              isEn ? 'Assigned keywords' : 'Vergebene Schlagwörter',
            ],
          },
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">type:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">type:raw</code>,
              isEn ? 'raw, jpg, video, or extension (arw, cr3, dng, …)' : 'raw, jpg, video oder Dateiendung (arw, cr3, dng, …)',
            ],
          },
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">rating:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">rating:&gt;=4</code>,
              isEn ? 'Star rating (0–5 or comparison)' : 'Sterne-Bewertung (0–5 oder Vergleich)',
            ],
          },
          {
            cells: [
              <code key="p" className="text-accent font-mono text-[12px]">date: / taken:</code>,
              <code key="e" className="font-mono text-[11.5px] text-txt-tertiary">date:2026-08</code>,
              isEn ? 'Capture date prefix or substring' : 'Aufnahmedatum (Präfix oder Teilstring)',
            ],
          },
        ]}
      />
      <DocList>
        <DocListItem label={isEn ? 'Browse By (Left Sidebar):' : 'Durchsuchen nach (Linke Seitenleiste):'}>
          {isEn ? (
            <>
              Expand the collapsible <strong>Browse by</strong> section at the bottom of the left
              sidebar to explore cameras, lenses, file types, and tags with live photo counts. A
              single click filters; <Kbd keys={['Cmd']} />+Click combines multiple filters.
            </>
          ) : (
            <>
              Klappe unten in der linken Seitenleiste die Sektion <strong>Durchsuchen nach</strong>{' '}
              auf, um Kameras, Objektive, Dateitypen und Schlagwörter samt Bildzahlen zu erkunden.
              Ein Klick filtert direkt; <Kbd keys={['Cmd']} />+Klick kombiniert mehrere Filter.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Zero-Config Background EXIF Index:' : 'Zero-Config Hintergrund-EXIF-Index:'}>
          {isEn
            ? 'Runs automatically in the background, stores results in SQLite, pauses immediately during scrolling or user interaction (CTSP-friendly), and displays a subtle progress indicator with percentage tooltip on large or NAS archives.'
            : 'Läuft automatisch im Hintergrund, speichert in SQLite, pausiert sofort beim Scrollen oder bei Nutzerinteraktion (CTSP-schonend) und zeigt auf großen oder NAS-Archiven einen dezenten Fortschritts-Indikator mit Tooltip.'}
        </DocListItem>
      </DocList>

      <SubHeading
        title={isEn ? 'Undo & Redo for Culling' : 'Rückgängig & Wiederholen fürs Culling'}
        badge="v0.9"
      />
      <DocParagraph>
        {isEn ? (
          <>
            Press <Kbd keys={['Cmd', 'Z']} /> to undo and <Kbd keys={['Cmd', 'Shift', 'Z']} />{' '}
            (Windows/Linux: also <Kbd keys={['Ctrl', 'Y']} />) to redo up to{' '}
            <strong>100 steps</strong> across flags (<Kbd keys={['P']} />/<Kbd keys={['X']} />/
            <Kbd keys={['U']} />), star ratings (<Kbd keys={['0']} />–<Kbd keys={['5']} />), color
            labels (<Kbd keys={['6']} />–<Kbd keys={['9']} />), keywords, and rotations — for single
            photos, multi-selections, and RAW+JPEG stacks. Offline archives are protected and
            deleted files are skipped cleanly.
          </>
        ) : (
          <>
            Mit <Kbd keys={['Cmd', 'Z']} /> (Rückgängig) und{' '}
            <Kbd keys={['Cmd', 'Shift', 'Z']} /> (Windows/Linux: auch <Kbd keys={['Ctrl', 'Y']} />)
            machst Du bis zu <strong>100 Schritte</strong> rückgängig oder stellst sie wieder her —
            für Flags (<Kbd keys={['P']} />/<Kbd keys={['X']} />/<Kbd keys={['U']} />), Sterne (
            <Kbd keys={['0']} />–<Kbd keys={['5']} />), Farblabels (<Kbd keys={['6']} />–
            <Kbd keys={['9']} />), Schlagwörter und Drehungen (einzeln, Mehrfachauswahl und
            RAW+JPEG-Stapel). Offline-Archive bleiben geschützt und gelöschte Dateien werden sauber
            übersprungen.
          </>
        )}
      </DocParagraph>

      <TipBox title={isEn ? 'Fast Navigation with Spacebar' : 'Schnellblättern mit der Leertaste'}>
        {isEn ? (
          <>
            Use <Kbd keys={['Space']} /> to advance and <Kbd keys={['Shift', 'Space']} /> to step
            back. Combined with <Kbd keys={['P']} /> and <Kbd keys={['X']} />, this is one of the
            fastest culling workflows available.
          </>
        ) : (
          <>
            Nutze zum Vorblättern bequem die <Kbd keys={['Space']} /> (Leertaste) und{' '}
            <Kbd keys={['Shift', 'Space']} /> zum Zurückblättern. Zusammen mit <Kbd keys={['P']} />{' '}
            und <Kbd keys={['X']} /> ist das der schnellste Culling-Workflow.
          </>
        )}
      </TipBox>

      <SubHeading title={isEn ? 'AF Focus Point Overlay' : 'AF-Fokuspunkte (AF Focus Point Overlay)'} />
      <DocParagraph>
        {isEn ? (
          <>
            Enable the AF focus point overlay via the <strong>[ AF ]</strong> button in the toolbar,
            the mini toggle in the Inspector preview, the Full-Window HUD bar, or directly with{' '}
            <Kbd keys={['A']} /> (off by default; preference is remembered). It scales
            pixel-accurately from 100% to 500% zoom and rotates instantly with live rotation (
            <Kbd keys={['.']} /> / <Kbd keys={[',']} />).
          </>
        ) : (
          <>
            Aktiviere das AF-Fokuspunkt-Overlay über den <strong>[ AF ]</strong>-Button in der
            Toolbar, den Mini-Button in der Inspektor-Vorschau, die HUD-Leiste im Vollfenster oder
            direkt per Taste <Kbd keys={['A']} /> (Standard: AUS, Zustand wird gespeichert). Es
            skaliert bei 100 %–500 % Zoom pixelgenau mit und dreht sich bei Live-Rotation (
            <Kbd keys={['.']} /> / <Kbd keys={[',']} />) verzögerungsfrei mit.
          </>
        )}
      </DocParagraph>
      <DocList>
        <DocListItem
          label={
            <span className="text-red-400">
              {isEn ? 'Solid Red Frame:' : 'Durchgezogener roter Rahmen:'}
            </span>
          }
        >
          {isEn
            ? 'Confirmed / active AF point or focused eye — deliberately colored red to pair cleanly with green Focus Peaking.'
            : 'Bestätigtes/aktives AF-Messfeld bzw. fokussiertes Auge — bewusst als Kontrast zum standardmäßig grünen Focus Peaking kombinierbar.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Dashed White Frame:' : 'Gestrichelter weißer Rahmen:'}>
          {isEn
            ? 'Selected AF point without One-Shot focus lock (e.g. Canon AI Servo AF) as well as detected faces.'
            : 'Angewähltes AF-Feld ohne One-Shot-Lock (z. B. Canon AI Servo AF) sowie erkannte Gesichter.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Subtle Status Chip:' : 'Dezenter Hinweis-Chip:'}>
          {isEn
            ? 'In Loupe & Full-Window, displays "AF: Manual Focus (MF)" or "AF: No focus point data" for manual lenses, smartphones, or cropped/MakerNote-free exports.'
            : 'Zeigt in Lupe & Vollfenster „AF: Manueller Fokus (MF)“ bzw. „AF: Keine Messfelddaten“ bei manuellen Objektiven, Smartphones oder beschnittenen/MakerNote-freien Exporten.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Supported Cameras & Formats:' : 'Unterstützte Kameras & Formate:'}>
          {isEn ? (
            <>
              <strong>Sony</strong> (<code>.ARW</code> &amp; camera JPEG), <strong>Canon</strong>{' '}
              (<code>.CR3</code> &amp; <code>.CR2</code>), <strong>Nikon</strong> (
              <code>.NEF</code> Z-series &amp; LiveView), <strong>Fujifilm</strong> (
              <code>.RAF</code> &amp; JPEG incl. face detection),{' '}
              <strong>OM System / Olympus</strong> (<code>.ORF</code>),{' '}
              <strong>Panasonic / Lumix</strong> (<code>.RW2</code>),{' '}
              <strong>Ricoh / Pentax</strong> (<code>.DNG</code> &amp; <code>.PEF</code> incl. GR III
              face/eye AF), plus <strong>XMP <code>mwg-rs:Regions</code></strong> as a universal
              fallback. For uncropped JPEG derivatives without their own MakerNotes in RAW+JPEG
              stacks, RapidReady automatically falls back to the parent RAW&apos;s AF data (with
              aspect-ratio crop guard).
            </>
          ) : (
            <>
              <strong>Sony</strong> (<code>.ARW</code> &amp; Kamera-JPEG), <strong>Canon</strong> (
              <code>.CR3</code> &amp; <code>.CR2</code>), <strong>Nikon</strong> (<code>.NEF</code>{' '}
              Z-Serie &amp; LiveView), <strong>Fujifilm</strong> (<code>.RAF</code> &amp; JPEG inkl.
              Gesichtserkennung), <strong>OM System / Olympus</strong> (<code>.ORF</code>),{' '}
              <strong>Panasonic / Lumix</strong> (<code>.RW2</code>),{' '}
              <strong>Ricoh / Pentax</strong> (<code>.DNG</code> &amp; <code>.PEF</code> inkl. GR
              III Gesichts-/Augen-AF) sowie <strong>XMP <code>mwg-rs:Regions</code></strong> als
              universeller Fallback. Bei unbeschnittenen JPEG-Derivaten ohne eigene MakerNotes in
              RAW+JPEG-Stacks fällt RapidReady automatisch auf das Mutter-RAW zurück (mit
              Beschnitt-Schutz bei geändertem Seitenverhältnis).
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading
        title={
          isEn
            ? 'Sidecar Coexistence: RapidRAW (.rrdata) & Adobe XMP (.xmp)'
            : 'Sidecar-Koexistenz: RapidRAW (.rrdata) & Adobe XMP (.xmp)'
        }
      />
      <DocParagraph>
        {isEn
          ? 'RapidReady seamlessly bridges native ultra-fast JSON sidecars (.rrdata) and industry-standard Adobe XMP sidecars (.xmp) used by Lightroom, Capture One, DxO, and darktable.'
          : 'RapidReady verbindet blitzschnelle native JSON-Sidecars (.rrdata) nahtlos mit dem Branchenstandard Adobe XMP (.xmp) von Lightroom, Capture One, DxO und darktable.'}
      </DocParagraph>
      <DocTable
        headers={[isEn ? 'Mode' : 'Modus', isEn ? 'Behavior' : 'Verhalten']}
        rows={[
          {
            cells: [
              <code key="m" className="font-mono text-[12px] text-txt-primary whitespace-nowrap">RapidRAW (.rrdata)</code>,
              isEn
                ? 'Default mode. Writes lightweight .rrdata files for highest speed. Reads existing .xmp as fallback.'
                : 'Standardmodus. Schreibt schlanke .rrdata-Dateien für Höchstgeschwindigkeit. Liest vorhandene .xmp als Fallback.',
            ],
          },
          {
            cells: [
              <code key="m" className="font-mono text-[12px] text-txt-primary whitespace-nowrap">Dual-Sync</code>,
              isEn
                ? 'Writes culling, ratings, labels, and tags to both .rrdata and .xmp simultaneously.'
                : 'Schreibt Bewertungen, Flags, Farblabels und Tags synchron in .rrdata und .xmp.',
            ],
          },
          {
            cells: [
              <code key="m" className="font-mono text-[12px] text-txt-primary whitespace-nowrap">Standard XMP (.xmp)</code>,
              isEn
                ? 'Writes Adobe-compliant .xmp sidecars and keeps any existing .rrdata updated. Reads .rrdata as fallback.'
                : 'Schreibt Adobe-konforme .xmp-Sidecars und hält vorhandene .rrdata synchron. Liest .rrdata als Fallback.',
            ],
          },
        ]}
      />
      <DocList>
        <DocListItem
          label={
            isEn
              ? 'Single Source of Truth (SSoT) & Inspector Badges:'
              : 'Single Source of Truth (SSoT) & Inspector-Badges:'
          }
        >
          {isEn ? (
            <>
              When both <code>.rrdata</code> and <code>.xmp</code> exist, the newer modification
              timestamp (<code>mtime</code>) automatically wins while Lightroom sliders (
              <code>crs:*</code>) and darktable history remain untouched. Inspector badges show{' '}
              <code className="text-amber-400">.rrdata</code>,{' '}
              <code className="text-sky-400">.xmp</code>, or{' '}
              <code className="text-txt-primary">• .rrdata | .xmp</code> /{' '}
              <code className="text-txt-primary">.rrdata | • .xmp</code> (dot marks the newer
              source).
            </>
          ) : (
            <>
              Wenn sowohl <code>.rrdata</code> als auch <code>.xmp</code> existieren, gewinnt der
              neuere Änderungszeitpunkt (<code>mtime</code>); Lightroom-Regler (<code>crs:*</code>)
              und darktable-Verläufe bleiben unangetastet. Inspector-Badges zeigen{' '}
              <code className="text-amber-400">.rrdata</code>,{' '}
              <code className="text-sky-400">.xmp</code> oder{' '}
              <code className="text-txt-primary">• .rrdata | .xmp</code> /{' '}
              <code className="text-txt-primary">.rrdata | • .xmp</code> (der Punkt markiert die
              neuere Quelle).
            </>
          )}
        </DocListItem>
        <DocListItem
          label={
            isEn
              ? 'XMP Naming — Standard (STD) vs. darktable (DT):'
              : 'XMP-Benennung — Standard (STD) vs. darktable (DT):'
          }
        >
          {isEn ? (
            <>
              <strong>STD</strong> (<code>&lt;stem&gt;.xmp</code>, e.g. <code>DSC001.xmp</code>)
              is used by Lightroom, Camera Raw, and Bridge (automatically falls back to{' '}
              <code>&lt;file&gt;.&lt;ext&gt;.xmp</code> on RAW+JPG pairs to prevent collisions).{' '}
              <strong>DT</strong> (<code>&lt;file&gt;.&lt;ext&gt;.xmp</code>, e.g.{' '}
              <code>DSC001.ARW.xmp</code>) gives each file extension its own sidecar.
            </>
          ) : (
            <>
              <strong>STD</strong> (<code>&lt;stem&gt;.xmp</code>, z. B. <code>DSC001.xmp</code>)
              für Lightroom, Camera Raw und Bridge (bei RAW+JPG-Paaren automatisch{' '}
              <code>&lt;Datei&gt;.&lt;Ext&gt;.xmp</code> gegen Kollisionen). <strong>DT</strong> (
              <code>&lt;file&gt;.&lt;ext&gt;.xmp</code>, z. B. <code>DSC001.ARW.xmp</code>) legt
              für jede Dateiendung eine eigene Begleitdatei an.
            </>
          )}
        </DocListItem>
      </DocList>

      <InfoBox
        title={
          isEn
            ? 'Note for darktable Users (library.db & XMP Sync)'
            : 'Hinweis für darktable-Anwender (library.db & XMP-Sync)'
        }
      >
        {isEn ? (
          <>
            Enable <em>Settings &gt; Storage &gt; &quot;Look for updated xmp files on startup&quot;</em>{' '}
            in darktable, or manually refresh via <em>History stack &gt; Load sidecar file</em>.
            RapidReady supports darktable&apos;s native color labels (
            <code>&lt;darktable:colorlabels&gt;</code>) and hierarchical tags (
            <code>&lt;lr:hierarchicalSubject&gt;</code>) bidirectionally.
          </>
        ) : (
          <>
            Aktiviere in darktable <em>Einstellungen &gt; Speicher &gt; „Nach aktualisierten
            XMP-Dateien beim Start suchen“</em> oder lade manuell über{' '}
            <em>Verlaufsstapel &gt; Begleitdatei laden</em> neu. RapidReady unterstützt darktables
            Farbetiketten (<code>&lt;darktable:colorlabels&gt;</code>) und hierarchische
            Stichwörter (<code>&lt;lr:hierarchicalSubject&gt;</code>) bidirektional.
          </>
        )}
      </InfoBox>
    </div>
  );
}
