/**
 * Préférences d'affichage : thème (système / clair / sombre) et taille du texte
 * coranique. La langue de l'interface vit dans `i18n.ts`.
 */

export type Theme = "system" | "light" | "dark";
export type QuranSize = "s" | "m" | "l";
/** Taille du modèle : `auto` laisse le SDK choisir (Lite sur téléphone). */
export type ModelTier = "auto" | "lite" | "full";
/** Prudence du détecteur d'erreurs. */
export type Sensitivity = "prudent" | "normal" | "reactif";
/** Apparence du livre (mushaf) : classique crème, nuit, ivoire minimal. */
export type BookStyle = "cream" | "night" | "ivory";

const THEME_KEY = "tilawa:theme";
const SIZE_KEY = "tilawa:quran-size";
const TIER_KEY = "tilawa:model-tier";
const SENS_KEY = "tilawa:sensitivity";
const SELF_KEY = "tilawa:self-corrections";
const WAKE_KEY = "tilawa:wake-lock";
const SCROLL_KEY = "tilawa:auto-scroll";
const ERR_SOUND_KEY = "tilawa:error-sound";
const TARAWIH_KEY = "tilawa:tarawih";
const BOOK_STYLE_KEY = "tilawa:book-style";
const BOOK_FOLDED_KEY = "tilawa:book-folded";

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
  // La barre du navigateur suit le thème choisi, pas seulement celui du système.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolved === "dark" ? "#0E1511" : "#F4FBF6");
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

function readChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    if (v && (allowed as readonly string[]).includes(v)) return v as T;
  } catch { /* privé */ }
  return fallback;
}

export function getModelTier(): ModelTier {
  return readChoice(TIER_KEY, ["auto", "lite", "full"] as const, "auto");
}

export function setModelTier(tier: ModelTier) {
  try { localStorage.setItem(TIER_KEY, tier); } catch { /* quota */ }
}

export function getSensitivity(): Sensitivity {
  // « prudent » par défaut : moins de fausses alertes et un repère plus stable.
  return readChoice(SENS_KEY, ["prudent", "normal", "reactif"] as const, "prudent");
}

export function setSensitivity(s: Sensitivity) {
  try { localStorage.setItem(SENS_KEY, s); } catch { /* quota */ }
}

export function getSelfCorrections(): boolean {
  try { return localStorage.getItem(SELF_KEY) === "on"; } catch { return false; }
}

export function setSelfCorrections(on: boolean) {
  try { localStorage.setItem(SELF_KEY, on ? "on" : "off"); } catch { /* quota */ }
}

/** Garder l'écran allumé pendant la récitation (Wake Lock). Activé par défaut. */
export function getWakeLock(): boolean {
  try { return localStorage.getItem(WAKE_KEY) !== "off"; } catch { return true; }
}

export function setWakeLock(on: boolean) {
  try { localStorage.setItem(WAKE_KEY, on ? "on" : "off"); } catch { /* quota */ }
}

/** Faire défiler le texte pour suivre le mot récité. Activé par défaut. */
export function getAutoScroll(): boolean {
  try { return localStorage.getItem(SCROLL_KEY) !== "off"; } catch { return true; }
}

export function setAutoScroll(on: boolean) {
  try { localStorage.setItem(SCROLL_KEY, on ? "on" : "off"); } catch { /* quota */ }
}

/** Son d'erreur quand un mot est mal lu. Activé par défaut. */
export function getErrorSound(): boolean {
  try { return localStorage.getItem(ERR_SOUND_KEY) !== "off"; } catch { return true; }
}

export function setErrorSound(on: boolean) {
  try { localStorage.setItem(ERR_SOUND_KEY, on ? "on" : "off"); } catch { /* quota */ }
}

/** Mode Salât Tarawih : ignorer Al-Fâtiha récitée à chaque rak'ah. Désactivé par défaut. */
export function getTarawih(): boolean {
  try { return localStorage.getItem(TARAWIH_KEY) === "on"; } catch { return false; }
}

export function setTarawih(on: boolean) {
  try { localStorage.setItem(TARAWIH_KEY, on ? "on" : "off"); } catch { /* quota */ }
}

/** Apparence du livre. Le classique crème reste le choix par défaut. */
export function getBookStyle(): BookStyle {
  return readChoice(BOOK_STYLE_KEY, ["cream", "night", "ivory"] as const, "cream");
}

export function setBookStyle(style: BookStyle) {
  try { localStorage.setItem(BOOK_STYLE_KEY, style); } catch { /* quota */ }
}

/** Barre du haut repliée pour laisser plus de place au livre. */
export function getBookFolded(): boolean {
  try { return localStorage.getItem(BOOK_FOLDED_KEY) === "on"; } catch { return false; }
}

export function setBookFolded(on: boolean) {
  try { localStorage.setItem(BOOK_FOLDED_KEY, on ? "on" : "off"); } catch { /* quota */ }
}

/** Au chargement : applique les préférences et suit le thème système. */
export function initPrefs() {
  applyTheme();
  applyQuranSize();
  darkQuery?.addEventListener("change", () => {
    if (readTheme() === "system") applyTheme();
  });
}
