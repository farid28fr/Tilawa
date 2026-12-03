import "@fontsource/amiri-quran/400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import { createTilawa, prepareMicrophone } from "@tilawa/core/web";
import { surahName } from "./surahs";
import { createMushaf, type Mushaf } from "./mushaf";
import { displayIndex, indexQuran, type QuranText, type QuranVerse } from "./lib/quran-words";
import { applyLang, getLang, locale, num, onLangChange, t, toggleLang } from "./i18n";
import {
  getModelTier, getQuranSize, getSelfCorrections, getSensitivity, getTheme,
  initPrefs, setModelTier, setQuranSize, setSelfCorrections, setSensitivity, setTheme,
  type ModelTier, type QuranSize, type Sensitivity, type Theme,
} from "./prefs";

// ---------- DOM ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fab = $("fab"), fabLabel = $("fab-label"), fabIcon = document.getElementById("fab-icon")!;
const statusChip = $("status-chip"), loader = $("loader"), card = $("verse-card");
const surahTitle = $("surah-name"), ayahChip = $("ayah-chip");
const verseText = $("verse-text"), shareBtn = $("share-verse");
const reciteStatus = $("recite-status"), recitePlace = $("recite-place");
const reciteRange = $("recite-range"), reciteProgress = $("recite-progress"), reciteProgressFill = $("recite-progress-fill");
const historyEl = $("history"), historyEmpty = $("history-empty"), clearBtn = $("clear-history");
const favoritesEl = $("favorites"), favoritesEmpty = $("favorites-empty"), clearFavoritesBtn = $("clear-favorites");
const langToggle = $("lang-toggle"), settingsBtn = $("settings-btn");
const snackbar = $("snackbar");
const micMeter = $("mic-meter"), micLevel = $("mic-level");
const memorizeNote = $("memorize-note");

// Barre du livre
const bookSurah = $("book-surah") as unknown as HTMLSelectElement;
const bookAyah = $("book-ayah") as unknown as HTMLSelectElement;
const bookPrev = $("book-prev"), bookNext = $("book-next");
const bookPage = $("book-page"), bookBookmark = $("book-bookmark"), bookMemorize = $("book-memorize");
const bookReveal = $("book-reveal"), revealWordBtn = $("reveal-word");

// Réglages
const settingsDialog = $("settings") as unknown as HTMLDialogElement;
const settingsClose = $("settings-close"), settingsLang = $("settings-lang");
const themeSeg = $("theme-seg"), sizeSeg = $("size-seg");
const tierSeg = $("tier-seg"), sensSeg = $("sens-seg"), selfSeg = $("self-seg");

// Récapitulatif
const recapDialog = $("recap") as unknown as HTMLDialogElement;
const recapClose = $("recap-close"), recapList = $("recap-list");
const recapEmpty = $("recap-empty"), recapCount = $("recap-count");

/** Nom complet de la sourate : « سورة البقرة » / « Al-Baqara ». */
function surahLabel(surah: number): string {
  const name = surahName(surah);
  return name ? t("surah.title", { name }) : t("surah.fallback", { n: num(surah) });
}

const ICON_MIC = "M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z";
const ICON_STOP = "M6 6h12v12H6z";

let snackTimer: number | undefined;
function toast(msg: string) {
  snackbar.textContent = msg;
  snackbar.classList.add("show");
  clearTimeout(snackTimer);
  snackTimer = window.setTimeout(() => snackbar.classList.remove("show"), 4000);
}

// ---------- État de l'interface (relibellé au changement de langue) ----------
type StatusKey = "status.ready" | "status.listening" | "status.loading" | "status.loadingPct";
let statusState: { key: StatusKey; pct?: number; live?: boolean } = { key: "status.ready" };
function renderStatus() {
  const { key, pct, live } = statusState;
  // Au repos, l'indicateur n'apprend rien : on ne le montre que s'il informe.
  statusChip.hidden = key === "status.ready";
  statusChip.textContent = key === "status.loadingPct"
    ? t(key, { pct: num(Math.round(pct ?? 0)) })
    : t(key);
  statusChip.classList.toggle("live", !!live);
}
function setStatus(key: StatusKey, opts: { pct?: number; live?: boolean } = {}) {
  statusState = { key, ...opts };
  renderStatus();
}

// ---------- Navigation ----------
let suppressFollow = false;
const goTo = (view: string) =>
  (document.querySelector(`[data-view="${view}"]`) as HTMLButtonElement).click();
document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === btn.dataset.view));
    if (btn.dataset.view === "view-mushaf") {
      void ensureMushaf().then((book) => {
        if (!book) return;
        // Un saut explicite (favori, récap) ne doit pas être écrasé par la dernière position.
        if (!suppressFollow) syncBookToLastWord(book);
        syncBookUi();
      });
    }
  });
});

