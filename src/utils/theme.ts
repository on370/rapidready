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
  const apply = () => {
    const resolved = resolveTheme(mode);
    document.documentElement.dataset.theme = resolved;
    invoke('set_window_theme', { theme: resolved }).catch(() => {});
  };
  apply();

  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onChange = () => {
    if (mode === 'system') apply();
  };
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
