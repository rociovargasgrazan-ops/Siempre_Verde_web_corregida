// Cloudflare Worker: calculadora del lado del servidor, sin scripts en el HTML.
// Editá el precio acá. Confirmá su vigencia comercial antes de publicar.
export const PRECIO_M2 = 9500;
export const UMBRAL_CANTIDAD = 50;
export const WHATSAPP = '5491157374882';
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numberFormat = new Intl.NumberFormat('es-AR', {maximumFractionDigits: 4});
const moneyFormat = new Intl.NumberFormat('es-AR', {style:'currency',currency:'ARS',maximumFractionDigits:2});
function positiveNumber(value) {
  const raw = String(value ?? '').trim();
  // Acepta coma o punto decimal; no acepta separadores de miles ni valores negativos.
  if (!/^\d+(?:[.,]\d{1,4})?$/.test(raw)) return null;
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 1000000 ? n : null;
}
export function calculate(params) {
  const mode = params.get('modo') === 'medidas' ? 'medidas' : 'm2';
  const installation = params.get('modalidad') === 'con-colocacion';
  const length = positiveNumber(params.get('largo'));
  const width = positiveNumber(params.get('ancho'));
  const direct = positiveNumber(params.get('metros'));
  const area = mode === 'm2' ? direct : length !== null && width !== null ? Number((length * width).toFixed(8)) : null;
  const valid = area !== null && area > 0 && area <= 1000000;
  const location = String(params.get('localidad') ?? '').trim().slice(0,100);
  if (!valid) return {valid:false,mode,installation,error:'Ingresá una superficie válida mayor que cero (hasta 1.000.000 m²). Para largo × ancho, completá ambas medidas. Usá coma o punto decimal, sin separadores de miles.'};
  const total = Math.round(area * PRECIO_M2 * 100) / 100;
  const areaText = numberFormat.format(area);
  const priceText = moneyFormat.format(total);
  let message = `Hola Siempre Verde! Vengo de la web.\nSuperficie: ${areaText} m².`;
  if (mode === 'medidas') message += `\nMedidas: ${numberFormat.format(length)} m × ${numberFormat.format(width)} m.`;
  message += `\nModalidad: ${installation ? 'Compra + colocación (a cotizar)' : 'Solo compra de grama bahiana'}.\nEstimado solo material: ${priceText} (${moneyFormat.format(PRECIO_M2)}/m²). No incluye preparación, colocación ni envío.`;
  message += `\nLocalidad: ${location || 'A confirmar'}.\nQuisiera confirmar precio vigente, disponibilidad y costo de envío${installation ? ', preparación y colocación' : ''}.`;
  if (area >= UMBRAL_CANTIDAD) message += '\n¿Hay un precio especial por cantidad?';
  return {valid:true,mode,installation,area,total,areaText,priceText,quantity:area>=UMBRAL_CANTIDAD,href:`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`,note:`${areaText} m² × ${moneyFormat.format(PRECIO_M2)}/m². ${installation ? 'La preparación y colocación se cotizan aparte; este importe NO es el total del servicio.' : 'No incluye preparación del suelo ni colocación.'} Envío a cotizar.`};
}
export function renderCalculator(html, params) {
  const result = calculate(params);
  for (const id of ['metros','largo','ancho','localidad']) {
    const value = params.get(id);
    if (value !== null) {
      const pattern = new RegExp(`(<input id="${id}"[^>]*?) value="[^"]*"`);
      if (pattern.test(html)) html = html.replace(pattern, (_, before) => `${before} value="${escapeHTML(value.slice(0,100))}"`);
      else html = html.replace(new RegExp(`(<input id="${id}"[^>]*)(>)`), (_, before, end) => `${before} value="${escapeHTML(value.slice(0,100))}"${end}`);
    }
  }
  html = html.replace(/(<input type="radio" name="modo" value="m2") checked/, '$1');
  html = html.replace(`name="modo" value="${result.mode}"`, `name="modo" value="${result.mode}" checked`);
  if (result.installation) html = html.replace('<option value="con-colocacion">','<option value="con-colocacion" selected>');
  if (!result.valid) {
    html = html.replace('<p id="calc-error" class="error" role="alert" hidden></p>', `<p id="calc-error" class="error" role="alert">${escapeHTML(result.error)}</p>`);
    html = html.replace(/(<strong id="res-m2">)[\s\S]*?(<\/strong>)/, '$1—$2').replace(/(<p id="res-precio" class="total">)[\s\S]*?(<\/p>)/, '$1Revisá las medidas$2');
    html = html.replace(/(<p id="nota-precio">)[\s\S]*?(<\/p>)/, '$1No se puede generar un estimado con esos valores.$2');
    html = html.replace(/<a id="btn-pedir-calc"[\s\S]*?<\/a>/, '<a class="button light" href="https://wa.me/5491157374882?text=Hola!%20Necesito%20ayuda%20para%20medir%20mi%20jard%C3%ADn." target="_blank" rel="noopener noreferrer">Consultar cómo medir el jardín ↗</a>');
    return html;
  }
  html = html.replace(/(<strong id="res-m2">)[\s\S]*?(<\/strong>)/, (_,a,b) => a+escapeHTML(result.areaText)+' m²'+b);
  html = html.replace(/(<p id="res-precio" class="total">)[\s\S]*?(<\/p>)/, (_,a,b) => a+escapeHTML(result.priceText)+b);
  html = html.replace(/(<p id="nota-precio">)[\s\S]*?(<\/p>)/, (_,a,b) => a+escapeHTML(result.note)+b);
  html = html.replace(/(<a id="btn-pedir-calc"[^>]*href=")[^"]*(")/, (_,a,b) => a+escapeHTML(result.href)+b);
  if (result.quantity) html = html.replace('id="aviso-mayorista" class="quantity-note" hidden','id="aviso-mayorista" class="quantity-note"');
  return html;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/', '/index.html','/calcular'].includes(url.pathname)) return env.ASSETS.fetch(request);
    const assetUrl = new URL('/index.html', url);
    const asset = await env.ASSETS.fetch(new Request(assetUrl));
    if (!asset.ok) return new Response('No se encontró index.html en los archivos del sitio.',{status:500});
    const params = url.pathname === '/calcular' ? url.searchParams : new URLSearchParams('modo=m2&metros=20&largo=5&ancho=4&modalidad=solo-venta');
    const html = renderCalculator(await asset.text(), params);
    return new Response(html, {headers:{'Content-Type':'text/html; charset=UTF-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self'; frame-src https://maps.google.com; form-action 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'"}});
  }
};
