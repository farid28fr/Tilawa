/**
 * Préférences d'affichage : thème (système / clair / sombre) et taille du texte
 * coranique. La langue de l'interface vit dans `i18n.ts`.
 */

export type Theme = "system" | "light" | "dark";
export type QuranSize = "s" | "m" | "l";

const THEME_KEY = "tilawa:theme";
const SIZE_KEY = "tilawa:quran-size";

const darkQuery = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;

function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch { /* mode privé */ }
  return "system";
}

function readSize(): QuranSize {
  try {
    const v = localStorage.getItem(SIZE_KEY);
    if (v === "s" || v === "m" || v === "l") return v;
  } catch { /* mode privé */ }
  return "m";
}

export function getTheme(): Theme {
  return readTheme();
}

export function getQuranSize(): QuranSize {
  return readSize();
}

/** Applique le thème résolu (système → clair/sombre) sur `<html data-theme>`. */
export function applyTheme() {
  const choice = readTheme();
  const resolved = choice === "system" ? (darkQuery?.matches ? "dark" : "light") : choice;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeChoice = choice;
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* quota */ }
  applyTheme();
}

export function applyQuranSize() {
  document.documentElement.dataset.quranSize = readSize();
}

export function setQuranSize(size: QuranSize) {
  try { localStorage.setItem(SIZE_KEY, size); } catch { /* quota */ }
  applyQuranSize();
}

/** Au chargement : applique les préférences et suit le thème système. */
export function initPrefs() {
  applyTheme();
  applyQuranSize();
  darkQuery?.addEventListener("change", () => {
    if (readTheme() === "system") applyTheme();
  });
}
