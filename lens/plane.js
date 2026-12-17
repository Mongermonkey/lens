'use strict';
/* LENS — piano cartesiano 2D per le lezioni sulle card geometriche (norme, angoli, proiezioni,
   span, basi, trasformazioni lineari, determinante, autovettori…).

   Una scena del piano è un oggetto:
     { range: 6,                                   // semiampiezza visibile (unità del piano)
       pts: { v: { at: [3, 4], col: '#2563eb' } }, // punte trascinabili (st.v = [x, y])
       vals: { a: 3 },                             // altri valori di stato (cursori, matrici, interruttori)
       snap: 1,                                    // passo della griglia di aggancio durante il trascinamento (default 1)
       ctl: [ … ],                                 // controlli sotto il grafico (vedi planeControls)
       draw(P, st),                                // disegno: P offre arrow, line, poly, text, …
       info(st) → html,                            // riquadro informativo in alto a sinistra ($…$ = KaTeX)
       foot(st) → html }                           // testo dinamico sotto il grafico ($…$ = KaTeX)

   Le etichette (di arrow, text, arc e labels) non vengono disegnate subito: si accodano e, finito il
   disegno, labelsFlush le piazza in modo che non si sovrappongano tra loro né a frecce e linee.
*/

// testo con formule tra $…$ → HTML con KaTeX (usato anche dalle lezioni)
function texify(s) {
  if (!s) return '';
  return String(s).replace(/\$\$([\s\S]+?)\$\$|\$((?:\\.|[^$\\])+?)\$/g, (m, d, i) => {
    try { return katex.renderToString(d || i, { displayMode: !!d, throwOnError: false }); } catch (e) { return m; }
  });
}
function renderTexIn(root) {
  root.querySelectorAll('.tex').forEach(e => {
    if (e.dataset.done) return;
    try { katex.render(e.textContent, e, { displayMode: e.dataset.display === '1', throwOnError: false }); } catch (err) { /* lascia il testo */ }
    e.dataset.done = '1';
  });
}

const PL = { scene: null, st: null, drag: null, hover: null, W: 0, H: 0, sc: 40, cx: 0, cy: 0, anim: null,
  lq: [], segs: [],
  exp: new Set() };   // calcoli espansi sotto il grafico (vedi fcalc in lessons.js)   // etichette in coda e segmenti (px) da non coprire, raccolti durante il disegno
const pcv = document.getElementById('plane'), pctx = pcv.getContext('2d');
const PCOL = { a: '#2563eb', b: '#dc2626', c: '#16a34a', d: '#9333ea', e: '#e08a00', grid: '#e6e9ef', axis: '#8a94a3', text: '#1f2933' };

const toS = p => [PL.cx + p[0] * PL.sc, PL.cy - p[1] * PL.sc];
const toW = (x, y) => [(x - PL.cx) / PL.sc, (PL.cy - y) / PL.sc];
const v2 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  mul: (a, s) => [a[0] * s, a[1] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1],
  len: a => Math.hypot(a[0], a[1]), cross: (a, b) => a[0] * b[1] - a[1] * b[0],
  mv: (M, x) => [M[0][0] * x[0] + M[0][1] * x[1], M[1][0] * x[0] + M[1][1] * x[1]],
  det: M => M[0][0] * M[1][1] - M[0][1] * M[1][0],
  lerpM: (M, t) => [[1 + (M[0][0] - 1) * t, M[0][1] * t], [M[1][0] * t, 1 + (M[1][1] - 1) * t]],
};
const fmt = (x, d = 2) => { const r = Math.round(x * 10 ** d) / 10 ** d; return Object.is(r, -0) ? '0' : String(r); };
const fv = v => `(${fmt(v[0])}, ${fmt(v[1])})`;

