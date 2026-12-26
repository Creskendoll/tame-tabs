import { useEffect } from 'react';
import type { ThemePreference } from '../shared/types';

export type DaisyTheme = 'dim' | 'cupcake';

export function resolveDaisyTheme(preference: ThemePreference, prefersDark: boolean): DaisyTheme {
  switch (preference) {
    case 'light':
      return 'cupcake';
    case 'dark':
      return 'dim';
    case 'system':
      return prefersDark ? 'dim' : 'cupcake';
  }
}

export function applyThemePreference(preference: ThemePreference): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const apply = (prefersDark: boolean) => {
    document.documentElement.setAttribute('data-theme', resolveDaisyTheme(preference, prefersDark));
  };

  if (preference !== 'system') {
    apply(false);
    return () => undefined;
  }

  const media =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  apply(media?.matches ?? false);
  if (!media) return () => undefined;

  const onChange = (event: MediaQueryListEvent) => apply(event.matches);
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }
  if (typeof media.addListener === 'function') {
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }
  return () => undefined;
}

export function useTheme(preference: ThemePreference): void {
  useEffect(() => applyThemePreference(preference), [preference]);
}
