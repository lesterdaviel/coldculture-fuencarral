// Colección con ficha: une cada producto con su prenda, su estampado y su bordado. Aquí se modelan también gorras y ropa doblada.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { aplique, tela, type Tinta } from '../tejidos';
import { METAL, mecer } from './fisica';
import { azar, lienzo, texturaLogo } from '../proceduralTextures';
import { malla } from '../recursos';
import { HERRAJE, SUELTA, lejanas, pesar } from './colgadas';

export interface Producto {
  id: string; nombre: string; tipo: Tipo; precio: number; estado: string; descripcion: string;
  color: string; tinta: string; grafico: string; lugar: string; url: string;
}
export type Tipo = 'camiseta' | 'hoodie' | 'gorra' | 'puffer';

/** Segmentos de las piezas: la versión lejana lleva la cuarta parte. */
let detalle = 1;
const seg = (n: number) => (detalle < 0.2 ? Math.max(4, Math.round(n * 0.25)) : n);

/** Da a una pieza suelta (cuello, bolsillo, cordón) los mismos dos juegos de UV que al resto. */
function pieza(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = p.getX(i) + 0.45; uv[i * 2 + 1] = p.getY(i) + 0.85;
    uv1[i * 2] = p.getX(i) + p.getZ(i) * 0.6; uv1[i * 2 + 1] = p.getY(i) + p.getZ(i) * 0.8;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (!g.attributes.uv1) g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  if (!g.attributes.costura) g.setAttribute('costura', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), 4));
  return g;
}
const unir = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;
/** Cada gajo de la copa se corta al hilo: UV propias y, en `costura.y`, lo cerca que queda de la unión con el siguiente. */
function gajos(copa: THREE.BufferGeometry) {
  const g = copa.toNonIndexed(), p = g.attributes.position, n = p.count, uv1 = new Float32Array(n * 2), costura = new Float32Array(n * 4), paso = Math.PI / 3;
  for (let t = 0; t < n; t += 3) {
    let x = 0, z = 0;
    for (let i = t; i < t + 3; i++) { x += p.getX(i); z += p.getZ(i); }
    const centro = (Math.floor(Math.atan2(x, z) / paso) + 0.5) * paso;
    for (let i = t; i < t + 3; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i)); let a = Math.atan2(p.getX(i), p.getZ(i)) - centro;
      a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2;
      uv1.set([r * Math.sin(a), Math.atan2(r, p.getY(i)) * 0.105], i * 2);
      costura.set([0, r < 1e-4 ? 1 : Math.max(0, 1 - ((paso / 2 - Math.abs(a)) * r) / 0.012), 0, 1], i * 4);
    }
  }
  return g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2)).setAttribute('costura', new THREE.BufferAttribute(costura, 4));
}
function geometriaGorra() {
  const copa = new THREE.SphereGeometry(0.1, seg(72), seg(28), 0, Math.PI * 2, 0, Math.PI / 2);
  const c = copa.attributes.position;
  for (let i = 0; i < c.count; i++) {
    // Seis paneles: cada costura hunde la copa un milímetro y medio
    const a = Math.atan2(c.getX(i), c.getZ(i)), k = 1 - 0.018 * Math.exp(-((Math.abs(Math.sin(a * 3)) * 9) ** 2));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  copa.scale(0.93, 1.12, 1.1).computeVertexNormals();
  const boton = new THREE.SphereGeometry(0.011, seg(14), seg(10)).translate(0, 0.113, 0);
  // Visera: media luna curvada hacia abajo por los lados, con pespuntes
  const visera = new THREE.CylinderGeometry(0.1, 0.1, 0.006, seg(64), seg(8));
  const p = visera.attributes.position, vueltas = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    vueltas[i * 4] = Math.hypot(x, z) / 0.1; // distancia al centro: por ahí corren los pespuntes
    p.setXYZ(i, x * 0.94, p.getY(i) + 0.008 - x * x * 2.4, z > 0 ? 0.03 + z * 1.62 : 0.03 + z * 0.2);
  }
  visera.setAttribute('costura', new THREE.BufferAttribute(vueltas, 4)).computeVertexNormals();
  const ojales = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (i + 0.5) * (Math.PI / 3);
    return pieza(new THREE.TorusGeometry(0.0045, 0.0016, seg(6), seg(14)).rotateX(-0.75).translate(0, 0.0735, 0.0685).rotateY(a).scale(0.93, 1.12, 1.1));
  });
  return unir(pieza(gajos(copa)), pieza(boton), pieza(visera), ...ojales);
}

