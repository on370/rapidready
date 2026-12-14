import { useTranslation } from 'react-i18next';
import { SectionHeading, Kbd, TipBox, InfoBox, FeatureCard } from '../HelpShared';
import { Zap, CheckCircle2, XCircle, Flag, ZoomIn, Eye, ArrowRightToLine, Maximize2, FileCode, Crosshair } from 'lucide-react';

export function HelpCulling() {
  const { i18n } = useTranslation();
  const isEn = i18n.language?.startsWith('en');

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading
        title={isEn ? 'Culling & Fast Screening' : 'Culling & Schnelles Sichten'}
        subtitle={
          isEn
            ? 'Review, rate, filter hundreds of photos in record time, and safely separate keepers from rejects.'
            : 'Hunderte von Fotos in Rekordzeit sichten, bewerten, filtern und den Ausschuss sicher trennen.'
        }
      />

      {/* The Traffic Light Principle */}
      <div className="p-4 bg-app-card border border-app-border rounded-xl flex flex-col gap-3">
        <h3 className="text-xs font-bold text-txt-primary uppercase tracking-wider flex items-center gap-2">
          <Zap className="w-4 h-4 text-accent" />
          {isEn ? 'The Traffic Light Principle (Picks & Rejects)' : 'Das Ampel-Prinzip (Picks & Rejects)'}
        </h3>
        <p className="text-xs text-txt-secondary leading-relaxed">
          {isEn
            ? 'Instead of tediously comparing every photo, RapidReady uses the proven three-state culling principle:'
            : 'Statt mühsam jedes Foto zu vergleichen, nutzt RapidReady das bewährte Culling-Prinzip aus drei Zuständen:'}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-400 text-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {isEn ? 'Pick (Keep)' : 'Pick (Auswahl)'}
              </span>
              <Kbd keys={['P']} />
            </div>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Marks your favorites and keepers for further editing and export.'
                : 'Markiert Deine Favoriten und gelungenen Fotos für die spätere Weiterverarbeitung.'}
            </p>
          </div>

          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-red-400 text-xs flex items-center gap-1.5">
                <XCircle className="w-3.5 h-3.5" /> {isEn ? 'Reject (Discard)' : 'Reject (Ausschuss)'}
              </span>
              <Kbd keys={['X']} />
            </div>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Mark blurry or misexposed shots. Use the filter to review and purge all rejects in one click.'
                : 'Unscharfe oder fehlbelichtete Bilder markieren. Über den Filter lassen sich alle Rejects auf einen Klick prüfen und löschen.'}
            </p>
          </div>

          <div className="p-3 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-txt-primary text-xs flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-txt-tertiary" /> {isEn ? 'Neutral (Unflag)' : 'Neutral (Unflag)'}
              </span>
              <Kbd keys={['U']} />
            </div>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Clears any flag from the photo and resets it to the neutral state.'
                : 'Entfernt jede Flagge vom Bild und setzt es in den neutralen Zustand zurück.'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <FeatureCard
          icon={<ArrowRightToLine className="w-4 h-4" />}
          title={isEn ? 'Auto-Advance' : 'Auto-Advance (Automatischer Sprung)'}
        >
          {isEn ? (
            <>
              When <strong>&quot;Auto-Advance&quot;</strong> is enabled in the top toolbar, RapidReady
              automatically advances to the next photo after any rating (<Kbd keys={['P']} />,{' '}
              <Kbd keys={['X']} />, or stars). You can keep one hand on the keyboard and cull photos in
              seconds.
            </>
          ) : (
            <>
              Wenn in der oberen Werkzeugleiste die Option <strong>„Auto-Advance“</strong> aktiv ist, springt
              RapidReady nach jeder Bewertung (<Kbd keys={['P']} />, <Kbd keys={['X']} /> oder Sternen)
              automatisch zum nächsten Foto. Du kannst eine Hand auf der Tastatur lassen und Fotos im
              Sekundentakt bewerten.
            </>
          )}
        </FeatureCard>

        <FeatureCard
          icon={<Eye className="w-4 h-4" />}
          title={isEn ? 'Star Ratings (1–5) & Color Labels' : 'Sterne (1–5) & Farbcodes'}
        >
          {isEn ? (
            <>
              Assign star ratings with keys <Kbd keys={['1']} /> through <Kbd keys={['5']} /> (or{' '}
              <Kbd keys={['0']} /> to reset) and color labels with <Kbd keys={['6']} /> (Red),{' '}
              <Kbd keys={['7']} /> (Yellow), <Kbd keys={['8']} /> (Green), <Kbd keys={['9']} /> (Blue).
            </>
          ) : (
            <>
              Vergib Sterne-Bewertungen mit den Ziffern <Kbd keys={['1']} /> bis <Kbd keys={['5']} /> (oder{' '}
              <Kbd keys={['0']} /> zum Zurücksetzen) und Farbetiketten mit <Kbd keys={['6']} /> (Rot),{' '}
              <Kbd keys={['7']} /> (Gelb), <Kbd keys={['8']} /> (Grün), <Kbd keys={['9']} /> (Blau).
            </>
          )}
        </FeatureCard>

        <FeatureCard
          icon={<ZoomIn className="w-4 h-4" />}
          title={isEn ? 'Detail Loupe & 100% Sharpness Check' : 'Detail-Lupe & 100%-Schärfeprüfung'}
        >
          {isEn ? (
            <>
              Press <Kbd keys={['E']} /> or <Kbd keys={['Enter']} /> to switch to the full-screen loupe.
              Clicking the image toggles 100% zoom instantly for critical sharpness check. Hold and drag
              the left mouse button to pan.
            </>
          ) : (
            <>
              Drücke <Kbd keys={['E']} /> oder <Kbd keys={['Enter']} />, um in die Vollbild-Lupe zu wechseln.
              Ein Klick ins Bild schaltet sofort auf 100% Zoom zur Schärfenkontrolle. Mit gedrückter linker
              Maustaste verschiebst Du den Bildausschnitt.
            </>
          )}
        </FeatureCard>

        <FeatureCard
          icon={<Maximize2 className="w-4 h-4" />}
          title={isEn ? 'Full Window & Slideshow Mode (F)' : 'Vollfenster- & Diashow-Modus (F)'}
        >
          {isEn ? (
            <>
              Press <Kbd keys={['F']} /> to present photos across the entire application window. Start/pause an automatic
              slideshow with <Kbd keys={['Space']} /> and choose intervals (2s, 3s, 5s, 10s). The floating HUD
              and cursor automatically hide after 2.5s of inactivity. You can keep rating (<Kbd keys={['P']} />,{' '}
              <Kbd keys={['X']} />, <Kbd keys={['1']} />–<Kbd keys={['5']} />) with instant glassmorphism feedback.
            </>
          ) : (
            <>
              Drücke <Kbd keys={['F']} />, um Fotos über das gesamte Anwendungsfenster zu präsentieren. Starte und pausiere
              eine automatische Diashow mit <Kbd keys={['Space']} /> (Intervall 2s, 3s, 5s oder 10s wählbar).
              Nach 2,5 s ohne Mausbewegung blenden sich HUD und Mauszeiger automatisch aus. Alle Culling-Tasten
              (<Kbd keys={['P']} />, <Kbd keys={['X']} />, <Kbd keys={['1']} />–<Kbd keys={['5']} />) funktionieren
              mit dezentem Glassmorphism-Feedback direkt im Vollfenster weiter.
            </>
          )}
        </FeatureCard>

        <FeatureCard
          icon={<Eye className="w-4 h-4" />}
          title={isEn ? 'Smart Filter Bar' : 'Intelligente Filterleiste'}
        >
          {isEn
            ? 'In the top right filter bar, filter your view to only show "Picks", photos with 3+ stars, or specific color labels with one click. Keep total clarity even with thousands of photos.'
            : 'In der Filterleiste oben rechts blendest Du mit einem Klick nur noch „Picks“, Bilder mit 3+ Sternen oder einer bestimmten Farbkennzeichnung ein. So behältst Du selbst in tausenden Bildern die volle Übersicht.'}
        </FeatureCard>
      </div>

      <TipBox title={isEn ? 'Fast Navigation with Spacebar' : 'Schnellblättern mit der Leertaste'}>
        {isEn ? (
          <>
            Use <Kbd keys={['Space']} /> to advance to the next image and{' '}
            <Kbd keys={['Shift', 'Space']} /> to go back. Combined with <Kbd keys={['P']} /> and{' '}
            <Kbd keys={['X']} />, this is the fastest culling workflow available.
          </>
        ) : (
          <>
            Du kannst zum Vorblättern bequem die <Kbd keys={['Space']} /> (Leertaste) nutzen und mit{' '}
            <Kbd keys={['Shift', 'Space']} /> zurückblättern. Zusammen mit <Kbd keys={['P']} /> und{' '}
            <Kbd keys={['X']} /> ist dies der schnellste Culling-Workflow der Fotobranche.
          </>
        )}
      </TipBox>

      {/* AF Focus Point Overlay */}
      <div className="p-4 bg-app-card border border-app-border rounded-xl flex flex-col gap-3">
        <h3 className="text-xs font-bold text-txt-primary uppercase tracking-wider flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-accent" />
          {isEn ? 'AF Focus Point Overlay' : 'AF-Fokuspunkte (AF Focus Point Overlay)'}
        </h3>
        <p className="text-xs text-txt-secondary leading-relaxed">
          {isEn ? (
            <>
              Enable the AF focus point overlay via the <strong>[ AF ]</strong> button in the toolbar, the mini toggle in the Inspector preview, the Full-Window HUD bar, or directly with <Kbd keys={['A']} /> (off by default; your preference is remembered). It scales pixel-accurately from 100% to 500% zoom and rotates instantly with live rotation (<Kbd keys={['.']} /> / <Kbd keys={[',']} />).
            </>
          ) : (
            <>
              Aktiviere das AF-Fokuspunkt-Overlay über den <strong>[ AF ]</strong>-Button in der Toolbar, den Mini-Button in der Inspektor-Vorschau, die HUD-Leiste im Vollfenster oder direkt per Taste <Kbd keys={['A']} /> (Standard: AUS, Zustand wird gespeichert). Es skaliert bei 100 %–500 % Zoom pixelgenau mit und dreht sich bei Live-Rotation (<Kbd keys={['.']} /> / <Kbd keys={[',']} />) verzögerungsfrei mit.
            </>
          )}
        </p>

        {/* Legend */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-0.5">
          <div className="p-2.5 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <span className="font-semibold text-xs flex items-center gap-1.5 text-red-400">
              <span className="inline-block w-3 h-3 rounded-[2px] border-2 border-red-500 flex-shrink-0" />
              {isEn ? 'Solid Red Frame' : 'Durchgezogener roter Rahmen'}
            </span>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Confirmed / active AF point or focused eye—deliberately colored red to pair cleanly with green Focus Peaking.'
                : 'Bestätigtes/aktives AF-Messfeld bzw. fokussiertes Auge – bewusst als Kontrast zum standardmäßig grünen Focus Peaking kombinierbar.'}
            </p>
          </div>

          <div className="p-2.5 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <span className="font-semibold text-xs flex items-center gap-1.5 text-txt-primary">
              <span className="inline-block w-3 h-3 rounded-[2px] border border-dashed border-txt-primary flex-shrink-0" />
              {isEn ? 'Dashed White Frame' : 'Gestrichelter weißer Rahmen'}
            </span>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Selected AF point without One-Shot focus lock (e.g. Canon AI Servo AF) as well as detected faces.'
                : 'Angewähltes AF-Feld ohne One-Shot-Lock (z. B. Canon AI Servo AF) sowie erkannte Gesichter.'}
            </p>
          </div>

          <div className="p-2.5 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <span className="font-semibold text-xs text-txt-primary">
              {isEn ? 'Subtle Status Chip' : 'Dezenter Hinweis-Chip'}
            </span>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'In Loupe & Full-Window, displays "AF: Manual Focus (MF)" or "AF: No focus point data" for manual lenses, smartphones, or cropped/MakerNote-free exports.'
                : 'Zeigt in Lupe & Vollfenster „AF: Manueller Fokus (MF)“ bzw. „AF: Keine Messfelddaten“ bei manuellen Objektiven, Smartphones oder beschnittenen/MakerNote-freien Exporten.'}
            </p>
          </div>
        </div>

        {/* Supported Cameras & RAW+JPEG Stacks */}
        <div className="p-3 bg-app-deepest/60 border border-app-border/80 rounded-lg flex flex-col gap-1.5 text-[11px] text-txt-secondary leading-relaxed">
          <div>
            <strong className="text-txt-primary">
              {isEn ? 'Supported Cameras & Formats: ' : 'Unterstützte Kameras & Formate: '}
            </strong>
            {isEn ? (
              <>
                <strong>Sony</strong> (<code>.ARW</code> &amp; camera JPEG), <strong>Canon</strong> (<code>.CR3</code> &amp; <code>.CR2</code>), <strong>Nikon</strong> (<code>.NEF</code> Z-series &amp; LiveView), <strong>Fujifilm</strong> (<code>.RAF</code> &amp; JPEG incl. face detection), <strong>OM System / Olympus</strong> (<code>.ORF</code>), <strong>Panasonic / Lumix</strong> (<code>.RW2</code>), <strong>Ricoh / Pentax</strong> (<code>.DNG</code> &amp; <code>.PEF</code> incl. GR III face/eye AF), plus <strong>XMP <code>mwg-rs:Regions</code></strong> as a universal fallback.
              </>
            ) : (
              <>
                <strong>Sony</strong> (<code>.ARW</code> &amp; Kamera-JPEG), <strong>Canon</strong> (<code>.CR3</code> &amp; <code>.CR2</code>), <strong>Nikon</strong> (<code>.NEF</code> Z-Serie &amp; LiveView), <strong>Fujifilm</strong> (<code>.RAF</code> &amp; JPEG inkl. Gesichtserkennung), <strong>OM System / Olympus</strong> (<code>.ORF</code>), <strong>Panasonic / Lumix</strong> (<code>.RW2</code>), <strong>Ricoh / Pentax</strong> (<code>.DNG</code> &amp; <code>.PEF</code> inkl. GR III Gesichts-/Augen-AF) sowie <strong>XMP <code>mwg-rs:Regions</code></strong> als universeller Fallback.
              </>
            )}
          </div>
          <div>
            <strong className="text-txt-primary">
              {isEn ? 'RAW+JPEG Stacks: ' : 'RAW+JPEG-Stacks: '}
            </strong>
            {isEn
              ? 'For uncropped JPEG derivatives without their own MakerNotes, RapidReady automatically falls back to the parent RAW’s AF data (with an automatic aspect-ratio crop guard).'
              : 'Bei unbeschnittenen JPEG-Derivaten ohne eigene MakerNotes fällt RapidReady automatisch auf die AF-Daten des Mutter-RAWs zurück (mit automatischem Beschnitt-Schutz bei geändertem Seitenverhältnis).'}
          </div>
        </div>
      </div>

      {/* Sidecar Coexistence & Adobe XMP Section */}
      <div className="p-4 bg-app-card border border-app-border rounded-xl flex flex-col gap-3.5">
        <h3 className="text-xs font-bold text-txt-primary uppercase tracking-wider flex items-center gap-2">
          <Zap className="w-4 h-4 text-accent" />
          {isEn
            ? 'Sidecar Coexistence: RapidRAW (.rrdata) & Adobe XMP (.xmp)'
            : 'Sidecar-Koexistenz: RapidRAW (.rrdata) & Adobe XMP (.xmp)'}
        </h3>
        <p className="text-xs text-txt-secondary leading-relaxed">
          {isEn
            ? 'RapidReady seamlessly bridges native ultra-fast JSON sidecars (.rrdata) and industry-standard Adobe XMP sidecars (.xmp) used by Lightroom, Capture One, DxO, and darktable.'
            : 'RapidReady verbindet blitzschnelle native JSON-Sidecars (.rrdata) nahtlos mit den Branchenstandards für Adobe XMP-Sidecars (.xmp), wie sie von Lightroom, Capture One, DxO und darktable verwendet werden.'}
        </p>

        {/* 3 Modes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
          <div className="p-3 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <span className="font-semibold text-txt-primary text-xs font-mono">
              RapidRAW (.rrdata)
            </span>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Default mode. Writes lightweight .rrdata files for highest performance. Automatically falls back to reading .xmp if only XMP exists.'
                : 'Standardmodus. Schreibt schlanke .rrdata Dateien für Höchstgeschwindigkeit. Liest automatisch vorhandene .xmp Dateien als Fallback.'}
            </p>
          </div>

          <div className="p-3 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <span className="font-semibold text-txt-primary text-xs font-mono">
              Dual-Sync (.rrdata + .xmp)
            </span>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Hybrid mode. Writes culling, ratings, labels, and tags to both formats simultaneously for instant switching between RapidReady and Lightroom / darktable.'
                : 'Hybridmodus. Schreibt Bewertungen, Flags, Farblabels und Tags synchron in beide Formate für sofortigen Wechsel zwischen RapidReady und Lightroom / darktable.'}
            </p>
          </div>

          <div className="p-3 bg-app-panel border border-app-border rounded-lg flex flex-col gap-1">
            <span className="font-semibold text-txt-primary text-xs font-mono">
              Standard XMP (.xmp)
            </span>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {isEn
                ? 'Writes directly to Adobe-compliant .xmp sidecars while keeping any existing .rrdata updated in the background. Reads .rrdata as fallback.'
                : 'Schreibt direkt in Adobe-konforme .xmp Sidecars und hält eventuell vorhandene .rrdata im Hintergrund synchron. Liest .rrdata als Fallback.'}
            </p>
          </div>
        </div>

        {/* SSoT & Badges */}
        <div className="p-3 bg-app-deepest/60 border border-app-border/80 rounded-lg flex flex-col gap-2 text-xs">
          <div className="font-semibold text-txt-primary flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {isEn
                ? 'Single Source of Truth (SSoT) & Inspector Badges'
                : 'Single Source of Truth (SSoT) & Inspector-Badges'}
            </span>
          </div>
          <p className="text-[11px] text-txt-secondary leading-relaxed">
            {isEn
              ? 'When both .rrdata and .xmp exist for a photo, RapidReady compares file modification timestamps (mtime): the newer file automatically wins as the Single Source of Truth. All Lightroom development sliders (crs:*) and darktable history are 100% preserved non-destructively.'
              : 'Wenn für ein Foto sowohl .rrdata als auch .xmp existieren, vergleicht RapidReady die Änderungszeitpunkte (mtime): Die neuere Datei gewinnt automatisch als verbindliche Quelle. Alle Lightroom-Entwicklungseinstellungen (crs:*) und darktable-Verläufe bleiben zu 100% unberührt erhalten.'}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[10px]">
            <div className="p-2 bg-app-card border border-app-border rounded flex flex-col items-center gap-1 text-center">
              <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                .rrdata
              </span>
              <span className="text-txt-tertiary text-[9px] font-sans">
                {isEn ? 'Only .rrdata' : 'Nur .rrdata'}
              </span>
            </div>
            <div className="p-2 bg-app-card border border-app-border rounded flex flex-col items-center gap-1 text-center">
              <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/30">
                .xmp
              </span>
              <span className="text-txt-tertiary text-[9px] font-sans">
                {isEn ? 'Only .xmp' : 'Nur .xmp'}
              </span>
            </div>
            <div className="p-2 bg-app-card border border-app-border rounded flex flex-col items-center gap-1 text-center">
              <span className="px-1.5 py-0.5 rounded bg-app-deepest border border-app-border">
                <span className="text-amber-400 font-semibold">• .rrdata</span>
                <span className="text-txt-tertiary opacity-40"> | </span>
                <span className="text-txt-tertiary">.xmp</span>
              </span>
              <span className="text-txt-tertiary text-[9px] font-sans">
                {isEn ? 'Both (.rrdata newer)' : 'Beide (.rrdata neuer)'}
              </span>
            </div>
            <div className="p-2 bg-app-card border border-app-border rounded flex flex-col items-center gap-1 text-center">
              <span className="px-1.5 py-0.5 rounded bg-app-deepest border border-app-border">
                <span className="text-txt-tertiary">.rrdata</span>
                <span className="text-txt-tertiary opacity-40"> | </span>
                <span className="text-sky-400 font-semibold">• .xmp</span>
              </span>
              <span className="text-txt-tertiary text-[9px] font-sans">
                {isEn ? 'Both (.xmp newer)' : 'Beide (.xmp neuer)'}
              </span>
            </div>
          </div>
        </div>

        {/* Naming Conventions */}
        <div className="p-3 bg-app-deepest/60 border border-app-border/80 rounded-lg flex flex-col gap-2 text-xs">
          <div className="font-semibold text-txt-primary flex items-center gap-1.5">
            <FileCode className="w-3.5 h-3.5 text-accent" />
            <span>
              {isEn
                ? 'XMP Naming Conventions: Standard (STD) vs. darktable (DT)'
                : 'XMP-Namenskonventionen: Standard (STD) vs. darktable (DT)'}
            </span>
          </div>
          <p className="text-[11px] text-txt-secondary leading-relaxed">
            {isEn
              ? 'In Settings, you can configure how newly created XMP sidecars are named:'
              : 'In den Einstellungen kannst Du festlegen, wie neu erstellte XMP-Dateien benannt werden:'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <div className="p-2.5 bg-app-card border border-app-border rounded-lg space-y-1">
              <span className="font-semibold text-txt-primary font-mono text-[10px]">
                Standard (STD): &lt;stem&gt;.xmp
              </span>
              <p className="text-txt-secondary text-[11px]">
                {isEn
                  ? 'Adobe Lightroom Classic, Camera Raw, and Bridge standard (e.g. DSC001.xmp). For non-RAW photos or RAW+JPG pairs with the same stem, RapidReady automatically creates <file>.<ext>.xmp to prevent accidental overwrites.'
                  : 'Standard für Adobe Lightroom Classic, Camera Raw und Bridge (z.B. DSC001.xmp). Bei Nicht-RAWs oder RAW+JPG-Paaren mit gleichem Stamm erzeugt RapidReady automatisch <Datei>.<Ext>.xmp, um Kollisionen zu verhindern.'}
              </p>
            </div>
            <div className="p-2.5 bg-app-card border border-app-border rounded-lg space-y-1">
              <span className="font-semibold text-txt-primary font-mono text-[10px]">
                darktable (DT): &lt;file&gt;.&lt;ext&gt;.xmp
              </span>
              <p className="text-txt-secondary text-[11px]">
                {isEn
                  ? 'darktable standard (e.g. DSC001.ARW.xmp). Dedicated sidecar file per file extension, allowing fully independent development of RAW and companion raster images.'
                  : 'Standard für darktable (z.B. DSC001.ARW.xmp). Eigene Begleitdatei pro Dateierweiterung, was die getrennte Entwicklung von RAW und Begleit-JPEG ermöglicht.'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* darktable InfoBox */}
      <InfoBox
        title={
          isEn
            ? 'Important Note for darktable Users (library.db & XMP Sync)'
            : 'Wichtiger Hinweis für darktable-Anwender (library.db & XMP-Sync)'
        }
      >
        {isEn ? (
          <>
            darktable caches image metadata in its internal SQLite database (<code>library.db</code>). If you change ratings, tags, or color labels in RapidReady for photos already imported into darktable:
            <ul className="list-disc list-inside mt-1.5 space-y-1 text-[11px]">
              <li>
                <strong>Automatic check on startup:</strong> In darktable, go to <em>Settings &gt; Storage</em> and enable <em>&quot;Look for updated xmp files on startup&quot;</em>.
              </li>
              <li>
                <strong>Manual reload:</strong> In the Lighttable view, select the images and choose <em>History stack &gt; Load sidecar file</em> or <em>Selected images &gt; Refresh XMP</em>.
              </li>
              <li>
                RapidReady fully supports darktable&apos;s native color labels (<code>&lt;darktable:colorlabels&gt;</code>) and hierarchical tags (<code>&lt;lr:hierarchicalSubject&gt;</code>) bidirectionally.
              </li>
            </ul>
          </>
        ) : (
          <>
            darktable puffert Bild-Metadaten in seiner internen SQLite-Datenbank (<code>library.db</code>). Wenn Du in RapidReady Bewertungen, Tags oder Farblabels für Fotos änderst, die bereits in darktable importiert sind:
            <ul className="list-disc list-inside mt-1.5 space-y-1 text-[11px]">
              <li>
                <strong>Automatischer Startabgleich:</strong> Aktiviere in darktable unter <em>Einstellungen &gt; Speicher</em> die Option <em>„Nach aktualisierten XMP-Dateien beim Start suchen“</em>.
              </li>
              <li>
                <strong>Manuelles Neuladen:</strong> Wähle im Leuchttisch die Fotos aus und klicke auf <em>Verlaufsstapel &gt; Begleitdatei laden</em> oder <em>Ausgewählte Bilder &gt; XMP-Dateien aktualisieren</em>.
              </li>
              <li>
                RapidReady unterstützt darktables Farbetiketten-Schema (<code>&lt;darktable:colorlabels&gt;</code>) und hierarchische Stichwörter (<code>&lt;lr:hierarchicalSubject&gt;</code>) vollumfänglich und bidirektional.
              </li>
            </ul>
          </>
        )}
      </InfoBox>
    </div>
  );
}
