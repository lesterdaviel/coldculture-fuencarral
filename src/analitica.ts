// Medición de uso, separada del motor: quien pinta solo llama a `registrar` y nunca espera por ella.
// Sin `VITE_GA4_ID` al compilar no sale nada del navegador ni se pide permiso. Con él, solo después de que el visitante acepte.
// Métricas, embudo y configuración: docs/analitica.md
export type Evento =
  | 'experience_start' | 'street_explored' | 'store_entered' | 'store_exited' | 'product_viewed' | 'product_rotated' | 'product_zoomed'
  | 'product_cta_clicked' | 'official_store_redirect' | 'experience_completed' | 'performance_error';
type Datos = Record<string, string | number | boolean>;

const ID: string | undefined = import.meta.env.VITE_GA4_ID, CLAVE = 'cc-medicion';
const vistos = new Set<Evento>();
/** Lo que ocurre antes de responder espera aquí; si la respuesta es no, se tira. */
let cola: [Evento, Datos][] = [], enviar: ((e: Evento, d: Datos) => void) | null = null;
const permitido = () => localStorage.getItem(CLAVE);

export function registrar(evento: Evento, datos: Datos = {}) {
  vistos.add(evento);
  dispatchEvent(new CustomEvent('cc:evento', { detail: { evento, ...datos } })); // para pruebas y para otras integraciones
  if (!ID || permitido() === 'no') return;
  if (enviar) enviar(evento, datos); else if (cola.length < 50) cola.push([evento, datos]);
}
/** Los que solo tienen sentido una vez por visita. */
export const registrarUnaVez = (evento: Evento, datos?: Datos) => { if (!vistos.has(evento)) registrar(evento, datos); };

function abrir() {
  const w = window as unknown as { dataLayer: unknown[] };
  w.dataLayer ??= [];
  function gtag(..._: unknown[]) { w.dataLayer.push(arguments); } // GA4 distingue `arguments` de una lista
  gtag('js', new Date());
  gtag('config', ID, { send_page_view: true, allow_google_signals: false, allow_ad_personalization_signals: false });
  enviar = (e, d) => gtag('event', e, d);
  for (const [e, d] of cola) enviar(e, d);
  cola = [];
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ID!)}`;
  document.head.append(s);
}

/** Pide permiso una sola vez, o arranca si ya se dio. Se llama con la experiencia en marcha, cuando ya no compite con la carga. */
export function prepararMedicion() {
  if (!ID || permitido() === 'no') return;
  if (permitido() === 'si') return abrir();
  const aviso = document.createElement('section');
  aviso.className = 'medicion';
  aviso.setAttribute('aria-label', 'Medición de uso');
  aviso.innerHTML = `<p>¿Podemos medir qué se visita, con Google Analytics? Usa cookies. Si prefieres que no, todo funciona igual.</p>
    <button type="button" value="no">No medir</button><button type="button" value="si">Aceptar</button>`;
  aviso.addEventListener('click', (e) => {
    const v = (e.target as HTMLButtonElement).value;
    if (!v) return;
    localStorage.setItem(CLAVE, v);
    aviso.remove();
    if (v === 'si') abrir(); else cola = [];
  });
  document.body.append(aviso);
}
