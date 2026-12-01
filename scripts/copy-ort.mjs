// Copie les fichiers wasm d'onnxruntime-web dans public/ort.
// @tilawa/core charge ces fichiers au runtime ; par défaut il pointe vers
// https://tilawa.dev/v2/runtime/ort/<version>/ qui n'héberge pas toujours la
// version installée (d'où un 404). On les sert donc depuis l'app.
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("onnxruntime-web"));
// npm lance le script depuis la racine du projet.
const out = join(process.cwd(), "public", "ort");

// `onnxruntime-web/all` (importé par @tilawa/core/web) utilise le build JSEP.
const FILES = ["ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"];

await mkdir(out, { recursive: true });
for (const file of FILES) {
  await copyFile(join(dist, file), join(out, file));
  console.log(`copié ${file} -> public/ort/`);
}
