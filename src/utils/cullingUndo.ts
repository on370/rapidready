export const UNDO_LIMIT = 100;

export interface CullingSnapshot {
  flag: number | null;
  rating: number;
  color: string | null;
  tags: string[];
}

export type UndoKind = 'flag' | 'rating' | 'color' | 'tags' | 'culling' | 'rotation';

export interface CullingChange {
  path: string;
  before: CullingSnapshot;
  after: CullingSnapshot;
}

export type UndoStep =
  | { type: 'culling'; kind: UndoKind; changes: CullingChange[] }
  | { type: 'rotation'; kind: 'rotation'; paths: string[]; direction: 'cw' | 'ccw' };

export interface BatchRestorePatch {
  paths: string[];
  flag: number | null;
  rating: number | null;
  color: string | null;
}

export interface PerPhotoTagRestore {
  path: string;
  target: CullingSnapshot;
}

export interface RestorePlan {
  batchPatches: BatchRestorePatch[];
  perPhotoTagUpdates: PerPhotoTagRestore[];
}

export function snapshotCulling(culling: {
  flag?: number | null;
  rating?: number;
  color?: string | null;
  tags?: string[];
}): CullingSnapshot {
  return {
    flag: culling.flag ?? null,
    rating: culling.rating ?? 0,
    color: culling.color ?? null,
    tags: Array.isArray(culling.tags) ? [...culling.tags] : [],
  };
}

function tagsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function snapshotsEqual(a: CullingSnapshot, b: CullingSnapshot): boolean {
  return (
    a.flag === b.flag &&
    a.rating === b.rating &&
    a.color === b.color &&
    tagsEqual(a.tags, b.tags)
  );
}

export function buildCullingStep(
  paths: string[],
  getBefore: (path: string) => CullingSnapshot | undefined,
  getAfter: (path: string) => CullingSnapshot | undefined
): UndoStep | null {
  const seen = new Set<string>();
  const changes: CullingChange[] = [];

  let flagChanged = false;
  let ratingChanged = false;
  let colorChanged = false;
  let tagsChanged = false;

  for (const path of paths) {
    if (!path || seen.has(path)) continue;
    seen.add(path);

    const before = getBefore(path);
    const after = getAfter(path);
    if (!before || !after) continue;
    if (snapshotsEqual(before, after)) continue;

    if (before.flag !== after.flag) flagChanged = true;
    if (before.rating !== after.rating) ratingChanged = true;
    if (before.color !== after.color) colorChanged = true;
    if (!tagsEqual(before.tags, after.tags)) tagsChanged = true;

    changes.push({
      path,
      before: snapshotCulling(before),
      after: snapshotCulling(after),
    });
  }

  if (changes.length === 0) return null;

  const changedKinds: UndoKind[] = [];
  if (flagChanged) changedKinds.push('flag');
  if (ratingChanged) changedKinds.push('rating');
  if (colorChanged) changedKinds.push('color');
  if (tagsChanged) changedKinds.push('tags');

  const kind: UndoKind = changedKinds.length === 1 ? changedKinds[0] : 'culling';
  return { type: 'culling', kind, changes };
}

function normalizeUndoPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function restrictStep(step: UndoStep, existingPaths: Set<string>): UndoStep | null {
  const normalizedExisting = new Set<string>();
  for (const p of existingPaths) {
    normalizedExisting.add(normalizeUndoPath(p));
  }

  if (step.type === 'culling') {
    const filtered = step.changes.filter((c) => normalizedExisting.has(normalizeUndoPath(c.path)));
    if (filtered.length === 0) return null;
    return { ...step, changes: filtered };
  }
  const filteredPaths = step.paths.filter((p) => normalizedExisting.has(normalizeUndoPath(p)));
  if (filteredPaths.length === 0) return null;
  return { ...step, paths: filteredPaths };
}

export function pushStep(
  stack: UndoStep[],
  step: UndoStep,
  limit: number = UNDO_LIMIT
): UndoStep[] {
  const next = [...stack, step];
  if (next.length > limit) {
    return next.slice(next.length - limit);
  }
  return next;
}

export function inverseDirection(dir: 'cw' | 'ccw'): 'cw' | 'ccw' {
  return dir === 'cw' ? 'ccw' : 'cw';
}

export function planRestore(
  changes: CullingChange[],
  direction: 'undo' | 'redo'
): RestorePlan {
  const batchMap = new Map<string, BatchRestorePatch>();
  const perPhotoTagUpdates: PerPhotoTagRestore[] = [];

  for (const change of changes) {
    const from = direction === 'undo' ? change.after : change.before;
    const target = direction === 'undo' ? change.before : change.after;

    if (!tagsEqual(from.tags, target.tags)) {
      perPhotoTagUpdates.push({
        path: change.path,
        target: snapshotCulling(target),
      });
      continue;
    }

    const flagParam =
      target.flag !== from.flag ? (target.flag === null ? 0 : target.flag) : null;
    const ratingParam = target.rating !== from.rating ? target.rating : null;
    const colorParam =
      target.color !== from.color ? (target.color === null ? 'none' : target.color) : null;

    if (flagParam === null && ratingParam === null && colorParam === null) {
      continue;
    }

    const key = `${flagParam ?? ''}|${ratingParam ?? ''}|${colorParam ?? ''}`;
    const existing = batchMap.get(key);
    if (existing) {
      existing.paths.push(change.path);
    } else {
      batchMap.set(key, {
        paths: [change.path],
        flag: flagParam,
        rating: ratingParam,
        color: colorParam,
      });
    }
  }

  return {
    batchPatches: Array.from(batchMap.values()),
    perPhotoTagUpdates,
  };
}
