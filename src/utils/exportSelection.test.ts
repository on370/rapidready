import type { LibraryImage } from '../stores/libraryStore';
import { collectSelectionForExport } from './exportSelection.ts';

function assertEqual<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function makeImg(
  path: string,
  stackMembers?: LibraryImage[],
  stackSubfolderLabels?: string[]
): LibraryImage {
  const name = path.split('/').pop() || path;
  return {
    path,
    name,
    size: 1000,
    date: null,
    camera: null,
    lens: null,
    iso: null,
    aperture: null,
    shutter: null,
    culling: { flag: null, rating: 0, color: null, tags: [] },
    stackMembers,
    stackSubfolderLabels,
  };
}

// 1. Grid order vs click order
{
  const a = makeImg('/archive/01.ARW');
  const b = makeImg('/archive/02.ARW');
  const c = makeImg('/archive/03.ARW');
  // User clicked c, then a
  const selected = new Set(['/archive/03.ARW', '/archive/01.ARW']);
  const res = collectSelectionForExport([a, b, c], selected, { expandStacks: false });
  assertEqual(res.selectedItemCount, 2, 'selectedItemCount');
  assertEqual(res.paths.join(','), '/archive/01.ARW,/archive/03.ARW', 'preserves grid order');
}

// 2. RAW + camera JPEG stack -> picks exactly 1 best source (JPEG when expandStacks=true, RAW when false)
{
  const raw = makeImg('/archive/DSC0001.ARW');
  const jpg = makeImg('/archive/DSC0001.JPG');
  const stacked = makeImg('/archive/DSC0001.ARW', [raw, jpg], ['JPG']);
  const selected = new Set(['/archive/DSC0001.ARW']);

  const expanded = collectSelectionForExport([stacked], selected, { expandStacks: true });
  assertEqual(expanded.selectedItemCount, 1, 'expanded selectedItemCount');
  assertEqual(expanded.paths.length, 1, 'single best source per stack');
  assertEqual(expanded.paths[0], '/archive/DSC0001.JPG', 'prefers companion JPEG over RAW');

  const notExpanded = collectSelectionForExport([stacked], selected, { expandStacks: false });
  assertEqual(notExpanded.selectedItemCount, 1, 'notExpanded selectedItemCount');
  assertEqual(notExpanded.paths.join(','), '/archive/DSC0001.ARW', 'notExpanded keeps item.path');
}

// 3. RAW + camera JPEG + LR/JPG developed subfolder derivative -> prefers LR/JPG derivative
{
  const raw = makeImg('/archive/DSC0002.ARW');
  const camJpg = makeImg('/archive/DSC0002.JPG');
  const devJpg = makeImg('/archive/LR/DSC0002.JPG');
  const stacked = makeImg('/archive/DSC0002.ARW', [raw, camJpg, devJpg], ['JPG', 'LR/JPG']);
  const selected = new Set(['/archive/DSC0002.ARW']);

  const res = collectSelectionForExport([stacked], selected, { expandStacks: true });
  assertEqual(res.paths.length, 1, 'single best derivative');
  assertEqual(res.paths[0], '/archive/LR/DSC0002.JPG', 'prefers developed subfolder derivative');
}

// 4. Case/slash-insensitive deduplication & filter-hidden selected paths appended at end
{
  const a = makeImg('/archive/01.ARW');
  const b = makeImg('/archive/02.ARW');
  const selected = new Set(['/archive/hidden_1.ARW', '\\archive\\02.arw', '/archive/hidden_2.ARW']);
  const res = collectSelectionForExport([a, b], selected, { expandStacks: false });
  assertEqual(res.selectedItemCount, 3, 'counts visible + hidden selected items');
  assertEqual(
    res.paths.join(','),
    '/archive/02.ARW,/archive/hidden_1.ARW,/archive/hidden_2.ARW',
    'visible in grid order first, then filter-hidden in selection order'
  );
}

console.log('All exportSelection assertions passed.');
