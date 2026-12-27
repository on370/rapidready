import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import { useSettingsStore, getRawDeveloperDisplayName } from '../../../../stores/settingsStore';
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

export function HelpRawDevelopers() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);
  const { rawDeveloper, customRawDeveloperPath, shortcutPreset, sidecarMode, xmpNaming } =
    useSettingsStore();

  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);
  const isDarktablePreset = shortcutPreset === 'darktable';
  const openShortcutKeys = isDarktablePreset ? ['Shift', 'R'] : ['R'];

  const sidecarModeLabel =
    sidecarMode === 'rrdata'
      ? 'RapidRAW Native (.rrdata)'
      : sidecarMode === 'dual'
      ? 'Dual-Sync (.rrdata + .xmp)'
      : 'Standard XMP (.xmp)';

  const xmpNamingLabel =
    xmpNaming === 'darktable'
      ? 'darktable (DT): <file>.<ext>.xmp'
      : 'Standard (STD): <stem>.xmp';

  return (
    <div>
      <SectionHeading
        title={
          isEn
            ? 'RAW Developers & Workflow Integration'
            : 'RAW-Entwickler & Workflow-Integration'
        }
        subtitle={
          isEn
            ? 'Seamlessly connect RapidReady with RapidRAW, darktable, Adobe Lightroom Classic, Capture One, or your custom editor.'
            : 'Nahtlose Integration von RapidReady mit RapidRAW, darktable, Adobe Lightroom Classic, Capture One oder Deiner bevorzugten Software.'
        }
      />

      <SubHeading title={isEn ? 'Current Integration Setup' : 'Aktuelle Integrationseinstellungen'} />
      <DocTable
        headers={[isEn ? 'Setting' : 'Einstellung', isEn ? 'Active Value' : 'Aktueller Wert']}
        rows={[
          {
            cells: [
              isEn ? 'Target Developer' : 'Ziel-Entwickler',
              <strong key="v" className="text-txt-primary">{devName}</strong>,
            ],
          },
          {
            cells: [
              isEn ? 'Open Shortcut' : 'Öffnen-Shortcut',
              <Kbd key="k" keys={openShortcutKeys} />,
            ],
          },
          {
            cells: [
              isEn ? 'Sidecar Mode' : 'Sidecar-Modus',
              <span key="s" className="text-txt-primary font-medium">{sidecarModeLabel}</span>,
            ],
          },
          {
            cells: [
              isEn ? 'XMP Naming' : 'XMP-Benennung',
              <code key="n" className="text-txt-primary font-mono text-[12px]">{xmpNamingLabel}</code>,
            ],
          },
        ]}
      />

      <SubHeading title={isEn ? 'Handoff & Auto-Launch' : 'Übergabe & Direktstart'} />
      <DocList>
        <DocListItem label={isEn ? `Direct Handoff to ${devName}:` : `Direktübergabe an ${devName}:`}>
          {isEn ? (
            <>
              Press <Kbd keys={openShortcutKeys} /> at any time while viewing a photo in Grid, Loupe,
              or Full Window to immediately open it in <strong>{devName}</strong>. You can also
              right-click the photo or use the Share menu in the toolbar.
            </>
          ) : (
            <>
              Drücke jederzeit <Kbd keys={openShortcutKeys} />, während Du ein Foto im Raster, der
              Lupe oder dem Vollfenster betrachtest, um es sofort in <strong>{devName}</strong> zu
              öffnen. Alternativ steht Dir der Befehl im Kontextmenü (Rechtsklick) sowie im
              Teilen-Menü zur Verfügung.
            </>
          )}
        </DocListItem>
        <DocListItem label={isEn ? 'Direct Launch on Import Completion:' : 'Direktstart nach Import-Abschluss:'}>
          {isEn ? (
            <>
              When importing new media, RapidReady provides a one-click action on the completion
              screen to open the newly imported destination folder directly in{' '}
              <strong>{devName}</strong>.
            </>
          ) : (
            <>
              Beim Importieren neuer Medien bietet RapidReady auf dem Abschlussbildschirm einen
              1-Klick-Button, um den neu importierten Zielordner sofort in{' '}
              <strong>{devName}</strong> zu öffnen.
            </>
          )}
        </DocListItem>
      </DocList>

      <SubHeading
        title={isEn ? 'Recommended Setup by Application' : 'Empfohlene Konfigurationen nach Anwendung'}
      />
      <DocTable
        headers={[
          isEn ? 'Application' : 'Anwendung',
          isEn ? 'Sidecar & Naming' : 'Sidecar & Benennung',
          isEn ? 'Preset' : 'Tasten',
        ]}
        rows={[
          {
            cells: [
              <div key="a">
                <strong className="text-txt-primary">RapidRAW</strong>
                <div className="text-[11px] text-txt-tertiary mt-0.5">
                  {isEn ? 'Native pairing' : 'Native Abstimmung'}
                </div>
              </div>,
              <div key="b">
                <div>.rrdata {isEn ? 'or' : 'oder'} Dual</div>
                <div className="text-[11px] font-mono text-txt-tertiary">STD</div>
              </div>,
              <span key="c" className="whitespace-nowrap">
                Lightroom <Kbd keys={['R']} />
              </span>,
            ],
          },
          {
            cells: [
              <div key="a">
                <strong className="text-txt-primary">darktable</strong>
                <div className="text-[11px] text-txt-tertiary mt-0.5">
                  {isEn ? 'Open source' : 'Open Source'}
                </div>
              </div>,
              <div key="b">
                <div>XMP {isEn ? 'or' : 'oder'} Dual</div>
                <div className="text-[11px] font-mono text-txt-tertiary">DT (&lt;file&gt;.&lt;ext&gt;.xmp)</div>
              </div>,
              <span key="c" className="whitespace-nowrap">
                darktable <Kbd keys={['Shift', 'R']} />
              </span>,
            ],
          },
          {
            cells: [
              <div key="a">
                <strong className="text-txt-primary">Lightroom / C1</strong>
                <div className="text-[11px] text-txt-tertiary mt-0.5">
                  {isEn ? 'Industry standard' : 'Industriestandard'}
                </div>
              </div>,
              <div key="b">
                <div>XMP {isEn ? 'or' : 'oder'} Dual</div>
                <div className="text-[11px] font-mono text-txt-tertiary">STD (&lt;stem&gt;.xmp)</div>
              </div>,
              <span key="c" className="whitespace-nowrap">
                Lightroom <Kbd keys={['R']} />
              </span>,
            ],
          },
        ]}
      />
      <DocParagraph className="text-txt-tertiary">
        {isEn
          ? 'With RapidRAW, color labels (color:<name>) stay bidirectionally synchronized, and ratings are marked as explicit (rating_is_explicit) only when actively changed by the user.'
          : 'Mit RapidRAW bleiben Farblabels (color:<name>) bidirektional synchron, und Bewertungen werden nur bei aktiver Änderung durch den Nutzer als explizit (rating_is_explicit) markiert.'}
      </DocParagraph>

      <SubHeading
        title={
          isEn
            ? 'Send the Current List to RapidRAW (Experimental)'
            : 'Aktuelle Liste an RapidRAW senden (experimentell)'
        }
      />
      <DocParagraph>
        {isEn
          ? 'With RapidRAW as your editor you can turn on "Send the current list to RapidRAW" in Settings under the RAW developer choice. Opening a photo then hands RapidRAW the whole list as the grid shows it right now, after search, filters, stacking and sorting, so its filmstrip and ←/→ follow the same order. RAW+JPG stacks are sent as the RAW file; videos are skipped.'
          : 'Ist RapidRAW als Entwickler eingestellt, kannst Du in den Einstellungen bei der Wahl des RAW-Entwicklers „Aktuelle Liste an RapidRAW senden“ aktivieren. Beim Öffnen eines Fotos bekommt RapidRAW dann die komplette Liste so, wie das Raster sie gerade zeigt – nach Suche, Filtern, Stapeln und Sortierung –, sodass Filmstreifen und ←/→ derselben Reihenfolge folgen. RAW+JPG-Stapel werden als RAW-Datei übergeben, Videos werden ausgelassen.'}
      </DocParagraph>
      <DocList>
        <DocListItem label={isEn ? 'Selection only:' : 'Nur die Auswahl:'}>
          {isEn
            ? 'If several photos are selected, only the selection is sent (in grid order), with the focused photo opened first. Handy for: select your picks, open them, then select all in RapidRAW and use its export panel.'
            : 'Sind mehrere Fotos ausgewählt, wird nur die Auswahl gesendet (in Raster-Reihenfolge); das fokussierte Foto wird zuerst geöffnet. Praktisch z. B. so: Picks auswählen, öffnen, in RapidRAW alles auswählen und dort über das Export-Panel exportieren.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Requirement:' : 'Voraussetzung:'}>
          {isEn
            ? 'This needs a RapidRAW version that understands list hand-off. If RapidRAW cannot be found, RapidReady falls back to opening just the single photo.'
            : 'Dafür ist eine RapidRAW-Version nötig, die die Listen-Übergabe versteht. Wird RapidRAW nicht gefunden, öffnet RapidReady wie bisher nur das einzelne Foto.'}
        </DocListItem>
        <DocListItem label={isEn ? 'Custom location:' : 'Eigener Speicherort:'}>
          {isEn
            ? 'A RapidRAW installed somewhere else (for example a development build) works too: choose "Custom…" as the RAW developer and select its RapidRAW executable. The toggle then appears there as well.'
            : 'Ein RapidRAW an einem anderen Ort (z. B. ein Entwicklungs-Build) funktioniert ebenfalls: Wähle „Eigene App…“ als RAW-Entwickler und dort die RapidRAW-Programmdatei aus. Der Schalter erscheint dann auch dort.'}
        </DocListItem>
      </DocList>

      <InfoBox
        title={
          isEn
            ? 'darktable Integration Details (library.db & XMP Reload)'
            : 'darktable-Integrationshinweise (library.db & XMP-Abgleich)'
        }
      >
        {isEn ? (
          <>
            darktable caches image metadata in its internal database (<code>library.db</code>). When
            you modify ratings, flags, or color tags in RapidReady for photos already imported into
            darktable:
            <ul className="list-disc list-inside mt-1.5 space-y-1 text-[12px]">
              <li>
                <strong>Automatic startup synchronization:</strong> In darktable, go to{' '}
                <em>Settings &gt; Storage</em> and enable{' '}
                <em>&quot;Look for updated xmp files on startup&quot;</em>.
              </li>
              <li>
                <strong>Manual reload:</strong> In darktable&apos;s Lighttable view, select photos
                and choose <em>History stack &gt; Load sidecar file</em> or{' '}
                <em>Selected images &gt; Refresh XMP</em>.
              </li>
              <li>
                <strong>Color tags &amp; ratings:</strong> RapidReady natively maps darktable color
                labels (<code>&lt;darktable:colorlabels&gt;</code>) and hierarchical tags (
                <code>&lt;lr:hierarchicalSubject&gt;</code>) without losing development stacks.
              </li>
              <li>
                <strong>Why do some photos from darktable automatically show 1 star?</strong> By
                default, darktable assigns 1 star (<code>xmp:Rating=&quot;1&quot;</code>) to every
                image on import. Disable this under{' '}
                <em>Preferences &gt; Import &gt; &apos;Initial import rating: 0&apos;</em> (or reset
                ratings in RapidReady via <Kbd keys={['Cmd', 'A']} /> and <Kbd keys={['0']} />).
              </li>
            </ul>
          </>
        ) : (
          <>
            darktable puffert Metadaten in seiner internen Datenbank (<code>library.db</code>). Wenn
            Du in RapidReady Bewertungen, Auswahlen oder Farblabels für Fotos änderst, die bereits
            in darktable vorhanden sind:
            <ul className="list-disc list-inside mt-1.5 space-y-1 text-[12px]">
              <li>
                <strong>Automatischer Startabgleich:</strong> Aktiviere in darktable unter{' '}
                <em>Einstellungen &gt; Speicher</em> die Option{' '}
                <em>„Nach aktualisierten XMP-Dateien beim Start suchen“</em>.
              </li>
              <li>
                <strong>Manuelles Neuladen:</strong> Wähle im Leuchttisch von darktable die Fotos
                aus und klicke auf <em>Verlaufsstapel &gt; Begleitdatei laden</em> oder{' '}
                <em>Ausgewählte Bilder &gt; XMP-Dateien aktualisieren</em>.
              </li>
              <li>
                <strong>Farbetiketten &amp; Bewertungen:</strong> RapidReady schreibt und liest
                darktables Farbetiketten (<code>&lt;darktable:colorlabels&gt;</code>) sowie
                hierarchische Stichwörter (<code>&lt;lr:hierarchicalSubject&gt;</code>) vollkommen
                verlustfrei.
              </li>
              <li>
                <strong>Warum zeigen manche Fotos aus darktable automatisch 1 Stern?</strong>{' '}
                darktable vergibt beim Import standardmäßig jedem Bild 1 Stern (
                <code>xmp:Rating=&quot;1&quot;</code>). Abschaltbar unter{' '}
                <em>Einstellungen &gt; Import &gt; ‚Anfängliche Bewertung beim Import: 0‘</em> (oder
                in RapidReady per <Kbd keys={['Cmd', 'A']} /> und <Kbd keys={['0']} /> zurücksetzen).
              </li>
            </ul>
          </>
        )}
      </InfoBox>

      <TipBox
        title={isEn ? 'Custom Applications & System Default' : 'Eigene Applikationen & System-Standard'}
      >
        {isEn ? (
          <>
            Open photos in any application of your choice (such as DxO PhotoLab, Capture One,
            Affinity Photo, or RawTherapee) by selecting <strong>&quot;Custom App…&quot;</strong> in
            Settings. Alternatively, choose <strong>&quot;System Default&quot;</strong> to delegate
            opening to your operating system&apos;s default RAW viewer.
          </>
        ) : (
          <>
            Öffne Fotos in jeder beliebigen Software (z. B. DxO PhotoLab, Capture One, Affinity
            Photo oder RawTherapee), indem Du in den Einstellungen <strong>„Eigene App…“</strong>{' '}
            wählst. Mit <strong>„System-Standard“</strong> startet das vom Betriebssystem
            registrierte Standardprogramm für RAW-Dateien.
          </>
        )}
      </TipBox>
    </div>
  );
}
