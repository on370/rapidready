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
 */
export function applyTheme(mode: ThemeMode): () => void {
  const apply = () => {
    document.documentElement.dataset.theme = resolveTheme(mode);
  };
  apply();

  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onChange = () => {
    if (mode === 'system') apply();
  };
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
