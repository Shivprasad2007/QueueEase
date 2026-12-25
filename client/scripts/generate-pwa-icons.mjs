// Generates QueueEase PWA PNG icons using only Node built-ins (zlib).
// Run from repository root: node client/scripts/generate-pwa-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '..', 'public');
const iconsDir = path.join(publicDir, 'icons');

const NAVY = [11, 31, 58];
const WHITE = [255, 255, 255];
const ROYAL = [147, 197, 253];

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Design coordinates are normalized to [-1, 1]. The glyph is a white ring
 * with a small blue-tinted tail ("Q") sized to stay inside the maskable safe
 * zone when scale is reduced for maskable icons.
 */
function sampleGlyph(x, y, scale) {
  const gx = x / scale;
  const gy = y / scale;
  const cx = 0;
  const cy = -0.04;
  const radius = Math.hypot(gx - cx, gy - cy);
  const inRing = radius <= 0.36 && radius >= 0.24;
  if (inRing) return WHITE;
  const tailDistance = distanceToSegment(gx, gy, 0.14, 0.15, 0.38, 0.4);
  if (tailDistance <= 0.075) return ROYAL;
  return null;
}

function renderIcon(size, glyphScale) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 3;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const nx = ((px + (sx + 0.5) / samples) / size) * 2 - 1;
          const ny = ((py + (sy + 0.5) / samples) / size) * 2 - 1;
          const glyph = sampleGlyph(nx, ny, glyphScale);
          const color = glyph || NAVY;
          r += color[0];
          g += color[1];
          b += color[2];
        }
      }
      const total = samples * samples;
      const offset = (py * size + px) * 4;
      rgba[offset] = Math.round(r / total);
      rgba[offset + 1] = Math.round(g / total);
      rgba[offset + 2] = Math.round(b / total);
      rgba[offset + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

fs.mkdirSync(iconsDir, { recursive: true });
const outputs = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78],
  ['apple-touch-icon.png', 180, 1],
];
for (const [filename, size, scale] of outputs) {
  const png = renderIcon(size, scale);
  fs.writeFileSync(path.join(iconsDir, filename), png);
  console.log(`Generated icons/${filename} (${size}x${size}, ${png.length} bytes)`);
}