// ---------- Texte du mushaf (public/models/zipformer_quran.json) ----------
// Chaque verset y est stocké mot par mot : l'index `word` des événements de
// @tilawa/core correspond exactement à cette liste.
interface RefAyah { n: number; w: [string, string, string][] }
interface RefSurah { n: number; ayahs: RefAyah[] }
interface Reference { surahs: RefSurah[] }
let ref: Reference | null = null;
const refReady = fetch("/models/zipformer_quran.json")
  .then((r) => (r.ok ? (r.json() as Promise<Reference>) : null))
  .then((j) => (ref = j))
  .catch(() => {});

function verseWords(surah: number, ayah: number): string[] {
  const a = ref?.surahs.find((s) => s.n === surah)?.ayahs.find((x) => x.n === ayah);
  return a ? a.w.map((w) => w[2]) : [];
}

// ---------- Erreurs du détecteur ----------
type MistakeState = "suspected" | "confirmed";
interface Mistake { surah: number; ayah: number; word: number; cls: string; state: MistakeState }
const mistakes = new Map<string, Mistake>(); // clé : sourate:verset:mot (index de référence, 1-based)

interface VerseView { surah: number; ayah: number; spans: HTMLSpanElement[] }
let verseView: VerseView | null = null;
/** Mots dévoilés à la main en mémorisation (clé `surah:ayah:mot`, mot 1-based). */
const revealedText = new Set<string>();

/** Applique les erreurs connues sur le verset affiché (mot par mot). */
function paintMistakes() {
  const v = verseView;
  if (!v) return;
  for (const span of v.spans) span.classList.remove("suspected", "wrong");
  for (const m of mistakes.values()) {
    if (m.surah !== v.surah || m.ayah !== v.ayah) continue;
    const i = displayIndex(m.surah, m.ayah, m.word);
    const span = v.spans[i];
    if (!span) continue;
    span.classList.add(m.state === "confirmed" ? "wrong" : "suspected");
  }
}

/** Affiche le verset mot à mot ; `highlight` est l'index 1-based du mot en cours. */
function renderVerse(surah: number, ayah: number, highlight?: number) {
  const words = verseWords(surah, ayah);
  if (!words.length) {
    // La référence (5 Mo) peut encore être en cours de chargement : on réessaie.
    if (!ref) void refReady.then(() => { if (ref) renderVerse(surah, ayah, highlight); });
    return;
  }
  if (!verseView || verseView.surah !== surah || verseView.ayah !== ayah) {
    verseText.replaceChildren();
    const spans = words.map((text) => {
      const span = document.createElement("span");
      span.className = "word";
      span.textContent = text;
      verseText.appendChild(span);
      verseText.appendChild(document.createTextNode(" "));
      return span;
    });
    verseView = { surah, ayah, spans };
  }
  verseView.spans.forEach((span, i) => {
    span.classList.toggle("current", highlight !== undefined && i + 1 === highlight);
    span.classList.toggle(
      "read",
      (highlight !== undefined && i + 1 < highlight) || revealedText.has(`${surah}:${ayah}:${i + 1}`),
    );
  });
  paintMistakes();
  verseText.dataset.verse = `${surah}:${ayah}`;
}

function markMistake(e: any) {
  const loc = e.location;
  if (!loc) return;
  const key = `${loc.surah}:${loc.ayah}:${loc.word}`;
  if (e.state === "suspected" || e.state === "confirmed") {
    mistakes.set(key, { surah: loc.surah, ayah: loc.ayah, word: loc.word, cls: e.errorClass, state: e.state });
  } else {
    // resolved / uncertain : on retire la marque
    mistakes.delete(key);
  }
  const on = e.state === "suspected" || e.state === "confirmed";
  mushroom?.mark(loc.surah, loc.ayah, Math.max(0, displayIndex(loc.surah, loc.ayah, loc.word)), on);
  paintMistakes();
}

let reciteStateKey: string | null = null;
function setReciteStatus(key: string | null) {
  reciteStateKey = key;
  reciteStatus.textContent = key ? t(key) : "";
  reciteStatus.hidden = !key;
}

