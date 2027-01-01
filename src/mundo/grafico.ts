// Gráfico de la FLAG TEE, redibujado en vectores a partir de la ficha oficial. Coordenadas en una hoja de 1280 × 440.
import { pintarLogo } from '../proceduralTextures';

export const HOJA = { ancho: 1280, alto: 440 };
const LINEA = '#33373d', ROJO = '#f7444c', AZUL = '#2355a6';
const CUADROS = 'M95 90C78 116 50 128 52 156C56 204 82 236 78 276C75 302 86 312 97 324L470 262C486 268 496 296 514 295C528 276 556 190 586 98C552 90 528 76 494 76C462 74 446 56 412 58L150 108C136 128 116 128 108 120C106 108 100 100 95 90Z';
const CIFRAS = [
  'M326 51L304 92L212 116L203 146C262 134 296 156 288 194C282 228 262 250 242 264L106 314L124 270C166 256 206 242 214 218C220 194 180 200 120 224L154 98Z',
  'M276 142C296 90 342 46 390 47C432 50 444 86 426 122C408 156 372 184 340 216L428 190L404 250L240 303L258 240C302 196 358 150 368 120C374 96 352 92 334 124Z',
  'M544 57L488 252L424 262L383 301L398 250L424 244L462 136L432 146L446 92Z',
];
const CANTON = 'M602 88C640 68 692 76 730 104C728 132 700 152 700 190C700 214 700 228 696 240C704 254 722 262 738 256C720 294 672 306 630 292C590 279 562 250 520 252C546 200 574 138 602 88Z';
const VUELTA = 'M690 242C704 220 728 212 742 224C744 240 740 256 728 264C712 262 700 256 690 242Z';
const PANO = 'M744 67C806 62 832 128 900 131C962 136 1000 102 1086 117C1050 116 1016 128 1026 150C1044 168 1066 120 1130 122C1164 124 1190 138 1222 138C1168 150 1122 146 1088 176C1084 196 1122 166 1194 162C1158 180 1156 204 1124 218C1094 226 1084 250 1100 252C1128 248 1150 210 1224 222C1184 230 1160 236 1150 258C1164 262 1176 254 1188 250C1174 268 1172 288 1118 292C1056 292 1010 268 936 291C872 296 846 258 796 234C766 216 726 212 690 242C680 182 722 156 725 110C740 96 742 82 744 67Z';
const FRANJAS = ['M738 86C798 82 836 142 888 142', 'M716 130C764 118 800 150 846 172', 'M684 184C736 170 782 192 824 210', 'M956 152C1000 142 1030 112 1092 116', 'M940 194C1016 200 1090 130 1216 138', 'M880 254C990 262 1060 220 1176 206'];
const EMBLEMA = 'M812 230C814 180 852 142 908 135C930 131 950 134 968 131C961 172 950 202 920 226C892 248 862 250 846 264C826 256 812 246 812 230Z';
const GOTA = 'M1084 192C1056 184 1014 194 1014 216C1022 240 1064 226 1084 192Z';
const ESTRELLAS = [[619, 111], [657, 124], [698, 135], [598, 150], [636, 161], [676, 173], [579, 189], [617, 200], [658, 214], [560, 226], [598, 238], [637, 251], [680, 264]];

const estrella = (x: number, y: number, r: number, giro = -0.15) => {
  const p = new Path2D();
  for (let i = 0; i < 10; i++) { const a = giro - Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.42 : r; p.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  p.closePath();
  return p;
};

/** Pinta el gráfico completo con `ancho` píxeles desde (x, y). `letra` es el color del nombre: cambia con el de la camiseta. */
export function pintarBandera(c: CanvasRenderingContext2D, x: number, y: number, ancho: number, letra: string) {
  const pieza = (d: string, relleno: string | CanvasGradient, dentro?: () => void) => {
    const p = new Path2D(d);
    c.fillStyle = relleno; c.fill(p);
    if (dentro) { c.save(); c.clip(p); dentro(); c.restore(); }
    c.stroke(p);
  };
  c.save();
  c.translate(x, y); c.scale(ancho / HOJA.ancho, ancho / HOJA.ancho);
  c.strokeStyle = LINEA; c.lineWidth = 8; c.lineJoin = 'round';
  pieza(CUADROS, '#f6f6f4', () => {
    c.fillStyle = LINEA;
    for (let i = 0; i < 16; i++) for (let j = -2; j < 9; j++) if ((i + j) % 2) {
      // La bandera ondea: cada columna sube o baja y se inclina un poco
      const ola = (u: number) => 12 * Math.sin(u / 62), a = 44 + i * 35, b = a + 35, h = 62 + j * 33;
      c.beginPath(); c.moveTo(a, h + ola(a)); c.lineTo(b, h + ola(b)); c.lineTo(b + 5, h + 33 + ola(b)); c.lineTo(a + 5, h + 33 + ola(a)); c.fill();
    }
  });
  const sol = c.createLinearGradient(0, 120, 0, 236);
  sol.addColorStop(0, '#f8f8f6'); sol.addColorStop(0.35, '#f6f4c4'); sol.addColorStop(1, '#f5ec2c');
  for (const d of CIFRAS) pieza(d, sol);
  pieza(CANTON, AZUL, () => { c.fillStyle = '#ffffff'; for (const [ex, ey] of ESTRELLAS) c.fill(estrella(ex, ey, 14)); });
  pieza(PANO, '#f6f6f4', () => { c.strokeStyle = ROJO; c.lineWidth = 24; for (const d of FRANJAS) c.stroke(new Path2D(d)); });
  pieza(VUELTA, '#f6f6f4'); pieza(EMBLEMA, '#f6f6f4'); pieza(GOTA, '#f6f6f4');
  c.fillStyle = LINEA; c.fill(estrella(882, 198, 36, 0.25)); c.fill(new Path2D('M888 180C904 164 926 156 950 152C938 170 916 184 896 196Z'));
  pintarLogo(c, 623, 384, 912, letra);
  c.restore();
}
