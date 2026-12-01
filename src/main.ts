import "@fontsource/amiri-quran/400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import { createTilawa, prepareMicrophone } from "@tilawa/core/web";
import { surahName } from "./surahs";
import { createMushaf, type Mushaf } from "./mushaf";
import { displayIndex, indexQuran, type QuranText, type QuranVerse } from "./lib/quran-words";
import { applyLang, getLang, locale, num, onLangChange, t, toggleLang } from "./i18n";
import { getQuranSize, getTheme, initPrefs, setQuranSize, setTheme, type QuranSize, type Theme } from "./prefs";

// ---------- DOM ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fab = $("fab"), fabLabel = $("fab-label"), fabIcon = document.getElementById("fab-icon")!;
const statusChip = $("status-chip"), loader = $("loader"), card = $("verse-card");
const surahTitle = $("surah-name"), ayahChip = $("ayah-chip");
const verseText = $("verse-text"), shareBtn = $("share-verse");
const reciteStatus = $("recite-status"), recitePlace = $("recite-place");
const historyEl = $("history"), historyEmpty = $("history-empty"), clearBtn = $("clear-history");
const langToggle = $("lang-toggle"), settingsBtn = $("settings-btn");
const snackbar = $("snackbar");
const micMeter = $("mic-meter"), micLevel = $("mic-level");

// Barre du livre
const bookSurah = $("book-surah") as unknown as HTMLSelectElement;
const bookAyah = $("book-ayah") as unknown as HTMLSelectElement;
const bookPrev = $("book-prev"), bookNext = $("book-next");
const bookPage = $("book-page"), bookBookmark = $("book-bookmark");

// Réglages
const settingsDialog = $("settings") as unknown as HTMLDialogElement;
const settingsClose = $("settings-close"), settingsLang = $("settings-lang");
const themeSeg = $("theme-seg"), sizeSeg = $("size-seg");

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
const goTo = (view: string) =>
  (document.querySelector(`[data-view="${view}"]`) as HTMLButtonElement).click();
