import "@fontsource/amiri-quran/400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import { cacheStorage, createTilawa, prepareMicrophone } from "@tilawa/core/web";
import { surahName } from "./surahs";
import { createMushaf, type Mushaf } from "./mushaf";
import { displayIndex, indexQuran, type QuranText, type QuranVerse } from "./lib/quran-words";
import { applyLang, getLang, locale, num, onLangChange, t, toggleLang } from "./i18n";
import {
  getAutoScroll, getBookStyle, getErrorSound, getModelTier, getQuranSize, getSelfCorrections, getSensitivity, getTarawih, getTheme, getWakeLock,
  initPrefs, setAutoScroll, setBookFolded, setBookStyle, setErrorSound, setModelTier, setQuranSize, setSelfCorrections, setSensitivity, setTarawih, setTheme, setWakeLock,
  type BookStyle, type ModelTier, type QuranSize, type Sensitivity, type Theme,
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
const memorizeNote = $("memorize-note");

// Barre du livre
const bookSurah = $("book-surah") as unknown as HTMLSelectElement;
const bookAyah = $("book-ayah") as unknown as HTMLSelectElement;
const bookPrev = $("book-prev"), bookNext = $("book-next");
const bookPage = $("book-page"), bookBookmark = $("book-bookmark"), bookMemorize = $("book-memorize");
const bookReveal = $("book-reveal"), bookRevealVerse = $("book-reveal-verse"), revealWordBtn = $("reveal-word"), revealVerseBtn = $("reveal-verse"), chromeToggle = $("chrome-toggle");
const navToggle = $("nav-toggle");

/** État courant du repli de l'en-tête et de la barre du livre.
 *  L'app s'ouvre toujours avec les menus visibles ; le repli automatique de la
 *  récitation est temporaire et la poignée permet de le défaire à tout moment. */
let chromeFolded = false;

// Réglages
const settingsDialog = $("settings") as unknown as HTMLDialogElement;
const settingsClose = $("settings-close"), settingsLang = $("settings-lang"), settingsLangValue = $("settings-lang-value");
const themeSeg = $("theme-seg"), sizeSeg = $("size-seg");
const tierSeg = $("tier-seg"), sensSeg = $("sens-seg"), selfSeg = $("self-seg");
const wakeSeg = $("wake-seg"), scrollSeg = $("scroll-seg"), errorSoundSeg = $("error-sound-seg"), tarawihSeg = $("tarawih-seg"), bookStyleSeg = $("book-style-seg"), settingsIntro = $("settings-intro");
const installSetting = $("install-setting"), installBtn = $("install-btn"), installLabel = $("install-btn-label"), installNote = $("install-note");

// Introduction (première visite)
const onboarding = $("onboarding") as unknown as HTMLDialogElement;
const onboardingNext = $("onboarding-next"), onboardingSkip = $("onboarding-skip");
const onboardingLang = $("onboarding-lang");
const onboardingSlides = document.querySelectorAll<HTMLElement>("#onboarding .onboarding-slide");
const onboardingDots = document.querySelectorAll<HTMLElement>("#onboarding .onboarding-dots span");

// Conteneur qui défile (le suivi automatique y ramène le mot courant).
const mainEl = document.querySelector("main") as HTMLElement;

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
type StatusKey = "status.ready" | "status.listening" | "status.loading" | "status.loadingPct" | "status.preparing";
let statusState: { key: StatusKey; pct?: number; live?: boolean } = { key: "status.ready" };
function renderStatus() {
  const { key, pct, live } = statusState;
  // Au repos, l'indicateur n'apprend rien : on ne le montre que s'il informe.
  statusChip.hidden = key === "status.ready";
  statusChip.textContent = key === "status.loadingPct"
    ? t(key, { pct: num(Math.round(pct ?? 0)) })
    : t(key);
  statusChip.classList.toggle("live", !!live);
  // Pendant le chargement/préparation, le point clignote : l'app travaille encore.
  statusChip.classList.toggle(
    "working",
    key === "status.loading" || key === "status.loadingPct" || key === "status.preparing",
  );
}
function setStatus(key: StatusKey, opts: { pct?: number; live?: boolean } = {}) {
  statusState = { key, ...opts };
  renderStatus();
}

// ---------- Navigation ----------
let suppressFollow = false;
const goTo = (view: string) =>
  (document.querySelector(`[data-view="${view}"]`) as HTMLButtonElement).click();

/** Replie ou déplie le menu du bas, et adapte la poignée. */
function setNavHidden(hidden: boolean) {
  document.body.classList.toggle("nav-hidden", hidden);
  const label = t(hidden ? "nav.show" : "nav.hide");
  navToggle.setAttribute("aria-expanded", String(!hidden));
  navToggle.setAttribute("aria-label", label);
  navToggle.title = label;
}

// Téléphone en paysage : le menu se cache de lui-même pour laisser toute la place au livre.
const shortLandscape = matchMedia("(orientation: landscape) and (max-height: 520px)");
const applyShortLandscape = () => setNavHidden(shortLandscape.matches);
shortLandscape.addEventListener("change", applyShortLandscape);
applyShortLandscape();

document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    // Changer de vue ramène la barre du bas, sauf en paysage sur le livre,
    // où elle se replie aussitôt pour ne pas masquer la page.
    const toBook = btn.dataset.view === "view-mushaf";
    setNavHidden(shortLandscape.matches && toBook);
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === btn.dataset.view));
    if (toBook) {
      void ensureMushaf().then((book) => {
        if (!book) return;
        // Un saut explicite (favori, récap) ne doit pas être écrasé par la dernière position.
        if (!suppressFollow) syncBookToLastWord(book);
        syncBookUi();
      });
    }
  });
});

// La poignée du bas replie/déplie le menu (comme celle du haut pour l'en-tête).
navToggle.addEventListener("click", () => {
  setNavHidden(!document.body.classList.contains("nav-hidden"));
});

