# Tilawa App — reconnaissance de versets, façon Android (Material 3)

Web app mobile-first en TypeScript (Vite) basée sur [`@tilawa/core`](https://github.com/yazinsai/tilawa).

```bash
npm install
npm run fetch-assets   # télécharge le modèle (66 Mo) + corpus dans public/models
npm run dev            # puis ouvre l'URL « Network » sur ton téléphone
```

- Le micro (`getUserMedia`) exige **HTTPS ou localhost**. Pour tester sur téléphone, déploie (Netlify, Vercel, GitHub Pages…) ou utilise un tunnel HTTPS.
- Licence : code MIT, mais modèle Zipformer + corpus en **NPL-1.2 (non commercial, partage à l'identique)**.
- Si le build échoue sur les types de `createRecognitionSession`, ajuste les options dans `src/main.ts` d'après le README de @tilawa/core.
