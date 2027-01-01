// Física de la ropa colgada. La tela se deforma en la GPU: aire, mangas, bajos y la huella del cursor, sobre máscaras por vértice.
// En la CPU solo viven los péndulos de las perchas y los muelles de las pocas prendas que se están moviendo.
import * as THREE from 'three';
import { muelle, separar, suave, vuelta } from '../logica';
import { brisa, int } from '../materials';
import { instancias } from '../recursos';
import { cremallera, tela } from '../tejidos';
import { COLGADA, FIBRA, GANCHO, GROSOR, HERRAJE, HOMBROS, PINZAS, lejanas, type EnBarra, type Fibra } from './colgadas';

/** Prendas con la tela deformada por el cursor a la vez. */
const RANURAS = 8;
const cuatro = () => Array.from({ length: RANURAS }, () => new THREE.Vector4());
const uniformes = {
  uBrisa: brisa,
  /** Desde dónde se mira: las prendas lejanas no se mueven. No vale `cameraPosition`, que en sombras y espejos es otra. */
  uOjo: { value: new THREE.Vector3(0, 0, 99) },
  /** Aire que arrastra la cámara al pasar, en ejes del mundo. */
  uRafaga: { value: new THREE.Vector3() },
  /** Por ranura: punto de cuelgue y radio; contacto (x, y) y empuje (x, z); arrastre del bajo y de las mangas (x, z). */
  uQuien: { value: cuatro() }, uToque: { value: cuatro() }, uArrastre: { value: cuatro() }, uVivas: { value: 0 },
};

/* El desplazamiento no depende de z: delante y detrás se mueven a una, y la prenda conserva su volumen. */
const GLSL = /* glsl */ `
  attribute vec4 peso; // bajo, manga, borde suelto, amplitud de la tela (/ 2 cm)
  #ifdef USE_INSTANCING
    attribute float tope; // hueco hasta la vecina
  #endif
  uniform float uBrisa; uniform vec3 uOjo, uRafaga; uniform vec4 uQuien[${RANURAS}], uToque[${RANURAS}], uArrastre[${RANURAS}]; uniform int uVivas;
  float azarM(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float soplo(float x) { float i = floor(x), f = x - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(azarM(i), azarM(i + 1.0), f) * 2.0 - 1.0; }
  vec3 mecer(vec3 p, inout vec3 n) {
    #ifdef USE_INSTANCING
      mat4 base = modelMatrix * instanceMatrix; float limite = tope;
    #else
      mat4 base = modelMatrix; float limite = 0.05;
    #endif
    vec3 clavo = (base * vec4(0.0, 0.123, 0.0, 1.0)).xyz; float lejos = distance(clavo, uOjo);
    if (lejos > 7.0) return vec3(0.0);
    // Cada prenda lleva su compás, sacado de su sitio. Las telas pesadas, además, van más despacio
    float f = dot(clavo, vec3(37.0, 11.0, 53.0)), t = uBrisa * (0.2 + 0.42 * peso.w), lado = p.x < 0.0 ? 0.0 : 1.0;
    vec2 racha = (transpose(mat3(base)) * uRafaga).xz * (1.0 - smoothstep(0.4, 2.6, lejos));
    vec2 cuerpo = vec2(soplo(t + f), soplo(t * 0.83 + f * 1.7 + 40.0)) + racha;
    vec2 manga = vec2(soplo(t * 1.3 + f * 1.3 + lado * 17.0), soplo(t * 1.13 + f * 2.1 + lado * 31.0)) + racha;
    float amp = peso.w * 0.02 * (1.0 - smoothstep(5.0, 7.0, lejos)), q = p.x * 9.0 + t * 2.4 + f, onda = amp * 0.35 * peso.z * soplo(t * 0.7 + f * 0.6);
    float cae = 1.6 * peso.x / max(0.15, -p.y); // pendiente de la máscara del bajo
    vec2 d = amp * (peso.x * cuerpo + peso.y * manga * 0.7), gx = vec2(0.0, onda * 9.0 * cos(q)), gy = -amp * cae * cuerpo; // lo que cambia por metro
    d.y += onda * sin(q);
    for (int i = 0; i < uVivas; i++) {
      if (distance(clavo, uQuien[i].xyz) > 0.02) continue;
      vec2 r = p.xy - uToque[i].xy, e = uToque[i].zw; float R2 = uQuien[i].w * uQuien[i].w, g = exp(-dot(r, r) / R2) * smoothstep(0.02, 0.2, -p.y);
      d += e * g + uArrastre[i].xy * peso.x + uArrastre[i].zw * peso.y;
      gx -= e * g * 2.0 * r.x / R2; gy -= e * g * 2.0 * r.y / R2 + uArrastre[i].xy * cae;
    }
    float z = limite * tanh(d.y / max(limite, 1e-4)), k = abs(d.y) > 1e-5 ? z / d.y : 1.0;
    gx.y *= k; gy.y *= k;
    n = normalize(n - vec3(dot(gx, n.xz), dot(gy, n.xz), 0.0));
    return vec3(d.x, 0.0, z);
  }`;