// Un appui dans la bande vide sous le livre replie la barre du bas ; un second la ramène.
mainEl.addEventListener("click", (e) => {
  if (e.target !== mainEl) return;
  if (!document.getElementById("view-mushaf")?.classList.contains("active")) return;
  const stage = document.getElementById("mushaf-stage");
  if (!stage || e.clientY < stage.getBoundingClientRect().bottom) return;
  setNavHidden(!document.body.classList.contains("nav-hidden"));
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

/** Une position dans le texte : le mot est l'index de référence, 1-based. */
interface WordPos { surah: number; ayah: number; word: number }
const posKey = (p: WordPos) => `${p.surah}:${p.ayah}:${p.word}`;
/** Ordre du mushaf : sourate, puis verset, puis mot. */
function cmpPos(a: WordPos, b: WordPos): number {
  return a.surah - b.surah || a.ayah - b.ayah || a.word - b.word;
}
/** Mots récités (entendus par le moteur) pendant la mémorisation. */
const recited = new Set<string>();
/** Mots dévoilés à la main en mémorisation (clé `surah:ayah:mot`). */
const manual = new Set<string>();

// ---------- Son d'erreur ----------
let audioCtx: AudioContext | null = null;
/** Prépare le contexte audio (à appeler dans un geste utilisateur, ex. le bouton Écouter). */
function ensureAudio() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch { audioCtx = null; }
}
/** Petit signal sonore : doux à la suspicion (ambre), plus marqué à la confirmation. */
function playErrorSound(kind: "suspected" | "confirmed" = "confirmed") {
  if (!getErrorSound()) return;
  try {
    ensureAudio();
    if (!audioCtx) return;
    const t = audioCtx.currentTime + 0.01;
    const steps: [number, number, number][] = kind === "confirmed"
      ? [[262, 0, 0.1], [196, 0.11, 0.16]]
      : [[330, 0, 0.09]];
    const peak = kind === "confirmed" ? 0.26 : 0.14;
    for (const [freq, start, dur] of steps) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + start);
      gain.gain.exponentialRampToValueAtTime(peak, t + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t + start);
      osc.stop(t + start + dur + 0.03);
    }
  } catch { /* audio indisponible */ }
}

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
    const key = `${surah}:${ayah}:${i + 1}`;
    const read = memorizePage !== null
      ? recited.has(key) || manual.has(key)
      : highlight !== undefined && i + 1 < highlight;
    span.classList.toggle("read", read);
  });
  paintMistakes();
  verseText.dataset.verse = `${surah}:${ayah}`;
  autoScrollToCurrentWord();
}

function markMistake(e: any) {
  const loc = e.location;
  if (!loc) return;
  // Mode tarawih : les erreurs d'Al-Fâtiha (récitée à chaque rak'ah) ne concernent
  // pas le passage en cours. On les ignore tant que le livre n'est pas sur sa page.
  if (ignoringFatiha() && (fatihaActive || loc.surah === 1)) return;
  const key = `${loc.surah}:${loc.ayah}:${loc.word}`;
  const on = e.state === "suspected" || e.state === "confirmed";
  if (on) {
    // Un mot fautif : signal sonore dès la suspicion (ambre) et à la confirmation.
    if (e.state === "suspected" || e.state === "confirmed") playErrorSound(e.state);
    mistakes.set(key, { surah: loc.surah, ayah: loc.ayah, word: loc.word, cls: e.errorClass, state: e.state });
    // Un mot fautif ne compte pas comme récité : il reste marqué, mais pas acquis.
    recited.delete(key);
    if (!manual.has(key)) mushroom?.hideWord(loc.surah, loc.ayah, displayIndex(loc.surah, loc.ayah, loc.word));
  } else {
    // resolved / uncertain : on retire la marque
    mistakes.delete(key);
    // Fausse alerte : le mot redevient acquis si le moteur l'a déjà dépassé.
    if (!manual.has(key) && lastEnginePos && cmpPos(lastEnginePos, loc) >= 0) {
      recited.add(key);
      mushroom?.recite(loc.surah, loc.ayah, displayIndex(loc.surah, loc.ayah, loc.word));
    }
    // La faute est levée : rattrape les mots déjà entendus qui étaient bloqués derrière.
    revealUpToEngine();
  }
  mushroom?.mark(loc.surah, loc.ayah, Math.max(0, displayIndex(loc.surah, loc.ayah, loc.word)), on);
  paintMistakes();
  if (memorizePage !== null) revealNext = nextHidden();
  if (shown && shown.surah === loc.surah && shown.ayah === loc.ayah) renderVerse(shown.surah, shown.ayah, highlightFor(shown.surah, shown.ayah));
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
/** Le livre rejoint la position mémorisée : tant qu'il n'y est pas, on ne réécrit pas la page. */
let restoring = true;
/** Page quittée par le tour automatique de fin de page (voir `followBook`). */
let autoTurnedFrom: number | null = null;

/** Métadonnées des sourates (noms arabes, nombre de versets) pour la barre du livre. */
interface Field { names: string[]; namesAr: string[]; ayahs: number[] }
let field: Field | null = null;
const fieldReady = fetch("/field.json")
  .then((r) => (r.ok ? (r.json() as Promise<Field>) : null))
  .then((j) => { field = j; if (mushroom) syncBookUi(); renderFavorites(); })
  .catch(() => {});

const BOOK_PAGE_KEY = "tilawa:bookPage";
const LAST_WORD_KEY = "tilawa:lastWord";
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
  const w = displayIndex(lastWord.surah, lastWord.ayah, lastWord.word);
  // En mémorisation, le livre ne doit pas rallumer les mots avant la position atteinte.
  if (memorizePage !== null) book.cursor(lastWord.surah, lastWord.ayah, w);
  else book.follow(lastWord.surah, lastWord.ayah, w);
}

function ensureMushaf(): Promise<Mushaf | null> {
  bookPromise ??= (async () => {
    try {
      const book = await createMushaf(mushafStage, getBookStyle());
      mushroom = book;
      // Le choix a pu changer pendant le chargement : on l'applique à coup sûr.
      book.setStyle(getBookStyle());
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
      // On lit la position AVANT de remplir la barre : `syncBookUi` réécrit la page.
      const resume = readResumePosition(book);
      // La barre se remplit tout de suite : la restauration de page tourne une
      // animation qui peut attendre que l'onglet redevienne visible.
      syncBookUi();
      void restoreBookPosition(book, resume).catch(() => {}).finally(() => { restoring = false; syncBookUi(); });
      renderFavorites();
      return book;
    } catch (err) {
      console.warn("Livre indisponible :", err);
      restoring = false;
      bookError = true;
      mushafNote.hidden = false;
      mushafNote.textContent = t("book.error");
      return null;
    }
  })();
  return bookPromise;
}

/** Position de reprise lue au démarrage (avant que la barre ne réécrive la page). */
interface ResumePosition { page: number; word: WordPos | null }

/** Dernière position de récitation enregistrée, si elle est plausible. */
function loadLastWord(): WordPos | null {
  try {
    const p = JSON.parse(localStorage.getItem(LAST_WORD_KEY) ?? "null");
    if (!p) return null;
    const surah = Number(p.surah), ayah = Number(p.ayah), word = Number(p.word);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) return null;
    if (!Number.isInteger(ayah) || ayah < 1) return null;
    if (!Number.isInteger(word) || word < 1) return null;
    if (field && ayah > (field.ayahs[surah - 1] ?? 0)) return null;
    if (ref) {
      const count = verseWords(surah, ayah).length;
      if (!count || word > count) return null;
    }
    return { surah, ayah, word };
  } catch { return null; }
}

