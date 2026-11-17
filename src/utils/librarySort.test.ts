import { sortByRating, resolveActiveIndex, findMovedActiveIndex, findNextInPreviousOrder } from './librarySort.ts';

function assert(condition: boolean, msg?: string) {
  if (!condition) throw new Error(msg || 'Assertion failed');
}
assert.strictEqual = (a: any, b: any, msg?: string) => {
  if (a !== b) throw new Error(msg || `Expected ${b}, got ${a}`);
};

const img = (path: string, rating: number, flag: number | null = null) => ({ path, culling: { rating, flag } });
const paths = (items: { path: string }[]) => items.map((i) => i.path).join(',');

console.log('Testing library sort...');

// 1. Rating descending, flag as secondary key, input order as tie-breaker
{
  const list = [img('a', 3), img('b', 5), img('c', 3, 1), img('d', 0, -1), img('e', 3), img('f', 0)];
  assert.strictEqual(paths(sortByRating(list, 'desc')), 'b,c,a,e,f,d');
  assert.strictEqual(paths(sortByRating(list, 'asc')), 'd,f,a,e,c,b');
  assert.strictEqual(paths(list), 'a,b,c,d,e,f', 'input must not be mutated');
}

// 2. Missing / out-of-range values are clamped instead of throwing
{
  const list = [img('a', 9), { path: 'b', culling: { rating: undefined as unknown as number, flag: null } }, img('c', -2)];
  assert.strictEqual(paths(sortByRating(list, 'desc')), 'a,b,c');
}

// 3. Re-sort after a rating change moves the photo
{
  const before = [img('a', 0), img('b', 0), img('c', 0)];
  const after = [img('a', 0), img('b', 4), img('c', 0)];
  assert.strictEqual(paths(sortByRating(before, 'desc')), 'a,b,c');
  assert.strictEqual(paths(sortByRating(after, 'desc')), 'b,a,c');
}

// 4. Active index follows the selected photo, not the slot
{
  const list = [img('b', 4), img('a', 0), img('c', 0)];
  assert.strictEqual(resolveActiveIndex(list, 1, new Set(['b'])), 0, 'moved photo is found by path');
  assert.strictEqual(resolveActiveIndex(list, 1, new Set(['a'])), 1, 'valid index is kept');
  assert.strictEqual(resolveActiveIndex(list, 7, new Set(['c'])), 2, 'out-of-range index');
  assert.strictEqual(resolveActiveIndex(list, 7, new Set()), 2, 'no selection clamps');
  assert.strictEqual(resolveActiveIndex(list, 1, new Set(['gone'])), 1, 'selected photo filtered out clamps');
  assert.strictEqual(resolveActiveIndex([], 3, new Set(['a'])), 0, 'empty list');
}

// 5. Auto-advance: the next photo is picked before the re-sort and stays active afterwards
{
  const before = [img('a', 3), img('b', 3), img('c', 3), img('d', 3)];
  const cull = (rating: number, flag: number | null) => before.map((i) => (i.path === 'b' ? img('b', rating, flag) : i));
  for (const direction of ['asc', 'desc'] as const) {
    for (const [rating, flag] of [[5, 1], [3, -1]] as const) {
      const after = sortByRating(cull(rating, flag), direction);
      assert.strictEqual(after[resolveActiveIndex(after, 2, new Set(['c']))].path, 'c', `${direction}, rating ${rating}, flag ${flag}`);
    }
  }
}

// 6. Undo restores both the order and the focused photo's position
{
  const before = [img('a', 2), img('b', 2), img('c', 2)];
  const rated = sortByRating([img('a', 2), img('b', 2), img('c', 5)], 'desc');
  assert.strictEqual(paths(rated), 'c,a,b');
  const undone = sortByRating(before, 'desc');
  assert.strictEqual(paths(undone), 'a,b,c');
  assert.strictEqual(resolveActiveIndex(undone, 0, new Set(['c'])), 2);
}

// 7. Multi-selection: the active photo is followed although its old slot holds another selected photo
{
  const list = [img('c', 5), img('a', 0), img('b', 0), img('d', 0)];
  const selected = new Set(['a', 'b', 'c']);
  const anchor = { path: 'c', index: 2 };
  assert.strictEqual(resolveActiveIndex(list, 2, selected), 2, 'the index alone would switch to b');
  assert.strictEqual(findMovedActiveIndex(list, anchor, 2, selected), 0);
  assert.strictEqual(findMovedActiveIndex(list, anchor, 3, selected), -1, 'focus was moved on purpose');
  assert.strictEqual(findMovedActiveIndex(list, anchor, 2, new Set(['a', 'b'])), -1, 'no longer selected');
  assert.strictEqual(findMovedActiveIndex(list.slice(1), anchor, 2, selected), -1, 'filtered out');
  assert.strictEqual(findMovedActiveIndex(list, { path: null, index: 2 }, 2, selected), -1, 'nothing to follow');
}

// 8. Compare: after a reject the next photo comes from the order before the re-sort
{
  const before = [img('a', 5), img('b', 3), img('c', 3), img('d', 1)];
  const after = sortByRating([img('a', 5), img('b', 3, -1), img('c', 3), img('d', 1)], 'desc');
  assert.strictEqual(paths(after), 'a,c,b,d');
  assert.strictEqual(findNextInPreviousOrder(before, after, 'b', new Set(['a'])), 'c');
  assert.strictEqual(findNextInPreviousOrder(before, after, 'b', new Set(['c'])), 'd', 'skips photos in other slots');
  assert.strictEqual(findNextInPreviousOrder(before, after, 'd', new Set()), 'a', 'wraps around');
  assert.strictEqual(findNextInPreviousOrder(before, [img('b', 3, -1), img('d', 1)], 'b', new Set()), 'd', 'skips filtered-out photos');
  assert.strictEqual(findNextInPreviousOrder(before, after, 'b', new Set(['a', 'c', 'd'])), null);
  assert.strictEqual(findNextInPreviousOrder(before, after, 'gone', new Set()), null);
}

console.log('All library sort tests passed.');