// ---------- Partage / copie du verset ----------
async function shareVerse() {
  if (!shown) return;
  const words = verseWords(shown.surah, shown.ayah);
  const body = words.join(" ") || verseText.textContent || "";
  const label = t("verse.place", { surah: surahLabel(shown.surah), n: num(shown.ayah) });
  const text = body ? `${body}\n\n${label}` : label;
  if (navigator.share) {
    try {
      await navigator.share({ title: t("verse.shareTitle"), text });
      return;
    } catch (err: any) {
      if (err?.name === "AbortError") return; // l'utilisateur a annulé
      // sinon on retombe sur la copie
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(t("toast.copied"));
  } catch {
    toast(t("toast.copyFailed"));
  }
}
shareBtn.addEventListener("click", () => void shareVerse());

// ---------- Livre interactif ----------
// Rendu du mushaf du site Tilawa (MIT) : pages Madani dessinées au canvas et
// tournées en WebGL, surlignage mot à mot piloté par le moteur.
const mushafStage = $("mushaf-stage"), mushafNote = $("mushaf-note");
let mushroom: Mushaf | null = null;
let bookPromise: Promise<Mushaf | null> | null = null;
let bookError = false;
let quranText: QuranText | null = null;
let lastWord: { surah: number; ayah: number; word: number } | null = null;

/** Métadonnées des sourates (noms arabes, nombre de versets) pour la barre du livre. */
interface Field { names: string[]; namesAr: string[]; ayahs: number[] }
let field: Field | null = null;
const fieldReady = fetch("/field.json")
  .then((r) => (r.ok ? (r.json() as Promise<Field>) : null))
  .then((j) => { field = j; if (mushroom) syncBookUi(); renderFavorites(); })
  .catch(() => {});

const BOOK_PAGE_KEY = "tilawa:bookPage";
const BOOKMARKS_KEY = "tilawa:bookmarks";
const LEGACY_BOOKMARK_KEY = "tilawa:bookmark";

/** Pages favorites, migrées depuis l'ancien signet unique s'il existe. */
function loadBookmarks(): number[] {
  const clean = (list: unknown): number[] =>
    Array.isArray(list)
      ? [...new Set(list.filter((p): p is number => Number.isInteger(p) && p >= 1 && p <= 604))].sort((a, b) => a - b)
      : [];
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (raw) return clean(JSON.parse(raw));
    const legacy = Number(localStorage.getItem(LEGACY_BOOKMARK_KEY) ?? 0);
    if (legacy) return clean([legacy]);
  } catch { /* privé */ }
  return [];
}
let bookmarks = loadBookmarks();

function saveBookmarks() {
  try { localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks)); } catch { /* quota */ }
  try { localStorage.removeItem(LEGACY_BOOKMARK_KEY); } catch { /* privé */ }
}

async function loadQuranText(): Promise<QuranText> {
  if (quranText) return quranText;
  const verses = (await fetch("/models/quran.json").then((r) => r.json())) as QuranVerse[];
  return (quranText = indexQuran(verses));
}

function syncBookToLastWord(book: Mushaf) {
  if (!lastWord) return;
  void book.lock(book.index(lastWord.surah, lastWord.ayah));
  book.follow(lastWord.surah, lastWord.ayah, displayIndex(lastWord.surah, lastWord.ayah, lastWord.word));
}

function ensureMushaf(): Promise<Mushaf | null> {
  bookPromise ??= (async () => {
    try {
      const book = await createMushaf(mushafStage);
      mushroom = book;
      mushafNote.hidden = true;
      book.reading(listening);
      book.onTurn = () => syncBookUi();
      // onUser se déclenche avant que la page affichée ne change : on laisse passer la frame.
      book.onUser = () => { window.setTimeout(syncBookUi, 0); };
      // Le texte complet n'est pas indispensable : sans lui, le livre se rabat
      // sur les pages déjà prévues dans mushaf.json.
      try {
        book.setText(await loadQuranText());
      } catch (err) {
        console.warn("Texte complet du mushaf indisponible :", err);
      }
      // La barre se remplit tout de suite : la restauration de page tourne une
      // animation qui peut attendre que l'onglet redevienne visible.
      syncBookUi();
      void restoreBookPosition(book).then(() => syncBookUi());
      syncBookToLastWord(book);
      renderFavorites();
      return book;
    } catch (err) {
      console.warn("Livre indisponible :", err);
      bookError = true;
      mushafNote.hidden = false;
      mushafNote.textContent = t("book.error");
      return null;
    }
  })();
  return bookPromise;
}

/** Rouvre le livre là où le lecteur l'avait laissé. */
async function restoreBookPosition(book: Mushaf) {
  let page = 0;
  try { page = Number(localStorage.getItem(BOOK_PAGE_KEY) ?? 0); } catch { /* privé */ }
  if (!page || page < 2 || page > book.pageCount) return;
  const { surah, ayah } = book.verseAtPage(page);
  await book.lock(book.index(surah, ayah));
}

function rememberPage(page: number) {
  try { localStorage.setItem(BOOK_PAGE_KEY, String(page)); } catch { /* quota */ }
}

// ---------- Barre du livre : saut, pages, signet ----------
function fillAyahs(surah: number) {
  const count = field?.ayahs[surah - 1] ?? 0;
  bookAyah.replaceChildren();
  for (let a = 1; a <= count; a++) {
    const opt = document.createElement("option");
    opt.value = String(a);
    opt.textContent = num(a);
    bookAyah.appendChild(opt);
  }
}

function fillSurahs() {
  if (!field || bookSurah.options.length) return;
  field.namesAr.forEach((name, i) => {
    const opt = document.createElement("option");
    opt.value = String(i + 1);
    opt.textContent = name;
    bookSurah.appendChild(opt);
  });
  fillAyahs(1);
}