/** Retient le mot en cours : il servira à rouvrir le livre au même endroit. */
function saveLastWord(p: WordPos) {
  try { localStorage.setItem(LAST_WORD_KEY, JSON.stringify(p)); } catch { /* privé */ }
  // La page de reprise suit la récitation, même si le livre est sur un autre onglet.
  const page = mushroom?.pageOfAyah(p.surah, p.ayah);
  if (page) rememberPage(page);
}

/** Lit la position à reprendre avant que l'interface ne réécrive la page. */
function readResumePosition(book: Mushaf): ResumePosition {
  let page = 0;
  try { page = Number(localStorage.getItem(BOOK_PAGE_KEY) ?? 0); } catch { /* privé */ }
  const word = loadLastWord();
  // Le mot n'est repris que s'il est sur la page mémorisée ; sinon le lecteur a
  // tourné la page à la main après sa dernière récitation.
  return { page, word: word && page && book.pageOfAyah(word.surah, word.ayah) === page ? word : null };
}

/** Rouvre le livre là où le lecteur l'avait laissé (au mot près quand on le connaît). */
async function restoreBookPosition(book: Mushaf, resume: ResumePosition) {
  if (resume.word) {
    lastWord = resume.word;
    await book.lock(book.index(resume.word.surah, resume.word.ayah));
    // Curseur seul : on montre où on s'était arrêté sans rallumer les mots d'avant.
    const w = displayIndex(resume.word.surah, resume.word.ayah, resume.word.word);
    book.cursor(resume.word.surah, resume.word.ayah, w);
    return;
  }
  const page = resume.page;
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
      autoTurnedFrom = null;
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
  if (!restoring) rememberPage(page);
  if (memorizePage !== null) setMemorizePage(page);
}

