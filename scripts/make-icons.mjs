/**
 * Génère les icônes PWA (192, 512 et maskable 512) sans dépendance :
 * fond vert, croissant crème et étoile dorée, dessinés en suréchantillonnage 3×.
 *
 *   node scripts/make-icons.mjs
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(OUT, { recursive: true });

const BG = [14, 58, 44];
const CREAM = [244, 251, 246];
const GOLD = [233, 196, 106];

const SS = 3; // suréchantillonnage par axe

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function insideRoundRect(x, y, s, r) {
  const cx = Math.min(Math.max(x, r), s - r);
  const cy = Math.min(Math.max(y, r), s - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function insideStar(x, y, cx, cy, R, r) {
  let inside = false;
  for (let i = 0, j = 9; i < 10; j = i++) {
    const ri = i % 2 ? r : R, rj = j % 2 ? r : R;
    const ai = -Math.PI / 2 + (i * Math.PI) / 5, aj = -Math.PI / 2 + (j * Math.PI) / 5;
    const xi = cx + Math.cos(ai) * ri, yi = cy + Math.sin(ai) * ri;
    const xj = cx + Math.cos(aj) * rj, yj = cy + Math.sin(aj) * rj;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Couleur + alpha d'un point de l'icône (coordonnées en pixels). */
function sample(x, y, s, maskable) {
  if (!maskable && !insideRoundRect(x, y, s, s * 0.22)) return [0, 0, 0, 0];
  let c = BG;
  const k = maskable ? 0.78 : 1;
  // Croissant : disque crème, puis disque de fond décalé.
  if ((x - s * 0.48) ** 2 + (y - s * 0.53) ** 2 <= (s * 0.30 * k) ** 2) c = CREAM;
  if ((x - s * 0.60) ** 2 + (y - s * 0.44) ** 2 <= (s * 0.27 * k) ** 2) c = BG;
  if (insideStar(x, y, s * 0.73, s * 0.31, s * 0.075 * k, s * 0.031 * k)) c = GOLD;
  return [c[0], c[1], c[2], 255];
}

function render(s, maskable) {
  const raw = Buffer.alloc(s * (s * 4 + 1));
  for (let y = 0; y < s; y++) {
    const row = y * (s * 4 + 1);
    raw[row] = 0; // filtre « none »
    for (let x = 0; x < s; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
          const [cr, cg, cb, ca] = sample(px, py, s, maskable);
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca;
        }
      }
      const n = SS * SS;
      const i = row + 1 + x * 4;
      raw[i] = a ? Math.round(r / a) : 0;
      raw[i + 1] = a ? Math.round(g / a) : 0;
      raw[i + 2] = a ? Math.round(b / a) : 0;
      raw[i + 3] = Math.round(a / n);
    }
  }
  return raw;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(s, maskable) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(s, 0);
  ihdr.writeUInt32BE(s, 4);
  ihdr[8] = 8;  // 8 bits par canal
  ihdr[9] = 6;  // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(render(s, maskable), { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const [name, size, maskable] of [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["maskable-512.png", 512, true],
]) {
  const file = join(OUT, name);
  writeFileSync(file, png(size, maskable));
  console.log(`écrit ${file}`);
}
