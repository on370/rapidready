import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import i18n from '../i18n';
import { useLibraryStore, type CullingState } from './libraryStore';
import { useToastStore } from './toastStore';
import { normalizePath } from '../utils/image';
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
} from '../utils/cullingUndo';

const pendingWrites = new Set<Promise<unknown>>();

export function trackCullingWrite<T>(promise: Promise<T>): Promise<T> {
  pendingWrites.add(promise);
  promise.finally(() => {
    pendingWrites.delete(promise);
  });
  return promise;
}

export function captureCullingSnapshots(paths: string[]): Map<string, CullingSnapshot> {
  const { images, imageIndexMap } = useLibraryStore.getState();
  const map = new Map<string, CullingSnapshot>();
  for (const p of paths) {
    if (map.has(p)) continue;
    const idx = imageIndexMap.get(normalizePath(p));
    const img = idx !== undefined ? images[idx] : undefined;
    if (img) {
      map.set(p, snapshotCulling(img.culling));
    }
  }
  return map;
}

export interface UndoStore {
  past: UndoStep[];
  future: UndoStep[];
  isApplying: boolean;
  record: (step: UndoStep | null) => void;
  clear: () => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

async function applyStep(direction: 'undo' | 'redo') {
  const store = useUndoStore.getState();
  if (store.isApplying) return;

  if (useLibraryStore.getState().isArchiveOffline) {
    useToastStore.getState().showWarning(i18n.t('library:offlineBanner.message'));
    return;
  }

  useUndoStore.setState({ isApplying: true });
  try {
    if (pendingWrites.size > 0) {
      await Promise.allSettled(Array.from(pendingWrites));
    }

    const isUndo = direction === 'undo';
    const currentState = useUndoStore.getState();
    const sourceStack = isUndo ? [...currentState.past] : [...currentState.future];
    const targetStack = isUndo ? [...currentState.future] : [...currentState.past];

    const libState = useLibraryStore.getState();
    const existingPathSet = new Set<string>(libState.images.map((img) => normalizePath(img.path)));

    let activeStep: UndoStep | null = null;
    while (sourceStack.length > 0) {
      const candidate = sourceStack.pop()!;
      const restricted = restrictStep(candidate, existingPathSet);
      if (restricted) {
        activeStep = restricted;
        break;
      }
    }

    if (!activeStep) {
      if (isUndo) {
        useUndoStore.setState({ past: sourceStack });
      } else {
        useUndoStore.setState({ future: sourceStack });
      }
      useToastStore.getState().showInfo(
        i18n.t(isUndo ? 'library:undo.nothingToUndo' : 'library:undo.nothingToRedo'),
        undefined,
        2000
      );
      return;
    }

    if (activeStep.type === 'culling') {
      const { imageIndexMap, updateCullingState } = useLibraryStore.getState();

      // 1. Optimistically update store
      for (const change of activeStep.changes) {
        const target = isUndo ? change.before : change.after;
        const idx = imageIndexMap.get(normalizePath(change.path));
        if (idx !== undefined) {
          updateCullingState(idx, {
            flag: target.flag,
            rating: target.rating,
            color: target.color,
            tags: [...target.tags],
          });
        }
      }

      // 2. Persist via backend
      const plan = planRestore(activeStep.changes, direction);
      let hadError = false;
      let totalFailed = 0;
      let totalCount = 0;

      for (const patch of plan.batchPatches) {
        try {
          const res = await trackCullingWrite(
            invoke<{ total: number; succeeded: number; failed: number }>(
              'set_culling_state_batch',
              {
                paths: patch.paths,
                flag: patch.flag,
                rating: patch.rating,
                color: patch.color,
              }
            )
          );
          if (res && res.failed > 0) {
            totalFailed += res.failed;
            totalCount += res.total;
          }
        } catch (err) {
          console.error('Failed to persist undo/redo batch:', err);
          hadError = true;
        }
      }

      for (const item of plan.perPhotoTagUpdates) {
        try {
          const updated = await trackCullingWrite(
            invoke<CullingState>('set_culling_state', {
              path: item.path,
              flag: item.target.flag,
              rating: item.target.rating,
              color: item.target.color,
              tags: item.target.tags,
            })
          );
          if (updated) {
            const idx = useLibraryStore.getState().imageIndexMap.get(normalizePath(item.path));
            if (idx !== undefined) {
              useLibraryStore.getState().updateCullingState(idx, updated);
            }
          }
        } catch (err) {
          console.error('Failed to persist undo/redo tag state:', err);
          hadError = true;
        }
      }

      if (totalFailed > 0) {
        useToastStore.getState().showWarning(
          i18n.t('library:errors.batchSaveFailed', {
            failed: totalFailed,
            total: totalCount,
          }),
          i18n.t('library:errors.cullingSaveFailed')
        );
      } else if (hadError) {
        useToastStore.getState().showError(
          i18n.t('library:errors.cullingSaveFailedDesc'),
          i18n.t('library:errors.cullingSaveFailed')
        );
      }
    } else {
      const dir = isUndo ? inverseDirection(activeStep.direction) : activeStep.direction;
      try {
        const res = await trackCullingWrite(
          invoke<Array<{ path: string; culling: CullingState }>>('rotate_images', {
            paths: activeStep.paths,
            direction: dir,
          })
        );
        if (res && res.length > 0) {
          useLibraryStore.getState().updateImageCullings(res);
        }
      } catch (err) {
        console.error('Failed to undo/redo rotation:', err);
        useToastStore.getState().showError(
          i18n.t('library:errors.cullingSaveFailedDesc'),
          i18n.t('library:errors.cullingSaveFailed')
        );
        return;
      }
    }

    const nextTargetStack = pushStep(targetStack, activeStep, UNDO_LIMIT);
    if (isUndo) {
      useUndoStore.setState({ past: sourceStack, future: nextTargetStack });
    } else {
      useUndoStore.setState({ past: nextTargetStack, future: sourceStack });
    }

    const count =
      activeStep.type === 'culling' ? activeStep.changes.length : activeStep.paths.length;
    const actionLabel = i18n.t(`library:undo.kind.${activeStep.kind}`);
    const message = i18n.t(isUndo ? 'library:undo.undid' : 'library:undo.redid', {
      action: actionLabel,
      count,
    });
    useToastStore.getState().showInfo(message, undefined, 2500);
  } finally {
    useUndoStore.setState({ isApplying: false });
  }
}

export const useUndoStore = create<UndoStore>((set) => ({
  past: [],
  future: [],
  isApplying: false,
  record: (step) => {
    if (!step) return;
    set((state) => ({
      past: pushStep(state.past, step, UNDO_LIMIT),
      future: [],
    }));
  },
  clear: () => set({ past: [], future: [] }),
  undo: () => applyStep('undo'),
  redo: () => applyStep('redo'),
}));

export function recordCullingUndo(
  paths: string[],
  getBefore: (path: string) => CullingSnapshot | undefined,
  getAfter: (path: string) => CullingSnapshot | undefined
): void {
  const step = buildCullingStep(paths, getBefore, getAfter);
  if (step) {
    useUndoStore.getState().record(step);
  }
}

export function recordRotationUndo(paths: string[], direction: 'cw' | 'ccw'): void {
  const deduped = Array.from(new Set(paths.filter(Boolean)));
  if (deduped.length === 0) return;
  useUndoStore.getState().record({
    type: 'rotation',
    kind: 'rotation',
    paths: deduped,
    direction,
  });
}