async function jumpTo(surah: number, ayah: number) {
  const book = await ensureMushaf();
  if (!book) return;
  autoTurnedFrom = null;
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
chromeToggle.addEventListener("click", () => {
  // Geste explicite (y compris pendant la récitation) : on l'applique aussitôt.
  applyChromeFolded(!chromeFolded, true);
});

// ---------- Mode mémorisation : réciter la page affichée ----------
interface MemorizeRange { surah: number; fromAyah: number; toAyah: number }
let memorizePage: number | null = null;
let memorizeRange: MemorizeRange | null = null;
let memorizeBusy = false;
/** Dernier mot verrouillé par le moteur (mot de référence, 1-based). */
let lastEnginePos: WordPos | null = null;
/** Prochain mot à dévoiler à la main (mot de référence 1-based). */
let revealNext: WordPos | null = null;

function sameRange(a: MemorizeRange, b: MemorizeRange): boolean {
  return a.surah === b.surah && a.fromAyah === b.fromAyah && a.toAyah === b.toAyah;
}

/** Le passage mémorisé est la page imprimée : un verset à cheval sur deux sourates
 *  s'arrête à la fin de la première (le moteur ne déclare qu'une sourate). */
function rangeForPage(book: Mushaf, page: number): MemorizeRange {
  const { from, to } = book.verseRangeAtPage(page);
  const last = from.surah === to.surah
    ? to.ayah
    : (field?.ayahs[from.surah - 1] ?? from.ayah);
  return { surah: from.surah, fromAyah: from.ayah, toAyah: last };
}

/** Dernier mot imprimé sur la page en cours de mémorisation. */
function pageEndPos(): WordPos | null {
  const book = mushroom, page = memorizePage;
  if (!book || page === null) return null;
  const { to } = book.verseRangeAtPage(page);
  return { surah: to.surah, ayah: to.ayah, word: Math.max(1, verseWords(to.surah, to.ayah).length) };
}

/** Parcourt les mots de `from` à `to` (inclus) dans l'ordre du mushaf. */
function forEachPos(from: WordPos, to: WordPos, fn: (p: WordPos) => boolean | void) {
  for (let s = from.surah; s <= to.surah; s++) {
    const surah = ref?.surahs.find((x) => x.n === s);
    if (!surah) continue;
    const a0 = s === from.surah ? from.ayah : 1;
    const a1 = s === to.surah ? to.ayah : surah.ayahs.length;
    for (let a = a0; a <= a1; a++) {
      const n = surah.ayahs.find((x) => x.n === a)?.w.length ?? 0;
      if (!n) continue;
      const w0 = s === from.surah && a === from.ayah ? Math.max(1, from.word) : 1;
      const w1 = s === to.surah && a === to.ayah ? Math.min(n, to.word) : n;
      for (let w = w0; w <= w1; w++) {
        if (fn({ surah: s, ayah: a, word: w }) === false) return;
      }
    }
  }
}

/** Un mot acquis : récité, dévoilé, ou signalé comme erreur (l'erreur reste visible). */
function isVisiblePos(p: WordPos): boolean {
  const key = posKey(p);
  return recited.has(key) || manual.has(key) || mistakes.has(key);
}

/** Premier mot encore masqué dans le passage, en partant du début de la page.
 *  Partir du début rattrape aussi un mot sauté par le moteur. */
function nextHidden(): WordPos | null {
  const r = memorizeRange, end = pageEndPos();
  if (!r || !end) return null;
  const start: WordPos = { surah: r.surah, ayah: r.fromAyah, word: 1 };
  if (cmpPos(start, end) > 0) return null;
  let found: WordPos | null = null;
  forEachPos(start, end, (p) => {
    if (isVisiblePos(p)) return;
    found = p;
    return false;
  });
  return found;
}

/** Première faute encore ouverte (suspected/confirmed) dans le passage, ou null.
 *  Tant qu'elle est là, on ne dévoile rien après : le récitateur doit la corriger. */
function openMistakeBarrier(): WordPos | null {
  const r = memorizeRange, end = pageEndPos();
  if (!r || !end) return null;
  const start: WordPos = { surah: r.surah, ayah: r.fromAyah, word: 1 };
  let barrier: WordPos | null = null;
  forEachPos(start, end, (p) => {
    const m = mistakes.get(posKey(p));
    if (m && (m.state === "suspected" || m.state === "confirmed")) {
      barrier = p;
      return false;
    }
  });
  return barrier;
}

function highlightFor(surah: number, ayah: number): number | undefined {
  return lastWord && lastWord.surah === surah && lastWord.ayah === ayah ? lastWord.word : undefined;
}

function recitePos(p: WordPos) {
  const key = posKey(p);
  if (recited.has(key) || manual.has(key) || mistakes.has(key)) return;
  recited.add(key);
  mushroom?.recite(p.surah, p.ayah, displayIndex(p.surah, p.ayah, p.word));
}

/** Recache les mots après `p` (retour en arrière), révélations manuelles comprises. */
function rewindTo(p: WordPos) {
  const after = (key: string) => {
    const [s, a, w] = key.split(":").map(Number);
    return cmpPos({ surah: s, ayah: a, word: w }, p) > 0;
  };
  for (const key of [...recited]) if (after(key)) recited.delete(key);
  for (const key of [...manual]) if (after(key)) manual.delete(key);
  mushroom?.hideAfter(p.surah, p.ayah, displayIndex(p.surah, p.ayah, p.word), true);
}

/**
 * Le moteur a entendu `w` (et la plage `span`) : on ne dévoile que ces mots-là.
 * Avant, tous les mots avant la position étaient révélés, ce qui montrait des
 * mots sautés ou mal prononcés.
 */
function onEngineWord(w: WordPos, span?: { start: WordPos; end: WordPos }) {
  if (memorizePage === null) return;
  const prev = lastEnginePos;
  lastEnginePos = { surah: w.surah, ayah: w.ayah, word: w.word };
  // Retour en arrière : recacher ce qui a été dévoilé après la nouvelle position.
  if (prev && cmpPos(w, prev) < 0) rewindTo(lastEnginePos);
  // Blocage : une faute encore ouverte arrête le dévoilement à sa position, pour
  // ne pas révéler le mot suivant tant que le mot fautif n'est pas lu correctement.
  const barrier = openMistakeBarrier();
  if (span) {
    forEachPos(span.start, span.end, (p) => {
      if (barrier && cmpPos(p, barrier) >= 0) return false;
      recitePos(p);
    });
  } else if (!barrier || cmpPos(lastEnginePos, barrier) < 0) {
    recitePos(lastEnginePos);
  }
  revealNext = nextHidden();
}

/** Après une correction, rattrape le dévoilement jusqu'à la position du moteur
 *  (mots déjà entendus et non fautifs), sans dépasser une faute encore ouverte. */
function revealUpToEngine() {
  if (memorizePage === null || !lastEnginePos) return;
  const end = pageEndPos();
  if (!end) return;
  const from = nextHidden();
  if (!from) return;
  const barrier = openMistakeBarrier();
  let limit = barrier && cmpPos(barrier, lastEnginePos) < 0 ? barrier : lastEnginePos;
  if (cmpPos(limit, end) > 0) limit = end; // ne pas dépasser la fin de page
  if (cmpPos(from, limit) > 0) return;
  forEachPos(from, limit, (p) => { recitePos(p); });
  revealNext = nextHidden();
}

/** La page tournée en cours de mémorisation devient le nouveau passage. */
function setMemorizePage(page: number) {
  if (memorizePage === null) return;
  const book = mushroom;
  if (!book) return;
  const p = Math.max(1, Math.min(book.pageCount, page));
  const range = rangeForPage(book, p);
  const changed = memorizePage !== p || !memorizeRange || !sameRange(memorizeRange, range);
  memorizePage = p;
  memorizeRange = range;
  if (!changed) return;
  if (listening) {
    // En pleine séance, le dévoilement suit le moteur sur la nouvelle page.
    revealNext = nextHidden() ?? { surah: range.surah, ayah: range.fromAyah, word: 1 };
  } else {
    // Page choisie avant de commencer : on repart de son premier mot.
    recited.clear();
    manual.clear();
    lastEnginePos = null;
    revealNext = { surah: range.surah, ayah: range.fromAyah, word: 1 };
  }
  syncMemorizeUi();
}

/** Les boutons d'aide apparaissent dès que le mode mémorisation est actif. */
function syncRevealUi() {
  const on = memorizePage !== null;
  bookReveal.classList.toggle("show", on);
  bookRevealVerse.classList.toggle("show", on);
  revealWordBtn.classList.toggle("show", on);
  revealVerseBtn.classList.toggle("show", on);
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

/** Active ou désactive le mode mémorisation (état interne + UI). */
function flipMemorize(book: Mushaf) {
  if (memorizePage !== null) {
    memorizePage = null;
    memorizeRange = null;
    revealNext = null;
    lastEnginePos = null;
    recited.clear();
    manual.clear();
    syncMemorizeUi();
    toast(t("memorize.off"));
    return;
  }
  const page = book.currentPage();
  const range = rangeForPage(book, page);
  memorizePage = page;
  memorizeRange = range;
  recited.clear();
  manual.clear();
  lastEnginePos = null;
  revealNext = { surah: range.surah, ayah: range.fromAyah, word: 1 };
  syncMemorizeUi();
  toast(t("memorize.hidden"));
  void book.lock(book.index(range.surah, range.fromAyah));
}

async function toggleMemorize() {
  if (memorizeBusy) return;
  const wasListening = listening;
  memorizeBusy = true;
  bookMemorize.toggleAttribute("disabled", true);
  try {
    // Micro préparé dans le geste (obligatoire sur iOS) avant tout await.
    const prepared = wasListening ? prepareMicrophone() : null;
    if (wasListening) {
      setFabBusy(true);
      fabLabel.textContent = t("fab.preparing");
      fab.setAttribute("disabled", "true");
    }
    const book = await ensureMushaf();
    if (!book) return;
    if (wasListening) {
      // Bascule en plein écoute : on redémarre la séance avec le nouveau mode.
      await mic?.stop();
      session = null;
      mic = null;
      flipMemorize(book);
      await startSession(prepared);
    } else {
      flipMemorize(book);
    }
  } catch (err) {
    console.error(err);
    // Échec du redémarrage : on arrête proprement l'écoute.
    if (listening) {
      setUi(false);
      await mic?.stop().catch(() => {});
      session = null;
      mic = null;
      current = "";
      setReciteStatus(null);
      mushroom?.reading(false);
      mushroom?.survey();
      mistakes.clear();
      paintMistakes();
      setReciteProgress(0);
    }
    toast(t("err.load"));
  } finally {
    memorizeBusy = false;
    bookMemorize.toggleAttribute("disabled", false);
    setFabBusy(false);
    fab.removeAttribute("disabled");
  }
}

bookMemorize.addEventListener("click", () => void toggleMemorize());

/** Dévoile un mot à la fois quand le récitateur est bloqué. */
function revealNextWord() {
  const book = mushroom;
  if (memorizePage === null || !book) return;
  if (!revealNext) {
    toast(t("memorize.revealEnd"));
    return;
  }
  const p = revealNext;
  const words = verseWords(p.surah, p.ayah);
  if (!words.length) {
    // La référence peut encore charger : on réessaie une fois prête.
    if (!ref) void refReady.then(() => { if (ref) revealNextWord(); });
    return;
  }
  // Le livre montre le mot comme s'il avait été récité, mais il reste « manuel ».
  manual.add(posKey(p));
  book.reveal(p.surah, p.ayah, displayIndex(p.surah, p.ayah, p.word));
  if (!shown || shown.surah !== p.surah || shown.ayah !== p.ayah) showVerse(p.surah, p.ayah, false);
  else renderVerse(p.surah, p.ayah, highlightFor(p.surah, p.ayah));
  // Mot suivant encore masqué, y compris au changement de verset.
  revealNext = nextHidden();
}

/** Dévoile tout le verset en cours (celui du prochain mot masqué). */
function revealWholeVerse() {
  const book = mushroom;
  if (memorizePage === null || !book) return;
  if (!revealNext) {
    toast(t("memorize.revealEnd"));
    return;
  }
  const surah = revealNext.surah, ayah = revealNext.ayah;
  const words = verseWords(surah, ayah);
  if (!words.length) {
    if (!ref) void refReady.then(() => { if (ref) revealWholeVerse(); });
    return;
  }
  // Chaque mot du verset est dévoilé « à la main » (marqué manuel, pas récité).
  for (let w = 1; w <= words.length; w++) {
    manual.add(posKey({ surah, ayah, word: w }));
    book.reveal(surah, ayah, displayIndex(surah, ayah, w));
  }
  if (!shown || shown.surah !== surah || shown.ayah !== ayah) showVerse(surah, ayah, false);
  else renderVerse(surah, ayah, highlightFor(surah, ayah));
  revealNext = nextHidden();
}

bookReveal.addEventListener("click", revealNextWord);
bookRevealVerse.addEventListener("click", revealWholeVerse);
revealWordBtn.addEventListener("click", revealNextWord);
revealVerseBtn.addEventListener("click", revealWholeVerse);

function updateMemorizeProgress(w: { surah: number; ayah: number }) {
  const r = memorizeRange, book = mushroom;
  if (!r || !book) return;
  const start = book.index(r.surah, r.fromAyah);
  const end = book.index(r.surah, r.toAyah);
  const cur = book.index(w.surah, w.ayah);
  setReciteProgress(end > start ? (cur - start + 1) / (end - start + 1) : 1);
}

/** Dernier mot imprimé sur une page (référence 1-based), ou null si le texte n'est pas prêt. */
function lastWordOfPage(book: Mushaf, page: number): WordPos | null {
  const { to } = book.verseRangeAtPage(page);
  const n = verseWords(to.surah, to.ayah).length;
  return n ? { surah: to.surah, ayah: to.ayah, word: n } : null;
}

/**
 * À la fin de la page visible, tourne tout de suite vers la suivante : le récitateur
 * n'a pas à prononcer un mot qu'il ne voit pas encore (surtout en mémorisation).
 * Renvoie la page quittée, ou null si elle n'est pas terminée / si la suivante est déjà visible.
 */
function autoTurnPage(book: Mushaf, w: WordPos): number | null {
  const page = book.pageOfAyah(w.surah, w.ayah);
  const visible = book.visiblePages();
  // Sur un grand écran, la page suivante est déjà sous les yeux : inutile de tourner.
  if (visible[visible.length - 1] !== page) return null;
  if (page >= book.pageCount) return null;
  const end = lastWordOfPage(book, page);
  if (!end || cmpPos(w, end) < 0) return null;
  // Le mot de fin reste marqué comme récité, même si le curseur le quitte.
  book.recite(w.surah, w.ayah, displayIndex(w.surah, w.ayah, w.word));
  const next = book.verseAtPage(page + 1);
  void book.lock(book.index(next.surah, next.ayah)).then(syncBookUi);
  // La caméra repart du haut de la nouvelle page, pas de la fin de la précédente.
  book.cursor(next.surah, next.ayah, displayIndex(next.surah, next.ayah, 1));
  return page;
}

/** Vrai si `p` est le dernier mot de sa sourate (index de référence, 1-based). */
function isSurahEnd(p: WordPos): boolean {
  const surah = ref?.surahs.find((s) => s.n === p.surah);
  const last = surah?.ayahs[surah.ayahs.length - 1];
  return !!last && p.ayah === last.n && p.word >= last.w.length;
}

/**
 * Fin de sourate au milieu d'une page : la sourate suivante commence sous les
 * yeux, mais le moteur peut rester sur le dernier mot (la basmala ne fait pas
 * partie de sa référence). On déplace le repère sur son premier mot pour que
 * le récitateur voie tout de suite ce qu'il doit lire.
 * Renvoie vrai si le repère a été avancé.
 */
function advanceToNextSurah(book: Mushaf, w: WordPos): boolean {
  if (w.surah >= 114 || !isSurahEnd(w)) return false;
  const next: WordPos = { surah: w.surah + 1, ayah: 1, word: 1 };
  // La sourate suivante doit être sous les yeux : même page sur un téléphone,
  // page voisine sur une double page. Sinon `autoTurnPage` tourne la page.
  const from = book.pageOfAyah(w.surah, w.ayah);
  const to = book.pageOfAyah(next.surah, next.ayah);
  if (to !== from && !book.visiblePages().includes(to)) return false;
  const wi = displayIndex(next.surah, next.ayah, next.word);
  lastWord = next;
  saveLastWord(next);
  void book.lock(book.index(next.surah, next.ayah));
  if (memorizePage !== null) book.cursor(next.surah, next.ayah, wi);
  else book.follow(next.surah, next.ayah, wi);
  // Le texte et les sélecteurs suivent la sourate en cours de lecture.
  showVerse(next.surah, next.ayah, false);
  if (field) syncSelects(next.surah, next.ayah);
  if (memorizePage !== null) revealNext = nextHidden();
  return true;
}

function followBook(e: any) {
  const book = mushroom;
  if (!book) return;
  // Le livre rattrape la récitation quand on l'ouvre (syncBookToLastWord) :
  // inutile de faire tourner les pages d'un onglet caché.
  if (!mushafStage.offsetParent) return;
  const w = e.observed?.[0]?.word;
  if (e.state === "locked" && w) {
    const page = book.pageOfAyah(w.surah, w.ayah);
    // On vient de tourner : le moteur peut encore répéter la page quittée, on l'ignore
    // pour ne pas la ramener en arrière. Dès qu'il avance (ou recule), on le suit.
    if (autoTurnedFrom !== null) {
      if (page === autoTurnedFrom) return;
      autoTurnedFrom = null;
    }
    void book.lock(book.index(w.surah, w.ayah));
    const wi = displayIndex(w.surah, w.ayah, w.word);
    if (memorizePage !== null) book.cursor(w.surah, w.ayah, wi);
    else book.follow(w.surah, w.ayah, wi);
    autoTurnedFrom = autoTurnPage(book, w);
  } else {
    // Pendant une hésitation, on ne revient pas sur la page qu'on vient de quitter.
    const cands: any[] = e.observed ?? [];
    const stay = autoTurnedFrom !== null && cands.length > 0 &&
      cands.every((o) => book.pageOfAyah(o.word.surah, o.word.ayah) === autoTurnedFrom);
    if (!stay) book.search(cands.map((o) => book.index(o.word.surah, o.word.ayah)));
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
/** Mode tarawih : Al-Fâtiha est en cours et doit être ignorée jusqu'au retour du passage. */
let fatihaActive = false;

/** Vrai si le livre est déjà ouvert sur la page d'Al-Fâtiha : on la suit alors normalement. */
function onFatihaPage(): boolean {
  const book = mushroom;
  if (!book) return lastWord?.surah === 1;
  // La dernière position réelle prime : sur une double page 1–2, `currentPage()` vaut 1
  // même quand on lit la page 2.
  const page = lastWord ? book.pageOfAyah(lastWord.surah, lastWord.ayah) : book.currentPage();
  return page === book.pageOfAyah(1, 1);
}

/** Vrai si le mode tarawih demande d'ignorer Al-Fâtiha (livre ailleurs qu'en page 1). */
function ignoringFatiha(): boolean {
  return getTarawih() && !onFatihaPage();
}

function onEvent(e: any) {
  if (e.type === "checker") {
    markMistake(e);
    return;
  }
  if (e.type !== "position") return;
  const cand = e.observed?.[0];
  const w = cand?.word;

  // En tarawih, Al-Fâtiha est récitée à chaque rak'ah : on ne quitte pas le passage.
  // On ignore ses événements et on attend une preuve claire d'un autre passage.
  if (ignoringFatiha()) {
    const seen = w?.surah;
    if (seen === 1 || (seen === undefined && e.expected?.surah === 1)) {
      fatihaActive = true;
      return;
    }
    if (seen === undefined) {
      // Transition (hésitation, perte) : on garde la page tant qu'Al-Fâtiha n'est pas finie.
      if (fatihaActive) return;
    } else {
      fatihaActive = false;
    }
  }

  if (e.state === "locked" && w) {
    const key = `${w.surah}:${w.ayah}`;
    lastWord = w;
    saveLastWord(w);
    sessionHadLock = true;
    onEngineWord(w, cand?.span);
    if (key !== current) { current = key; showVerse(w.surah, w.ayah); }
    renderVerse(w.surah, w.ayah, w.word);
    setReciteStatus(null);
    updateMemorizeProgress(w);
  } else {
    setReciteStatus(STATE_KEYS[e.state] ?? null);
    // Avant le premier verrouillage, on montre déjà le verset attendu, sans surlignage.
    if (!current && e.expected) showVerse(e.expected.surah, e.expected.ayah, false);
  }
  followBook(e);
  // Fin de sourate sur la même page : le moteur peut rester bloqué sur le
  // dernier mot (la basmala n'est pas dans sa référence). On amène tout de
  // suite le repère au premier mot de la sourate suivante, sous les yeux.
  if (e.state === "locked" && w && mushroom) advanceToNextSurah(mushroom, w);
}

// ---------- Moteur ----------
let tilawa: Awaited<ReturnType<typeof createTilawa>> | null = null;

/** Politique de séance selon la sensibilité choisie. */
function sessionPolicy(mode: "free" | "memorization" = "free"): any {
  const s = getSensitivity();
  const ms = s === "prudent" ? 4000 : s === "reactif" ? 1500 : 2500;
  return {
    // En mémorisation, un mot fautif n'est confirmé qu'au début du mot suivant :
    // le récitateur a le temps de se corriger, sans fausse alerte ni son d'erreur prématuré.
    confirm: mode === "memorization" ? { after: "next-word" } : { after: "delay", ms },
    minConfidence: s === "prudent" ? 0.7 : s === "reactif" ? 0.5 : 0.6,
    countSelfCorrections: getSelfCorrections(),
  };
}

/** Supprime les modèles des anciennes versions (v1/v2) restés dans le cache :
 *  ils ne servent plus et comptaient dans le budget de stockage du moteur. */
async function purgeLegacyModels() {
  try {
    const storage = cacheStorage("tilawa-models");
    for (const key of await storage.keys()) {
      if (/^(tilawa-v2-|spliced-clean)/.test(key)) await storage.delete(key);
    }
  } catch { /* stockage indisponible : le moteur gérera */ }
}

async function getTilawa() {
  if (tilawa) return tilawa;
  loader.hidden = false;
  setStatus("status.loading");
  try {
    await purgeLegacyModels();
    tilawa = await createTilawa({
      tier: getModelTier(),
      // Application privée et hors-ligne : aucune télémétrie, et pas de vérificateur de
      // prononciation (2,3 Mo de téléchargement en plus) qui n'est pas utilisé ici.
      telemetry: false,
      wordVerifier: false,
      // Les .wasm/.mjs d'onnxruntime sont servis par l'app (copiés par scripts/copy-ort.mjs),
      // sinon le CDN par défaut renvoie un 404 pour la version installée.
      wasmPaths: `${import.meta.env.BASE_URL}ort/`,
      // Le moteur signale plusieurs étapes (modèle, référence, échauffement). Seul le
      // téléchargement du modèle a un pourcentage utile : la référence se télécharge
      // en parallèle (sinon l'affichage sauterait entre % et « Préparation… »), et
      // l'échauffement envoie une fraction 0 qui faisait retomber à 0 %. On passe
      // donc à « Préparation… » dès que le modèle est là, sans jamais reculer.
      onProgress: (p: any) => {
        if (p?.stage === "model") {
          if (typeof p.fraction === "number" && p.fraction < 1) {
            setStatus("status.loadingPct", { pct: p.fraction * 100 });
          } else {
            setStatus("status.preparing");
          }
          return;
        }
        if (p?.stage === "warmup") setStatus("status.preparing");
        // « reference » et les autres étapes ne doivent pas faire clignoter l'indicateur.
      },
    } as any);
  } finally {
    loader.hidden = true;
  }
  return tilawa;
}

/** Démarre (ou redémarre) une séance : libre ou mémorisation selon `memorizeRange`. */
async function startSession(prepared: any) {
  const engine = await getTilawa();
  session = memorizeRange
    ? engine.startMemorization(memorizeRange, sessionPolicy("memorization"))
    : engine.startFreeRecitation(sessionPolicy("free"));
  session.subscribe(onEvent);
  current = "";
  sessionHadLock = false;
  fatihaActive = false;
  mistakes.clear();
  paintMistakes();
  setReciteProgress(0);
  recited.clear();
  manual.clear();
  lastEnginePos = null;
  const book = await ensureMushaf();
  // Nouvelle séance : on repart d'une page vierge (aucun mot allumé, aucune marque).
  book?.survey();
  if (memorizeRange) {
    if (book) void book.lock(book.index(memorizeRange.surah, memorizeRange.fromAyah));
    revealNext = { surah: memorizeRange.surah, ayah: memorizeRange.fromAyah, word: 1 };
    verseText.classList.add("veiled");
    book?.veil(true);
  } else {
    revealNext = null;
    verseText.classList.remove("veiled");
    book?.veil(false);
  }
  mushroom?.reading(true);
  mic = await engine.listen(session, {
    prepared,
    onLevel: (db: number) => { if (listening) setMicLevel(db); },
  } as any);
  setReciteStatus("state.acquiring");
  setUi(true);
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
  if (on) {
    void acquireWakeLock();
    // L'écoute commence : on replie l'en-tête, la barre du livre et le menu du bas.
    // Repli temporaire : la poignée du haut permet de redéplier à tout moment.
    applyChromeFolded(true, false);
    setNavHidden(true);
  }
  if (!on) {
    releaseWakeLock();
    resetMicLevel();
    // Fin de séance : on remontre le texte et on rétablit le choix enregistré.
    mushroom?.veil(false);
    verseText.classList.remove("veiled");
    recited.clear();
    manual.clear();
    lastEnginePos = null;
    autoTurnedFrom = null;
    fatihaActive = false;
    // Fin de séance : on remontre l'en-tête et la barre du livre.
    applyChromeFolded(false, false);
    applyShortLandscape();
  }
  syncRevealUi();
}

/** Niveau lissé (0..1) qui pilote le halo et l'égaliseur du bouton d'écoute. */
let micSmooth = 0;
/** dBFS → niveau (0..1) du bouton d'écoute. En dessous de −60 dB, c'est le silence. */
function setMicLevel(db: number) {
  const v = Math.max(0, Math.min(1, (db + 60) / 55));
  // Lissage : la voix fait varier le niveau brutalement, on garde un mouvement fluide.
  micSmooth = micSmooth * 0.5 + v * 0.5;
  if (v === 0 && micSmooth < 0.02) micSmooth = 0;
  fab.style.setProperty("--lvl", micSmooth.toFixed(3));
}
function resetMicLevel() {
  micSmooth = 0;
  fab.style.setProperty("--lvl", "0");
}

/** Le bouton reste actif mais montre qu'il travaille : libellé « Préparation… » et icône qui tourne.
 *  Il est déjà `disabled` pendant le démarrage, mais un état visible évite de croire à un échec. */
function setFabBusy(on: boolean) {
  fab.classList.toggle("busy", on);
  if (on) fab.setAttribute("aria-busy", "true");
  else fab.removeAttribute("aria-busy");
}

// ---------- Écran allumé & suivi automatique ----------
let wakeLock: any = null;

/** Garde l'écran allumé pendant la récitation (Wake Lock), si l'option est active. */
async function acquireWakeLock() {
  if (!listening || !getWakeLock() || wakeLock) return;
  const wl = (navigator as any).wakeLock;
  if (!wl?.request) return;
  try {
    wakeLock = await wl.request("screen");
    wakeLock?.addEventListener?.("release", () => { wakeLock = null; });
  } catch {
    wakeLock = null; // refusé ou non pris en charge : sans conséquence.
  }
}
function releaseWakeLock() {
  const lock = wakeLock;
  wakeLock = null;
  try { void lock?.release?.(); } catch { /* déjà libéré */ }
}
// Le navigateur relâche le verrou quand l'onglet part en arrière-plan : on le reprend au retour.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && listening) void acquireWakeLock();
});

let autoScrollPauseUntil = 0;
let programmaticScrollUntil = 0;
let autoScrollRaf = 0;

/** Un geste de défilement de la personne suspend le suivi quelques secondes. */
function pauseAutoScroll() {
  autoScrollPauseUntil = performance.now() + 6000;
}
mainEl.addEventListener("wheel", pauseAutoScroll, { passive: true });
mainEl.addEventListener("touchmove", pauseAutoScroll, { passive: true });
// Couvre aussi la barre de défilement et le clavier, sans confondre nos propres défilements.
mainEl.addEventListener("scroll", () => {
  if (performance.now() < programmaticScrollUntil) return;
  pauseAutoScroll();
}, { passive: true });

/**
 * Ramène le mot en cours dans la zone confortable de l'écran pendant la récitation.
 * On ne bouge que s'il en sort, et on met le suivi en pause dès que la personne
 * fait défiler elle-même, pour ne pas lutter contre elle.
 */
function autoScrollToCurrentWord() {
  if (!listening || !getAutoScroll()) return;
  if (performance.now() < autoScrollPauseUntil) return;
  cancelAnimationFrame(autoScrollRaf);
  autoScrollRaf = requestAnimationFrame(() => {
    // L'onglet Texte peut être masqué (onglet Livre/Historique ouvert).
    if (!verseText.offsetParent) return;
    const span = verseText.querySelector<HTMLElement>(".word.current");
    if (!span) return;
    const r = span.getBoundingClientRect();
    const view = mainEl.getBoundingClientRect();
    const band = view.height * 0.3;
    if (r.top >= view.top + band && r.bottom <= view.bottom - band) return;
    programmaticScrollUntil = performance.now() + 2000;
    span.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  });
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
      fatihaActive = false;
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
      // Prépare le contexte audio pendant le geste, pour le son d'erreur plus tard.
      ensureAudio();
      // Le modèle peut mettre quelques secondes à se préparer : on l'annonce clairement.
      setFabBusy(true);
      fabLabel.textContent = t("fab.preparing");
      await startSession(prepared);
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
    setFabBusy(false);
    fab.removeAttribute("disabled");
  }
});

