// Cambia las texturas WebP del GLB por KTX2, que la gráfica usa sin descomprimir.
//   node blender/ktx2.mjs [salida.glb]
// Parte de los PNG sin pérdida que deja hornear.py en blender/salida/.
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { inflateSync } from 'node:zlib';

const RAIZ = new URL('../', import.meta.url);
const GLB = new URL('public/modelos/exterior.glb', RAIZ);

/** PNG de 8 bits RGB o RGBA sin entrelazar, que es lo que escribe Blender. */
function leerPNG(b) {
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), n = { 2: 3, 6: 4 }[b[25]], partes = [];
  if (b[24] !== 8 || !n || b[28]) throw new Error('PNG no admitido: se espera RGB(A) de 8 bits sin entrelazar');
  for (let p = 8; p < b.length;) {
    const largo = b.readUInt32BE(p);
    if (b.toString('latin1', p + 4, p + 8) === 'IDAT') partes.push(b.subarray(p + 8, p + 8 + largo));
    p += 12 + largo;
  }
  const d = inflateSync(Buffer.concat(partes)), paso = w * n, px = new Uint8Array(paso * h), out = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) {
    const filtro = d[y * (paso + 1)];
    for (let x = 0; x < paso; x++) {
      const i = y * paso + x, a = x >= n ? px[i - n] : 0, c = y ? px[i - paso] : 0, e = x >= n && y ? px[i - paso - n] : 0;
      const pa = Math.abs(c - e), pb = Math.abs(a - e), pc = Math.abs(a + c - 2 * e);
      px[i] = d[y * (paso + 1) + 1 + x] + [0, a, c, (a + c) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? c : e][filtro];
    }
  }
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = px[i * n + k];
  return { data: out, width: w, height: h };
}

if (!isMainThread) {
  const { encodeToKTX2 } = await import('ktx2-encoder');
  const pase = workerData.split('_')[1], esColor = pase === 'color' || pase === 'noche';
  const datos = await encodeToKTX2(readFileSync(new URL(`blender/salida/${workerData}.png`, RAIZ)), {
    imageDecoder: async (b) => leerPNG(Buffer.from(b)),
    // El color aguanta ETC1S, mucho más ligero; normales, ORM y degradados de luz necesitan UASTC
    ...(pase === 'color' ? { isUASTC: false, qualityLevel: 230, compressionLevel: 2 } : { isUASTC: true, uastcLDRQualityLevel: 1, enableRDO: true, rdoQualityLevel: 1.5 }),
    isNormalMap: pase === 'normal', isPerceptual: esColor, isSetKTX2SRGBTransferFunc: esColor, generateMipmap: true,
  });
  parentPort.postMessage(datos);
} else {
  const inicio = performance.now(), b = readFileSync(GLB), finJSON = 20 + b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, finJSON)), bin = b.subarray(finJSON + 8);
  const nuevas = new Map(), cola = j.images.map((im) => im.name);
  const obrero = async () => {
    for (let n; (n = cola.shift());) {
      nuevas.set(n, await new Promise((ok, mal) => new Worker(new URL(import.meta.url), { workerData: n, stdout: true }).once('message', ok).once('error', mal)));
      console.log(`${n}: ${(nuevas.get(n).length / 1e6).toFixed(2)} MB`);
    }
  };
  // Medio procesador: el resto queda para lo que tengas abierto
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, obrero));

  const porVista = new Map(j.images.map((im) => [im.bufferView, nuevas.get(im.name)]));
  let pos = 0;
  const trozos = j.bufferViews.map((v, i) => {
    const d = porVista.get(i) ?? bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    v.byteOffset = pos; v.byteLength = d.length;
    const relleno = Buffer.alloc(-d.length & 3);
    pos += d.length + relleno.length;
    return Buffer.concat([d, relleno]);
  });
  for (const im of j.images) im.mimeType = 'image/ktx2';
  for (const t of j.textures) t.extensions = { KHR_texture_basisu: { source: Object.values(t.extensions)[0].source } };
  for (const k of ['extensionsUsed', 'extensionsRequired']) j[k] = [...new Set(j[k].map((e) => (e === 'EXT_texture_webp' ? 'KHR_texture_basisu' : e)))];
  j.buffers[0].byteLength = pos;
  const json = Buffer.from(JSON.stringify(j)), txt = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)]);
  const cab = (...n) => { const c = Buffer.alloc(n.length * 4); n.forEach((v, i) => c.writeUInt32LE(v, i * 4)); return c; };
  const salida = Buffer.concat([cab(0x46546c67, 2, 28 + txt.length + pos, txt.length, 0x4e4f534a), txt, cab(pos, 0x004e4942), ...trozos]);
  writeFileSync(process.argv[2] ?? GLB, salida);
  console.log(`${(salida.length / 1e6).toFixed(1)} MB en ${((performance.now() - inicio) / 1000).toFixed(0)} s`);
}