// ---------------------------------------------------------------- primitive di disegno (coordinate del piano)
const P = {
  line(a, b, col, o = {}) {
    const A = toS(a), B = toS(b);
    if (!o.noSeg) PL.segs.push([A, B]);
    pctx.save(); pctx.strokeStyle = col; pctx.lineWidth = o.w || 1.6; pctx.globalAlpha = o.alpha ?? 1;
    if (o.dash) pctx.setLineDash(o.dash);
    pctx.beginPath(); pctx.moveTo(A[0], A[1]); pctx.lineTo(B[0], B[1]); pctx.stroke(); pctx.restore();
  },
  // retta per il punto p con direzione d, estesa oltre i bordi
  infLine(d, col, o = {}, p = [0, 0]) {
    const m = v2.len(d); if (m < 1e-9) return;
    const u = v2.mul(d, 100 / m);
    P.line(v2.sub(p, u), v2.add(p, u), col, o);
  },
  arrow(a, b, col, lab, o = {}) {
    const A = toS(a), B = toS(b), dx = B[0] - A[0], dy = B[1] - A[1], m = Math.hypot(dx, dy);
    pctx.save(); pctx.globalAlpha = o.alpha ?? 1;
    if (m > 1) {
      const ux = dx / m, uy = dy / m, hl = Math.min(12, m * 0.45), w = o.w || 2.6;
      pctx.strokeStyle = col; pctx.lineWidth = w; pctx.lineCap = 'round';
      if (o.dash) pctx.setLineDash(o.dash);
      pctx.beginPath(); pctx.moveTo(A[0], A[1]); pctx.lineTo(B[0] - ux * hl * 0.8, B[1] - uy * hl * 0.8); pctx.stroke();
      pctx.setLineDash([]);
      pctx.fillStyle = col; pctx.beginPath();
      pctx.moveTo(B[0], B[1]);
      pctx.lineTo(B[0] - ux * hl - uy * hl * 0.45, B[1] - uy * hl + ux * hl * 0.45);
      pctx.lineTo(B[0] - ux * hl + uy * hl * 0.45, B[1] - uy * hl - ux * hl * 0.45);
      pctx.closePath(); pctx.fill();
    }
    pctx.restore();
    if (m > 1 && !o.noSeg) PL.segs.push([A, B]);
    if (lab) {
      // preferita: a metà, dal lato labSide; poi l'altro lato, altri punti lungo la freccia, oltre la punta
      const n = m || 1, nx = -dy / n, ny = dx / n, side = o.labSide ?? 1, off0 = o.labOff ?? 14;
      P.labels([{ text: lab, col, size: o.labSize || 15, pri: 1, cands: (w, h) => {
        const off = off0 + Math.abs(nx) * (w / 2 - 6) + Math.abs(ny) * (h / 2 - 6), res = [];
        for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) for (const sd of [side, -side]) for (const f of [1, 1.7])
          res.push([A[0] + dx * t + nx * off * sd * f, A[1] + dy * t + ny * off * sd * f]);
        const ux = dx / n, uy = dy / n;
        res.push([B[0] + ux * (w / 2 + 8), B[1] + uy * (h / 2 + 8)]);
        return res;
      } }]);
    }
  },
  poly(pts, fill, stroke, o = {}) {
    if (pts.length < 2) return;
    pctx.save(); pctx.globalAlpha = o.alpha ?? 1;
    pctx.beginPath(); pts.map(toS).forEach((q, i) => i ? pctx.lineTo(q[0], q[1]) : pctx.moveTo(q[0], q[1])); pctx.closePath();
    if (fill) { pctx.fillStyle = fill; pctx.fill(); }
    if (stroke) { pctx.strokeStyle = stroke; pctx.lineWidth = o.w || 1.4; if (o.dash) pctx.setLineDash(o.dash); pctx.stroke(); }
    pctx.restore();
  },
  circle(c, r, col, o = {}) {
    const C = toS(c);
    pctx.save(); pctx.strokeStyle = col; pctx.lineWidth = o.w || 1.4; pctx.globalAlpha = o.alpha ?? 1;
    if (o.dash) pctx.setLineDash(o.dash);
    pctx.beginPath(); pctx.arc(C[0], C[1], r * PL.sc, 0, 2 * Math.PI);
    if (o.fill) { pctx.fillStyle = o.fill; pctx.fill(); }
    pctx.stroke(); pctx.restore();
  },
  point(p, col, r = 4.5) {
    const C = toS(p);
    pctx.save(); pctx.fillStyle = col; pctx.strokeStyle = '#fff'; pctx.lineWidth = 2;
    pctx.beginPath(); pctx.arc(C[0], C[1], r, 0, 2 * Math.PI); pctx.fill(); pctx.stroke(); pctx.restore();
  },
  textS(q, s, col, size = 14, align = 'center') {
    pctx.save(); pctx.font = `700 ${size}px "Segoe UI", sans-serif`; pctx.textAlign = align; pctx.textBaseline = 'middle';
    pctx.lineWidth = 4; pctx.strokeStyle = 'rgba(255,255,255,0.92)'; pctx.lineJoin = 'round';
    pctx.strokeText(s, q[0], q[1]); pctx.fillStyle = col; pctx.fillText(s, q[0], q[1]); pctx.restore();
  },
  // testo nel piano: preferito in p (+ off px), altrimenti nella posizione libera più vicina
  text(p, s, col, size = 14, off = [0, 0]) {
    const q = toS(p), c = [q[0] + off[0], q[1] + off[1]];
    P.labels([{ text: s, col, size, pri: 2, cands: (w, h) => [c, ...ringAround(c, -Math.PI / 2, w, h, 4)] }]);
  },
  // arco dell'angolo tra le direzioni d1 e d2 (verso antiorario da d1, per al massimo 180°)
  arc(c, d1, d2, r, col, lab) {
    const C = toS(c), a1 = Math.atan2(d1[1], d1[0]), a2 = Math.atan2(d2[1], d2[0]);
    let da = a2 - a1; while (da <= -Math.PI) da += 2 * Math.PI; while (da > Math.PI) da -= 2 * Math.PI;
    pctx.save(); pctx.strokeStyle = col; pctx.lineWidth = 1.8; pctx.fillStyle = col; pctx.globalAlpha = 0.9;
    pctx.beginPath(); pctx.arc(C[0], C[1], r, -a1, -(a1 + da), da > 0); pctx.stroke();
    pctx.globalAlpha = 0.12; pctx.beginPath(); pctx.moveTo(C[0], C[1]); pctx.arc(C[0], C[1], r, -a1, -(a1 + da), da > 0); pctx.fill();
    pctx.restore();
    if (lab) P.labels([{ text: lab, col, size: 13, pri: 2, cands: () => [14, 26, 38].flatMap(e => [0, 0.25, -0.25].map(f => {
      const t = a1 + da * (0.5 + f); return [C[0] + Math.cos(t) * (r + e), C[1] - Math.sin(t) * (r + e)]; })) }]);
  },
  rightAngle(c, d1, d2, col) {
    const s = 0.32 / Math.max(1e-9, 1), u = v2.mul(d1, s / v2.len(d1)), w = v2.mul(d2, s / v2.len(d2));
    if (!isFinite(u[0]) || !isFinite(w[0])) return;
    P.poly([c, v2.add(c, u), v2.add(v2.add(c, u), w), v2.add(c, w)], null, col, { w: 1.4 });
  },
  // griglia trasformata: rette parallele alle colonne di M (M = identità → griglia normale)
  gridT(M, col, o = {}) {
    const a = [M[0][0], M[1][0]], b = [M[0][1], M[1][1]], K = 14;
    for (let k = -K; k <= K; k++) {
      P.infLine(b, col, { w: k ? 1 : 1.6, alpha: o.alpha ?? 1, noSeg: true }, v2.mul(a, k));
      P.infLine(a, col, { w: k ? 1 : 1.6, alpha: o.alpha ?? 1, noSeg: true }, v2.mul(b, k));
    }
  },
  // accoda etichette: [{ text, col, size, pri (1 = più importante), own (segmento da ignorare),
  // cands(w, h) → posizioni candidate (px, centro), dalla preferita }]; segs: altri segmenti (px) da non coprire
  labels(items, segs = []) { PL.lq.push(...items); PL.segs.push(...segs); },
  fillAll(col) { pctx.save(); pctx.fillStyle = col; pctx.fillRect(0, 0, PL.W, PL.H); pctx.restore(); },
};