const coserGorra = (d: number) => { detalle = d; return geometriaGorra(); };
export const GORRA = coserGorra(1);

/** Prenda doblada en tres: dos capas con el canto vencido y el cuello encima. */
const doblar = (d: number) => {
  detalle = d;
  const capa = (w: number, h: number, d: number, y: number, z: number, fase: number) => {
    const suelta = new RoundedBoxGeometry(w, h, d, seg(5) === 5 ? 5 : 1, h * 0.48);
    suelta.deleteAttribute('uv').deleteAttribute('normal'); // sin aristas duplicadas, la normal sale suave
    const g = mergeVertices(suelta);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), q = p.getZ(i);
      p.setXYZ(i, x + 0.003 * Math.sin(q * 40 + fase), p.getY(i) + 0.003 * Math.sin(x * 21 + fase) * Math.cos(q * 17) - Math.abs(x) ** 2 * 0.09, q + z);
    }
    g.translate(0, y, 0).computeVertexNormals();
    return pieza(g);
  };
  return unir(capa(0.34, 0.027, 0.27, -0.013, 0, 0), capa(0.334, 0.026, 0.255, 0.012, -0.004, 2), pieza(new THREE.TorusGeometry(0.055, 0.005, seg(8), seg(28)).rotateX(Math.PI / 2).scale(1, 1, 0.62).translate(0, 0.026, -0.065)));
};
export const DOBLADA = doblar(1);

lejanas.set(DOBLADA, doblar(0.12)).set(GORRA, coserGorra(0.12));

/** Dos niveles de detalle para toda la ropa de un grupo: de lejos, cada prenda ocupa unos pocos píxeles. */
export function niveles(grupo: THREE.Object3D) {
  const pares: { o: THREE.Mesh; z: number; cerca: THREE.BufferGeometry; lejos: THREE.BufferGeometry }[] = [];
  const m = new THREE.Matrix4();
  grupo.updateMatrixWorld(true);
  grupo.traverse((x) => {
    const o = x as THREE.Mesh, lejos = lejanas.get(o.geometry);
    if (!lejos) return;
    // De un lote cuenta la prenda más cercana a la puerta: la cámara siempre llega desde +z
    let z = o.matrixWorld.elements[14];
    if (o instanceof THREE.InstancedMesh) { z = -Infinity; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); z = Math.max(z, m.premultiply(o.matrixWorld).elements[14]); } }
    pares.push({ o, z, cerca: o.geometry, lejos });
  });
  let ahora = -Infinity;
  /** Aligera lo que queda más allá de `z` (Infinity, todo) y devuelve el límite que había. */
  return (z: number) => {
    const antes = ahora;
    if (z !== ahora) for (const p of pares) p.o.geometry = p.z < z ? p.lejos : p.cerca;
    ahora = z;
    return antes;
  };
}

/* ---------- Estampados y bordados ---------- */

