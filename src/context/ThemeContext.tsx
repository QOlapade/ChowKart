import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CHOWKART_THEMES } from '../data/nigerianCatalog';
import type { ThemeId } from '../types/chowkart';

interface ThemeContextValue {
  theme: ThemeId;
  customColor: string;
  setTheme: (next: ThemeId) => void;
  setCustomTheme: (hexColor: string) => void;
}

const THEME_STORAGE_KEY = 'chowkart_theme';
const CUSTOM_COLOR_STORAGE_KEY = 'chowkart_custom_color';
const DEFAULT_CUSTOM_COLOR = '#0D6E4E';

const CUSTOM_CSS_VAR_KEYS = [
  '--ck-bg',
  '--ck-bg-deep',
  '--ck-surface',
  '--ck-surface-glass',
  '--ck-surface-alt',
  '--ck-border',
  '--ck-border-strong',
  '--ck-text',
  '--ck-text-muted',
  '--ck-primary',
  '--ck-primary-hover',
  '--ck-primary-fg',
  '--ck-accent',
  '--ck-accent-warm',
  '--ck-accent-fg',
  '--ck-depth',
  '--ck-glow-1',
  '--ck-glow-2',
  '--ck-glow-3',
  '--ck-gloss-sheen',
  '--ck-shadow',
  '--ck-success-bg',
  '--ck-success-text',
];

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'chowkart-original',
  customColor: DEFAULT_CUSTOM_COLOR,
  setTheme: () => undefined,
  setCustomTheme: () => undefined,
});

function isValidThemeId(val: unknown): val is ThemeId {
  return val === 'custom' || (typeof val === 'string' && CHOWKART_THEMES.some((t) => t.id === val));
}

