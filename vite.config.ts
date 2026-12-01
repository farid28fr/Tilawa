import { createReadStream, existsSync } from "node:fs";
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

export default defineConfig({
  plugins: [ortAssets()],
  build: { target: "es2022" },
});