// ---------- Introduction (première visite) ----------
const ONBOARD_KEY = "tilawa:onboarded";
let onboardStep = 0;

function isOnboarded(): boolean {
  try { return localStorage.getItem(ONBOARD_KEY) === "1"; } catch { return false; }
}
function markOnboarded() {
  try { localStorage.setItem(ONBOARD_KEY, "1"); } catch { /* mode privé */ }
}

function renderOnboarding() {
  const last = onboardingSlides.length - 1;
  onboardingSlides.forEach((el, i) => el.classList.toggle("active", i === onboardStep));
  onboardingDots.forEach((el, i) => el.classList.toggle("on", i === onboardStep));
  onboardingNext.textContent = t(onboardStep >= last ? "onboarding.start" : "onboarding.next");
  onboardingLang.textContent = getLang() === "ar" ? "FR" : "AR";
}

function openOnboarding() {
  onboardStep = 0;
  renderOnboarding();
  if (!onboarding.open) onboarding.showModal();
  onboardingNext.focus();
}

function closeOnboarding() {
  markOnboarded();
  if (onboarding.open) onboarding.close();
}

onboardingNext.addEventListener("click", () => {
  if (onboardStep < onboardingSlides.length - 1) {
    onboardStep++;
    renderOnboarding();
  } else {
    closeOnboarding();
  }
});
onboardingSkip.addEventListener("click", closeOnboarding);
onboardingLang.addEventListener("click", () => {
  toggleLang();
  renderOnboarding();
});
// Fermer (bouton, « Commencer » ou Échap) vaut acceptation : on ne le remontre plus.
onboarding.addEventListener("close", markOnboarded);