export function normalizeHexColor(hex: string): string | null {
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toUpperCase()}`;
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1: number;
  let g1: number;
  let b1: number;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(((h % 360) + 360) % 360, Math.max(0, Math.min(100, s)), Math.max(0, Math.min(100, l)));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

/**
 * Generates a complete luxury porcelain-glass palette from ANY hex color chosen by the user,
 * guaranteeing WCAG AA >= 4.5:1 foreground legibility across buttons, surfaces, and text.
 */
export function buildGlossyCustomVariables(rawHex: string): Record<string, string> {
  const valid = normalizeHexColor(rawHex) || DEFAULT_CUSTOM_COLOR;
  const [r, g, b] = hexToRgb(valid);
  const [h, s, l] = rgbToHsl(r, g, b);

  // Calibrate primary lightness so white foreground text achieves crisp >= 4.6:1 contrast
  let primaryL = Math.min(Math.max(l, 22), 36);
  const primaryS = s < 12 ? s : Math.max(s, 42);
  let primaryHex = hslToHex(h, primaryS, primaryL);
  let [pr, pg, pb] = hexToRgb(primaryHex);
  while (relativeLuminance(pr, pg, pb) > 0.175 && primaryL > 16) {
    primaryL -= 2;
    primaryHex = hslToHex(h, primaryS, primaryL);
    [pr, pg, pb] = hexToRgb(primaryHex);
  }

  const primaryHoverHex = hslToHex(h, primaryS, Math.max(12, primaryL - 7));
  const accentH = (h + 26) % 360;
  let accentL = Math.min(Math.max(l, 30), 42);
  let accentHex = hslToHex(accentH, Math.min(82, Math.max(46, primaryS + 6)), accentL);
  let [ar, ag, ab] = hexToRgb(accentHex);
  while (relativeLuminance(ar, ag, ab) > 0.18 && accentL > 18) {
    accentL -= 2;
    accentHex = hslToHex(accentH, Math.min(82, Math.max(46, primaryS + 6)), accentL);
    [ar, ag, ab] = hexToRgb(accentHex);
  }

  const warmAccentHex = hslToHex((h + 44) % 360, Math.min(78, Math.max(44, primaryS)), 46);
  const bgTintS = s < 10 ? 6 : Math.min(34, Math.max(18, Math.round(primaryS * 0.45)));

  const bgHex = hslToHex(h, bgTintS, 96);
  const bgDeepHex = hslToHex(h, bgTintS + 4, 91);
  const surfaceHex = hslToHex(h, Math.min(20, bgTintS), 99);
  const surfaceAltHex = hslToHex(h, bgTintS + 6, 92);
  const textHex = hslToHex(h, Math.min(28, bgTintS + 6), 11);
  const textMutedHex = hslToHex(h, Math.min(24, bgTintS + 4), 34);
  const depthHex = hslToHex(h, Math.min(44, primaryS), 20);
  const successBgHex = hslToHex(h, Math.min(48, primaryS), 92);
  const successTextHex = hslToHex(h, Math.min(68, primaryS), Math.max(18, primaryL - 4));

  return {
    '--ck-bg': bgHex,
    '--ck-bg-deep': bgDeepHex,
    '--ck-surface': surfaceHex,
    '--ck-surface-glass': `rgba(${Math.round((255 + pr * 0.08) / 1.08)}, ${Math.round((255 + pg * 0.08) / 1.08)}, ${Math.round((255 + pb * 0.08) / 1.08)}, 0.82)`,
    '--ck-surface-alt': surfaceAltHex,
    '--ck-border': `rgba(${pr}, ${pg}, ${pb}, 0.16)`,
    '--ck-border-strong': `rgba(${pr}, ${pg}, ${pb}, 0.30)`,
    '--ck-text': textHex,
    '--ck-text-muted': textMutedHex,
    '--ck-primary': primaryHex,
    '--ck-primary-hover': primaryHoverHex,
    '--ck-primary-fg': '#FFFFFF',
    '--ck-accent': accentHex,
    '--ck-accent-warm': warmAccentHex,
    '--ck-accent-fg': '#FFFFFF',
    '--ck-depth': depthHex,
    '--ck-glow-1': `rgba(${pr}, ${pg}, ${pb}, 0.16)`,
    '--ck-glow-2': `rgba(${ar}, ${ag}, ${ab}, 0.14)`,
    '--ck-glow-3': `rgba(${pr}, ${pg}, ${pb}, 0.09)`,
    '--ck-gloss-sheen': `linear-gradient(135deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.68) 55%, rgba(${pr}, ${pg}, ${pb}, 0.07) 100%)`,
    '--ck-shadow': `0 1px 2px rgba(${pr}, ${pg}, ${pb}, 0.06), 0 18px 42px -18px rgba(${pr}, ${pg}, ${pb}, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.92)`,
    '--ck-success-bg': successBgHex,
    '--ck-success-text': successTextHex,
  };
}

function clearCustomVariables() {
  const root = document.documentElement;
  for (const key of CUSTOM_CSS_VAR_KEYS) {
    root.style.removeProperty(key);
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidThemeId(saved)) return saved;
    } catch {
      // ignore storage failure
    }
    return 'chowkart-original';
  });

  const [customColor, setCustomColorState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_COLOR_STORAGE_KEY);
      const norm = saved ? normalizeHexColor(saved) : null;
      if (norm) return norm;
    } catch {
      // ignore storage failure
    }
    return DEFAULT_CUSTOM_COLOR;
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'custom') {
      const vars = buildGlossyCustomVariables(customColor);
      for (const [k, v] of Object.entries(vars)) {
        root.style.setProperty(k, v);
      }
      try {
        localStorage.setItem('chowkart_custom_vars', JSON.stringify(vars));
      } catch {
        // ignore storage failure
      }
    } else {
      clearCustomVariables();
      try {
        localStorage.removeItem('chowkart_custom_vars');
      } catch {
        // ignore storage failure
      }
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      localStorage.setItem(CUSTOM_COLOR_STORAGE_KEY, customColor);
    } catch {
      // ignore storage failure
    }
  }, [theme, customColor]);

  const setTheme = useCallback((next: ThemeId) => {
    if (isValidThemeId(next)) {
      setThemeState(next);
    }
  }, []);

  const setCustomTheme = useCallback((hexColor: string) => {
    const norm = normalizeHexColor(hexColor);
    if (norm) {
      setCustomColorState(norm);
      setThemeState('custom');
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, customColor, setTheme, setCustomTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  return useContext(ThemeContext);
}