function syncSelects(surah: number, ayah: number) {
  if (!field) return;
  const changed = bookSurah.value !== String(surah);
  bookSurah.value = String(surah);
  if (changed || !bookAyah.options.length) fillAyahs(surah);
  bookAyah.value = String(ayah);
}

function isBookmarked(page: number): boolean {
  return page > 0 && bookmarks.includes(page);
}

function updateBookmark(page: number) {
  const on = page > 0 && isBookmarked(page);
  bookBookmark.setAttribute("aria-pressed", String(on));
  bookBookmark.textContent = on ? "★" : "☆";
  bookBookmark.setAttribute("aria-label", t(on ? "book.bookmarkRemove" : "book.bookmark"));
}

/** Remplit l'onglet Favoris : pages enregistrées, cliquables. */
function renderFavorites() {
  favoritesEl.replaceChildren();
  favoritesEmpty.hidden = bookmarks.length > 0;
  clearFavoritesBtn.hidden = bookmarks.length === 0;
  for (const page of bookmarks) {
    const li = document.createElement("li");
    li.className = "favorite-item";
    li.tabIndex = 0;
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.textContent = "★";
    const main = document.createElement("div");
    main.className = "main";
    const title = document.createElement("b");
    title.textContent = t("favorites.item", { p: num(page) });
    const sub = document.createElement("small");
    if (mushroom && field) {
      const { surah, ayah } = mushroom.verseAtPage(page);
      sub.textContent = t("verse.place", { surah: surahLabel(surah), n: num(ayah) });
    }
    main.append(title, sub);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-btn favorite-remove";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", t("favorites.remove"));
    remove.addEventListener("click", (ev) => {
      ev.stopPropagation();
      bookmarks = bookmarks.filter((p) => p !== page);
      saveBookmarks();
      if (mushroom?.currentPage() === page) updateBookmark(page);
      renderFavorites();
      toast(t("book.bookmarkRemoved"));
    });
    const open = async () => {
      // Le clic sur l'onglet Livre relance la dernière position : on le neutralise le temps du saut.
      suppressFollow = true;
      goTo("view-mushaf");
      const book = await ensureMushaf();
      suppressFollow = false;
      if (!book) return;
      const { surah, ayah } = book.verseAtPage(page);
      void book.lock(book.index(surah, ayah)).then(() => syncBookUi());
    };
    li.addEventListener("click", () => void open());
    li.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); void open(); }
    });
    li.append(avatar, main, remove);
    favoritesEl.appendChild(li);
  }
}

clearFavoritesBtn.addEventListener("click", () => {
  bookmarks = [];
  saveBookmarks();
  updateBookmark(mushroom?.currentPage() ?? 0);
  renderFavorites();
  toast(t("book.bookmarkRemoved"));
});

/** Relit l'état du livre et met la barre à jour (page, selects, signet). */
function syncBookUi() {
  const book = mushroom;
  if (!book) return;
  const page = book.currentPage();
  const full = t("book.page", { p: num(page), total: num(book.pageCount) });
  bookPage.textContent = t("book.pageShort", { p: num(page), total: num(book.pageCount) });
  bookPage.title = full;
  bookPage.setAttribute("aria-label", full);
  if (field) {
    const { surah, ayah } = book.verseAtPage(page);
    syncSelects(surah, ayah);
  }
  updateBookmark(page);
  rememberPage(page);
}

async function jumpTo(surah: number, ayah: number) {
  const book = await ensureMushaf();
  if (!book) return;
  // On ne bloque pas sur l'animation : `onTurn` remettra la barre à jour à l'arrivée.
  void book.lock(book.index(surah, ayah)).then(() => syncBookUi());
  syncBookUi();
}

fillSurahs();
void fieldReady.then(fillSurahs);

bookSurah.addEventListener("change", () => {
  const surah = Number(bookSurah.value);
  fillAyahs(surah);
  void jumpTo(surah, Number(bookAyah.value) || 1);
});
bookAyah.addEventListener("change", () => {
  void jumpTo(Number(bookSurah.value), Number(bookAyah.value));
});
bookPrev.addEventListener("click", () => { mushroom?.turn(-1); });
bookNext.addEventListener("click", () => { mushroom?.turn(1); });
bookBookmark.addEventListener("click", () => {
  const page = mushroom?.currentPage() ?? 0;
  if (!page) return;
  if (isBookmarked(page)) {
    bookmarks = bookmarks.filter((p) => p !== page);
    toast(t("book.bookmarkRemoved"));
  } else {
    bookmarks = [...bookmarks, page].sort((a, b) => a - b);
    toast(t("book.bookmarkSaved"));
  }
  saveBookmarks();
  updateBookmark(page);
  renderFavorites();
});

