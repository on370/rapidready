import { invoke } from '@tauri-apps/api/core';

export type ThemeMode = 'dark' | 'light' | 'system';

export type ResolvedTheme = 'dark' | 'light';

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return mode;
}

/**
 * Applies the theme to <html data-theme="..."> and (for 'system') keeps it in
 * sync with the OS-level prefers-color-scheme. Returns an unsubscribe function.
 * Also syncs the native window titlebar via the `set_window_theme` command.
 */
export function applyTheme(mode: ThemeMode): () => void {
  let isActive = true;
  let rafId: number | null = null;

  if (mode === 'dark' || mode === 'light') {
    document.documentElement.dataset.theme = mode;
    invoke('set_window_theme', { theme: mode }).catch(() => {});
  } else {
    document.documentElement.dataset.theme = resolveTheme('system');
    invoke('set_window_theme', { theme: null })
      .catch(() => {})
      .finally(() => {
        if (!isActive) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          if (!isActive) return;
          document.documentElement.dataset.theme = resolveTheme('system');
        });
      });
  }

  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onChange = () => {
    if (mode === 'system' && isActive) {
      document.documentElement.dataset.theme = resolveTheme('system');
    }
  };
  mq.addEventListener('change', onChange);
  return () => {
    isActive = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
    }
    mq.removeEventListener('change', onChange);
  };
}
