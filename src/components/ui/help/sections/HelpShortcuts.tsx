import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import { useSettingsStore, getRawDeveloperDisplayName } from '../../../../stores/settingsStore';
import { SectionHeading, Kbd, TipBox } from '../HelpShared';
import { isMac } from '../../../../utils/platform';

interface ShortcutItem {
  desc: string;
  keys: string[];
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

export function HelpShortcuts() {
  const { i18n } = useTranslation();
  const isEn = !isGermanLang(i18n);
  const { shortcutPreset, rawDeveloper, customRawDeveloperPath } = useSettingsStore();
  const isDarktable = shortcutPreset === 'darktable';
  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);

  const groups: ShortcutGroup[] = isEn
    ? [
        {
          title: 'Navigation & Views',
          items: [
            { desc: 'Next Image', keys: ['→', '|', 'J', '|', 'Space'] },
            { desc: 'Previous Image', keys: ['←', '|', 'K', '|', 'Shift', 'Space'] },
            { desc: 'Previous / Next Folder (in Loupe)', keys: ['↑', '/', '↓'] },
            { desc: 'Detail View (Loupe)', keys: ['E', '|', 'Enter'] },
            { desc: 'Side-by-Side Compare View', keys: ['C'] },
            { desc: 'Switch Active Slot (in Compare)', keys: ['Tab'] },
            { desc: 'Grid View', keys: ['G'] },
            { desc: 'Calendar View', keys: ['M'] },
            { desc: 'Quick Search', keys: ['Cmd', 'F', '|', '/'] },
            { desc: 'Toggle RAW + JPEG Stacking', keys: ['Alt', 'S'] },
            { desc: 'Toggle Full Window & Slideshow', keys: ['F'] },
            { desc: 'Play / Pause Slideshow (in Full Window)', keys: ['Space'] },
            { desc: 'Toggle Live-Histogram', keys: ['H'] },
            { desc: 'Toggle Focus Peaking', keys: ['Shift', 'F'] },
            { desc: 'Toggle AF focus point overlay', keys: ['A'] },
            { desc: 'Back to all photos / Exit Loupe & Full Window', keys: ['Escape'] },
            { desc: 'Select All Images', keys: ['Cmd', 'A'] },
            { desc: 'Add / Remove Image from Selection', keys: ['Cmd', 'Click'] },
            { desc: 'Select Range', keys: ['Shift', 'Click', '|', 'Shift', '←→↑↓'] },
            { desc: 'Add Range to Selection', keys: ['Cmd', 'Shift', 'Click'] },
            { desc: 'Open Import View', keys: ['Cmd', '1'] },
            { desc: 'Open Library View', keys: ['Cmd', '2'] },
            { desc: 'Toggle Window Fullscreen', keys: isMac ? ['Ctrl', 'Cmd', 'F'] : ['F11'] },
          ],
        },
        {
          title: `Culling & Rating (${isDarktable ? 'darktable scheme' : 'Lightroom scheme'})`,
          items: [
            { desc: 'Pick (Flag)', keys: ['P'] },
            { desc: 'Reject', keys: isDarktable ? ['R', '|', 'X'] : ['X'] },
            { desc: 'Unflag (Neutral)', keys: ['U'] },
            { desc: 'Rating 1 to 5 Stars', keys: ['1', '-', '5'] },
            { desc: 'Remove Rating', keys: ['0'] },
            { desc: 'Assign Red Label', keys: isDarktable ? ['6', '|', 'F2'] : ['6'] },
            { desc: 'Assign Yellow Label', keys: isDarktable ? ['7', '|', 'F3'] : ['7'] },
            { desc: 'Assign Green Label', keys: isDarktable ? ['8', '|', 'F4'] : ['8'] },
            { desc: 'Assign Blue Label', keys: isDarktable ? ['9', '|', 'F5'] : ['9'] },
            { desc: 'Undo Culling Change', keys: ['Cmd', 'Z'] },
            { desc: 'Redo Culling Change', keys: isMac ? ['Cmd', 'Shift', 'Z'] : ['Ctrl', 'Y'] },
          ],
        },
        {
          title: 'Zoom, Pan & Rotate',
          items: [
            { desc: 'Toggle 100% Zoom', keys: ['Z', '|', 'Click'] },
            { desc: 'Reset Zoom to Fit', keys: ['Double-Click'] },
            { desc: 'Zoom In Stepwise', keys: ['+', '|', 'Scroll Up'] },
            { desc: 'Zoom Out Stepwise', keys: ['-', '|', 'Scroll Down'] },
            { desc: 'Pan / Drag Image', keys: ['Drag Mouse'] },
            { desc: 'Rotate Clockwise (90°)', keys: ['.', '|', 'Cmd', 'R'] },
            { desc: 'Rotate Counter-Clockwise', keys: [',', '|', 'Cmd', 'L'] },
          ],
        },
        {
          title: 'System & Workflow Integration',
          items: [
            { desc: `Edit in ${devName}`, keys: isDarktable ? ['Shift', 'R'] : ['R'] },
            { desc: 'Show in Explorer / Finder / File Manager', keys: ['Cmd', 'Shift', 'F'] },
            { desc: 'Export Selected Photos', keys: ['Cmd', 'Shift', 'E'] },
            { desc: 'Open Settings', keys: ['Cmd', ','] },
            { desc: 'Show Help & Manual', keys: ['F1', '|', 'Cmd', '/'] },
            { desc: 'Quit RapidReady', keys: ['Cmd', 'Q'] },
          ],
        },
      ]
    : [
        {
          title: 'Navigation & Ansichten',
          items: [
            { desc: 'Nächstes Bild', keys: ['→', '|', 'J', '|', 'Space'] },
            { desc: 'Vorheriges Bild', keys: ['←', '|', 'K', '|', 'Shift', 'Space'] },
            { desc: 'Vorheriger / Nächster Ordner (in Lupe)', keys: ['↑', '/', '↓'] },
            { desc: 'Detailansicht (Lupe)', keys: ['E', '|', 'Enter'] },
            { desc: 'Side-by-Side Vergleichsansicht', keys: ['C'] },
            { desc: 'Aktiven Slot wechseln (im Vergleich)', keys: ['Tab'] },
            { desc: 'Rasteransicht (Grid)', keys: ['G'] },
            { desc: 'Kalenderansicht', keys: ['M'] },
            { desc: 'Schnellsuche öffnen', keys: ['Cmd', 'F', '|', '/'] },
            { desc: 'RAW + JPG stapeln umschalten', keys: ['Alt', 'S'] },
            { desc: 'Vollfenster & Diashow umschalten', keys: ['F'] },
            { desc: 'Diashow Start / Pause (im Vollfenster)', keys: ['Space'] },
            { desc: 'Live-Histogramm umschalten', keys: ['H'] },
            { desc: 'Focus Peaking umschalten', keys: ['Shift', 'F'] },
            { desc: 'AF-Messfeld (Fokuspunkte) ein-/ausschalten', keys: ['A'] },
            { desc: 'Zurück zu allen Fotos / Lupe & Vollfenster verlassen', keys: ['Escape'] },
            { desc: 'Alle Bilder auswählen', keys: ['Cmd', 'A'] },
            { desc: 'Bild zur Auswahl hinzufügen / entfernen', keys: ['Cmd', 'Klick'] },
            { desc: 'Bereich auswählen', keys: ['Shift', 'Klick', '|', 'Shift', '←→↑↓'] },
            { desc: 'Bereich zur Auswahl hinzufügen', keys: ['Cmd', 'Shift', 'Klick'] },
            { desc: 'Import-Ansicht öffnen', keys: ['Cmd', '1'] },
            { desc: 'Bibliothek-Ansicht öffnen', keys: ['Cmd', '2'] },
            { desc: 'Fenster-Vollbild umschalten', keys: isMac ? ['Ctrl', 'Cmd', 'F'] : ['F11'] },
          ],
        },
        {
          title: `Culling & Bildbewertung (${isDarktable ? 'darktable-Schema' : 'Lightroom-Schema'})`,
          items: [
            { desc: 'Auswählen (Pick)', keys: ['P'] },
            { desc: 'Verwerfen (Reject)', keys: isDarktable ? ['R', '|', 'X'] : ['X'] },
            { desc: 'Markierung aufheben (Unflag)', keys: ['U'] },
            { desc: 'Sterne-Bewertung 1 bis 5', keys: ['1', '-', '5'] },
            { desc: 'Bewertung entfernen', keys: ['0'] },
            { desc: 'Rotes Farblabel zuweisen', keys: isDarktable ? ['6', '|', 'F2'] : ['6'] },
            { desc: 'Gelbes Farblabel zuweisen', keys: isDarktable ? ['7', '|', 'F3'] : ['7'] },
            { desc: 'Grünes Farblabel zuweisen', keys: isDarktable ? ['8', '|', 'F4'] : ['8'] },
            { desc: 'Blaues Farblabel zuweisen', keys: isDarktable ? ['9', '|', 'F5'] : ['9'] },
            { desc: 'Culling rückgängig machen', keys: ['Cmd', 'Z'] },
            { desc: 'Culling wiederholen', keys: isMac ? ['Cmd', 'Shift', 'Z'] : ['Strg', 'Y'] },
          ],
        },
        {
          title: 'Zoom, Pan & Drehung',
          items: [
            { desc: '100% Zoom umschalten', keys: ['Z', '|', 'Klick'] },
            { desc: 'Zoom auf Fit zurücksetzen', keys: ['Doppelklick'] },
            { desc: 'Stufenweise vergrößern', keys: ['+', '|', 'Mausrad nach oben'] },
            { desc: 'Stufenweise verkleinern', keys: ['-', '|', 'Mausrad nach unten'] },
            { desc: 'Ausschnitt verschieben (Pan)', keys: ['Maus ziehen'] },
            { desc: 'Im Uhrzeigersinn drehen (90°)', keys: ['.', '|', 'Cmd', 'R'] },
            { desc: 'Gegen Uhrzeigersinn drehen', keys: [',', '|', 'Cmd', 'L'] },
          ],
        },
        {
          title: 'System & Workflow-Integration',
          items: [
            { desc: `In ${devName} bearbeiten`, keys: isDarktable ? ['Shift', 'R'] : ['R'] },
            { desc: 'Im Explorer / Finder / Dateimanager anzeigen', keys: ['Cmd', 'Shift', 'F'] },
            { desc: 'Auswahl direkt exportieren', keys: ['Cmd', 'Shift', 'E'] },
            { desc: 'Einstellungen öffnen', keys: ['Cmd', ','] },
            { desc: 'Hilfe & Handbuch anzeigen', keys: ['F1', '|', 'Cmd', '/'] },
            { desc: 'RapidReady beenden', keys: ['Cmd', 'Q'] },
          ],
        },
      ];

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading
        title={isEn ? 'Keyboard Shortcuts' : 'Tastatur-Kurzbefehle (Shortcuts)'}
        subtitle={
          isEn
            ? 'All keyboard shortcuts for blazing-fast culling, navigation, and rating without switching to the mouse.'
            : 'Sämtliche Tastaturbefehle für blitzschnelles Sichten, Navigieren und Bewerten ohne Mauswechsel.'
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {groups.map((group, idx) => (
          <div
            key={idx}
            className="p-4 bg-app-card border border-app-border rounded-xl flex flex-col gap-2.5 shadow-xs"
          >
            <h3 className="text-xs font-bold text-txt-secondary uppercase tracking-wider border-b border-app-border/40 pb-2">
              {group.title}
            </h3>
            <div className="flex flex-col divide-y divide-app-border/30">
              {group.items.map((item, i) => (
                <div key={i} className="flex items-center justify-between py-1.5 text-xs">
                  <span className="text-txt-primary">{item.desc}</span>
                  <Kbd keys={item.keys} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <TipBox title={isEn ? 'Configurable Shortcut Schemes & RAW Developer' : 'Konfigurierbare Tastenkürzel & RAW-Entwickler'}>
        {isEn ? (
          <>
            RapidReady supports both the <strong>Lightroom standard</strong> (P = Pick, X = Reject, R = Open in {devName})
            and the <strong>darktable scheme</strong> (R = Reject, Shift+R = Open in {devName}, F2–F5 = Colors). You can
            switch schemas and configure your preferred RAW developer (RapidRAW, darktable, Lightroom, System Default, or Custom App) at any time in <em>Settings</em>.
          </>
        ) : (
          <>
            RapidReady unterstützt sowohl den <strong>Lightroom-Standard</strong> (P = Pick, X = Reject, R = In {devName} öffnen)
            als auch das <strong>darktable-Schema</strong> (R = Reject, Shift+R = In {devName} öffnen, F2–F5 = Farben). Du kannst
            das Schema und Deinen bevorzugten RAW-Entwickler (RapidRAW, darktable, Lightroom, System-Standard oder Eigene App) jederzeit unter <em>Einstellungen</em> anpassen.
          </>
        )}
      </TipBox>

      <TipBox title={isEn ? 'Esc Key in Grid View' : 'Tipp zur Esc-Taste im Grid'}>
        {isEn ? (
          <>
            When viewing a subfolder, a collection, or the 'Last Import' view, simply press{' '}
            <Kbd keys={['Escape']} />. This clears any folder or album filter and immediately shows
            all photos in your library location.
          </>
        ) : (
          <>
            Wenn Du Dich in einem Unterordner, einer Sammlung oder der Ansicht „Letzter Import“ befindest,
            drücke einfach <Kbd keys={['Escape']} />. Dadurch wird die Auswahl aufgehoben und das Raster
            schaltet sofort zurück auf alle Fotos Deiner Bibliothek.
          </>
        )}
      </TipBox>
    </div>
  );
}