// ---------- Réglages ----------
function setPressed(container: HTMLElement, attr: string, value: string) {
  for (const b of container.querySelectorAll<HTMLButtonElement>(`[${attr}]`))
    b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value));
}
/** Met l'interrupteur d'un réglage booléen dans l'état voulu. */
function setSwitch(container: HTMLElement, on: boolean) {
  container.querySelector<HTMLButtonElement>(".switch")?.setAttribute("aria-checked", String(on));
}

/** Applique le repli de l'en-tête et de la barre du livre.
 *  Le repli automatique de la récitation n'est jamais enregistré : les menus
 *  restent dépliés à l'ouverture suivante. `persist` vise le geste explicite
 *  et l'initialisation. */
function applyChromeFolded(folded: boolean, persist: boolean) {
  chromeFolded = folded;
  if (persist) setBookFolded(folded);
  syncChromeUi();
}

/** Plie ou déplie l'en-tête et la barre du livre (la poignée reste sur le livre). */
function syncChromeUi() {
  const folded = chromeFolded;
  document.body.classList.toggle("book-folded", folded);
  const label = t(folded ? "book.unfold" : "book.fold");
  chromeToggle.setAttribute("aria-expanded", String(!folded));
  chromeToggle.setAttribute("aria-label", label);
  chromeToggle.title = label;
}

