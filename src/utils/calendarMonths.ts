/**
 * Pure helpers for the calendar view: which day a photo belongs to and which months to show.
 */

export interface CalendarPhoto {
  date?: string | null;
  date_modified?: string | null;
  mtime?: number | null;
}

/** A month block, or a longer stretch of months without photos that is shown as a single line. */
export type CalendarRow =
  | { type: 'month'; year: number; month: number }
  | { type: 'gap'; from: { year: number; month: number }; to: { year: number; month: number } };

/** Up to this many empty months in a row are shown as months; longer stretches become one line. */
export const MAX_EMPTY_MONTHS = 3;

const pad = (n: number) => String(n).padStart(2, '0');

function parseDay(raw: string | null | undefined): string | null {
  const m = raw?.match(/^(\d{4})[-:](\d{2})[-:](\d{2})/);
  if (!m) return null;
  // Cameras without a set clock write dates such as "0000:00:00", which are not real days.
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const isRealDay =
    d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
  return isRealDay ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Local calendar day ("YYYY-MM-DD") a photo was taken on, from its capture date or file time. */
export function dayKey(img: CalendarPhoto): string | null {
  const day = parseDay(img.date) ?? parseDay(img.date_modified);
  if (day) return day;
  if (img.mtime) {
    const d = new Date(img.mtime * 1000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return null;
}

/**
 * Months from the first to the last day in reading order. Short gaps stay visible as empty months;
 * long ones are collapsed, so one photo with a wrong camera clock cannot add hundreds of them.
 */
export function buildCalendarRows(dayKeys: Iterable<string>): CalendarRow[] {
  const toMonth = (index: number) => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  const indexes = new Set<number>();
  for (const key of dayKeys) {
    const [y, m] = key.split('-').map(Number);
    indexes.add(y * 12 + m - 1);
  }

  const rows: CalendarRow[] = [];
  let prev: number | null = null;
  for (const index of [...indexes].sort((a, b) => a - b)) {
    if (prev !== null) {
      if (index - prev - 1 > MAX_EMPTY_MONTHS) {
        rows.push({ type: 'gap', from: toMonth(prev + 1), to: toMonth(index - 1) });
      } else {
        for (let i = prev + 1; i < index; i++) rows.push({ type: 'month', ...toMonth(i) });
      }
    }
    rows.push({ type: 'month', ...toMonth(index) });
    prev = index;
  }
  return rows;
}
