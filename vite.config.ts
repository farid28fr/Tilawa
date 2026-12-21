import { createReadStream, existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * Les fichiers wasm d'onnxruntime sont dans public/ort (copiés par scripts/copy-ort.mjs).
 * Vite réécrit l'import() dynamique d'onnxruntime en `/ort/x.mjs?import` puis refuse de
 * servir un fichier de /public comme module (« should not be imported from source code »).
 * On les sert donc directement, avant les middlewares internes de Vite.
 * En production, public/ort est copié tel quel et aucun ?import n'est ajouté.
 */
function ortAssets(): Plugin {
  return {
    name: "tilawa-ort-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (!url.startsWith("/ort/")) return next();
        const file = url.slice("/ort/".length);
        if (!/^[\w.-]+\.(mjs|wasm)$/.test(file)) return next();
        const path = join(server.config.root, "public", "ort", file);
        if (!existsSync(path)) return next();
        res.setHeader("Content-Type", file.endsWith(".mjs") ? "text/javascript" : "application/wasm");
        createReadStream(path).pipe(res);
      });
    },
  };
}

/**
 * Service worker hors-ligne : à la construction, on précache la coquille (HTML,
 * JS/CSS hachés, manifeste, icônes). Le modèle et le wasm ne sont pas précachés :
 * le SDK gère son propre cache, et ils sont bien trop lourds pour `addAll`.
 */
function offlineShell(): Plugin {
  return {
    name: "tilawa-offline-shell",
    apply: "build",
    generateBundle(_options, bundle) {
      const base = "/";
      const files = Object.keys(bundle)
        .filter((file) => !file.endsWith(".map") && !file.endsWith(".wasm"))
        .map((file) => base + file);
      const extra = [
        base + "index.html",
        base + "manifest.webmanifest",
        base + "icons/icon-192.png",
        base + "icons/icon-512.png",
        base + "icons/maskable-512.png",
        // Données locales du livre et du texte : sans elles, l'app s'ouvre hors-ligne
        // mais le mushaf reste vide.
        base + "field.json",
        base + "mushaf.json",
        base + "quran-text.txt",
        base + "models/quran.json",
        base + "models/zipformer_quran.json",
      ];
      const precache = [...new Set([...files, ...extra])];
      // Le contenu du manifeste entre dans la version : sinon un changement
      // d'orientation (ou d'icône) ne serait jamais repris par le cache du SW.
      const manifest = readFileSync(join(process.cwd(), "public", "manifest.webmanifest"), "utf8");
      const version = "tilawa-" + createHash("sha256").update(precache.join("|") + manifest).digest("hex").slice(0, 8);
      const source = `/* Généré par vite.config.ts — ne pas éditer à la main. */
const VERSION = ${JSON.stringify(version)};
const PRECACHE = ${JSON.stringify(precache, null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Le SDK met déjà le modèle et le wasm en cache : on ne les double pas ici.
  if (url.pathname.startsWith("/ort/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put("/index.html", copy));
          return res;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then((cache) => cache.put(req, copy));
      }
      return res;
    })),
  );
});
`;
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  plugins: [ortAssets(), offlineShell()],
  build: { target: "es2022" },
});
