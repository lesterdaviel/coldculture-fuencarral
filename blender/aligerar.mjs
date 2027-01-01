// Versión del modelo para teléfonos: node blender/aligerar.mjs
// No rehace nada en Blender: quita el nivel de detalle mayor de los mapas de relieve y rugosidad, que en un móvil no llega a verse. Color y geometría, intactos.
import { readFileSync, writeFileSync } from 'node:fs';

const [ORIGEN, DESTINO] = ['public/modelos/exterior.glb', 'public/modelos/exterior-movil.glb'];
const cuatro = (n) => Math.ceil(n / 4) * 4;

/** KTX2 sin su primer nivel. Solo vale para UASTC con Zstandard (esquema 2), donde cada nivel va por su cuenta. */
function sinPrimerNivel(ktx) {
  const niveles = ktx.readUInt32LE(40), indice = 80, mayor = { en: Number(ktx.readBigUInt64LE(indice)), largo: Number(ktx.readBigUInt64LE(indice + 8)) };
  // Los niveles se guardan del menor al mayor: el primero es el último del fichero
  if (ktx.readUInt32LE(44) !== 2 || mayor.en + mayor.largo !== ktx.length) throw new Error('KTX2 con otra estructura');
  const cuerpo = indice + niveles * 24, s = Buffer.concat([ktx.subarray(0, indice), ktx.subarray(indice + 24, cuerpo), ktx.subarray(cuerpo, mayor.en)]);
  for (const en of [20, 24]) s.writeUInt32LE(ktx.readUInt32LE(en) / 2, en);
  s.writeUInt32LE(niveles - 1, 40);
  for (const en of [48, 56]) s.writeUInt32LE(s.readUInt32LE(en) - 24, en); // descriptor de formato y claves
  for (let i = 0; i < niveles - 1; i++) s.writeBigUInt64LE(s.readBigUInt64LE(indice + i * 24) - 24n, indice + i * 24);
  return s;
}

const glb = readFileSync(ORIGEN), largo = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + largo)), bin = glb.subarray(28 + largo);
const ligeras = new Set(json.images.filter((i) => /_(normal|orm)$/.test(i.name)).map((i) => i.bufferView));
let fin = 0;
const trozos = json.bufferViews.map((v, i) => {
  const d = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), t = ligeras.has(i) ? sinPrimerNivel(d) : d;
  Object.assign(v, { byteOffset: fin, byteLength: t.length });
  fin += cuatro(t.length);
  return Buffer.concat([t, Buffer.alloc(cuatro(t.length) - t.length)]);
});
json.buffers[0].byteLength = fin;
const texto = Buffer.from(JSON.stringify(json)), cabeza = Buffer.alloc(20), medio = Buffer.alloc(8), n = cuatro(texto.length);
cabeza.write('glTF'); cabeza.writeUInt32LE(2, 4); cabeza.writeUInt32LE(28 + n + fin, 8); cabeza.writeUInt32LE(n, 12); cabeza.write('JSON', 16);
medio.writeUInt32LE(fin, 0); medio.write('BIN\0', 4);
writeFileSync(DESTINO, Buffer.concat([cabeza, texto, Buffer.alloc(n - texto.length, ' '), medio, ...trozos]));
console.log(`${DESTINO}: ${((28 + n + fin) / 1e6).toFixed(1)} MB (antes ${(glb.length / 1e6).toFixed(1)})`);
