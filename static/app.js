const DIAS = {Lu:['Lunes','#1565c0'],Ma:['Martes','#c62828'],Mi:['Miércoles','#d35400'],Ju:['Jueves','#2e7d32'],Vi:['Viernes','#7b1fa2'],Sa:['Sábado','#6d4c41']};
const $ = s => document.querySelector(s);
const form = $('#form');

// IndexedDB: "clientes" es la copia local; "cola" los cambios sin enviar (uno por cliente)
const abrir = new Promise((ok, mal) => {
  const r = indexedDB.open('reparto', 1);
  r.onupgradeneeded = () => ['clientes','cola'].forEach(s => r.result.createObjectStore(s, {keyPath:'id'}));
  r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
});
async function tx(almacenes, fn) {
  const t = (await abrir).transaction(almacenes, 'readwrite');
  return new Promise((ok, mal) => {
    const pedido = fn(t);
    t.oncomplete = () => ok(pedido?.result); t.onerror = t.onabort = () => mal(t.error);
  });
}
const todos = s => tx([s], t => t.objectStore(s).getAll());

const mapa = L.map('mapa', {zoomControl:false}).setView([-34.6037,-58.3816], 13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap'}).addTo(mapa);
const capa = L.layerGroup().addTo(mapa);
const visibles = new Set(Object.keys(DIAS));
let clientes = [], marcas = {}, yo, punto, borrador, alConfirmar, seguir = true;

for (const [k,[nombre,color]] of Object.entries(DIAS)) {
  const b = document.createElement('button');
  b.textContent = k; b.id = 'dia' + k; b.title = nombre; b.style.setProperty('--c', color);
  b.setAttribute('aria-pressed', true);
  b.onclick = () => ver(k, !visibles.has(k));
  $('#dias').append(b);
  form.dia.add(new Option(nombre, k));
}
function ver(k, si) {
  si ? visibles.add(k) : visibles.delete(k);
  $('#dia' + k).setAttribute('aria-pressed', si); dibujar();
}

function whatsapp(tel) {
  let n = tel.replace(/\D/g, '').replace(/^00/, '').replace(/^54(9)?/, '').replace(/^0/, '');
  return n.length === 10 ? '549' + n : null;
}

function ficha(c) {
  const caja = document.createElement('div'); caja.className = 'ficha';
  for (const t of [c.nombre || 'Sin nombre', c.direccion, DIAS[c.dia][0]].filter(Boolean)) {
    const d = document.createElement('div'); d.textContent = t; caja.append(d);
  }
  const link = (texto, href, fn) => {
    const a = document.createElement('a'); a.textContent = texto; a.href = href;
    if (fn) a.onclick = e => { e.preventDefault(); fn(); }; else a.target = '_blank';
    caja.append(a);
  };
  const wa = whatsapp(c.telefono || '');
  if (wa) link('Avisar por WhatsApp', `https://wa.me/${wa}?text=` + encodeURIComponent(
    `Hola${c.nombre ? ' ' + c.nombre : ''}, somos Distribuidora Rodríguez. Te avisamos por el reparto: `));
  if (c.telefono) link('Llamar', 'tel:' + c.telefono);
  link('Cómo llegar', `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`);
  link('Editar', '#', () => abrirForm(c, c));
  link('Borrar', '#', () => confirm('¿Borrar este cliente?') && cambiar(c, 'del'));
  return caja;
}

function dibujar() {
  capa.clearLayers(); marcas = {};
  for (const c of clientes.filter(c => visibles.has(c.dia))) {
    const icon = L.divIcon({className:'', iconSize:[32,32], iconAnchor:[16,38], popupAnchor:[0,-36],
      html:`<div class="pin" style="background:${DIAS[c.dia][1]}"><b>${c.dia}</b></div>`});
    marcas[c.id] = L.marker([c.lat,c.lng], {icon}).bindPopup(() => ficha(c)).addTo(capa);
  }
}

const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
$('#buscar').oninput = e => {
  const palabras = plano(e.target.value).split(/\s+/).filter(Boolean);
  const hallados = palabras.length ? clientes.filter(c => {
    const t = plano(`${c.nombre} ${c.direccion}`); return palabras.every(p => t.includes(p));
  }).slice(0, 6) : [];
  $('#resultados').replaceChildren(...hallados.map(c => {
    const b = document.createElement('button');
    b.textContent = `${c.dia} · ${c.direccion || 'Sin dirección'} ${c.nombre}`;
    b.onclick = () => {
      $('#resultados').replaceChildren(); e.target.blur(); seguir = false;
      ver(c.dia, true); mapa.setView([c.lat,c.lng], 18); marcas[c.id].openPopup();
    };
    return b;
  }));
};

async function refrescar() { clientes = await todos('clientes'); dibujar(); estado(); }
async function estado(aviso) {
  const n = (await todos('cola')).length;
  $('#estado').textContent = [n ? `${n} pendiente(s)` : 'Sin pendientes',
    navigator.onLine ? '' : 'sin señal', aviso, yo ? `GPS ±${yo.precision} m` : 'sin GPS'].filter(Boolean).join(' | ');
}

async function cambiar(c, op = 'put') {
  await tx(['clientes','cola'], t => {
    const s = t.objectStore('clientes');
    op === 'del' ? s.delete(c.id) : s.put(c);
    t.objectStore('cola').put({id:c.id, op, data:c, v:Date.now() + Math.random()});
  });
  mapa.closePopup(); await refrescar(); sincronizar();
}

const api = (ruta, opciones = {}) => fetch('/api/clientes' + ruta, {...opciones,
  headers:{'Content-Type':'application/json', Authorization:'Bearer ' + localStorage.token}});

function pedirClave(mensaje = '') {
  $('#errorLogin').textContent = mensaje;
  if (!$('#login').open) $('#login').showModal();
}

let ocupado = false, repetir = false;
async function sincronizar() {
  if (!localStorage.token || !navigator.onLine) return estado();
  if (ocupado) { repetir = true; return; }
  ocupado = true;
  let aviso = '';
  const revisar = r => {
    if (r.status === 401) { delete localStorage.token; pedirClave('Clave incorrecta.'); throw Error('falta ingresar'); }
    return r;
  };
  try {
    for (const p of await todos('cola')) {
      const r = revisar(await (p.op === 'del' ? api('/' + p.id, {method:'DELETE'})
        : api('', {method:'POST', body:JSON.stringify(p.data)})));
      if (!r.ok) { aviso = 'error ' + r.status + ' al enviar'; continue; }
      // si se volvió a editar mientras se enviaba, queda en la cola
      await tx(['cola'], t => {
        const s = t.objectStore('cola'), q = s.get(p.id);
        q.onsuccess = () => q.result?.v === p.v && s.delete(p.id);
      });
    }
    const r = revisar(await api(''));
    if (!r.ok) throw Error('error ' + r.status + ' del servidor');
    const remotos = await r.json();
    await tx(['clientes','cola'], t => {
      const q = t.objectStore('cola').getAll();
      q.onsuccess = () => {
        const lista = new Map(remotos.map(c => [c.id, c]));
        q.result.forEach(p => p.op === 'del' ? lista.delete(p.id) : lista.set(p.id, p.data));
        const s = t.objectStore('clientes'); s.clear(); lista.forEach(c => s.put(c));
      };
    });
    clientes = await todos('clientes');
    if (!document.querySelector('.leaflet-popup')) dibujar();
  } catch (e) { aviso = e.message; }
  ocupado = false; estado(aviso);
  if (repetir) { repetir = false; sincronizar(); }
}

async function sugerirDireccion(pos) {
  const actual = borrador;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pos.lat}&lon=${pos.lng}`);
    const a = (await r.json()).address;
    if (actual === borrador && !form.direccion.value && a.road) form.direccion.value = `${a.road} ${a.house_number || ''}`.trim();
  } catch {}
}
function abrirForm(pos, datos = {}) {
  menu(false); form.reset(); mapa.closePopup();
  borrador = {id:datos.id || Date.now().toString(36) + Math.random().toString(36).slice(2), lat:pos.lat, lng:pos.lng};
  for (const k of ['dia','direccion','nombre','telefono']) if (datos[k]) form[k].value = datos[k];
  $('#coords').textContent = `${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}`;
  $('#hoja').showModal(); sugerirDireccion(pos);
}

function elegirPunto(fn, desde) {
  menu(false); mapa.closePopup(); seguir = false; alConfirmar = fn;
  if (desde) mapa.setView(desde, 18);
  for (const s of ['#mira','#barra']) $(s).hidden = false;
  for (const s of ['#mas','#centrar','#estado']) $(s).hidden = true;
}
function finPunto() {
  alConfirmar = null;
  for (const s of ['#mira','#barra']) $(s).hidden = true;
  for (const s of ['#mas','#centrar','#estado']) $(s).hidden = false;
}
$('#confirmar').onclick = () => { const fn = alConfirmar, p = mapa.getCenter().wrap(); finPunto(); fn(p); };
$('#cancelarPunto').onclick = finPunto;
mapa.on('click', e => alConfirmar && mapa.panTo(e.latlng));
mapa.on('contextmenu', e => !alConfirmar && abrirForm(e.latlng.wrap()));
mapa.on('dragstart', () => seguir = false);

function menu(si) { $('#menu').hidden = !si; $('#mas').setAttribute('aria-expanded', si); }
$('#mas').onclick = () => menu($('#menu').hidden);
$('#agregar').onclick = () => yo ? abrirForm(yo) : elegirPunto(abrirForm);
$('#elegir').onclick = () => elegirPunto(abrirForm);
$('#centrar').onclick = () => { seguir = true; if (yo) mapa.setView(yo, 17); };
$('#cancelar').onclick = () => $('#hoja').close();
$('#mover').onclick = () => {
  const datos = {...Object.fromEntries(new FormData(form)), id:borrador.id};
  $('#hoja').close();
  elegirPunto(p => abrirForm(p, datos), borrador);
};
form.onsubmit = () => {
  const c = {...borrador, ...Object.fromEntries(new FormData(form))};
  visibles.add(c.dia); $('#dia' + c.dia).setAttribute('aria-pressed', true);
  cambiar(c);
};

$('#formLogin').onsubmit = e => {
  e.preventDefault();
  localStorage.token = e.target.clave.value; e.target.reset(); $('#login').close(); sincronizar();
};
$('#sinConexion').onclick = () => $('#login').close();
$('#salir').onclick = async () => {
  menu(false);
  if ((await todos('cola')).length) return alert('Hay cambios sin sincronizar. Conectate antes de salir.');
  delete localStorage.token;
  await tx(['clientes'], t => t.objectStore('clientes').clear());
  await refrescar(); pedirClave();
};

navigator.geolocation?.watchPosition(({coords:c}) => {
  yo = {lat:c.latitude, lng:c.longitude, precision:Math.round(c.accuracy)};
  if (!punto) {
    punto = L.circleMarker(yo, {radius:9, color:'#fff', weight:3, fillColor:'#1a73e8', fillOpacity:1}).addTo(mapa);
    if (seguir) mapa.setView(yo, 17);
  }
  punto.setLatLng(yo); if (seguir) mapa.panTo(yo);
  estado();
}, () => { yo = null; estado(); }, {enableHighAccuracy:true, maximumAge:5000, timeout:20000});

addEventListener('online', sincronizar);
addEventListener('offline', () => estado());
document.addEventListener('visibilitychange', () => document.hidden || sincronizar());
setInterval(sincronizar, 60000);
navigator.serviceWorker?.register('/sw.js');
navigator.storage?.persist?.();
refrescar().then(() => localStorage.token ? sincronizar() : pedirClave());
