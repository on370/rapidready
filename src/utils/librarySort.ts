interface RatedItem {
  culling: { rating: number; flag: number | null };
}

interface PathItem {
  path: string;
}

const MAX_RATING = 5;
// One bucket per (rating, flag) pair: rating 0..5 x flag -1/0/1.
const BUCKET_COUNT = (MAX_RATING + 1) * 3;

function ratingBucket(item: RatedItem): number {
  const rating = Math.min(MAX_RATING, Math.max(0, (item.culling.rating || 0) | 0));
  const flag = Math.sign(item.culling.flag || 0);
  return rating * 3 + flag + 1;
}

/**
 * Orders items by rating, then by flag (pick > none > reject), in the given direction.
 * Stable: items with the same rating and flag keep their input order, so callers pass
 * the list pre-sorted by the tie-breaker (filename). Counting sort, O(n), cheap enough
 * to re-run on every rating change.
 */
export function sortByRating<T extends RatedItem>(items: readonly T[], direction: 'asc' | 'desc'): T[] {
  const buckets: T[][] = Array.from({ length: BUCKET_COUNT }, () => []);
  for (const item of items) {
    buckets[ratingBucket(item)].push(item);
  }
  const result: T[] = [];
  if (direction === 'asc') {
    for (let b = 0; b < BUCKET_COUNT; b++) {
      for (const item of buckets[b]) result.push(item);
    }
  } else {
    for (let b = BUCKET_COUNT - 1; b >= 0; b--) {
      for (const item of buckets[b]) result.push(item);
    }
  }
  return result;
}

/**
 * Resolves the index of the active photo in `items`. The stored index is only trusted
 * while it still points at a selected photo; after a re-sort or filter change it falls
 * back to the first selected photo, so focus follows the photo rather than the slot.
 */
export function resolveActiveIndex(items: readonly PathItem[], storedIndex: number, selectedPaths: ReadonlySet<string>): number {
  if (items.length === 0) return 0;
  const clamped = Math.min(Math.max(storedIndex, 0), items.length - 1);
  if (selectedPaths.size === 0 || selectedPaths.has(items[clamped].path)) return clamped;
  const idx = items.findIndex((item) => selectedPaths.has(item.path));
  return idx !== -1 ? idx : clamped;
}

/**
 * With several photos selected, the stored index can point at another selected photo after
 * a re-sort. Returns the new index of the previously active photo (`anchor`), or -1 if it is
 * gone or deselected, or if focus was moved on purpose in the meantime (navigation, auto-advance).
 */
export function findMovedActiveIndex(
  items: readonly PathItem[],
  anchor: { path: string | null; index: number },
  storedIndex: number,
  selectedPaths: ReadonlySet<string>
): number {
  if (anchor.path === null || anchor.index !== storedIndex || !selectedPaths.has(anchor.path)) return -1;
  return items.findIndex((item) => item.path === anchor.path);
}

/**
 * Finds the photo that followed `path` in `previousOrder` and is still shown in `items`,
 * wrapping around at the end and skipping `excluded` paths. Used to advance after a culling
 * change that has already re-sorted the list. Returns null if there is none.
 */
export function findNextInPreviousOrder(
  previousOrder: readonly PathItem[],
  items: readonly PathItem[],
  path: string,
  excluded: ReadonlySet<string>
): string | null {
  const start = previousOrder.findIndex((item) => item.path === path);
  if (start === -1) return null;
  const available = new Set(items.map((item) => item.path));
  for (let step = 1; step < previousOrder.length; step++) {
    const candidate = previousOrder[(start + step) % previousOrder.length].path;
    if (available.has(candidate) && !excluded.has(candidate)) return candidate;
  }
  return null;
}

/**
 * A culling pass through a list that re-sorts itself. `order` is the order from before the
 * first re-sort, `focus` the photo the pass is at. "Next" and "previous" go through `order`,
 * so photos that jumped away after being rated are not visited again.
 */
export interface CullingPass {
  order: readonly PathItem[];
  focus: string;
}

/**
 * Starts or continues a pass after the list changed from `previous` to `items`. Returns null
 * if there is nothing to follow, or if `items` has photos the pass doesn't know (filter
 * removed, new photos).
 */
export function updateCullingPass(
  pass: CullingPass | null,
  previous: readonly PathItem[],
  items: readonly PathItem[],
  focus: string | undefined
): CullingPass | null {
  if (focus === undefined) return null;
  const sameOrder = previous.length === items.length && previous.every((item, i) => item.path === items[i].path);
  if (sameOrder) return pass?.focus === focus ? pass : null;
  // Keep the first order, also when the focused photo was filtered out and focus had to move on
  const continues = pass !== null && (pass.focus === focus || !items.some((item) => item.path === pass.focus));
  const order = continues ? pass.order : previous;
  const known = new Set(order.map((item) => item.path));
  return items.every((item) => known.has(item.path)) ? { order, focus } : null;
}

/**
 * Index in `items` of the next (`delta` 1) or previous (-1) photo of the pass that is still
 * shown, or of `path` itself at either end. Returns null if `path` is not where the pass is at;
 * callers then step by position.
 */
export function stepCullingPass(pass: CullingPass | null, items: readonly PathItem[], path: string | undefined, delta: 1 | -1): number | null {
  if (pass === null || pass.focus !== path) return null;
  const indexByPath = new Map(items.map((item, i) => [item.path, i]));
  const start = pass.order.findIndex((item) => item.path === path);
  for (let i = start + delta; start !== -1 && i >= 0 && i < pass.order.length; i += delta) {
    const idx = indexByPath.get(pass.order[i].path);
    if (idx !== undefined) return idx;
  }
  return indexByPath.get(path) ?? null;
}