// ---------- Mode mémorisation : réciter la page affichée ----------
interface MemorizeRange { surah: number; fromAyah: number; toAyah: number }
let memorizePage: number | null = null;
let memorizeRange: MemorizeRange | null = null;
let memorizeBusy = false;
/** Prochain mot à dévoiler (mot de référence 1-based), ou null en fin de passage. */
let revealNext: { surah: number; ayah: number; word: number } | null = null;

/** Les boutons d'aide n'apparaissent que pendant une récitation en mémorisation. */
function syncRevealUi() {
  const on = memorizePage !== null && listening;
  bookReveal.hidden = !on;
  revealWordBtn.hidden = !on;
}

function setReciteProgress(fraction: number) {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  reciteProgressFill.style.width = `${pct.toFixed(1)}%`;
}

function syncMemorizeUi() {
  const on = memorizePage !== null;
  bookMemorize.setAttribute("aria-pressed", String(on));
  reciteRange.hidden = !on;
  reciteProgress.hidden = !on;
  memorizeNote.hidden = !on;
  syncRevealUi();
  if (!on || !memorizeRange) {
    reciteRange.textContent = "";
    setReciteProgress(0);
    return;
  }
  reciteRange.textContent = t("memorize.range", {
    surah: surahLabel(memorizeRange.surah),
    from: num(memorizeRange.fromAyah),
    to: num(memorizeRange.toAyah),
  });
}

async function toggleMemorize() {
  if (listening || memorizeBusy) return;
  if (memorizePage !== null) {
    memorizePage = null;
    memorizeRange = null;
    revealNext = null;
    revealedText.clear();
    syncMemorizeUi();
    toast(t("memorize.off"));
    return;
  }
  memorizeBusy = true;
  try {
    const book = await ensureMushaf();
    if (!book) return;
    const page = book.currentPage();
    const { from, to } = book.verseRangeAtPage(page);
    const last = from.surah === to.surah
      ? to.ayah
      : (field?.ayahs[from.surah - 1] ?? from.ayah);
    memorizePage = page;
    memorizeRange = { surah: from.surah, fromAyah: from.ayah, toAyah: last };
    revealedText.clear();
    revealNext = { surah: from.surah, ayah: from.ayah, word: 1 };
    syncMemorizeUi();
    toast(t("memorize.hidden"));
    void book.lock(book.index(from.surah, from.ayah));
  } finally {
    memorizeBusy = false;
  }
}

bookMemorize.addEventListener("click", () => void toggleMemorize());

/** Vrai si la position `a` est strictement après `b` dans le texte. */
function isAfter(
  a: { surah: number; ayah: number; word: number },
  b: { surah: number; ayah: number; word: number },
): boolean {
  const ai = mushroom?.index(a.surah, a.ayah) ?? 0;
  const bi = mushroom?.index(b.surah, b.ayah) ?? 0;
  return ai > bi || (ai === bi && a.word > b.word);
}

/** Le moteur avance : le prochain mot à dévoiler suit, sans jamais reculer. */
function syncRevealToEngine(w: { surah: number; ayah: number; word: number }) {
  if (memorizePage === null) return;
  if (!revealNext || isAfter(w, revealNext)) revealNext = { surah: w.surah, ayah: w.ayah, word: w.word };
}

/** Dévoile un mot à la fois quand le récitateur est bloqué. */
function revealNextWord() {
  const book = mushroom;
  if (memorizePage === null || !book) return;
  if (!revealNext) {
    toast(t("memorize.revealEnd"));
    return;
  }
  const { surah, ayah, word } = revealNext;
  const words = verseWords(surah, ayah);
  if (!words.length) {
    // La référence peut encore charger : on réessaie une fois prête.
    if (!ref) void refReady.then(() => { if (ref) revealNextWord(); });
    return;
  }
  // Le livre montre le mot comme s'il avait été récité.
  book.reveal(surah, ayah, displayIndex(surah, ayah, word));
  // Le texte garde la trace du mot dévoilé pour les rendus suivants.
  revealedText.add(`${surah}:${ayah}:${word}`);
  if (!shown || shown.surah !== surah || shown.ayah !== ayah) {
    showVerse(surah, ayah, false);
  } else if (verseView && verseView.surah === surah && verseView.ayah === ayah) {
    verseView.spans[word - 1]?.classList.add("read");
  }
  // Mot suivant, ou verset suivant dans la limite de la page.
  if (word < words.length) {
    revealNext = { surah, ayah, word: word + 1 };
  } else {
    const r = memorizeRange;
    revealNext = r && r.surah === surah && ayah < r.toAyah ? { surah, ayah: ayah + 1, word: 1 } : null;
  }
}

bookReveal.addEventListener("click", revealNextWord);
revealWordBtn.addEventListener("click", revealNextWord);

function updateMemorizeProgress(w: { surah: number; ayah: number }) {
  const r = memorizeRange, book = mushroom;
  if (!r || !book) return;
  const start = book.index(r.surah, r.fromAyah);
  const end = book.index(r.surah, r.toAyah);
  const cur = book.index(w.surah, w.ayah);
  setReciteProgress(end > start ? (cur - start + 1) / (end - start + 1) : 1);
}

