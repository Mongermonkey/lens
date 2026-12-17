'use strict';
/* LENS — free mode, reti neurali: creare una rete, modificarne struttura, pesi, bias e ingressi, e vederne i calcoli.
   Una rete: { x: [ingressi], layers: [{ W: [[…]], b: […], act }] }, con una riga di W per neurone (come nella card 1.4 di Reti neurali).
   L'ultimo strato è quello di uscita. Ogni foglio (R1, R2, …) contiene una rete; le reti restano salvate nel browser.
   Usa da app.js: $, fmtNum, parseAns, confirmDialog. La visibilità dipende dalle classi free / freeNet di <body> (network.css). */
(() => {
const MAXN = 8, MAXL = 6, MAXR = 9;   // neuroni (o ingressi) per strato, strati, reti
const KEY = { nets: 'tml.nets', free: 'tml.free' };
const ACTS = { relu: ['ReLU', z => Math.max(0, z)], sigmoid: ['sigmoide', z => 1 / (1 + Math.exp(-z))], tanh: ['tanh', Math.tanh], none: ['nessuna', z => z] };
const SUBD = '₀₁₂₃₄₅₆₇₈₉', sub = n => String(n).replace(/\d/g, d => SUBD[d]), SUP = ['', '¹', '²', '³', '⁴', '⁵', '⁶'];
const num = v => fmtNum(v).replace('-', '−'), par = v => v < 0 ? `(${num(v)})` : num(v);
const rnd = () => (1 + Math.floor(Math.random() * 3)) * (Math.random() < 0.5 ? -1 : 1);   // valore casuale: intero da −3 a 3, mai 0
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (text, fn, cls, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.addEventListener('click', fn); return b; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignora */ } };

// ---------------------------------------------------------------- reti pronte
const TEMPLATES = [
  ['Un neurone', '3 ingressi, 1 neurone', () => ({ x: [2, 3, 1], layers: [{ W: [[4, 1, -2]], b: [5], act: 'relu' }] })],
  ['Uno strato nascosto', '3 ingressi, 2 neuroni, 1 uscita', () => ({ x: [2, 3, 1], layers: [{ W: [[4, 1, -2], [1, -2, 3]], b: [5, -4], act: 'relu' }, { W: [[2, 3]], b: [1], act: 'none' }] })],
  ['Due strati nascosti', '2 ingressi, 3 e 2 neuroni, 1 uscita', () => ({ x: [1, 2], layers: [{ W: [[2, 1], [-1, 2], [1, -3]], b: [0, 1, 2], act: 'relu' }, { W: [[1, -1, 2], [2, 1, -1]], b: [1, -3], act: 'relu' }, { W: [[1, 2]], b: [-4], act: 'none' }] })],
];
const build = ns => ({ x: Array.from({ length: ns[0] }, (_, i) => i % 3 + 1),
  layers: ns.slice(1).map((n, k) => ({ W: Array.from({ length: n }, () => Array.from({ length: ns[k] }, rnd)), b: Array(n).fill(0), act: k === ns.length - 2 ? 'none' : 'relu' })) });

// ---------------------------------------------------------------- stato
const fin = a => Array.isArray(a) && a.length >= 1 && a.length <= MAXN && a.every(Number.isFinite);
const valid = n => !!n && fin(n.x) && Array.isArray(n.layers) && n.layers.length >= 1 && n.layers.length <= MAXL && n.layers.every((l, k) => l && fin(l.b) && Object.hasOwn(ACTS, l.act)
  && Array.isArray(l.W) && l.W.length === l.b.length && l.W.every(r => fin(r) && r.length === (k ? n.layers[k - 1].b.length : n.x.length)));
const st0 = load(KEY.nets, null), old = st0 && Array.isArray(st0.nets) ? st0.nets.filter(valid).slice(0, MAXR) : [];
const nets = old.length ? old : [TEMPLATES[1][2]()];
let cur = Math.min(Math.max(0, Math.trunc(+(st0 && st0.cur)) || 0), nets.length - 1);
const hist = new WeakMap(nets.map(n => [n, []]));   // annullamento: versioni precedenti di ogni rete
let sel = null;        // { k, i }: neurone i dello strato k; k = -1: ingressi
let tables = false;    // vista "Matrici" al posto del disegno
let live = [];         // testi calcolati, da aggiornare mentre si scrive un numero
const net = () => nets[cur], store = () => save(KEY.nets, { nets, cur });
const last = () => net().layers.length - 1;
function forward(n) {   // per ogni strato: valori ricevuti, z e risultati
  let a = n.x;
  return n.layers.map(l => { const inp = a, z = l.W.map((w, i) => w.reduce((s, v, j) => s + v * inp[j], l.b[i])); a = z.map(ACTS[l.act][1]); return { inp, z, a }; });
}
let calc = forward(net());
function remember() { const h = hist.get(net()); h.push(JSON.stringify(net())); if (h.length > 100) h.shift(); }
function fixSel() { if (!sel) return; const l = net().layers[sel.k]; if (sel.k >= 0 ? !l || sel.i >= l.b.length : sel.i >= net().x.length) sel = null; }
function change(fn) { remember(); fn(net()); fixSel(); renderAll(); store(); }
function undo() {
  const h = hist.get(net()); if (!h.length) return;
  Object.assign(net(), JSON.parse(h.pop())); fixSel(); renderAll(); store();
}
function addNet(n) { nets.push(n); hist.set(n, []); cur = nets.length - 1; sel = null; renderAll(); store(); }

// ---------------------------------------------------------------- nomi
const layerName = k => k < 0 ? 'Ingressi' : k === last() ? 'Strato di uscita' : last() === 1 ? 'Strato nascosto' : 'Strato nascosto ' + (k + 1);
const layerCls = k => k < 0 ? 'in' : k === last() ? 'out' : 'hid';
// con più strati nascosti il numero in alto, tra parentesi, è lo strato: h⁽²⁾₁ = primo neurone del secondo strato nascosto
function nodeName(k, i) {
  if (k < 0) return 'x' + sub(i + 1);
  if (k === last()) return 'ŷ' + (net().layers[k].b.length > 1 ? sub(i + 1) : '');
  return 'h' + (last() > 1 ? '⁽' + SUP[k + 1] + '⁾' : '') + sub(i + 1);
}
const matName = (s, k) => s + (last() ? sub(k + 1) : '');

// ---------------------------------------------------------------- modifica della struttura (i valori già presenti restano)
const resizeRow = (r, n) => Array.from({ length: n }, (_, j) => j < r.length ? r[j] : rnd());
function setCount(k, n) {   // k = -1: ingressi
  if (n < 1 || n > MAXN) return;
  change(t => {
    if (k < 0) t.x = Array.from({ length: n }, (_, i) => t.x[i] ?? 1);
    else { const l = t.layers[k], m = l.W[0].length; l.W = Array.from({ length: n }, (_, i) => l.W[i] || resizeRow([], m)); l.b = Array.from({ length: n }, (_, i) => l.b[i] ?? 0); }
    const nx = t.layers[k + 1]; if (nx) nx.W = nx.W.map(r => resizeRow(r, n));
  });
}
function addHidden() {   // subito prima dello strato di uscita
  if (net().layers.length >= MAXL) return;
  sel = null;
  change(t => { const o = t.layers.length - 1, m = t.layers[o].W[0].length, n = 2;
    t.layers.splice(o, 0, { W: Array.from({ length: n }, () => resizeRow([], m)), b: Array(n).fill(0), act: 'relu' });
    t.layers[o + 1].W = t.layers[o + 1].W.map(() => resizeRow([], n)); });
}
function removeHidden(k) {
  sel = null;
  change(t => { const m = t.layers[k].W[0].length; t.layers.splice(k, 1); t.layers[k].W = t.layers[k].W.map(r => resizeRow(r, m)); });
}
const fillAll = f => change(t => t.layers.forEach(l => { l.W = l.W.map(r => r.map(() => f())); l.b = l.b.map(() => f()); }));

// ---------------------------------------------------------------- caselle numeriche: il valore si applica mentre si scrive
function numInput(get, set, label) {
  const i = el('input', 'nnum'); i.type = 'text'; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.value = fmtNum(get()); i.setAttribute('aria-label', label);
  let fresh = true;
  i.addEventListener('focus', () => { fresh = true; i.select(); });
  i.addEventListener('input', () => {
    const v = parseAns(i.value), ok = Number.isFinite(v) && Math.abs(v) <= 1e6;
    i.classList.toggle('bad', !ok); i.title = ok ? '' : 'Scrivi un numero, per esempio −2 o 0,5';
    if (!ok || v === get()) return;
    if (fresh) { remember(); fresh = false; renderUndo(); }   // un solo annullamento per ogni volta che si entra nella casella
    set(v); calc = forward(net()); drawNet(); live.forEach(f => f()); store();
  });
  i.addEventListener('blur', () => { i.value = fmtNum(get()); i.classList.remove('bad'); i.title = ''; });
  i.addEventListener('keydown', e => {   // Invio: casella successiva
    if (e.key !== 'Enter') return; e.preventDefault();
    const all = [...i.closest('#netPanel, #netTables').querySelectorAll('input.nnum')]; (all[all.indexOf(i) + 1] || all[0]).focus();
  });
  return i;
}
const liveText = (tag, cls, f) => { const e = el(tag, cls), u = () => { e.textContent = f(); }; u(); live.push(u); return e; };

// ---------------------------------------------------------------- barra laterale e fogli
function renderSide() {
  const box = $('netLayers'); box.innerHTML = '';
  const row = (k, n) => {
    const r = el('div', 'nlayer'), h = el('div', 'nlh'); h.append(el('b', layerCls(k), layerName(k)));
    if (k >= 0 && k < last()) h.append(btn('×', () => removeHidden(k), 'ndel', 'Elimina ' + layerName(k).toLowerCase()));
    const c = el('div', 'nlc'), one = k < 0 ? 'ingresso' : 'neurone', many = k < 0 ? 'ingressi' : 'neuroni';
    const minus = btn('−', () => setCount(k, n - 1), '', 'Togli un ' + one), plus = btn('+', () => setCount(k, n + 1), '', 'Aggiungi un ' + one);
    minus.disabled = n <= 1; plus.disabled = n >= MAXN;
    c.append(minus, el('span', 'ncount', n), plus, el('span', 'nwhat', n === 1 ? one : many));
    r.append(h, c);
    if (k >= 0) {
      const s = el('select'), l = el('label', 'nact', 'attivazione ');
      Object.entries(ACTS).forEach(([v, [t]]) => { const o = el('option', '', t); o.value = v; s.append(o); });
      s.value = net().layers[k].act; s.addEventListener('change', () => change(t => { t.layers[k].act = s.value; }));
      l.append(s); r.append(l);
    }
    return r;
  };
  box.append(row(-1, net().x.length), ...net().layers.map((l, k) => row(k, l.b.length)));
  $('netAddLayer').disabled = net().layers.length >= MAXL;
  renderUndo();
}
function renderUndo() { $('netUndo').disabled = !hist.get(net()).length; }
function renderNetSheets() {
  const box = $('netSheets'); box.innerHTML = '';
  nets.forEach((_, i) => { const b = btn('R' + (i + 1), () => { if (i === cur) return; cur = i; sel = null; renderAll(); store(); }); b.classList.toggle('active', i === cur); box.append(b); });
  if (nets.length < MAXR) box.append(btn('+', () => addNet(build([2, 3, 1])), 'add', 'Aggiungi una rete'));
  $('netDel').disabled = nets.length <= 1;
  document.querySelectorAll('#netTpl button, #netCreate').forEach(b => { b.disabled = nets.length >= MAXR; });
}

// ---------------------------------------------------------------- disegno (SVG)
const svgEl = (tag, at, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(at || {}).forEach(([k, v]) => e.setAttribute(k, v)); if (text !== undefined) e.textContent = text; return e; };
function drawNet() {
  const svg = $('netSvg'), W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const n = net(), sizes = [n.x.length, ...n.layers.map(l => l.b.length)], foc = document.activeElement, fk = foc && svg.contains(foc) ? foc.dataset.k : null;
  svg.innerHTML = ''; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const defs = svgEl('defs');
  [['nTip', '#a3abb8'], ['nTipOn', '#e08a00']].forEach(([id, fill]) => { const m = svgEl('marker', { id, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 9, markerHeight: 9, orient: 'auto', markerUnits: 'userSpaceOnUse' }); m.append(svgEl('path', { d: 'M0 .8L8 4L0 7.2Z', fill })); defs.append(m); });
  const gE = svgEl('g'), gL = svgEl('g'), gN = svgEl('g'); svg.append(defs, gE, gL, gN);
  const TOP = 92, BOT = 30, gx = (W - 170) / (sizes.length - 1), x = q => 85 + gx * q, room = H - TOP - BOT;
  const step = c => Math.min(104, room / c), y = (q, i) => TOP + room / 2 + (i - (sizes[q] - 1) / 2) * step(sizes[q]);
  const rad = Math.max(12, Math.min(27, gx * 0.2, step(Math.max(...sizes)) * 0.33));
  const isOn = (k, i) => !!sel && sel.k === k && sel.i === i;
  const button = (g, label, fn) => { g.setAttribute('role', 'button'); g.setAttribute('aria-label', label); g.append(svgEl('title', {}, label)); g.addEventListener('click', fn); };
  // frecce: i pesi si scrivono tutti se c'è spazio, altrimenti solo per il neurone scelto (le sue frecce stanno sopra le altre)
  n.layers.forEach((l, k) => {
    const all = sizes[k] * sizes[k + 1] <= 12 && gx > 110;
    l.b.map((_, i) => i).sort((a, b) => isOn(k, a) - isOn(k, b)).forEach(i => l.W[i].forEach((w, j) => {
      const a = [x(k), y(k, j)], b = [x(k + 1), y(k + 1, i)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), on = isOn(k, i), at = r => [a[0] + dx * r / d, a[1] + dy * r / d];
      const g = svgEl('g', { class: 'nedge' + (on ? ' on' : ''), 'data-k': `e${k}.${i}.${j}` }), path = `M${at(rad + 2)}L${at(d - rad - 3)}`, go = () => select(k, i, j);
      button(g, `peso da ${nodeName(k - 1, j)} a ${nodeName(k, i)}: ${num(w)}`, go);
      g.append(svgEl('path', { d: path, class: 'hit' }), svgEl('path', { d: path, class: 'ln', 'marker-end': `url(#${on ? 'nTipOn' : 'nTip'})` }));
      gE.append(g);
      if (all || on) { const t = all ? 0.24 + 0.14 * (j % 3) : 0.4, lb = svgEl('text', { x: a[0] + dx * t, y: a[1] + dy * t + 4.5, class: 'nw' + (on ? ' on' : '') }, num(w)); lb.addEventListener('click', go); gL.append(lb); }
    }));
  });
  sizes.forEach((c, q) => { const k = q - 1, cls = layerCls(k);
    gN.append(svgEl('text', { x: x(q), y: 66, class: 'nhead ' + cls }, layerName(k).toLowerCase()));
    if (k >= 0) gN.append(svgEl('text', { x: x(q), y: 82, class: 'nsub' }, n.layers[k].act === 'none' ? 'senza attivazione' : ACTS[n.layers[k].act][0]));
    for (let i = 0; i < c; i++) {
      const v = k < 0 ? n.x[i] : calc[k].a[i], off = k >= 0 && n.layers[k].act === 'relu' && v === 0, s = num(v), cx = x(q), cy = y(q, i), go = () => select(k, i);
      const g = svgEl('g', { class: `nnode ${cls}${off ? ' off' : ''}${isOn(k, i) ? ' on' : ''}`, tabindex: 0, 'data-k': `n${k}.${i}` });
      button(g, `${nodeName(k, i)} = ${s}${off ? ' (neurone spento)' : ''}`, go);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      g.append(svgEl('circle', { cx, cy, r: rad }), svgEl('text', { x: cx, y: cy + 5, class: 'nval', style: `--fs: ${Math.max(8, Math.min(15, rad * 2.7 / Math.max(2.6, s.length)))}px` }, s));
      // il nome sta sotto il cerchio; se i neuroni sono fitti, di lato
      g.append(svgEl('text', step(c) >= rad * 2 + 20 ? { x: cx, y: cy + rad + 14, class: 'nname' } : { x: cx - rad - 5, y: cy + 4, class: 'nname side' }, nodeName(k, i)));
      if (k >= 0 && step(c) >= rad * 2 + 36) g.append(svgEl('text', { x: cx, y: cy - rad - 6, class: 'nbias' }, 'b = ' + num(n.layers[k].b[i])));
      gN.append(g);
    } });
  if (fk) { const f = svg.querySelector(`[data-k="${fk}"]`); if (f) f.focus({ preventScroll: true }); }
}

// ---------------------------------------------------------------- selezione e pannello in basso
function select(k, i, j) {   // j: peso da modificare subito
  sel = { k, i }; drawNet(); renderPanel();
  const f = $('netPanel').querySelector(`input[data-j="${k < 0 ? i : j}"]`); if (f) f.focus();
}
function deselect() { sel = null; drawNet(); renderPanel(); }
function renderPanel() {
  const box = $('netPanel'); box.innerHTML = ''; live = [];
  if (tables) { renderTables(); return; }
  const n = net();
  if (!sel) {
    const p = el('p', 'nhelp', 'Parametri della rete (tutti i pesi e i bias): '); p.append(el('b', '', n.layers.reduce((s, l) => s + l.b.length * (l.W[0].length + 1), 0)));
    box.append(el('h2', '', 'Modifica'), el('p', 'nhelp', 'Clicca un ingresso per cambiarne il valore, un neurone per cambiarne i pesi e il bias, una freccia per cambiare quel peso. I risultati si ricalcolano subito.'), p);
    if (last() > 1) box.append(el('p', 'nhelp', `Il numero in alto, tra parentesi, indica lo strato: ${nodeName(1, 0)} è il neurone 1 dello strato nascosto 2.`));
    return;
  }
  const { k, i } = sel, r = el('div', 'nfields');
  if (k < 0) {
    n.x.forEach((_, j) => { const f = el('label', 'nfield', nodeName(-1, j) + ' = '), inp = numInput(() => net().x[j], v => { net().x[j] = v; }, 'valore di ' + nodeName(-1, j)); inp.dataset.j = j; f.append(inp); r.append(f); });
    box.append(el('h2', '', 'Ingressi'), r); return;
  }
  const L = () => net().layers[k], name = nodeName(k, i), tx = v => (v < 0 ? ' − ' : ' + ') + num(Math.abs(v));
  L().W[i].forEach((_, j) => {   // peso · valore ricevuto = prodotto
    const f = el('div', 'nfield'), inp = numInput(() => L().W[i][j], v => { L().W[i][j] = v; }, 'peso da ' + nodeName(k - 1, j)); inp.dataset.j = j;
    f.append(el('span', 'ncap', 'peso da ' + nodeName(k - 1, j)), inp, liveText('span', 'ncalc', () => `· ${par(calc[k].inp[j])} = ${num(L().W[i][j] * calc[k].inp[j])}`)); r.append(f);
  });
  const f = el('div', 'nfield'); f.append(el('span', 'ncap', 'bias'), numInput(() => L().b[i], v => { L().b[i] = v; }, 'bias')); r.append(f);
  box.append(el('h2', '', `${layerName(k)} · neurone ${name}`), r,
    liveText('div', 'nform', () => { const ps = L().W[i].map((w, j) => w * calc[k].inp[j]); return `z = ${num(ps[0])}${ps.slice(1).map(tx).join('')}${tx(L().b[i])} = ${num(calc[k].z[i])}`; }),
    liveText('div', 'nform', () => L().act === 'none' ? `${name} = z = ${num(calc[k].a[i])}` : `${name} = ${ACTS[L().act][0]}(${num(calc[k].z[i])}) = ${num(calc[k].a[i])}${L().act === 'relu' && calc[k].a[i] === 0 ? '   (neurone spento)' : ''}`));
}

// ---------------------------------------------------------------- vista "Matrici": tutti i pesi e i bias, strato per strato
function renderTables() {
  const box = $('netTables'); box.innerHTML = '';
  const table = (title, rn, cn, cell) => {   // rn, cn: nomi di righe e colonne
    const d = el('div', 'ntab'), t = el('table'), h = el('tr'); h.append(el('th'), ...cn.map(c => el('th', '', c))); t.append(h);
    rn.forEach((nm, i) => { const r = el('tr'); r.append(el('th', '', nm), ...cn.map((_, j) => cell(i, j))); t.append(r); });
    d.append(el('div', 'ttl', title), t); return d;
  };
  const edit = (label, get, set) => (i, j) => { const c = el('td'); c.append(numInput(() => get(i, j), v => set(i, j, v), label(i, j))); return c; };
  const res = f => i => liveText('td', 'res', () => num(f(i)));
  const sec = (k, ...t) => { const s = el('div', 'nsec'), g = el('div', 'ntabs'); g.append(...t); s.append(el('h3', layerCls(k), layerName(k)), g); box.append(s); };
  const names = (k, c) => Array.from({ length: c }, (_, i) => nodeName(k, i)), xs = names(-1, net().x.length);
  sec(-1, table('x', xs, [''], edit(i => 'valore di ' + xs[i], i => net().x[i], (i, _, v) => { net().x[i] = v; })));
  net().layers.forEach((l, k) => {
    const L = () => net().layers[k], rows = names(k, l.b.length), cols = names(k - 1, l.W[0].length);
    sec(k, table(`${matName('W', k)} (pesi)`, rows, cols, edit((i, j) => `peso da ${cols[j]} a ${rows[i]}`, (i, j) => L().W[i][j], (i, j, v) => { L().W[i][j] = v; })),
      table(`${matName('b', k)} (bias)`, rows, [''], edit(i => 'bias di ' + rows[i], i => L().b[i], (i, _, v) => { L().b[i] = v; })),
      table('z', rows, [''], res(i => calc[k].z[i])), table(l.act === 'none' ? 'risultato' : ACTS[l.act][0] + '(z)', rows, [''], res(i => calc[k].a[i])));
  });
}
function setTables(on) {
  tables = on; $('netTables').hidden = !on; $('netPanel').hidden = on; $('netView').textContent = on ? 'Grafico' : 'Matrici'; renderPanel(); drawNet();
}
function renderAll() { calc = forward(net()); renderSide(); renderNetSheets(); renderPanel(); drawNet(); }

// ---------------------------------------------------------------- comandi
TEMPLATES.forEach(([name, desc, make]) => { const b = btn('', () => addNet(make()), 'ntpl'); b.append(el('b', '', name), el('small', '', desc)); $('netTpl').append(b); });
function createCustom() {
  const ns = $('netSizes').value.trim().split(/[\s,;]+/).filter(Boolean).map(Number), err = $('netErr');
  err.textContent = ns.length < 2 ? 'Servono almeno due numeri: gli ingressi e i neuroni di uscita.'
    : ns.length > MAXL + 1 ? `Al massimo ${MAXL} strati, oltre agli ingressi.`
    : ns.some(v => !Number.isInteger(v) || v < 1 || v > MAXN) ? `Ogni numero deve essere intero, da 1 a ${MAXN}.` : '';
  if (!err.textContent && nets.length < MAXR) addNet(build(ns));
}
$('netCreate').addEventListener('click', createCustom);
$('netSizes').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); createCustom(); } });
$('netAddLayer').addEventListener('click', addHidden);
$('netRand').addEventListener('click', () => fillAll(rnd));
$('netZero').addEventListener('click', () => fillAll(() => 0));
$('netOne').addEventListener('click', () => fillAll(() => 1));
$('netUndo').addEventListener('click', undo);
$('netView').addEventListener('click', () => setTables(!tables));
$('netSvg').addEventListener('click', e => { if (e.target === $('netSvg') && sel) deselect(); });   // clic sullo sfondo: nessuna selezione
$('netDel').addEventListener('click', async () => {
  if (nets.length <= 1) return;
  const name = 'R' + (cur + 1), target = net();
  const ok = await confirmDialog({ title: `Eliminare la rete ${name}?`, body: 'La rete e tutti i suoi valori vengono eliminati.', info: name + '  ·  ' + [target.x.length, ...target.layers.map(l => l.b.length)].join(' → '),
    note: cur < nets.length - 1 ? 'Le reti successive vengono rinumerate.' : '', warn: 'L\'operazione non si può annullare.', ok: 'Elimina', cancel: 'Annulla' });
  if (!ok || nets.length <= 1) return;
  nets.splice(nets.indexOf(target), 1); cur = Math.min(cur, nets.length - 1); sel = null; renderAll(); store();
});
document.addEventListener('keydown', e => {
  if (!document.body.matches('.free.freeNet:not(.home)') || document.querySelector('.dlg:not([hidden])')) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.closest('input, textarea')) { e.preventDefault(); undo(); }
  else if (e.key === 'Escape' && sel) deselect();
});
new ResizeObserver(drawNet).observe($('netStage'));

// scelta nella free mode: tensori | reti neurali
function setFree(m) {
  document.body.classList.toggle('freeNet', m === 'net'); save(KEY.free, m);
}
window.setFree = setFree;   // usata dalla dashboard
setFree(load(KEY.free, 'tensor') === 'net' ? 'net' : 'tensor');
renderAll();
})();
