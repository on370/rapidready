import { buildCalendarRows, dayKey, type CalendarRow } from './calendarMonths.ts';

function assert(condition: boolean, msg?: string) {
  if (!condition) throw new Error(msg || 'Assertion failed');
}
assert.strictEqual = (a: any, b: any, msg?: string) => {
  if (a !== b) throw new Error(msg || `Expected ${b}, got ${a}`);
};

const show = (rows: CalendarRow[]) =>
  rows
    .map((r) =>
      r.type === 'month' ? `${r.year}-${r.month}` : `(${r.from.year}-${r.from.month}..${r.to.year}-${r.to.month})`
    )
    .join(' ');

console.log('Testing calendar days...');
{
  assert.strictEqual(dayKey({ date: '2026-11-05T10:00:00' }), '2026-11-05');
  assert.strictEqual(dayKey({ date: '2026:11:05 10:00:00' }), '2026-11-05');
  assert.strictEqual(dayKey({ date: null, date_modified: '2026-01-02 03:04:05' }), '2026-01-02');
  assert.strictEqual(dayKey({ date: '2024-02-29' }), '2024-02-29');
  // Impossible dates fall back to the next source
  assert.strictEqual(dayKey({ date: '0000:00:00 00:00:00' }), null);
  assert.strictEqual(dayKey({ date: '2026-13-01' }), null);
  assert.strictEqual(dayKey({ date: '2026-02-30', date_modified: '2026-03-01' }), '2026-03-01');
  const noon = new Date(2025, 5, 7, 12).getTime() / 1000;
  assert.strictEqual(dayKey({ date: '0000:00:00 00:00:00', mtime: noon }), '2025-06-07');
  assert.strictEqual(dayKey({ date: null }), null);
}

console.log('Testing calendar months...');
{
  assert.strictEqual(show(buildCalendarRows([])), '');
  assert.strictEqual(show(buildCalendarRows(['2026-05-01', '2026-05-31'])), '2026-5');
  // Unsorted input, across a year boundary, short gap kept as months
  assert.strictEqual(show(buildCalendarRows(['2026-02-01', '2025-11-30'])), '2025-11 2025-12 2026-1 2026-2');
  // Three empty months stay, four are collapsed
  assert.strictEqual(show(buildCalendarRows(['2026-01-01', '2026-05-01'])), '2026-1 2026-2 2026-3 2026-4 2026-5');
  assert.strictEqual(show(buildCalendarRows(['2026-01-01', '2026-06-01'])), '2026-1 (2026-2..2026-5) 2026-6');
  // Wrong camera clock: one line instead of hundreds of months
  assert.strictEqual(
    show(buildCalendarRows(['1970-01-01', '2026-11-05', '2026-12-01'])),
    '1970-1 (1970-2..2026-10) 2026-11 2026-12'
  );
}

console.log('All calendar tests passed.');
