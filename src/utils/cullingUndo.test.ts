import {
  UNDO_LIMIT,
  snapshotCulling,
  buildCullingStep,
  restrictStep,
  pushStep,
  inverseDirection,
  planRestore,
  type CullingSnapshot,
  type UndoStep,
} from './cullingUndo.ts';

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// 1. No-op filtering & deduplication
{
  const snap: CullingSnapshot = { flag: 1, rating: 3, color: 'green', tags: ['a'] };
  const step = buildCullingStep(
    ['/p1.arw', '/p1.arw'],
    () => snap,
    () => snapshotCulling(snap)
  );
  assertEqual(step, null, 'no-op step returns null');
}

// 2. Kind inference (single field vs mixed fields) & snapshot immutability
{
  const beforeMap = new Map<string, CullingSnapshot>([
    ['/a.arw', { flag: null, rating: 0, color: null, tags: ['x'] }],
    ['/b.arw', { flag: null, rating: 2, color: null, tags: [] }],
  ]);
  const afterMap = new Map<string, CullingSnapshot>([
    ['/a.arw', { flag: null, rating: 5, color: null, tags: ['x'] }],
    ['/b.arw', { flag: null, rating: 5, color: null, tags: [] }],
  ]);

  const step = buildCullingStep(
    ['/a.arw', '/b.arw', '/a.arw'],
    (p) => beforeMap.get(p),
    (p) => afterMap.get(p)
  );
  assert(step !== null && step.type === 'culling', 'rating step created');
  if (step && step.type === 'culling') {
    assertEqual(step.kind, 'rating', 'kind is rating');
    assertEqual(step.changes.length, 2, 'deduplicated to 2 changes');

    // Plan undo with different previous ratings -> 2 grouped batch patches
    const undoPlan = planRestore(step.changes, 'undo');
    assertEqual(undoPlan.perPhotoTagUpdates.length, 0, 'no tag updates');
    assertEqual(undoPlan.batchPatches.length, 2, 'two distinct rating restore patches');
    assertEqual(undoPlan.batchPatches[0].rating, 0, 'first photo restores rating 0');
    assertEqual(undoPlan.batchPatches[0].flag, null, 'unchanged flag omitted');
    assertEqual(undoPlan.batchPatches[1].rating, 2, 'second photo restores rating 2');

    // Plan redo -> both share rating=5 -> 1 grouped batch patch!
    const redoPlan = planRestore(step.changes, 'redo');
    assertEqual(redoPlan.batchPatches.length, 1, 'redo groups identical targets into 1 batch');
    assertEqual(redoPlan.batchPatches[0].paths.length, 2, 'both paths in 1 redo batch');
    assertEqual(redoPlan.batchPatches[0].rating, 5, 'redo restores rating 5');
  }
}

// 3. Flag null -> 0 and color null -> 'none' encoding
{
  const step = buildCullingStep(
    ['/c.arw'],
    () => ({ flag: null, rating: 0, color: null, tags: [] }),
    () => ({ flag: 1, rating: 0, color: 'red', tags: [] })
  );
  assert(step !== null && step.type === 'culling', 'mixed step created');
  if (step && step.type === 'culling') {
    assertEqual(step.kind, 'culling', 'mixed fields -> culling kind');
    const undoPlan = planRestore(step.changes, 'undo');
    assertEqual(undoPlan.batchPatches.length, 1, '1 batch patch');
    assertEqual(undoPlan.batchPatches[0].flag, 0, 'flag null encoded as 0');
    assertEqual(undoPlan.batchPatches[0].color, 'none', 'color null encoded as none');
    assertEqual(undoPlan.batchPatches[0].rating, null, 'unchanged rating stays null');
  }
}

// 4. Tag restore planning routes to perPhotoTagUpdates
{
  const step = buildCullingStep(
    ['/t1.arw', '/t2.arw'],
    (p) => ({ flag: null, rating: 0, color: null, tags: p === '/t1.arw' ? ['old'] : [] }),
    (p) => ({ flag: null, rating: 0, color: null, tags: p === '/t1.arw' ? ['old', 'new'] : ['new'] })
  );
  assert(step !== null && step.type === 'culling', 'tag step created');
  if (step && step.type === 'culling') {
    assertEqual(step.kind, 'tags', 'kind is tags');
    const undoPlan = planRestore(step.changes, 'undo');
    assertEqual(undoPlan.batchPatches.length, 0, 'no batch patches for tag step');
    assertEqual(undoPlan.perPhotoTagUpdates.length, 2, '2 per-photo tag restores');
    assertEqual(undoPlan.perPhotoTagUpdates[0].target.tags.join(','), 'old', 't1 tags restored');
    assertEqual(undoPlan.perPhotoTagUpdates[1].target.tags.length, 0, 't2 tags restored empty');
  }
}

// 5. UNDO_LIMIT cap
{
  let stack: UndoStep[] = [];
  for (let i = 0; i < UNDO_LIMIT + 15; i++) {
    stack = pushStep(stack, { type: 'rotation', kind: 'rotation', paths: [`/p${i}.arw`], direction: 'cw' });
  }
  assertEqual(stack.length, UNDO_LIMIT, 'stack capped at UNDO_LIMIT');
  const first = stack[0];
  assert(first.type === 'rotation' && first.paths[0] === '/p15.arw', 'oldest 15 entries dropped');
}

// 6. restrictStep filters deleted photos and drops empty steps
{
  const rotStep: UndoStep = {
    type: 'rotation',
    kind: 'rotation',
    paths: ['/a.arw', '/deleted.arw'],
    direction: 'cw',
  };
  const restricted = restrictStep(rotStep, new Set(['/a.arw']));
  assert(restricted !== null && restricted.type === 'rotation', 'restricted step kept');
  if (restricted && restricted.type === 'rotation') {
    assertEqual(restricted.paths.length, 1, 'deleted path removed');
    assertEqual(restricted.paths[0], '/a.arw', 'remaining path kept');
  }
  assertEqual(restrictStep(rotStep, new Set(['/other.arw'])), null, 'empty restricted step returns null');

  // Windows backslash & case-insensitive path matching in restrictStep
  const winStep: UndoStep = {
    type: 'rotation',
    kind: 'rotation',
    paths: ['C:\\Photos\\2026\\IMG_001.ARW'],
    direction: 'ccw',
  };
  const winRestricted = restrictStep(winStep, new Set(['c:/photos/2026/img_001.arw']));
  assert(winRestricted !== null && winRestricted.type === 'rotation', 'windows path matches normalized existing set');
  if (winRestricted && winRestricted.type === 'rotation') {
    assertEqual(winRestricted.paths[0], 'C:\\Photos\\2026\\IMG_001.ARW', 'preserves original path');
  }
}

// 7. inverseDirection
{
  assertEqual(inverseDirection('cw'), 'ccw', 'cw -> ccw');
  assertEqual(inverseDirection('ccw'), 'cw', 'ccw -> cw');
}

console.log('All cullingUndo assertions passed.');
