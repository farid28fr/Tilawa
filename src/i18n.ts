/**
 * Interface language. Arabic is the default; French stays available through the
 * toggle in the top bar. The mushaf/book itself is always Arabic (see `AR`).
 */

/** Le livre interactif nomme les sourates en arabe, comme dans le mushaf imprimé. */
export const AR = true;

export type Lang = "ar" | "fr";

const STORAGE_KEY = "tilawa:lang";

type Entry = { ar: string; fr: string };

const DICT: Record<string, Entry> = {
  "app.name": { ar: "تلاوة", fr: "Tilawa" },
  "app.title": { ar: "تلاوة — اقرأ القرآن. شاهد الآية.", fr: "Tilawa — Récite le Coran. Vois le verset." },

  "lang.toggle": { ar: "تغيير اللغة", fr: "Changer la langue" },

  "status.ready": { ar: "جاهز", fr: "Prêt" },
  "status.listening": { ar: "يستمع", fr: "À l’écoute" },
  "status.loading": { ar: "جارٍ التحميل…", fr: "Chargement…" },
  "status.loadingPct": { ar: "جارٍ التحميل {pct}٪", fr: "Chargement {pct} %" },
  "status.preparing": { ar: "جارٍ التحضير…", fr: "Préparation…" },

  "hint.listen": {
    ar: "اضغط على «استمع» ثم اقرأ آية. كل شيء يبقى على هاتفك.",
    fr: "Appuie sur Écouter, puis récite un verset. Tout reste sur ton téléphone.",
  },
  "verse.none": { ar: "لم تُكتشف آية بعد", fr: "Aucun verset détecté" },
  "verse.chip": { ar: "الآية {n}", fr: "Verset {n}" },
  "verse.place": { ar: "{surah} · الآية {n}", fr: "{surah} · verset {n}" },
  "verse.share": { ar: "مشاركة الآية", fr: "Partager le verset" },
  "verse.shareTitle": { ar: "آية من القرآن", fr: "Verset du Coran" },
  "toast.copied": { ar: "تم نسخ الآية", fr: "Verset copié" },
  "toast.copyFailed": { ar: "تعذّر النسخ", fr: "Copie impossible" },

  "transcript.title": { ar: "متابعة التلاوة", fr: "Suivi de la récitation" },

  "book.loading": { ar: "جارٍ تحميل الكتاب…", fr: "Chargement du livre…" },
  "book.error": {
    ar: "الكتاب التفاعلي يحتاج إلى WebGL2، وهو غير متوفر في هذا المتصفح.",
    fr: "Le livre interactif demande WebGL2, que ce navigateur ne fournit pas.",
  },
  "book.surah": { ar: "السورة", fr: "Sourate" },
  "book.ayah": { ar: "الآية", fr: "Verset" },
  "book.page": { ar: "صفحة {p} / {total}", fr: "Page {p} / {total}" },
  "book.pageShort": { ar: "{p} / {total}", fr: "{p} / {total}" },
  "book.prev": { ar: "الصفحة السابقة", fr: "Page précédente" },
  "book.next": { ar: "الصفحة التالية", fr: "Page suivante" },
  "book.bookmark": { ar: "إضافة الصفحة إلى المفضلة", fr: "Ajouter la page aux favoris" },
  "book.bookmarkRemove": { ar: "إزالة الصفحة من المفضلة", fr: "Retirer la page des favoris" },
  "book.bookmarkSaved": { ar: "أُضيفت الصفحة إلى المفضلة", fr: "Page ajoutée aux favoris" },
  "book.bookmarkRemoved": { ar: "أُزيلت الصفحة من المفضلة", fr: "Page retirée des favoris" },
  "book.fold": { ar: "طيّ الشريط العلوي", fr: "Plier la barre du haut" },
  "book.unfold": { ar: "فتح الشريط العلوي", fr: "Déplier la barre du haut" },

  "favorites.empty": {
    ar: "لا توجد صفحات محفوظة بعد. اضغط على النجمة في الكتاب لحفظ صفحة.",
    fr: "Aucune page enregistrée. Touchez l’étoile dans le livre pour enregistrer une page.",
  },
  "favorites.item": { ar: "صفحة {p}", fr: "Page {p}" },
  "favorites.remove": { ar: "إزالة من المفضلة", fr: "Retirer des favoris" },
  "favorites.clear": { ar: "مسح المفضلة", fr: "Effacer les favoris" },

  "history.empty": { ar: "ستظهر الآيات المتعرَّف عليها هنا.", fr: "Les versets reconnus apparaîtront ici." },
  "history.clear": { ar: "مسح السجل", fr: "Effacer l’historique" },

  "fab.listen": { ar: "ابدأ التلاوة", fr: "Commencez à réciter" },
  "fab.stop": { ar: "إيقاف", fr: "Arrêter" },
  "fab.preparing": { ar: "جارٍ التحضير…", fr: "Préparation…" },

  "nav.text": { ar: "النص", fr: "Texte" },
  "nav.book": { ar: "الكتاب", fr: "Livre" },
  "nav.favorites": { ar: "المفضلة", fr: "Favoris" },
  "nav.history": { ar: "السجل", fr: "Historique" },
  "nav.hide": { ar: "إخفاء القائمة السفلية", fr: "Masquer le menu du bas" },
  "nav.show": { ar: "إظهار القائمة السفلية", fr: "Afficher le menu du bas" },

  "state.acquiring": { ar: "جارٍ تحديد موضعك…", fr: "Recherche de ta position…" },
  "state.locked": { ar: "تم تحديد الموضع", fr: "Position trouvée" },
  "state.ambiguous": { ar: "عدة مواضع محتملة…", fr: "Plusieurs passages possibles…" },
  "state.lost": { ar: "فُقد الموضع، تابع التلاوة", fr: "Position perdue, continue à réciter" },

  "toast.mistakes": { ar: "تم رصد {n} خطأ محتمل", fr: "{n} erreur(s) possible(s) détectée(s)" },

  "mistake.wrong_word": { ar: "كلمة خاطئة", fr: "Mot erroné" },
  "mistake.omitted_word": { ar: "كلمة محذوفة", fr: "Mot omis" },
  "mistake.added_word": { ar: "كلمة زائدة", fr: "Mot ajouté" },
  "mistake.skipped_passage": { ar: "مقطع متروك", fr: "Passage sauté" },
  "mistake.other": { ar: "خطأ", fr: "Erreur" },

  "recap.title": { ar: "ملخّص التلاوة", fr: "Récapitulatif de la séance" },
  "recap.none": { ar: "لم تُرصد أخطاء. أحسنت!", fr: "Aucune erreur relevée. Bravo !" },
  "recap.count": { ar: "{n} خطأ", fr: "{n} erreur(s)" },
  "recap.expected": { ar: "المتوقع", fr: "Attendu" },
  "recap.observed": { ar: "المسموع", fr: "Entendu" },
  "recap.see": { ar: "عرض الآية", fr: "Voir le verset" },

  "memorize.toggle": { ar: "وضع الحفظ", fr: "Mode mémorisation" },
  "memorize.short": { ar: "حفظ", fr: "Mémoriser" },
  "memorize.on": { ar: "وضع الحفظ: صفحة {p}", fr: "Mémorisation : page {p}" },
  "memorize.range": { ar: "{surah} · من الآية {from} إلى {to}", fr: "{surah} · versets {from}–{to}" },
  "memorize.off": { ar: "تم إيقاف وضع الحفظ", fr: "Mode mémorisation désactivé" },
  "memorize.hidden": { ar: "سيُخفى النص أثناء التلاوة، ويظهر كلمةً كلمة.", fr: "Le texte sera masqué pendant la récitation, et se dévoilera mot à mot." },
  "memorize.reveal": { ar: "أظهر الكلمة التالية", fr: "Révéler le mot suivant" },
  "memorize.revealVerse": { ar: "أظهر الآية كاملة", fr: "Révéler tout le verset" },
  "memorize.revealEnd": { ar: "انتهى المقطع", fr: "Fin du passage" },

  "err.denied": { ar: "تم رفض الميكروفون: اسمح به من إعدادات المتصفح.", fr: "Micro refusé : autorise-le dans les réglages du navigateur." },
  "err.insecure": { ar: "الميكروفون يتطلب HTTPS أو localhost.", fr: "Le micro demande HTTPS ou localhost." },
  "err.unavailable": { ar: "لا يوجد ميكروفون متاح.", fr: "Aucun micro disponible." },
  "err.load": {
    ar: "تعذّر التحميل. تحقق من اتصالك عند التشغيل الأول.",
    fr: "Chargement impossible. Vérifie ta connexion pour le premier lancement.",
  },

  "surah.title": { ar: "سورة {name}", fr: "{name}" },
  "surah.fallback": { ar: "سورة {n}", fr: "Sourate {n}" },

  "settings.title": { ar: "الإعدادات", fr: "Réglages" },
  "settings.close": { ar: "إغلاق", fr: "Fermer" },
  "settings.groupAppearance": { ar: "المظهر والمصحف", fr: "Apparence et mushaf" },
  "settings.groupRecitation": { ar: "التلاوة والكشف الصوتي", fr: "Récitation et détection vocale" },
  "settings.groupReading": { ar: "تجربة القراءة والصلاة", fr: "Lecture et prière" },
  "settings.groupApp": { ar: "التطبيق واللغة", fr: "Application et langue" },
  "settings.replay": { ar: "إعادة العرض", fr: "Revoir" },
  "settings.theme": { ar: "المظهر", fr: "Thème" },
  "settings.system": { ar: "النظام", fr: "Système" },
  "settings.light": { ar: "فاتح", fr: "Clair" },
  "settings.dark": { ar: "داكن", fr: "Sombre" },
  "settings.textSize": { ar: "حجم نص القرآن", fr: "Taille du texte coranique" },
  "settings.small": { ar: "صغير", fr: "Petit" },
  "settings.medium": { ar: "متوسط", fr: "Moyen" },
  "settings.large": { ar: "كبير", fr: "Grand" },
  "settings.language": { ar: "اللغة", fr: "Langue" },
  "settings.model": { ar: "حجم النموذج", fr: "Taille du modèle" },
  "settings.modelAuto": { ar: "تلقائي", fr: "Auto" },
  "settings.modelLite": { ar: "خفيف (٢٥ م.ب)", fr: "Léger (25 Mo)" },
  "settings.modelFull": { ar: "كامل (٦٨ م.ب)", fr: "Complet (68 Mo)" },
  "settings.modelNext": { ar: "سيُطبَّق عند التشغيل التالي", fr: "S’appliquera à la prochaine écoute" },
  "settings.sensitivity": { ar: "حساسية الكشف", fr: "Sensibilité de détection" },
  "settings.prudent": { ar: "حذر", fr: "Prudent" },
  "settings.normal": { ar: "عادي", fr: "Normal" },
  "settings.reactive": { ar: "سريع", fr: "Réactif" },
  "settings.selfCorrections": { ar: "احتساب التصحيح الذاتي خطأً", fr: "Compter l’auto-correction comme erreur" },
  "settings.yes": { ar: "نعم", fr: "Oui" },
  "settings.no": { ar: "لا", fr: "Non" },
  "settings.wakeLock": { ar: "إبقاء الشاشة مضاءة أثناء التلاوة", fr: "Garder l’écran allumé pendant la récitation" },
  "settings.autoScroll": { ar: "تمرير تلقائي مع الكلمة", fr: "Défilement automatique" },
  "settings.errorSound": { ar: "صوت تنبيه عند خطأ في القراءة", fr: "Son d’alerte en cas d’erreur" },
  "settings.tarawih": { ar: "وضع صلاة التراويح", fr: "Mode Salât Tarawih" },
  "settings.tarawihNote": {
    ar: "تُتجاهل سورة الفاتحة في كل ركعة، ويبقى التطبيق على الصفحة التي تقرأها.",
    fr: "Al-Fâtiha récitée à chaque rak'ah est ignorée : l’app reste sur la page que tu lis.",
  },
  "settings.bookStyle": { ar: "شكل الكتاب", fr: "Style du livre" },
  "settings.bookCream": { ar: "كريمي كلاسيكي", fr: "Crème classique" },
  "settings.bookNight": { ar: "ليلي", fr: "Nuit" },
  "settings.bookIvory": { ar: "عاجي بسيط", fr: "Ivoire minimal" },
  "settings.bookStyleNote": {
    ar: "يُطبَّق مباشرةً على شكل المصحف.",
    fr: "S’applique directement à l’apparence du mushaf.",
  },
  "settings.install": { ar: "تثبيت التطبيق", fr: "Installer l’application" },
  "install.now": { ar: "تثبيت الآن", fr: "Installer maintenant" },
  "install.how": { ar: "كيفية التثبيت", fr: "Comment installer ?" },
  "install.androidNote": {
    ar: "أضف التطبيق إلى شاشتك الرئيسية للوصول إليه دون اتصال.",
    fr: "Ajoutez l’application à votre écran d’accueil pour y accéder hors ligne.",
  },
  "install.iosNote": {
    ar: "اضغط على زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية».",
    fr: "Touchez Partager ⬆️ puis « Sur l’écran d’accueil ».",
  },
  "install.manualNote": {
    ar: "افتح قائمة ⋮ في كروم ثم «تثبيت التطبيق».",
    fr: "Ouvrez le menu ⋮ de Chrome puis « Installer l’application ».",
  },
  "settings.intro": { ar: "الجولة التعريفية", fr: "Introduction" },

  "onboarding.welcome": { ar: "مرحبًا بك في تلاوة", fr: "Bienvenue dans Tilawa" },
  "onboarding.micTitle": { ar: "ميكروفونك يكفي", fr: "Ton micro suffit" },
  "onboarding.micText": {
    ar: "اضغط على «ابدأ التلاوة» واسمح بالميكروفون. يستمع التطبيق إلى تلاوتك ويحدّد الآية والكلمة التي تقرأها.",
    fr: "Appuie sur « Commencez à réciter » et autorise le micro. L’app écoute ta récitation et repère le verset et le mot que tu lis.",
  },
  "onboarding.privacyTitle": { ar: "خصوصية كاملة", fr: "Tout reste privé" },
  "onboarding.privacyText": {
    ar: "تتم المعالجة على هاتفك. لا يُرسَل صوتك إلى أي خادم، ولا حاجة إلى حساب.",
    fr: "Le traitement se fait sur ton téléphone. Ta voix n’est envoyée à aucun serveur, et aucun compte n’est nécessaire.",
  },
  "onboarding.memoTitle": { ar: "احفظ كلمةً كلمة", fr: "Mémorise mot à mot" },
  "onboarding.memoText": {
    ar: "في وضع الحفظ يُخفى النص، ويظهر كل كلمة عندما تقرأها. وإن تعطّلت، أظهر الكلمة التالية بلمسة.",
    fr: "En mode mémorisation, le texte est masqué et chaque mot apparaît quand tu le récites. Si tu bloques, révèle le mot suivant d’un geste.",
  },
  "onboarding.tarawihTitle": { ar: "وضع صلاة التراويح", fr: "Mode Salât Tarawih" },
  "onboarding.tarawihText": {
    ar: "في رمضان، فعّل وضع صلاة التراويح من الإعدادات: يتجاهل سورة الفاتحة في كل ركعة ويُبقي المصحف على الصفحة التي تقرأها.",
    fr: "En Ramadan, active le mode Salât Tarawih dans les réglages : il ignore Al-Fâtiha à chaque rak'ah et garde le mushaf sur la page que tu lis.",
  },
  "onboarding.next": { ar: "التالي", fr: "Suivant" },
  "onboarding.start": { ar: "ابدأ", fr: "Commencer" },
  "onboarding.skip": { ar: "تخطّي", fr: "Passer" },
};

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** True when a saved choice exists (otherwise Arabic is the default). */
export function getLang(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === "fr" ? "fr" : "ar";
  } catch {
    return "ar";
  }
}