function followBook(e: any) {
  const book = mushroom;
  if (!book) return;
  // Le livre rattrape la récitation quand on l'ouvre (syncBookToLastWord) :
  // inutile de faire tourner les pages d'un onglet caché.
  if (!mushafStage.offsetParent) return;
  const w = e.observed?.[0]?.word;
  if (e.state === "locked" && w) {
    void book.lock(book.index(w.surah, w.ayah));
    book.follow(w.surah, w.ayah, displayIndex(w.surah, w.ayah, w.word));
  } else {
    book.search((e.observed ?? []).map((o: any) => book.index(o.word.surah, o.word.ayah)));
  }
}

// ---------- Historique ----------
interface HistoryItem { surah: number; ayah: number; at: number }
let history: HistoryItem[] = [];
try { history = JSON.parse(localStorage.getItem("tilawa:history2") ?? "[]"); } catch { /* vide */ }

function renderHistory() {
  historyEl.innerHTML = "";
  for (const h of history) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="avatar"></span><div class="main"><b></b><small></small></div>`;
    li.querySelector(".avatar")!.textContent = num(h.surah);
    li.querySelector("b")!.textContent = t("verse.place", { surah: surahLabel(h.surah), n: num(h.ayah) });
    li.querySelector("small")!.textContent = new Date(h.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
    li.addEventListener("click", () => { showVerse(h.surah, h.ayah, false); goTo("view-listen"); });
    historyEl.appendChild(li);
  }
  historyEmpty.hidden = history.length > 0;
  clearBtn.hidden = history.length === 0;
}
clearBtn.addEventListener("click", () => {
  history = [];
  localStorage.removeItem("tilawa:history2");
  renderHistory();
});
function pushHistory(surah: number, ayah: number) {
  const last = history[0];
  if (last && last.surah === surah && last.ayah === ayah) return;
  history = [{ surah, ayah, at: Date.now() }, ...history].slice(0, 100);
  try { localStorage.setItem("tilawa:history2", JSON.stringify(history)); } catch { /* quota */ }
  renderHistory();
}

let shown: { surah: number; ayah: number } | null = null;
function renderVerseLabels() {
  if (!shown) return;
  surahTitle.textContent = surahLabel(shown.surah);
  ayahChip.textContent = t("verse.chip", { n: num(shown.ayah) });
  recitePlace.textContent = t("verse.place", { surah: surahLabel(shown.surah), n: num(shown.ayah) });
}

function showVerse(surah: number, ayah: number, save = true) {
  card.classList.remove("empty");
  shown = { surah, ayah };
  ayahChip.hidden = false;
  shareBtn.hidden = false;
  recitePlace.hidden = false;
  renderVerseLabels();
  renderVerse(surah, ayah);
  if (save) pushHistory(surah, ayah);
}

// ---------- Récapitulatif de fin de séance ----------
/**
 * Le champ `expected` du moteur est une suite de phonèmes (transcription interne),
 * pas le texte du mushaf : on relit donc les mots dans la référence locale.
 * Pour un passage sauté, on montre le début du passage et une ellipse.
 */
function expectedText(m: any): string {
  const loc = m.location;
  if (!loc) return "";
  const words = verseWords(loc.surah, loc.ayah);
  if (!words.length) return "";
  const start = Math.max(0, (loc.word ?? 1) - 1);
  if (m.errorClass === "skipped_passage") {
    const shown = words.slice(start, start + 8);
    const more = start + shown.length < words.length;
    return shown.join(" ") + (more ? " …" : "");
  }
  return words[start] ?? "";
}

function showRecap(list: any[]) {
  const seen = new Set<string>();
  const items = list.filter((m) => {
    if (!m || m.state !== "confirmed" || seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
  recapList.replaceChildren();
  recapCount.textContent = items.length ? t("recap.count", { n: num(items.length) }) : "";
  recapEmpty.hidden = items.length > 0;
  for (const m of items) {
    const loc = m.location;
    if (!loc) continue;
    const li = document.createElement("li");
    li.tabIndex = 0;
    const head = document.createElement("div");
    head.className = "recap-head";
    const cls = document.createElement("span");
    cls.className = "recap-class";
    const memorization = ["wrong_word", "omitted_word", "added_word", "skipped_passage"];
    cls.textContent = t(memorization.includes(m.errorClass) ? `mistake.${m.errorClass}` : "mistake.other");
    const ref = document.createElement("span");
    ref.className = "recap-ref";
    ref.textContent = t("verse.place", { surah: surahLabel(loc.surah), n: num(loc.ayah) });
    head.append(cls, ref);
    const diff = document.createElement("div");
    diff.className = "recap-diff";
    const expected = expectedText(m);
    if (expected) {
      const exp = document.createElement("b");
      exp.textContent = expected;
      diff.append(`${t("recap.expected")} : `, exp);
    } else {
      diff.textContent = t("recap.see");
    }
    li.append(head, diff);
    const go = () => {
      recapDialog.close();
      showVerse(loc.surah, loc.ayah, false);
      // Le clic sur l'onglet Livre ne doit pas ramener à la dernière position.
      suppressFollow = true;
      goTo("view-mushaf");
      void ensureMushaf().then(() => { suppressFollow = false; });
      void jumpTo(loc.surah, loc.ayah);
    };
    li.addEventListener("click", go);
    li.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); }
    });
    recapList.appendChild(li);
  }
  recapDialog.showModal();
}
recapClose.addEventListener("click", () => recapDialog.close());
recapDialog.addEventListener("click", (e) => {
  if (e.target === recapDialog) recapDialog.close();
});

// ---------- Événements Tilawa v2 ----------
const STATE_KEYS: Record<string, string> = {
  acquiring: "state.acquiring",
  locked: "state.locked",
  ambiguous: "state.ambiguous",
  lost: "state.lost",
};
let current = "";
let sessionHadLock = false;

function onEvent(e: any) {
  if (e.type === "checker") {
    markMistake(e);
    return;
  }
  if (e.type !== "position") return;
  const w = e.observed?.[0]?.word;
  if (e.state === "locked" && w) {
    const key = `${w.surah}:${w.ayah}`;
    lastWord = w;
    sessionHadLock = true;
    if (key !== current) { current = key; showVerse(w.surah, w.ayah); }
    renderVerse(w.surah, w.ayah, w.word);
    setReciteStatus(null);
    updateMemorizeProgress(w);
    syncRevealToEngine(w);
  } else {
    setReciteStatus(STATE_KEYS[e.state] ?? null);
    // Avant le premier verrouillage, on montre déjà le verset attendu, sans surlignage.
    if (!current && e.expected) showVerse(e.expected.surah, e.expected.ayah, false);
  }
  followBook(e);
}

// ---------- Moteur ----------
let tilawa: Awaited<ReturnType<typeof createTilawa>> | null = null;

/** Politique de séance selon la sensibilité choisie. */
function sessionPolicy(): any {
  const s = getSensitivity();
  const ms = s === "prudent" ? 4000 : s === "reactif" ? 1500 : 2500;
  return {
    confirm: { after: "delay", ms },
    minConfidence: s === "prudent" ? 0.7 : s === "reactif" ? 0.5 : 0.6,
    countSelfCorrections: getSelfCorrections(),
  };
}

async function getTilawa() {
  if (tilawa) return tilawa;
  loader.hidden = false;
  setStatus("status.loading");
  try {
    tilawa = await createTilawa({
      tier: getModelTier(),
      // Les .wasm/.mjs d'onnxruntime sont servis par l'app (copiés par scripts/copy-ort.mjs),
      // sinon le CDN par défaut renvoie un 404 pour la version installée.
      wasmPaths: `${import.meta.env.BASE_URL}ort/`,
      onProgress: (p: any) => {
        if (typeof p?.fraction === "number") setStatus("status.loadingPct", { pct: p.fraction * 100 });
      },
    } as any);
  } finally {
    loader.hidden = true;
  }
  return tilawa;
}

let session: any = null;
let mic: { stop(): Promise<unknown> } | null = null;
let listening = false;

function setUi(on: boolean) {
  listening = on;
  fab.classList.toggle("recording", on);
  fabLabel.textContent = on ? t("fab.stop") : t("fab.listen");
  fabIcon.setAttribute("d", on ? ICON_STOP : ICON_MIC);
  setStatus(on ? "status.listening" : "status.ready", { live: on });
  micMeter.hidden = !on;
  if (!on) {
    setMicLevel(-100);
    // Fin de séance : on remontre tout le texte.
    mushroom?.veil(false);
    verseText.classList.remove("veiled");
    revealedText.clear();
  }
  bookMemorize.toggleAttribute("disabled", on);
  syncRevealUi();
}

/** dBFS → largeur de jauge (0..1). En dessous de −60 dB, on considère le silence. */
function setMicLevel(db: number) {
  const v = Math.max(0, Math.min(1, (db + 60) / 55));
  micLevel.style.width = `${(v * 100).toFixed(0)}%`;
}

fab.addEventListener("click", async () => {
  if (fab.hasAttribute("disabled")) return;
  fab.setAttribute("disabled", "true");
  try {
    if (listening) {
      setUi(false);
      await mic?.stop();
      const found = session?.mistakes?.() ?? [];
      session = null; mic = null; current = "";
      setReciteStatus(null);
      mushroom?.reading(false);
      mushroom?.survey();
      mistakes.clear();
      paintMistakes();
      setReciteProgress(0);
      if (sessionHadLock) showRecap(found);
    } else {
      // À appeler de façon synchrone dans le clic (obligatoire sur iOS)
      const prepared = prepareMicrophone();
      const engine = await getTilawa();
      session = memorizeRange
        ? engine.startMemorization(memorizeRange, sessionPolicy())
        : engine.startFreeRecitation(sessionPolicy());
      session.subscribe(onEvent);
      current = "";
      sessionHadLock = false;
      mistakes.clear();
      paintMistakes();
      setReciteProgress(0);
      if (memorizeRange) {
        const book = await ensureMushaf();
        if (book) void book.lock(book.index(memorizeRange.surah, memorizeRange.fromAyah));
        // Nouvelle séance : le dévoilement manuel repart du début du passage.
        revealedText.clear();
        revealNext = { surah: memorizeRange.surah, ayah: memorizeRange.fromAyah, word: 1 };
        // Récitation à l'aveugle : le texte se dévoile mot à mot.
        verseText.classList.add("veiled");
        book?.veil(true);
      }
      mushroom?.reading(true);
      mic = await engine.listen(session, {
        prepared,
        onLevel: (db: number) => { if (listening) setMicLevel(db); },
      } as any);
      setReciteStatus("state.acquiring");
      setUi(true);
    }
  } catch (err: any) {
    console.error(err);
    setUi(false);
    setReciteStatus(null);
    mushroom?.reading(false);
    session = null;
    mic = null;
    const reason = err?.reason;
    toast(t(
      reason === "denied" ? "err.denied"
      : reason === "insecure-context" ? "err.insecure"
      : reason === "unavailable" ? "err.unavailable"
      : "err.load",
    ));
  } finally {
    fab.removeAttribute("disabled");
  }
});

// ---------- Réglages ----------
function setPressed(container: HTMLElement, attr: string, value: string) {
  for (const b of container.querySelectorAll<HTMLButtonElement>(`[${attr}]`))
    b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value));
}

function syncSettingsUi() {
  setPressed(themeSeg, "data-theme-choice", getTheme());
  setPressed(sizeSeg, "data-size-choice", getQuranSize());
  setPressed(tierSeg, "data-tier", getModelTier());
  setPressed(sensSeg, "data-sens", getSensitivity());
  setPressed(selfSeg, "data-self", getSelfCorrections() ? "on" : "off");
  settingsLang.textContent = getLang() === "ar" ? "Français" : "العربية";
}

themeSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-theme-choice]");
  if (!b) return;
  setTheme(b.dataset.themeChoice as Theme);
  syncSettingsUi();
});
sizeSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-size-choice]");
  if (!b) return;
  setQuranSize(b.dataset.sizeChoice as QuranSize);
  syncSettingsUi();
});
tierSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tier]");
  if (!b) return;
  setModelTier(b.dataset.tier as ModelTier);
  syncSettingsUi();
  // Le modèle est chargé au démarrage : on libère l'instance pour recharger au prochain écoute.
  if (!listening && tilawa) {
    const old = tilawa;
    tilawa = null;
    void old.dispose().catch(() => {});
  }
});
sensSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-sens]");
  if (!b) return;
  setSensitivity(b.dataset.sens as Sensitivity);
  syncSettingsUi();
});
selfSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-self]");
  if (!b) return;
  setSelfCorrections(b.dataset.self === "on");
  syncSettingsUi();
});

settingsBtn.addEventListener("click", () => {
  syncSettingsUi();
  settingsDialog.showModal();
});
settingsClose.addEventListener("click", () => settingsDialog.close());
// Un clic sur le fond ferme la feuille.
settingsDialog.addEventListener("click", (e) => {
  if (e.target === settingsDialog) settingsDialog.close();
});
settingsLang.addEventListener("click", () => {
  toggleLang();
  syncSettingsUi();
});

// ---------- Langue ----------
/** Relibelle tout ce qui est écrit dynamiquement (l'HTML statique l'est par applyLang). */
function refreshLang() {
  langToggle.textContent = getLang() === "ar" ? "FR" : "AR";
  renderStatus();
  fabLabel.textContent = listening ? t("fab.stop") : t("fab.listen");
  if (reciteStateKey) setReciteStatus(reciteStateKey);
  renderVerseLabels();
  if (bookError) mushafNote.textContent = t("book.error");
  // En arabe le livre tourne de droite à gauche : les flèches suivent.
  const rtl = getLang() === "ar";
  bookPrev.textContent = rtl ? "›" : "‹";
  bookNext.textContent = rtl ? "‹" : "›";
  syncBookUi();
  syncMemorizeUi();
  syncSettingsUi();
  renderHistory();
  renderFavorites();
}

langToggle.addEventListener("click", toggleLang);

initPrefs();
applyLang();
onLangChange(refreshLang);
refreshLang();

// Le livre est l'écran d'accueil : on le prépare dès le chargement.
void ensureMushaf();

// Hors-ligne : l'app (HTML/JS/CSS) est mise en cache par le service worker après la première visite.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
