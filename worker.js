// Cloudflare Worker: calculadora del lado del servidor, sin scripts en el HTML.
export const PRECIO_M2 = 9500;
export const PRECIO_M2_MAYORISTA = 8000;
export const UMBRAL_CANTIDAD = 100;
export const PRECIO_COLOCACION_DESDE = 6000;
export const WHATSAPP = '5491157374882';

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numberFormat = new Intl.NumberFormat('es-AR', {maximumFractionDigits: 4});
const moneyFormat = new Intl.NumberFormat('es-AR', {style:'currency',currency:'ARS',maximumFractionDigits:0});

function positiveNumber(value) {
  const raw = String(value ?? '').trim();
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

  if (!valid) {
    return {
      valid: false, mode, installation,
      error: 'Ingresá una superficie válida mayor que cero (hasta 1.000.000 m²). Para largo × ancho, completá ambas medidas. Usá coma o punto decimal, sin separadores de miles.'
    };
  }

  const esMayorista = area >= UMBRAL_CANTIDAD;
  const unitPrice = esMayorista ? PRECIO_M2_MAYORISTA : PRECIO_M2;
  const total = Math.round(area * unitPrice * 100) / 100;
  const colocacionEst = Math.round(area * PRECIO_COLOCACION_DESDE);
  const areaText = numberFormat.format(area);
  const priceText = moneyFormat.format(total);
  const colocacionText = moneyFormat.format(colocacionEst);

  let message = `Hola Siempre Verde! Vengo de la web.\nSuperficie: ${areaText} m².`;
  if (mode === 'medidas') message += `\nMedidas: ${numberFormat.format(length)} m × ${numberFormat.format(width)} m.`;
  message += `\nModalidad: ${installation ? 'Compra + colocación (a cotizar)' : 'Solo compra de grama bahiana'}.`;
  message += `\nEstimado solo material: ${priceText} (${moneyFormat.format(unitPrice)}/m²${esMayorista ? ' - precio por cantidad desde 100 m²' : ''}).`;
  if (installation) {
    message += `\nReferencia preparación y colocación: desde ${colocacionText} (a partir de ${moneyFormat.format(PRECIO_COLOCACION_DESDE)}/m², según estado del terreno).`;
  }
  message += `\nLocalidad: ${location || 'A confirmar'}.\nQuisiera confirmar precio vigente, disponibilidad, envío${installation ? ' y si hace falta visita previa' : ''}.`;

  let note = `${areaText} m² × ${moneyFormat.format(unitPrice)}/m²${esMayorista ? ' (tarifa mayorista aplicada)' : ''}. `;
  note += installation
    ? `Preparación y colocación desde ${moneyFormat.format(PRECIO_COLOCACION_DESDE)}/m² (aprox. ${colocacionText} adicional, sujeto a evaluación del suelo). Envío a cotizar.`
    : 'No incluye preparación del suelo, colocación ni envío.';

  return {
    valid: true, mode, installation, area, total, areaText, priceText,
    quantity: esMayorista,
    href: `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`,
    note
  };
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
    html = html.replace(/(<strong id="res-m2">)[\s\S]*?(<\/strong>)/, '$1—$2')
               .replace(/(<p id="res-precio" class="total">)[\s\S]*?(<\/p>)/, '$1Revisá las medidas$2');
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
    return new Response(html, {
      headers: {
        'Content-Type':'text/html; charset=UTF-8',
        'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'strict-origin-when-cross-origin',
        'Content-Security-Policy':"default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self'; frame-src https://maps.google.com https://www.google.com; form-action 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'"
      }
    });
  }
};