function syncSettingsUi() {
  setPressed(themeSeg, "data-theme-choice", getTheme());
  setPressed(sizeSeg, "data-size-choice", getQuranSize());
  setPressed(tierSeg, "data-tier", getModelTier());
  setPressed(sensSeg, "data-sens", getSensitivity());
  setSwitch(selfSeg, getSelfCorrections());
  setSwitch(wakeSeg, getWakeLock());
  setSwitch(scrollSeg, getAutoScroll());
  setSwitch(errorSoundSeg, getErrorSound());
  setSwitch(tarawihSeg, getTarawih());
  setPressed(bookStyleSeg, "data-book-style", getBookStyle());
  settingsLangValue.textContent = getLang() === "ar" ? "Français" : "العربية";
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
// Un appui sur la ligne entière (ou sur l'interrupteur) bascule le réglage.
settingsDialog.addEventListener("click", (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>(".setting-row");
  const sw = row?.querySelector<HTMLButtonElement>(".switch");
  if (!row || !sw) return;
  const on = sw.getAttribute("aria-checked") !== "true";
  switch (sw.dataset.switch) {
    case "self": setSelfCorrections(on); break;
    case "wake":
      setWakeLock(on);
      if (on) void acquireWakeLock();
      else releaseWakeLock();
      break;
    case "scroll": setAutoScroll(on); break;
    case "error-sound": setErrorSound(on); break;
    case "tarawih":
      setTarawih(on);
      if (!on) fatihaActive = false;
      break;
    default: return;
  }
  syncSettingsUi();
});
bookStyleSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-book-style]");
  if (!b) return;
  const style = b.dataset.bookStyle as BookStyle;
  setBookStyle(style);
  mushroom?.setStyle(style);
  syncSettingsUi();
});
settingsIntro.addEventListener("click", () => {
  settingsDialog.close();
  openOnboarding();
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
  fabLabel.textContent = fab.classList.contains("busy") && !listening
    ? t("fab.preparing")
    : listening ? t("fab.stop") : t("fab.listen");
  if (reciteStateKey) setReciteStatus(reciteStateKey);
  renderVerseLabels();
  if (bookError) mushafNote.textContent = t("book.error");
  // Les flèches pointent dans le sens du feuilletage : suivant vers la droite,
  // précédent vers la gauche, dans toutes les langues.
  bookPrev.textContent = "‹";
  bookNext.textContent = "›";
  syncBookUi();
  syncMemorizeUi();
  syncSettingsUi();
  syncChromeUi();
  setNavHidden(document.body.classList.contains("nav-hidden"));
  syncInstallUi();
  renderHistory();
  renderFavorites();
  renderOnboarding();
}

// ---------- Installation (PWA) ----------
// Chrome/Android émet `beforeinstallprompt` quand l'app est installable : on le
// garde pour lancer l'invitation native depuis les réglages. Sur iPhone, Safari
// n'expose rien : on affiche la marche à suivre « Partager ».
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
let installPrompt: InstallPromptEvent | null = null;
let installDone = false;

function isStandalone() {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
function isIOS() {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}
function isAndroid() {
  return /android/i.test(navigator.userAgent);
}

/** Montre ou cache le réglage d'installation et adapte son libellé à la plateforme. */
function syncInstallUi() {
  const show = !installDone && !isStandalone() && (installPrompt !== null || isIOS() || isAndroid());
  installSetting.hidden = !show;
  if (!show) return;
  if (installPrompt) {
    installBtn.hidden = false;
    installLabel.textContent = t("install.now");
    installNote.textContent = t("install.androidNote");
  } else if (isIOS()) {
    installBtn.hidden = true;
    installNote.textContent = t("install.iosNote");
  } else {
    installBtn.hidden = false;
    installLabel.textContent = t("install.how");
    installNote.textContent = t("install.manualNote");
  }
}

installBtn.addEventListener("click", async () => {
  if (installPrompt) {
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    if (choice?.outcome === "accepted") installDone = true;
    syncInstallUi();
  } else if (isIOS()) {
    toast(t("install.iosNote"));
  } else {
    toast(t("install.manualNote"));
  }
});
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e as InstallPromptEvent;
  syncInstallUi();
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installDone = true;
  syncInstallUi();
});

langToggle.addEventListener("click", toggleLang);

initPrefs();
// À l'ouverture, l'en-tête et la barre du livre sont toujours dépliés.
applyChromeFolded(false, true);
applyLang();
onLangChange(refreshLang);
refreshLang();

// Première visite : on explique le micro, la confidentialité et la mémorisation.
if (!isOnboarded()) openOnboarding();

// Le livre est l'écran d'accueil : on le prépare dès le chargement.
void ensureMushaf();

// Hors-ligne : l'app (HTML/JS/CSS) est mise en cache par le service worker après la première visite.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