/** Serigrafía del pecho (0,9 × 0,9 m): solo la máscara de tinta, con los poros por los que asoma la tela. */
function estampado({ tinta, grafico }: Producto): Tinta {
  const lado = matchMedia('(pointer: coarse)').matches ? 1024 : 2048, logo = texturaLogo('#ffffff', lado).image as HTMLCanvasElement;
  const mascara = lienzo(lado, lado, (c) => {
    c.fillStyle = '#000000'; c.fillRect(0, 0, lado, lado);
    c.scale(lado / 1024, lado / 1024);
    c.strokeStyle = c.fillStyle = '#ffffff';
    c.save();
    c.translate(512, 1024 * 0.4);
    const pon = (ancho: number, y: number) => c.drawImage(logo, -ancho / 2, y, ancho, ancho * 0.1875);
    if (grafico === 'cristal') {
      c.lineWidth = 13; c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        c.save(); c.rotate((i * Math.PI) / 3);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -128);
        for (const [y, l] of [[-50, 34], [-84, 30]]) { c.moveTo(-l, y - l * 0.7); c.lineTo(0, y); c.lineTo(l, y - l * 0.7); }
        c.stroke(); c.restore();
      }
      pon(300, 150);
    } else if (grafico === 'altavoz') {
      for (const [r, g] of [[165, 16], [132, 5], [108, 5], [84, 5]]) { c.lineWidth = g; c.beginPath(); c.arc(0, 30, r, 0, 7); c.stroke(); }
      c.beginPath(); c.arc(0, 30, 48, 0, 7); c.fill();
    } else if (grafico === 'arcos') {
      for (const x of [-78, 78]) {
        c.beginPath(); c.moveTo(x - 62, 82); c.lineTo(x - 62, -52); c.quadraticCurveTo(x, -98, x + 62, -52); c.lineTo(x + 62, 82); c.fill();
      }
      pon(290, 100);
    } else if (grafico === 'logo') pon(400, -20);
    c.restore();
    const r = azar(grafico.length * 31);
    for (let i = 0; i < 14000; i++) { const d = 0.4 + r() * 0.9; c.fillStyle = `rgba(0,0,0,${r() * 0.55})`; c.fillRect(r() * 1024, r() * 1024, d, d); }
  });
  return { mascara: unCanal(mascara), color: tinta };
}
/** Un dato, no un color: un solo canal y sin curva sRGB. Ocupa la cuarta parte. */
const unCanal = (t: THREE.CanvasTexture) => Object.assign(t, { format: THREE.RedFormat, colorSpace: THREE.NoColorSpace });

/** Logotipo aplicado de cada tipo: con qué se hace, posición, giro y ancho en metros. */
const MARCA: Record<Tipo, { de: keyof typeof aplique; p: [number, number, number]; g: [number, number]; w: number }> = {
  camiseta: { de: 'etiqueta', p: [0.17, -0.68, 0.06], g: [0, 0], w: 0.08 },
  hoodie: { de: 'bordado', p: [0.318, -0.42, 0.1], g: [0, 0], w: 0.07 },
  puffer: { de: 'caucho', p: [0.13, -0.225, 0.13], g: [0, 0], w: 0.1 },
  gorra: { de: 'bordado', p: [0, 0.052, 0.1], g: [-0.35, 0], w: 0.1 },
};

