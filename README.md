# Tilawa App — reconnaissance de versets, façon Android (Material 3)

Web app mobile-first en TypeScript (Vite) basée sur [`@tilawa/core`](https://github.com/yazinsai/tilawa) **v2**.

```bash
npm install
npm run fetch-assets   # télécharge les corpus dans public/models
npm run dev            # puis ouvre l'URL « Network » sur ton téléphone
```

- Interface arabe par défaut (français disponible), livre interactif (mushaf Madani), suivi mot à mot, détection d'erreurs, mode mémorisation.
- Le micro (`getUserMedia`) exige **HTTPS ou localhost**. Pour tester sur téléphone, déploie (Netlify, Vercel, GitHub Pages…) ou utilise un tunnel HTTPS.
- Le modèle v2 n'est pas versionné : le SDK le télécharge une fois (25 Mo en Lite, 68 Mo en Full), puis le garde en cache. Le choix se fait dans **Réglages → Taille du modèle**.
- Hors-ligne : après une première visite, un service worker précache la coquille de l'app (HTML/JS/CSS). Le moteur garde son propre cache ; l'app reste utilisable sans réseau.
- Licence : code **MIT**. Poids du modèle v2 : **CC BY 4.0** (usage commercial autorisé avec le crédit « Tilawa (tilawa.dev) »). Voir `NOTICE.md`.