export function isRtl(): boolean {
  return getLang() === "ar";
}

/** Remplace les `{var}` d'une entrée par leurs valeurs. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const entry = DICT[key];
  let s = entry ? entry[getLang()] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Chiffres arabes orientaux en arabe, chiffres latins en français. */
export function num(n: number | string): string {
  return getLang() === "ar" ? String(n).replace(/\d/g, (d) => AR_DIGITS[+d]) : String(n);
}

/** Locale adaptée à l'interface (heures, etc.). */
export function locale(): string {
  return getLang() === "ar" ? "ar" : "fr-FR";
}

const listeners = new Set<() => void>();

export function onLangChange(fn: () => void) {
  listeners.add(fn);
}

/** Applique la langue au document : `<html lang dir>`, titre, `[data-i18n]`, `[data-i18n-aria]`. */
export function applyLang() {
  const lang = getLang();
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === "ar" ? "rtl" : "ltr";
  document.title = t("app.title");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n!);
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.i18nAria!));
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-title]")) {
    el.setAttribute("title", t(el.dataset.i18nTitle!));
  }
}

export function setLang(lang: Lang) {
  try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* mode privé */ }
  applyLang();
  listeners.forEach((fn) => fn());
}

export function toggleLang() {
  setLang(getLang() === "ar" ? "fr" : "ar");
}