/** Añade el movimiento a cualquier material de la prenda: tela, herrajes, bordados y también su sombra. */
export function mecer<T extends THREE.Material>(m: T): T {
  const antes = m.onBeforeCompile, clave = m.customProgramCacheKey(), sombra = m instanceof THREE.MeshDepthMaterial;
  m.onBeforeCompile = (s, r) => {
    antes.call(m, s, r);
    Object.assign(s.uniforms, uniformes);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}`);
    if (sombra) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 nada = vec3(0.0, 0.0, 1.0); transformed += mecer(position, nada);');
    else s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 mecido = mecer(position, objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += mecido;');
  };
  m.customProgramCacheKey = () => `${clave}mecida`;
  return m;
}
const SOMBRA = mecer(new THREE.MeshDepthMaterial());

/** Una prenda de barra: corte, tela y sitio. La percha puede ir en su propia matriz. */
export interface Pieza { corte: EnBarra; de: 'punto' | 'nailon' | 'denim' | 'borrego'; m: THREE.Matrix4; tono: string; percha?: THREE.Matrix4 }

interface Cuerpo {
  fibra: Fibra;
  /** Punto de la barra del que cuelga. No se mueve nunca: la percha solo gira a su alrededor. */
  clavo: THREE.Vector3;
  /** Postura de reposo, y la de ahora, que es la que toca el rayo. */
  reposo: THREE.Matrix4; ahora: THREE.Matrix4; ejes: THREE.Quaternion;
  /** Malla ligera para el rayo, y lo que cuelga por debajo de la barra. */
  forma: THREE.BufferGeometry; largo: number;
  mover: (giro: THREE.Matrix4) => void;
  /** Vaivén a lo largo de la barra, giro sobre la vertical y vaivén a los lados, en radianes. */
  x: number; vx: number; y: number; vy: number; z: number; vz: number;
  /** Hasta dónde puede ir a los lados, porque la pared está justo detrás, y a lo largo de la barra. */
  min: number; max: number; tope: number;
  /** Vecinas de barra con su hueco. `s`: 1 si su eje z mira hacia donde crece la barra. */
  s: number; ant?: Cuerpo; sig?: Cuerpo; hueco: number;
  despierto: boolean; ranura: number; realce?: { value: number };
  /** Solo las que tienen ficha: cuánto se descuelgan hacia quien las mira, en metros, y por dónde van, de 0 a 1. */
  saca?: THREE.Vector3; fuera: number;
  /** Contacto, empuje, bajo y mangas: posición y velocidad en x y z. */
  px: number; py: number; d: number[]; b: number[]; m: number[];
}

/** `ALCANCE`: desde más lejos, el cursor no toca la ropa. */
const PIVOTE = 0.123, PASO = 1 / 60, VAIVEN = 0.045, ALCANCE = 4.6;
const uno = new THREE.Vector3(1, 1, 1);

export function crearFisica() {
  const cuerpos: Cuerpo[] = [], despiertos = new Set<Cuerpo>(), ranuras: (Cuerpo | null)[] = Array(RANURAS).fill(null);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), M = new THREE.Matrix4(), T = new THREE.Matrix4(), inv = new THREE.Matrix4();
  const telas: Partial<Record<Pieza['de'], THREE.Material>> = {};

  const crear = (reposo: THREE.Matrix4, fibra: Fibra, forma: THREE.BufferGeometry, mover: Cuerpo['mover'], alto = PIVOTE): Cuerpo => {
    const ejes = new THREE.Quaternion();
    reposo.decompose(v, ejes, w);
    forma.computeBoundingBox();
    const c: Cuerpo = {
      fibra, forma, largo: alto - forma.boundingBox!.min.y, mover, ejes, reposo, ahora: reposo.clone(), clavo: new THREE.Vector3(0, alto, 0).applyMatrix4(reposo),
      x: 0, vx: 0, y: 0, vy: 0, z: 0, vz: 0, min: -VAIVEN, max: VAIVEN, tope: VAIVEN, s: 1, hueco: Infinity, despierto: false, ranura: -1, fuera: 0,
      px: 0, py: 0, d: [0, 0, 0, 0], b: [0, 0, 0, 0], m: [0, 0, 0, 0],
    };
    cuerpos.push(c);
    return c;
  };

  /** Viste una barra: tela, herrajes y perchas en lotes. `pared` apunta hacia el muro. */
  function perchero(raiz: THREE.Group, ropa: Pieza[], gancho: THREE.Material, pared: THREE.Vector3) {
    const lotes = new Map<string, Pieza[]>(), nuevos = new Map<Pieza, Cuerpo>(), topes = new Map<Pieza, number>();
    const partes = new Map<Pieza, { o: THREE.InstancedMesh; i: number; base: THREE.Matrix4 }[]>(ropa.map((p) => [p, []]));
    const juntar = (g: THREE.BufferGeometry, mat: THREE.Material, l: Pieza[], tonos?: string[], percha = false) => {
      if (!l.length) return;
      const base = l.map((p) => (percha && p.percha) || p.m), o = instancias(g, mat, base, tonos);
      l.forEach((p, i) => partes.get(p)!.push({ o, i, base: base[i] }));
      raiz.add(o);
      return o;
    };
    for (const p of ropa) {
      const base = p.percha ?? p.m;
      const c = crear(p.m, FIBRA[p.corte], lejanas.get(COLGADA[p.corte]) ?? COLGADA[p.corte], (giro) => {
        for (const { o, i, base } of partes.get(p)!) { o.setMatrixAt(i, M.multiplyMatrices(giro, base)); o.instanceMatrix.needsUpdate = true; }
      });
      c.clavo.set(0, PIVOTE, 0).applyMatrix4(base);
      // Con el muro detrás solo cabe un balanceo mínimo hacia él
      const k = v.copy(pared).applyQuaternion(q.copy(c.ejes).invert()).x;
      if (k > 0.7) c.max = 0.012; else if (k < -0.7) c.min = -0.012;
      nuevos.set(p, c);
      const n = p.corte + p.de; lotes.set(n, [...(lotes.get(n) ?? []), p]);
    }
    // Vecinas: las que comparten barra, ordenadas a lo largo de ella
    const barra = (c: Cuerpo) => v.set(0, 0, 1).applyQuaternion(c.ejes);
    const orden = ropa.map((p) => {
      const c = nuevos.get(p)!, z = barra(c), eje = Math.abs(z.x) > Math.abs(z.z) ? 'x' : 'z';
      c.s = Math.sign(z[eje]);
      return { p, c, fila: `${eje}${(eje === 'x' ? c.clavo.z : c.clavo.x).toFixed(1)}`, s: c.clavo[eje] };
    }).sort((a, b) => a.fila.localeCompare(b.fila) || a.s - b.s);
    orden.forEach((a, i) => {
      const b = orden[i + 1];
      if (b?.fila !== a.fila) return;
      a.c.hueco = Math.max(0, b.s - a.s - GROSOR[a.p.corte] - GROSOR[b.p.corte]);
      a.c.sig = b.c; b.c.ant = a.c;
    });
    // Del hueco con cada vecina, un tercio es para la tela de cada una y el resto para el vaivén de las perchas
    for (const { p, c } of orden) topes.set(p, Math.min(0.03, 0.33 * Math.min(c.hueco, c.ant?.hueco ?? Infinity)));

    for (const l of lotes.values()) {
      const { corte, de } = l[0], tope = new THREE.InstancedBufferAttribute(new Float32Array(l.map((p) => topes.get(p)!)), 1);
      // La geometría se comparte; lo único propio del lote es el hueco de cada prenda
      const propia = (g: THREE.BufferGeometry) => { const s = new THREE.BufferGeometry().setIndex(g.index); for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, a); return s.setAttribute('tope', tope); };
      const cuelga = (g: THREE.BufferGeometry, mat: THREE.Material, tonos?: string[]) => {
        const s = propia(g), lejos = lejanas.get(g);
        if (lejos) lejanas.set(s, propia(lejos));
        juntar(s, mat, l, tonos)!.customDepthMaterial = SOMBRA;
      };
      cuelga(COLGADA[corte], telas[de] ??= mecer(tela[de]({ vertexColors: true })), l.map((p) => p.tono));
      cuelga(HERRAJE[corte], corte === 'pufferB' ? METAL.cremallera : METAL.herraje);
    }
    juntar(HOMBROS, int.soporte, ropa.filter((p) => p.de !== 'denim'), undefined, true);
    juntar(PINZAS, int.perfil, ropa.filter((p) => p.de === 'denim'), undefined, true);
    juntar(GANCHO, gancho, ropa, undefined, true);
  }

  /** Prenda con ficha. `saca`: cuánto hay que descolgarla para darle la vuelta sin dar con las de detrás. `justa`: con ropa pegada a los dos lados. Las que no cuelgan (gorra) solo giran. */
  function exponer(malla: THREE.Mesh, fibra: Fibra | null, saca: THREE.Vector3, justa: boolean) {
    malla.updateMatrix();
    malla.matrixAutoUpdate = false;
    const c = crear(malla.matrix.clone(), fibra ?? FIBRA.camiseta, lejanas.get(malla.geometry) ?? malla.geometry, () => { malla.matrix.copy(c.ahora); malla.matrixWorldNeedsUpdate = true; }, fibra ? PIVOTE : 0);
    c.saca = saca;
    c.realce = (malla.material as THREE.Material).userData.realce;
    if (justa) for (const o of cuerpos) if (o.clavo.distanceTo(c.clavo) < 0.3) { o.tope = 0.012; o.min = Math.max(o.min, -0.012); o.max = Math.min(o.max, 0.012); }
    if (!fibra) c.min = c.max = 0;
    else malla.traverse((o) => { if ((o as THREE.Mesh).geometry?.attributes.peso) o.customDepthMaterial = SOMBRA; });
    return c;
  }

  const despertar = (c: Cuerpo) => { c.despierto = true; despiertos.add(c); };
  const ocupar = (c: Cuerpo) => {
    if (c.ranura >= 0) return true;
    const i = ranuras.indexOf(null);
    if (i < 0) return false;
    ranuras[i] = c; c.ranura = i;
    return true;
  };

  /* ---- Cursor ---- */
  const rayo = new THREE.Raycaster(), local = new THREE.Ray(), caja = new THREE.Box3(), probe = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const previo = new THREE.Vector2(9, 9);
  probe.matrixAutoUpdate = false;

  /** Prenda bajo el puntero: primero cajas y luego la malla ligera de las que toca. */
  function tocar(raton: THREE.Vector2, cam: THREE.Camera) {
    rayo.setFromCamera(raton, cam);
    rayo.far = ALCANCE;
    let mejor: { c: Cuerpo; punto: THREE.Vector3; distancia: number } | null = null;
    for (const c of cuerpos) {
      if (c.min === c.max || c.clavo.distanceToSquared(cam.position) > ALCANCE ** 2) continue;
      local.copy(rayo.ray).applyMatrix4(inv.copy(c.ahora).invert());
      if (!local.intersectsBox(caja.copy(c.forma.boundingBox!))) continue;
      probe.geometry = c.forma; probe.matrixWorld.copy(c.ahora);
      const g = rayo.intersectObject(probe, false)[0];
      if (g && (!mejor || g.distance < mejor.distancia)) mejor = { c, punto: g.point, distancia: g.distance };
    }
    return mejor;
  }

  function rozar(raton: THREE.Vector2, cam: THREE.Camera, dt: number, libre: (p: THREE.Vector3) => boolean) {
    const quieto = previo.x > 2 || previo.distanceToSquared(raton) < 1e-8;
    if (!quieto) {
      const g = tocar(raton, cam);
      if (g && libre(g.punto)) {
        const { c, punto, distancia } = g, { masa } = c.fibra;
        // Velocidad del puntero sobre la tela: lo que ha recorrido a la distancia del contacto
        rayo.setFromCamera(previo, cam);
        // De lejos se apaga poco a poco
        v.copy(punto).sub(rayo.ray.at(distancia, w)).divideScalar(dt).clampLength(0, 2).multiplyScalar(1 - suave(ALCANCE - 1.4, ALCANCE, distancia));
        rayo.setFromCamera(raton, cam);
        v.addScaledVector(rayo.ray.direction, v.length() * 0.3).applyQuaternion(q.copy(c.ejes).invert()); // y algo hacia dentro: la mano empuja
        const p = punto.applyMatrix4(inv.copy(c.ahora).invert()), h = Math.min(0.75, Math.max(0.08, -p.y));
        despertar(c);
        const giro = (0.2 * dt * h) / (masa * 0.25);
        c.vz += giro * v.x; c.vx -= giro * v.z;
        if (ocupar(c)) {
          // El contacto sigue al puntero sin saltos
          const nuevo = Math.hypot(c.d[0], c.d[2]) < 1e-3 ? 1 : 1 - Math.exp(-14 * dt);
          c.px += (p.x - c.px) * nuevo; c.py += (p.y - c.py) * nuevo;
          c.d[1] += (1.1 * dt * v.x) / masa; c.d[3] += (1.1 * dt * v.z) / masa;
        }
      }
    }
    previo.copy(raton);
  }

  /* ---- Fotograma ---- */
  const ojo = uniformes.uOjo.value, racha = uniformes.uRafaga.value, vel = new THREE.Vector3(), giro = new THREE.Matrix4(), estado = [0, 0];
  let reloj = 0;
  const par = (l: number[], k: number, meta: number, f: number, z: number) => { estado[0] = l[k]; estado[1] = l[k + 1]; muelle(estado, meta, f, z, PASO); l[k] = estado[0]; l[k + 1] = estado[1]; };

  function integrar(c: Cuerpo, meta: number, calma: boolean) {
    const { fibra: f } = c;
    if (calma) { c.y = meta; c.vy = 0; return; }
    const cerca = 1 - suave(0.4, 2.2, c.clavo.distanceTo(ojo));
    if (c.min < c.max) {
      // La cámara arrastra aire; y las prendas expuestas, que cuelgan solas, nunca están quietas del todo
      v.copy(racha).applyQuaternion(q.copy(c.ejes).invert()).multiplyScalar((0.05 * cerca) / f.masa);
      const aire = c.realce ? 0.0025 / (0.4 + f.masa) : 0;
      estado[0] = c.z; estado[1] = c.vz + v.x * PASO; muelle(estado, aire * Math.sin(reloj * 0.9 + c.clavo.z * 7) * Math.sin(reloj * 0.31 + c.clavo.x), f.pendulo, f.freno, PASO); [c.z, c.vz] = estado;
      estado[0] = c.x; estado[1] = c.vx - v.z * PASO; muelle(estado, aire * 0.6 * Math.sin(reloj * 0.77 + c.clavo.z * 5) * Math.sin(reloj * 0.23 + c.clavo.x * 3), f.pendulo, f.freno, PASO); [c.x, c.vx] = estado;
      // Topes blandos: la pared y el gancho frenan, no rebotan
      if (c.z < c.min) { c.z = c.min; c.vz = Math.max(0, c.vz) * 0.2; } else if (c.z > c.max) { c.z = c.max; c.vz = Math.min(0, c.vz) * 0.2; }
      if (Math.abs(c.x) > c.tope) { c.x = Math.sign(c.x) * c.tope; c.vx *= 0.2; }
    }
    if (c.saca) {
      estado[0] = c.y; estado[1] = c.vy; muelle(estado, meta, 5.5, 0.6, PASO); [c.y, c.vy] = estado;
      if (c.min < c.max) c.vz += c.vy * 0.3 * PASO; // al girarla, la percha también se balancea
    }
    if (c.ranura < 0) return;
    // El empuje vuelve solo; el bajo y las mangas lo siguen tarde, y se quedan atrás cuando la percha se mueve
    par(c.d, 0, 0, f.tela, f.roce); par(c.d, 2, 0, f.tela, f.roce);
    const hx = c.vz * 0.65, hz = -c.vx * 0.65;
    par(c.b, 0, c.d[0] * 0.45 - hx * 0.05, f.tela * 0.65, 0.35); par(c.b, 2, c.d[2] * 0.45 - hz * 0.05, f.tela * 0.65, 0.35);
    par(c.m, 0, c.d[0] * 0.8 - hx * 0.09, f.tela * 0.5, 0.25); par(c.m, 2, c.d[2] * 0.8 - hz * 0.09, f.tela * 0.5, 0.25);
  }

  /** Vecinas que se tocan: se empujan y siguen juntas. El movimiento pasa de una a otra a lo largo de la barra. */
  function chocar(a: Cuerpo, b: Cuerpo) {
    const l = Math.min(a.largo, b.largo), r = separar(-a.x * a.s * l, -b.x * b.s * l, 0.34 * a.hueco);
    if (!r) return;
    const va = -a.vx * a.s, vb = -b.vx * b.s, { masa: ma } = a.fibra, { masa: mb } = b.fibra;
    a.x = (-r[0] * a.s) / l; b.x = (-r[1] * b.s) / l;
    if (va > vb) { const j = (va * ma + vb * mb) / (ma + mb); a.vx = -j * a.s; b.vx = -j * b.s; }
    despertar(a); despertar(b);
  }

  const energia = (c: Cuerpo) => Math.max(Math.abs(c.x), Math.abs(c.z), Math.abs(c.y), Math.abs(c.vx) * 0.2, Math.abs(c.vz) * 0.2, Math.abs(c.vy) * 0.2) * c.largo;
  const tension = (c: Cuerpo) => { let k = 0; for (const l of [c.d, c.b, c.m]) for (let i = 0; i < 4; i++) k = Math.max(k, Math.abs(l[i]) * (i % 2 ? 0.1 : 1)); return k; };

  let resto = 0, primera = true, prisa = 0;
  return {
    perchero, exponer, cuerpos,
    /** Hay prendas moviéndose más de lo que hace el aire. */
    get viva() { return despiertos.size > 0; },
    /** Lo más rápido que se mueve un punto de la ropa, en m/s. */
    get prisa() { return prisa; },
    /**
     * Avanza `dt`. `raton`: puntero libre sobre la escena, o `null`. `elegida`: prenda con la ficha abierta y cuánto la ha girado el usuario, en radianes.
     * `sombra` recibe el sitio de cada prenda cuya sombra ya no coincide con ella.
     */
    avanzar(dt: number, cam: THREE.Camera, raton: THREE.Vector2 | null, libre: (p: THREE.Vector3) => boolean, elegida: Cuerpo | null, mando: number, calma: boolean, sombra: (p: THREE.Vector3) => void) {
      vel.subVectors(cam.position, ojo).divideScalar(Math.max(dt, 1e-3));
      if (primera || vel.length() > 12 || calma) vel.set(0, 0, 0); // un salto no es un paseo
      primera = false;
      ojo.copy(cam.position);
      vel.clampLength(0, 1).multiplyScalar(0.9);
      racha.lerp(vel, 1 - Math.exp(-(vel.lengthSq() > racha.lengthSq() ? 3 : 0.9) * dt));
      if (raton && !calma) rozar(raton, cam, Math.max(dt, 1e-3), libre); else previo.set(9, 9);

      const fuerza = racha.length();
      for (const c of cuerpos) {
        const d = c.clavo.distanceToSquared(ojo);
        if (!calma && c.min < c.max && (c.realce ? d < 36 : fuerza > 0.12 && d < 4)) despertar(c);
        if (c === elegida) despertar(c);
        if (c.realce) c.realce.value += ((c === elegida ? 1 : 0) - c.realce.value) * (1 - Math.exp(-4 * dt));
        if (c.saca) {
          c.fuera += ((c === elegida ? 1 : 0) - c.fuera) * (1 - Math.exp(-5 * dt));
          if (c !== elegida) { c.y = vuelta(c.y); if (c.fuera < 1e-3) c.fuera = 0; } // vuelve por el camino corto
        }
      }
      prisa = 0;
      if (!despiertos.size) return;

      resto = Math.min(resto + dt, 4 * PASO);
      for (; resto >= PASO; resto -= PASO) {
        reloj += PASO;
        for (const c of despiertos) integrar(c, c === elegida ? -mando + (calma ? 0 : 0.045 * Math.sin(reloj * 0.8)) : 0, calma);
        for (let k = 0; k < 2; k++) for (const c of [...despiertos]) { if (c.sig) chocar(c, c.sig); if (c.ant) chocar(c.ant, c); }
      }

      let n = 0;
      for (const c of despiertos) {
        const mov = energia(c), t = c.ranura < 0 ? 0 : tension(c);
        prisa = Math.max(prisa, Math.max(Math.abs(c.vx), Math.abs(c.vz), Math.abs(c.vy)) * c.largo, c.ranura < 0 ? 0 : Math.max(Math.abs(c.d[1]), Math.abs(c.d[3]), Math.abs(c.b[1]), Math.abs(c.b[3])));
        if (c.ranura >= 0 && t < 2e-4 && mov < 1e-3) { ranuras[c.ranura] = null; c.ranura = -1; c.d.fill(0); c.b.fill(0); c.m.fill(0); }
        if (c.ranura < 0 && mov < 1e-4 && c !== elegida && !c.fuera) { c.x = c.y = c.z = c.vx = c.vy = c.vz = 0; c.despierto = false; despiertos.delete(c); sombra(c.clavo); }
        else if (mov > 0.006 || t > 0.008) sombra(c.clavo);
        // Giro alrededor del punto de la barra, en los ejes de la propia prenda
        q.copy(c.ejes).multiply(q2.setFromEuler(e.set(c.x, c.y, c.z, 'YXZ'))).multiply(q2.copy(c.ejes).invert());
        giro.compose(c.saca ? v.copy(c.clavo).addScaledVector(c.saca, c.fuera) : c.clavo, q, uno).multiply(T.makeTranslation(-c.clavo.x, -c.clavo.y, -c.clavo.z));
        c.ahora.multiplyMatrices(giro, c.reposo);
        c.mover(giro);
      }
      for (const c of ranuras) if (c) {
        uniformes.uQuien.value[n].set(c.clavo.x, c.clavo.y, c.clavo.z, c.fibra.radio);
        uniformes.uToque.value[n].set(c.px, c.py, c.d[0], c.d[2]);
        uniformes.uArrastre.value[n++].set(c.b[0], c.b[2], c.m[0], c.m[2]);
      }
      uniformes.uVivas.value = n;
    },
  };
}
export type CuerpoColgado = Cuerpo;
export type Fisica = ReturnType<typeof crearFisica>;

/** Los metales de la prenda se mueven con ella. */
export const METAL = { herraje: mecer(int.herraje), cremallera: mecer(cremallera) };