document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === btn.dataset.view));
    if (btn.dataset.view === "view-mushaf") {
      void ensureMushaf().then((book) => {
        if (!book) return;
        syncBookToLastWord(book);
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

/** Affiche le verset mot à mot ; `highlight` est l'index 1-based du mot en cours. */
function renderVerse(surah: number, ayah: number, highlight?: number) {
  const words = verseWords(surah, ayah);
  if (!words.length) {
    // La référence (5 Mo) peut encore être en cours de chargement : on réessaie.
    if (!ref) void refReady.then(() => { if (ref) renderVerse(surah, ayah, highlight); });
    return;
  }
  verseText.replaceChildren();
  words.forEach((text, i) => {
    const span = document.createElement("span");
    span.className = "word";
    if (highlight !== undefined) {
      if (i + 1 === highlight) span.classList.add("current");
      else if (i + 1 < highlight) span.classList.add("read");
    }
    span.textContent = text;
    verseText.appendChild(span);
    verseText.appendChild(document.createTextNode(" "));
  });
  verseText.dataset.verse = `${surah}:${ayah}`;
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
  .then((j) => { field = j; if (mushroom) syncBookUi(); })
  .catch(() => {});

const BOOK_PAGE_KEY = "tilawa:bookPage";
const BOOKMARK_KEY = "tilawa:bookmark";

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
      await restoreBookPosition(book);
      syncBookToLastWord(book);
      syncBookUi();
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

function bookmarkedPage(): number {
  try { return Number(localStorage.getItem(BOOKMARK_KEY) ?? 0); } catch { return 0; }
}

function updateBookmark(page: number) {
  const on = page > 0 && bookmarkedPage() === page;
  bookBookmark.setAttribute("aria-pressed", String(on));
  bookBookmark.textContent = on ? "★" : "☆";
}

/** Relit l'état du livre et met la barre à jour (page, selects, signet). */
function syncBookUi() {
  const book = mushroom;
  if (!book) return;
  const page = book.currentPage();
  bookPage.textContent = t("book.page", { p: num(page), total: num(book.pageCount) });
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
  await book.lock(book.index(surah, ayah));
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
  if (bookmarkedPage() === page) {
    try { localStorage.removeItem(BOOKMARK_KEY); } catch { /* privé */ }
    toast(t("book.bookmarkRemoved"));
  } else {
    try { localStorage.setItem(BOOKMARK_KEY, String(page)); } catch { /* quota */ }
    toast(t("book.bookmarkSaved"));
  }
  updateBookmark(page);
});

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

// ---------- Événements Tilawa v2 ----------
const STATE_KEYS: Record<string, string> = {
  acquiring: "state.acquiring",
  locked: "state.locked",
  ambiguous: "state.ambiguous",
  lost: "state.lost",
};
let current = "";
function onEvent(e: any) {
  if (e.type !== "position") return;
  const w = e.observed?.[0]?.word;
  if (e.state === "locked" && w) {
    const key = `${w.surah}:${w.ayah}`;
    lastWord = w;
    if (key !== current) { current = key; showVerse(w.surah, w.ayah); }
    renderVerse(w.surah, w.ayah, w.word);
    setReciteStatus(null);
  } else {
    setReciteStatus(STATE_KEYS[e.state] ?? null);
    // Avant le premier verrouillage, on montre déjà le verset attendu, sans surlignage.
    if (!current && e.expected) showVerse(e.expected.surah, e.expected.ayah, false);
  }
  followBook(e);
}

// ---------- Moteur ----------
let tilawa: Awaited<ReturnType<typeof createTilawa>> | null = null;
async function getTilawa() {
  if (tilawa) return tilawa;
  loader.hidden = false;
  setStatus("status.loading");
  try {
    tilawa = await createTilawa({
      tier: "auto", // modèle « lite » (25 Mo) sur téléphone, « full » (68 Mo) sinon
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
  if (!on) setMicLevel(-100);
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
      const n = session?.mistakes?.().length ?? 0;
      session = null; mic = null; current = "";
      setReciteStatus(null);
      mushroom?.reading(false);
      mushroom?.survey();
      verseText.querySelectorAll(".word").forEach((el) => (el.className = "word"));
      if (n > 0) toast(t("toast.mistakes", { n: num(n) }));
    } else {
      // À appeler de façon synchrone dans le clic (obligatoire sur iOS)
      const prepared = prepareMicrophone();
      const engine = await getTilawa();
      session = engine.startFreeRecitation();
      session.subscribe(onEvent);
      mic = await engine.listen(session, {
        prepared,
        onLevel: (db: number) => { if (listening) setMicLevel(db); },
      } as any);
      setReciteStatus("state.acquiring");
      mushroom?.reading(true);
      setUi(true);
    }
  } catch (err: any) {
    console.error(err);
    setUi(false);
    setReciteStatus(null);
    mushroom?.reading(false);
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
function syncThemeUi() {
  const choice = getTheme();
  for (const b of themeSeg.querySelectorAll<HTMLButtonElement>("[data-theme-choice]"))
    b.setAttribute("aria-pressed", String(b.dataset.themeChoice === choice));
}
function syncSizeUi() {
  const size = getQuranSize();
  for (const b of sizeSeg.querySelectorAll<HTMLButtonElement>("[data-size-choice]"))
    b.setAttribute("aria-pressed", String(b.dataset.sizeChoice === size));
}
function syncSettingsUi() {
  syncThemeUi();
  syncSizeUi();
  settingsLang.textContent = getLang() === "ar" ? "Français" : "العربية";
}

themeSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-theme-choice]");
  if (!b) return;
  setTheme(b.dataset.themeChoice as Theme);
  syncThemeUi();
});
sizeSeg.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-size-choice]");
  if (!b) return;
  setQuranSize(b.dataset.sizeChoice as QuranSize);
  syncSizeUi();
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
  syncSettingsUi();
  renderHistory();
}

langToggle.addEventListener("click", toggleLang);

initPrefs();
applyLang();
onLangChange(refreshLang);
refreshLang();

// Le livre est l'écran d'accueil : on le prépare dès le chargement.
void ensureMushaf();