// posizioni candidate su due anelli attorno a q (px), a partire dalla direzione ang (radianti, schermo)
function ringAround(q, ang, w, h, gap = 10) {
  return [0, 35, -35, 70, -70, 110, -110, 150, -150, 180].flatMap(dg => [1, 1.8].map(f => {
    const t = ang + dg * Math.PI / 180; return [q[0] + Math.cos(t) * (w / 2 + gap) * f, q[1] + Math.sin(t) * (h / 2 + gap) * f]; }));
}
// piazza le etichette in coda: per ognuna (in ordine di priorità) la prima candidata libera, o la meno peggio,
// tenendo conto di bordo, etichette già piazzate e segmenti (rettangolo-segmento con il ritaglio di Liang–Barsky)
function labelsFlush(block = []) {
  const placed = [...block], pad = 3;   // block: rettangoli (px) già occupati
  const segHits = ([A, B], r) => {
    let t0 = 0, t1 = 1; const dx = B[0] - A[0], dy = B[1] - A[1];
    for (const [pp, qq] of [[-dx, A[0] - r[0]], [dx, r[2] - A[0]], [-dy, A[1] - r[1]], [dy, r[3] - A[1]]]) {
      if (Math.abs(pp) < 1e-12) { if (qq < 0) return false; continue; }
      const t = qq / pp; if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  };
  const items = PL.lq.map((it, i) => ({ it, i })).sort((x, y) => (x.it.pri ?? 2) - (y.it.pri ?? 2) || x.i - y.i).map(x => x.it);
  for (const it of items) {
    const size = it.size || 14;
    pctx.save(); pctx.font = `700 ${size}px "Segoe UI", sans-serif`; const w = pctx.measureText(it.text).width + 2 * pad; pctx.restore();
    const h = size + 2 * pad;
    let best = null, bestR = null, bestScore = Infinity;
    it.cands(w, h).forEach((q, i) => {
      const r = [q[0] - w / 2, q[1] - h / 2, q[0] + w / 2, q[1] + h / 2];
      let sc = i * 0.01;
      if (r[0] < 2 || r[1] < 2 || r[2] > PL.W - 2 || r[3] > PL.H - 2) sc += 100;
      for (const o of placed) if (r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) sc += 50;
      for (const sg of PL.segs) if (sg !== it.own && segHits(sg, r)) sc += 20;
      if (sc < bestScore) { bestScore = sc; best = q; bestR = r; }
    });
    if (!best) continue;
    placed.push(bestR); P.textS(best, it.text, it.col, size);
  }
  PL.lq = [];
}

function drawGrid() {
  const r = Math.ceil(Math.max(PL.W, PL.H) / PL.sc / 2) + 1;
  pctx.save(); pctx.lineWidth = 1; pctx.strokeStyle = PCOL.grid;
  for (let k = -r; k <= r; k++) {
    const [x] = toS([k, 0]), [, y] = toS([0, k]);
    pctx.beginPath(); pctx.moveTo(x, 0); pctx.lineTo(x, PL.H); pctx.stroke();
    pctx.beginPath(); pctx.moveTo(0, y); pctx.lineTo(PL.W, y); pctx.stroke();
  }
  const [ox, oy] = toS([0, 0]);
  pctx.strokeStyle = PCOL.axis; pctx.lineWidth = 1.4;
  pctx.beginPath(); pctx.moveTo(0, oy); pctx.lineTo(PL.W, oy); pctx.moveTo(ox, 0); pctx.lineTo(ox, PL.H); pctx.stroke();
  pctx.fillStyle = PCOL.axis; pctx.font = '11px "Segoe UI", sans-serif'; pctx.textAlign = 'center'; pctx.textBaseline = 'top';
  const step = PL.sc < 26 ? 2 : 1;
  for (let k = -r; k <= r; k++) if (k && k % step === 0) {
    const [x] = toS([k, 0]); pctx.fillText(String(k), x, oy + 3);
    const [, y] = toS([0, k]); pctx.textAlign = 'right'; pctx.fillText(String(k), ox - 4, y - 6); pctx.textAlign = 'center';
  }
  pctx.restore();
}

function planeDraw() {
  if (!PL.scene) return;
  pctx.clearRect(0, 0, PL.W, PL.H);
  drawGrid();
  PL.lq = []; PL.segs = [];
  try { PL.scene.draw(P, PL.st); } catch (e) { console.error(e); }
  // maniglie delle punte trascinabili
  for (const [k, d] of Object.entries(PL.scene.pts || {})) {
    if (d.hidden && d.hidden(PL.st)) continue;
    const q = toS(PL.st[k]), on = PL.hover === k || (PL.drag && PL.drag.k === k);
    pctx.save(); pctx.fillStyle = d.col; pctx.globalAlpha = on ? 0.3 : 0.15;
    pctx.beginPath(); pctx.arc(q[0], q[1], on ? 13 : 10, 0, 2 * Math.PI); pctx.fill(); pctx.restore();
  }
  const info = document.getElementById('planeInfo');
  if (PL.scene.info) { info.hidden = false; info.innerHTML = texify(PL.scene.info(PL.st)); } else info.hidden = true;
  // le etichette evitano anche il riquadro informativo
  const block = [], c = pcv.getBoundingClientRect(), ov = document.getElementById('planeOv');
  for (const el of [info.hidden ? null : info, ov && ov.firstChild ? ov : null]) if (el) {
    const r = el.getBoundingClientRect(); block.push([r.left - c.left - 4, r.top - c.top - 4, r.right - c.left + 4, r.bottom - c.top + 4]); }
  try { labelsFlush(block); } catch (e) { console.error(e); }
  // testo dinamico sotto il grafico (nella didascalia della scena)
  const foot = document.getElementById('planeFoot');
  if (foot && PL.scene.foot) {
    foot.innerHTML = texify(PL.scene.foot(PL.st));
    // calcoli espansi: una sola riga; se non ci stanno, si rimpicciolisce il testo (stessa scala per tutti)
    const open = [...foot.querySelectorAll('.pcalc.open')];
    if (open.length) {
      const s = Math.min(1, ...open.map(el => (el.clientWidth - 14) / Math.max(1, el.scrollWidth - 14)));
      if (s < 1) open.forEach(el => el.style.fontSize = Math.max(55, Math.floor(s * 98)) + '%');
    }
    // l'altezza può solo crescere: se il testo si accorcia il grafico non si ridimensiona (e lo zoom non cambia)
    // lo spazio in più va sopra il testo, così sotto resta sempre lo stesso margine dal fondo pagina
    foot.style.paddingTop = '';
    const h = foot.offsetHeight, lock = Math.max(h, +foot.dataset.lock || 0);
    foot.dataset.lock = lock; if (lock > h) foot.style.paddingTop = (lock - h) + 'px';
  }
}
// clic su "(…)" o su un calcolo aperto: espande / riduce; l'altezza sotto il grafico si ricalcola
document.addEventListener('click', e => {
  const t = e.target.closest('#planeFoot [data-k]'); if (!t) return;
  const k = t.dataset.k; PL.exp.has(k) ? PL.exp.delete(k) : PL.exp.add(k);
  const foot = document.getElementById('planeFoot'); if (foot) foot.dataset.lock = 0;
  planeRequest();
});
let planeRaf = false;
function planeRequest() { if (planeRaf) return; planeRaf = true; requestAnimationFrame(() => { planeRaf = false; planeDraw(); }); }
function planeResize() {
  if (pcv.hidden) return;
  const r = pcv.parentElement.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  pcv.width = Math.round(r.width * dpr); pcv.height = Math.round(r.height * dpr);
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  PL.W = r.width; PL.H = r.height;
  const range = (PL.scene && PL.scene.range) || 6;
  PL.sc = Math.min(PL.W, PL.H) / (2 * range);
  const c = (PL.scene && PL.scene.center) || [0, 0];
  PL.cx = PL.W / 2 - c[0] * PL.sc; PL.cy = PL.H / 2 + c[1] * PL.sc;
  planeDraw();
}
new ResizeObserver(planeResize).observe(pcv.parentElement);

// trascinamento delle punte
function pickPt(x, y) {
  let best = null, bd = 16;
  for (const [k, d] of Object.entries((PL.scene && PL.scene.pts) || {})) {
    if (d.hidden && d.hidden(PL.st)) continue;
    const q = toS(PL.st[k]), dd = Math.hypot(q[0] - x, q[1] - y);
    if (dd < bd) { bd = dd; best = k; }
  }
  return best;
}
pcv.addEventListener('pointerdown', e => {
  const k = pickPt(e.offsetX, e.offsetY);
  if (!k) return;
  PL.drag = { k }; pcv.setPointerCapture(e.pointerId); pcv.classList.add('drag');
});
pcv.addEventListener('pointermove', e => {
  if (PL.drag) {
    const s = PL.scene.snap ?? 1;   // solo coordinate intere: niente punte su valori come 2.5
    let p = toW(e.offsetX, e.offsetY);
    if (s) p = p.map(v => Math.round(v / s) * s);
    const lim = (PL.scene.range || 6) * 2;
    p = p.map(v => Math.max(-lim, Math.min(lim, v)));
    PL.st[PL.drag.k] = p;
    if (PL.scene.onChange) PL.scene.onChange(PL.st, PL.drag.k);
    planeRequest(); syncControls();
    return;
  }
  const k = pickPt(e.offsetX, e.offsetY);
  if (k !== PL.hover) { PL.hover = k; pcv.style.cursor = k ? 'grab' : 'default'; planeRequest(); }
});
pcv.addEventListener('pointerup', () => { PL.drag = null; pcv.classList.remove('drag'); planeRequest(); });

// ---------------------------------------------------------------- controlli sotto il grafico
// tipi: { type: 'slider', key, min, max, step, label }      cursore numerico
//       { type: 'presets', label, items: [{ label, set }] }  pulsanti che impostano più valori di stato
//       { type: 'matrix', key, label }                       matrice 2×2 modificabile
//       { type: 'morph', key, label }                        cursore 0…1 con pulsante ▶ (anima la trasformazione)
//       { type: 'toggle', key, label }                       interruttore
//       overlay: true (su presets) → i pulsanti vanno sul grafico, in basso a sinistra
//       il pulsante 'reset esempio' (in basso a sinistra) è aggiunto da solo; noReset: true sulla scena lo toglie
let ctlBox = null;
// pulsanti sopra il grafico, in basso a sinistra (controlli con overlay: true)
function planeOverlay() {
  let ov = document.getElementById('planeOv');
  if (!ov) { ov = document.createElement('div'); ov.id = 'planeOv'; pcv.parentElement.appendChild(ov); }
  return ov;
}
function planeControls(box) {
  ctlBox = box; box.innerHTML = '';
  const ov = planeOverlay(); ov.innerHTML = '';
  for (const c of PL.scene.ctl || []) {
    const row = document.createElement('div'); row.className = 'pctl';
    if (c.label) { const l = document.createElement('span'); l.className = 'plab'; l.innerHTML = texify(c.label); row.appendChild(l); }
    if (c.type === 'slider' || c.type === 'morph') {
      if (c.type === 'morph') {
        const b = document.createElement('button'); b.textContent = '▶'; b.className = 'play';
        b.addEventListener('click', () => planeMorph(c.key));
        row.appendChild(b);
      }
      const i = document.createElement('input'); i.type = 'range';
      i.min = c.min ?? 0; i.max = c.max ?? 1; i.step = c.step ?? 0.01; i.value = PL.st[c.key]; i.dataset.key = c.key;
      i.addEventListener('input', () => { PL.anim = null; PL.st[c.key] = +i.value; changed(); });
      const o = document.createElement('output'); o.dataset.out = c.key;
      row.appendChild(i); row.appendChild(o);
    } else if (c.type === 'presets') {
      c.items.forEach(it => {
        const b = document.createElement('button'); b.innerHTML = texify(it.label);
        b.addEventListener('click', () => {
          for (const [k, v] of Object.entries(it.set)) PL.st[k] = JSON.parse(JSON.stringify(v));
          if (it.morph) { PL.st[it.morph] = 0; planeMorph(it.morph); }
          changed(true);
        });
        row.appendChild(b);
      });
    } else if (c.type === 'matrix') {
      const g = document.createElement('div'); g.className = 'pmat';
      for (let r = 0; r < 2; r++) for (let q = 0; q < 2; q++) {
        const i = document.createElement('input'); i.type = 'number'; i.step = 1;   // solo numeri interi: niente decimali come 3.5
        i.dataset.mat = c.key; i.dataset.rc = r + ',' + q;
        i.value = PL.st[c.key][r][q];
        i.addEventListener('input', () => { const v = Math.round(parseFloat(i.value)); if (Number.isFinite(v)) { PL.st[c.key][r][q] = v; changed(); } });
        i.addEventListener('change', () => { i.value = PL.st[c.key][r][q]; });   // un decimale scritto a mano diventa l'intero più vicino
        g.appendChild(i);
      }
      row.appendChild(g);
    } else if (c.type === 'toggle') {
      const b = document.createElement('button'); b.dataset.tog = c.key; b.textContent = c.text || 'on';
      b.addEventListener('click', () => { PL.st[c.key] = !PL.st[c.key]; changed(); });
      row.appendChild(b);
    }
    if (c.overlay) { while (row.firstChild) ov.appendChild(row.firstChild); } else box.appendChild(row);
  }
  // 'reset esempio' su ogni grafico interattivo: riporta lo stato iniziale della scena
  const sc = PL.scene;
  if (!sc.noReset && (Object.keys(sc.pts || {}).length || (sc.ctl || []).length)) {
    const b = document.createElement('button'); b.textContent = 'reset esempio';
    b.addEventListener('click', () => {
      PL.anim = null; PL.st = JSON.parse(JSON.stringify(PL.init));
      changed();
      if (sc.autoMorph) { PL.st[sc.autoMorph] = 0; planeMorph(sc.autoMorph); }
    });
    ov.appendChild(b);
  }
  syncControls();
}
function syncControls() {
  if (!ctlBox) return;
  ctlBox.querySelectorAll('input[type=range]').forEach(i => { if (document.activeElement !== i) i.value = PL.st[i.dataset.key]; });
  ctlBox.querySelectorAll('output').forEach(o => { o.textContent = fmt(PL.st[o.dataset.out]); });
  ctlBox.querySelectorAll('input[data-mat]').forEach(i => {
    if (document.activeElement === i) return;
    const [r, q] = i.dataset.rc.split(',').map(Number); i.value = PL.st[i.dataset.mat][r][q];
  });
  ctlBox.querySelectorAll('button[data-tog]').forEach(b => b.classList.toggle('on', !!PL.st[b.dataset.tog]));
}
function changed() {
  if (PL.scene.onChange) PL.scene.onChange(PL.st, null);
  syncControls(); planeRequest();
}
// anima un valore da 0 a 1 (es. la trasformazione da identità a A)
function planeMorph(key) {
  const t0 = performance.now(), dur = 1100, anim = {};
  PL.anim = anim;
  const step = now => {
    if (PL.anim !== anim) return;
    const u = Math.min(1, (now - t0) / dur);
    PL.st[key] = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    syncControls(); planeDraw();
    if (u < 1) requestAnimationFrame(step); else PL.anim = null;
  };
  requestAnimationFrame(step);
}

function planeShow(scene, ctlEl) {
  PL.scene = scene; PL.anim = null; PL.drag = null; PL.hover = null; PL.exp = new Set();
  PL.st = JSON.parse(JSON.stringify(scene.vals || {}));
  for (const [k, d] of Object.entries(scene.pts || {})) PL.st[k] = [...d.at];
  if (scene.onChange) scene.onChange(PL.st, null);
  PL.init = JSON.parse(JSON.stringify(PL.st));   // stato per 'reset esempio'
  pcv.hidden = false;
  planeResize();
  if (ctlEl) planeControls(ctlEl);
  if (scene.autoMorph) { PL.st[scene.autoMorph] = 0; planeMorph(scene.autoMorph); }
}
function planeHide() {
  PL.scene = null; PL.anim = null; ctlBox = null;
  pcv.hidden = true; document.getElementById('planeInfo').hidden = true;
  const ov = document.getElementById('planeOv'); if (ov) ov.innerHTML = '';
}