/** Logotipo cosido, moldeado o tejido, proyectado sobre los pliegues reales de la prenda. */
function marcar(o: THREE.Mesh, p: Producto) {
  const { de, p: pos, g, w } = MARCA[p.tipo], W = 1024, H = 192;
  const logo = (color: string) => texturaLogo(color).image as HTMLCanvasElement;
  const hebras = (c: CanvasRenderingContext2D, paso: number, luz: string, sombra: string) => {
    c.lineWidth = paso * 0.4;
    for (let x = -H; x < W; x += paso) for (const [dx, t] of [[0, sombra], [paso * 0.5, luz]] as const) { c.strokeStyle = t; c.beginPath(); c.moveTo(x + dx, H); c.lineTo(x + dx + 60, 0); c.stroke(); }
  };
  const map = lienzo(W, H, (c) => {
    if (de === 'etiqueta') {
      c.fillStyle = p.color; c.fillRect(4, 8, W - 8, H - 16);
      c.fillStyle = 'rgba(128,128,128,.16)'; c.fillRect(4, 8, W - 8, H - 16);
      c.fillStyle = 'rgba(0,0,0,.1)'; for (let y = 8; y < H - 8; y += 5) c.fillRect(4, y, W - 8, 2);
      c.drawImage(logo(p.tinta), 84, 18, W - 168, ((W - 168) * H) / W);
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 4; c.setLineDash([16, 10]);
      for (const x of [26, W - 26]) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x, H - 14); c.stroke(); }
      return;
    }
    // Sombra de contacto: lo que va encima de la tela tiene grueso
    c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 7; c.shadowOffsetY = 3; c.drawImage(logo(p.tinta), 0, 0);
    c.shadowColor = 'transparent';
    if (de === 'bordado') { c.globalCompositeOperation = 'source-atop'; hebras(c, 6, 'rgba(255,255,255,.2)', 'rgba(0,0,0,.26)'); }
  });
  const bumpMap = unCanal(lienzo(W, H, (c) => {
    c.fillStyle = '#000000'; c.fillRect(0, 0, W, H);
    if (de === 'etiqueta') { c.fillStyle = '#8c8c8c'; c.fillRect(4, 8, W - 8, H - 16); c.fillStyle = '#707070'; for (let y = 8; y < H - 8; y += 5) c.fillRect(4, y, W - 8, 2); c.drawImage(logo('#c0c0c0'), 84, 18, W - 168, ((W - 168) * H) / W); return; }
    // Lomo redondo: el trazo multiplicado por su propio desenfoque (reducir y ampliar, que funciona en cualquier navegador)
    const chico = document.createElement('canvas'); chico.width = W / 8; chico.height = H / 8;
    chico.getContext('2d')!.drawImage(logo('#ffffff'), 0, 0, W / 8, H / 8);
    c.drawImage(chico, 0, 0, W, H);
    c.globalCompositeOperation = 'multiply';
    const forma = document.createElement('canvas'); forma.width = W; forma.height = H;
    const f = forma.getContext('2d')!; f.fillRect(0, 0, W, H); f.drawImage(logo('#ffffff'), 0, 0);
    c.drawImage(forma, 0, 0);
    if (de === 'bordado') { c.globalCompositeOperation = 'source-over'; hebras(c, 6, 'rgba(255,255,255,0)', 'rgba(0,0,0,.4)'); }
  }));
  o.updateMatrixWorld();
  // La tela manda: la marca se apoya donde el pliegue haya quedado
  const apoyo = new THREE.Raycaster(new THREE.Vector3(pos[0], pos[1], 1), new THREE.Vector3(0, 0, -1)).intersectObject(o, false)[0];
  const geo = new DecalGeometry(o, apoyo?.point ?? new THREE.Vector3(...pos), new THREE.Euler(g[0], g[1], 0), new THREE.Vector3(w, w * 0.1875, p.tipo === 'puffer' ? 0.1 : 0.05));
  const mat = aplique[de]({ map, bumpMap }), d = malla(p.tipo === 'gorra' ? geo : pesar(geo, p.tipo), p.tipo === 'gorra' ? mat : mecer(mat));
  d.castShadow = false;
  o.add(d);
}

/** La geometría sale simulada de Blender con el origen en el cuello; los herrajes van en su propio metal. */
export function crearPrenda(p: Producto) {
  const mat = p.tipo === 'puffer' ? mecer(tela.nailon({ color: p.color, vertexColors: true }))
    : p.tipo === 'gorra' ? tela.lona({ color: p.color })
      : mecer(tela.punto({ color: p.color, vertexColors: true }, estampado(p)));
  const o = malla(p.tipo === 'gorra' ? GORRA : SUELTA[p.tipo], mat);
  if (p.tipo !== 'gorra') o.add(malla(HERRAJE[p.tipo], p.tipo === 'puffer' ? METAL.cremallera : METAL.herraje));
  o.name = p.id;
  marcar(o, p);
  return o;
}
