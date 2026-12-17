'use strict';
/* LENS — learn mode.
   A sinistra il contenuto delle card del corso: un file markdown per card in lessons/, nell'ordine di
   lessons/course.json (caricati all'avvio, vedi loadCourse),
   a destra il grafico, che si adatta a ogni card. Ogni card ha una "scena":
     { kind: 'tensor', steps: [...] }  un tensore nel visualizzatore 3D, con passaggi animati (reshape, trasposizione…)
     { kind: 'eq', steps: [...] }      più tensori affiancati in un'equazione (es. A · B = C), con evidenziazioni
     { kind: 'plane', plane: {...} }   piano cartesiano 2D interattivo (vedi plane.js)
   La free mode (la pagina originale) resta disponibile in ogni momento. */

// ---------------------------------------------------------------- testi dell'interfaccia
const LTXT = { toc: 'Indice', prev: '‹ Precedente', next: 'Successiva ›', step: 'passaggio',
    ml: 'Nel Machine Learning', code: 'Codice', showSol: 'Mostra le soluzioni', hideSol: 'Nascondi le soluzioni',
    solHint: 'Le soluzioni sono sfocate: clicca su una riga per vederla.', order: 'ordine', elems: n => n === 1 ? '1 elemento' : `${n} elementi`,
    tryFree: 'Prova in free mode', planeHint: 'Trascina le punte dei vettori.', locked: n => `Risolvi prima il passaggio ${n}: questo usa il suo risultato.`, end: n => `Fine di ${n}`,
    loadErr: 'Impossibile caricare le lezioni (lessons/). Avvia l\'app con "pnpm dev".' };
const lt = (k, ...a) => { const v = LTXT[k]; return typeof v === 'function' ? v(...a) : v; };

// ---------------------------------------------------------------- utilità per scrivere le scene
const flatten = a => Array.isArray(a) ? a.flatMap(flatten) : [a];
const shapeOfA = a => Array.isArray(a) ? [a.length, ...shapeOfA(a[0])] : [];
// valore → tensore { shape, data }: numero (scalare), array annidato oppure { shape, data }
function TT(v) {
  if (v && v.shape) return { shape: [...v.shape], data: [...v.data] };
  if (!Array.isArray(v)) return { shape: [], data: [v] };
  return { shape: shapeOfA(v), data: flatten(v) };
}
const arange = (n, s = 0) => range(n).map(i => i + s);
const RS = (data, ...shape) => ({ shape, data: [...data] });                 // dati piatti + shape
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
const tp = A => A[0].map((_, j) => A.map(r => r[j]));
const deep = (A, f) => Array.isArray(A) ? A.map(x => deep(x, f)) : f(A);
const ew = (A, B, f) => Array.isArray(A) ? A.map((x, i) => ew(x, B[i], f)) : f(A, B);
const nulls = sh => ({ shape: sh, data: new Array(size(sh)).fill(null) });
// dati con alcuni elementi ancora da calcolare ("?"): keep(f) dice quali flat index mostrare
const partial = (v, keep) => { const t = TT(v); return { shape: t.shape, data: t.data.map((x, f) => keep(f) ? x : null) }; };
// generatore pseudo-casuale con seme (scene sempre uguali)
function rints(n, seed, lo = 0, hi = 9) {
  let s = seed;
  return range(n).map(() => { s = (s * 16807) % 2147483647; return lo + Math.floor(s / 2147483647 * (hi - lo + 1)); });
}
// evidenziazione: null, funzione (idx, valore) → bool, oppure lista di indici piatti o di tuple
function toSet(hl, shape, data) {
  if (!hl) return null;
  const N = size(shape), r = new Set();
  if (typeof hl === 'function') { for (let f = 0; f < N; f++) if (hl(unravel(f, shape), data ? data[f] : undefined)) r.add(f); }
  else hl.forEach(x => r.add(Array.isArray(x) ? ravel(x, shape) : x));
  return r;
}
// termini delle equazioni
const RES = [22, 120, 60];   // numeri dei risultati: verde
function X(v, label, o = {}) {
  const t = TT(v);
  return { t: 'T', shape: t.shape, data: t.data, label, hl: toSet(o.hl, t.shape, t.data), dim: toSet(o.dim, t.shape, t.data), col: o.col, vert: o.vert, quiz: o.quiz, reveal: o.reveal, arrows: o.arrows, pick: o.pick, undef: o.undef };
}
const R_ = (v, label, o = {}) => X(v, label, { col: RES, ...o });
const txt = (s, col, o = {}) => ({ t: 'txt', s, col, ...o });
const HEAD = s => txt(s, undefined, { head: true });   // titolo su una riga a sé, sopra l'operazione che nomina
const EQ = { t: 'op', s: '=', free: true };   // '=' che continua la riga: le righe restano allineate sul primo '='
// esercizi: Q = risultato da scrivere nelle caselle; reveal = soluzioni dell'esercizio da mostrare nella card
// quando le caselle sono complete (true: tutte; numero o lista: indici tra le soluzioni di quell'esercizio)
const Q = (v, label, reveal, o = {}) => R_(v, label, { quiz: true, reveal, ...o });   // o.undef: sotto le caselle la spunta "non definito" (true se è la risposta giusta)
const CLASSI = ['quadrata', 'nulla', 'diagonale', 'identità', 'simmetrica'];   // opzioni dell'esercizio di classificazione delle matrici
const TRASF = ['riflessione', 'scalatura', 'rotazione', 'taglio'];   // opzioni dell'esercizio sulle trasformazioni (2.8, es. 8)
// scena degli esercizi: un foglio "es. N" per esercizio, con i suoi passaggi
// (fx: formule da applicare per ciascun esercizio, mostrate sopra il grafico;
//  needs: passaggi dello stesso esercizio, contati da 0, il cui risultato serve: finché non sono risolti il passaggio resta bloccato)
const exScene = (list, fx = {}, opt = {}) => { let base = 0;
  return { kind: 'eq', ...opt, steps: list.flatMap(([n, steps]) => { const b = base; base += steps.length;
    return steps.map((st, i) => ({ ...st, terms: st.terms.map(tm => tm && tm.t === 'T' ? Object.assign(tm, { frac: true }) : tm), ex: n, ...(st.needs ? { needs: st.needs.map(j => b + j) } : {}), ...(i ? {} : { sheet: 'es. ' + n, fx: fx[n] }) })); }) }; };
// formule da applicare in ciascun foglio degli esercizi (mostrate sopra il grafico)
const DOT = '$\\mathbf{u} \\cdot \\mathbf{v} = \\displaystyle\\sum_{i=1}^{n} u_i v_i$';
const N1 = '$\\|\\mathbf{a}\\|_1 = \\displaystyle\\sum_{i=1}^{n} |a_i|$', N2 = '$\\|\\mathbf{a}\\|_2 = \\sqrt{\\displaystyle\\sum_{i=1}^{n} a_i^2}$', NINF = '$\\|\\mathbf{a}\\|_\\infty = \\displaystyle\\max_{1 \\leq i \\leq n} |a_i|$';
const COS = '$\\cos\\theta = \\dfrac{\\mathbf{a} \\cdot \\mathbf{b}}{\\|\\mathbf{a}\\|_2\\,\\|\\mathbf{b}\\|_2}$';
const ORTH = '$\\mathbf{u} \\perp \\mathbf{v} \\iff \\mathbf{u} \\cdot \\mathbf{v} = 0$';
const LINCOMB = '$\\mathbf{w} = \\displaystyle\\sum_{i=1}^{k} c_i\\,\\mathbf{v}_i$';
const INDEP = '$\\displaystyle\\sum_{i=1}^{k} c_i\\,\\mathbf{v}_i = \\mathbf{0} \\;\\Rightarrow\\; c_1 = \\dots = c_k = 0$';
const VSUB = '$\\mathbf{u} - \\mathbf{v} = (u_1 - v_1,\\ \\dots,\\ u_n - v_n)$';
const FX_VEC = {
  1: ['$\\mathbf{u} + \\mathbf{v} = (u_1 + v_1,\\ \\dots,\\ u_n + v_n)$', '$c\\,\\mathbf{u} = (c\\,u_1,\\ \\dots,\\ c\\,u_n)$', VSUB],
  2: [DOT, '$\\mathbf{u} \\cdot \\mathbf{v} = \\|\\mathbf{u}\\|_2\\,\\|\\mathbf{v}\\|_2 \\cos\\theta$'],
  3: [N1, N2, NINF],
  4: [VSUB, '$d(\\mathbf{p}, \\mathbf{q}) = \\|\\mathbf{q} - \\mathbf{p}\\|_2 = \\sqrt{\\displaystyle\\sum_{i=1}^{n} (q_i - p_i)^2}$'],
  5: [N2, '$c\\,\\mathbf{u} = (c\\,u_1,\\ \\dots,\\ c\\,u_n)$'],
  6: [COS, DOT, N2],
  7: [ORTH, DOT],
  8: ['$\\text{proj}_{\\mathbf{b}}\\,\\mathbf{a} = \\dfrac{\\mathbf{a} \\cdot \\mathbf{b}}{\\mathbf{b} \\cdot \\mathbf{b}}\\,\\mathbf{b}$', VSUB, DOT, ORTH],
  9: [LINCOMB],
  10: [INDEP, LINCOMB],
  11: ['$\\text{span}\\{\\mathbf{v}_1, \\dots, \\mathbf{v}_k\\} = \\Big\\{ \\displaystyle\\sum_{i=1}^{k} c_i\\,\\mathbf{v}_i \\;:\\; c_i \\in \\mathbb{R} \\Big\\}$', INDEP, '$\\dim V = |\\mathcal{B}|, \\quad \\mathcal{B} \\text{ base di } V$'],
  12: [INDEP, '$\\mathbf{x} = \\displaystyle\\sum_{i=1}^{n} c_i\\,\\mathbf{b}_i$'],
  13: [LINCOMB, DOT, COS, N1, N2, NINF],
};
const DET2 = '$\\det\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix} = ad - bc$';
const MATMUL = '$(\\mathbf{A}\\mathbf{B})_{ij} = \\displaystyle\\sum_{k=1}^{n} a_{ik}\\,b_{kj}$';
const DIMS = '$\\mathbf{A} \\in \\mathbb{R}^{m \\times n},\\ \\mathbf{B} \\in \\mathbb{R}^{n \\times p} \\;\\Rightarrow\\; \\mathbf{A}\\mathbf{B} \\in \\mathbb{R}^{m \\times p}$';
const TRANSP = '$(\\mathbf{A}^\\top)_{ij} = a_{ji}$';
const EIG = '$\\mathbf{A}\\mathbf{v} = \\lambda\\,\\mathbf{v}, \\quad \\mathbf{v} \\neq \\mathbf{0}$';
const MATVEC = '$(\\mathbf{A}\\mathbf{x})_i = \\displaystyle\\sum_{j=1}^{n} a_{ij}\\,x_j$';
const FX_MAT = {
  1: ['$\\mathbf{A} = [a_{ij}] \\in \\mathbb{R}^{m \\times n}$', '$\\mathbf{a}_{i,:} = (a_{i1},\\ \\dots,\\ a_{in})$', '$\\mathbf{a}_{:,j} = (a_{1j},\\ \\dots,\\ a_{mj})^\\top$'],
  2: [],   // niente definizioni: le proprietà sono le opzioni da spuntare sotto la matrice
  3: ['$(\\mathbf{A} + \\mathbf{B})_{ij} = a_{ij} + b_{ij}$', '$(c\\,\\mathbf{A})_{ij} = c\\,a_{ij}$', '$(\\mathbf{A} - \\mathbf{B})_{ij} = a_{ij} - b_{ij}$', TRANSP, '$\\|\\mathbf{A}\\|_F = \\sqrt{\\displaystyle\\sum_{i=1}^{m} \\sum_{j=1}^{n} a_{ij}^2}$'],
  4: [MATVEC, '$\\mathbf{A}\\mathbf{x} = \\displaystyle\\sum_{j=1}^{n} x_j\\,\\mathbf{a}_{:,j}$', DIMS],
  5: [DIMS, '$\\mathbf{A} \\in \\mathbb{R}^{m \\times n} \\;\\Rightarrow\\; \\mathbf{A}^\\top \\in \\mathbb{R}^{n \\times m}$'],
  6: [MATMUL, '$(\\mathbf{A} \\odot \\mathbf{B})_{ij} = a_{ij}\\,b_{ij}$', TRANSP],
  7: [DET2, '$\\text{Area}(\\mathbf{A}S) = |\\det \\mathbf{A}|\\;\\text{Area}(S)$', '$\\exists\\, \\mathbf{A}^{-1} \\iff \\det \\mathbf{A} \\neq 0$'],
  8: [MATMUL, '$\\mathbf{A}\\mathbf{e}_j = \\mathbf{a}_{:,j}$'],
  9: ['$\\mathbf{A} = \\begin{bmatrix} \\mathbf{A}\\mathbf{e}_1 & \\cdots & \\mathbf{A}\\mathbf{e}_n \\end{bmatrix}$', '$\\mathbf{A}\\Big(\\displaystyle\\sum_{j=1}^{n} x_j\\,\\mathbf{e}_j\\Big) = \\displaystyle\\sum_{j=1}^{n} x_j\\,\\mathbf{A}\\mathbf{e}_j$'],
  10: ['$\\mathbf{S}(\\mathbf{R}\\mathbf{x}) = (\\mathbf{S}\\mathbf{R})\\,\\mathbf{x}$', MATMUL, '$\\mathbf{R}_\\theta = \\begin{bmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{bmatrix}$'],
  11: [MATVEC, EIG, '$\\Delta = (a - d)^2 + 4bc$', '$\\mathbf{D} = \\text{diag}(d_1, \\dots, d_n) \\;\\Rightarrow\\; \\lambda_i = d_i,\\ \\mathbf{v}_i = \\mathbf{e}_i$'],
  12: ['$\\mathbf{A}^{-1} = \\dfrac{1}{ad - bc}\\begin{bmatrix} d & -b \\\\ -c & a \\end{bmatrix}$', MATMUL, '$\\mathbf{A}\\mathbf{A}^{-1} = \\mathbf{A}^{-1}\\mathbf{A} = \\mathbf{I}$', '$\\mathbf{A}\\mathbf{x} = \\mathbf{b} \\;\\Rightarrow\\; \\mathbf{x} = \\mathbf{A}^{-1}\\mathbf{b}$'],
  13: ['$\\text{rank}(\\mathbf{A}) = \\dim \\text{span}\\{\\mathbf{a}_{1,:}, \\dots, \\mathbf{a}_{m,:}\\}$', '$\\det\\begin{bmatrix} a & b & c \\\\ d & e & f \\\\ g & h & i \\end{bmatrix} = a(ei - fh) - b(di - fg) + c(dh - eg)$', '$\\det \\mathbf{A} = 0 \\iff \\exists\\, \\mathbf{v} \\neq \\mathbf{0} : \\mathbf{A}\\mathbf{v} = \\mathbf{0}$', MATVEC, EIG],
  14: [MATMUL, '$\\text{rank}(\\mathbf{A}) \\leq \\min(m, n)$', EIG, DET2, '$\\mathbf{A} \\in \\mathbb{R}^{m \\times n} : \\mathbb{R}^n \\to \\mathbb{R}^m$', ORTH, DOT],
  15: ['$\\hat{\\mathbf{y}} = \\mathbf{X}\\mathbf{w} + b$', '$\\hat{y}_i = \\displaystyle\\sum_{j=1}^{d} x_{ij}\\,w_j + b$', DIMS],
};
const all = () => true;
// gruppi da cliccare (groups, vedi setupCells): GR([2, 3], (i, j) => gruppo) crea un gruppo per ogni combinazione di indici
const GR = (dims, fn) => range(size(dims)).map(f => { const key = unravel(f, dims); return { key, ...fn(...key) }; });
// A per c·e_j: cliccando la colonna j di A (o la componente j) cambiano il vettore e il risultato
const baseCols = (A, c, fn) => GR([A[0].length], j => ({ hl: { 0: col(j), 2: [j] }, data: { 2: A[0].map((_, x) => [x === j ? c : 0]), 4: A.map(r => [c * r[j] || 0]) }, ...fn(j) }));
const SUB = '₁₂₃₄', signed = x => x < 0 ? `(${x})` : `${x}`;
const row = i => idx => idx[0] === i, col = j => idx => idx[1] === j, at = (...p) => idx => p.every((v, a) => idx[a] === v);
const mtex = A => '\\begin{bmatrix} ' + A.map(r => r.map(x => fmt(x)).join(' & ')).join(' \\\\ ') + ' \\end{bmatrix}';
const vtex = v => '(' + v.map(x => fmt(x)).join(',\\ ') + ')';
const ctex = v => mtex(v.map(x => [x]));                  // vettore colonna
const ptex = x => x < 0 ? `(${fmt(x)})` : fmt(x);         // numero tra parentesi se negativo (dentro i prodotti)
// calcolo espandibile: chiuso mostra "lhs = (…) = res", cliccando su (…) compaiono tutti i passaggi
// (key identifica il calcolo nella scena; cliccando sul calcolo aperto si richiude)
const fcalc = (key, lhs, steps, res, col, cls = '') => {
  const st = col ? ` style="color:${col}"` : '';
  if (PL.exp.has(key)) return `<div class="pcalc open ${cls}" data-k="${key}" title="clicca per ridurre"${st}>$${[lhs, ...steps, res].join(' = ')}$</div>`;
  return `<div class="pcalc ${cls}"${st}>$${lhs} =$ <button class="pexp" data-k="${key}" title="mostra tutti i passaggi">(…)</button> $= ${res}$</div>`;
};
const fline = (s, col) => `<div${col ? ` style="color:${col}"` : ''}>${s}</div>`;   // una riga del testo sotto il grafico

// ---------------------------------------------------------------- scene del piano 2D riutilizzabili
const BLUE = '#2563eb', RED = '#dc2626', GREEN = '#16a34a', PURPLE = '#9333ea', ORANGE = '#e08a00', GREY = '#8a94a3';
function drawF(P, M) {   // una "F" dentro il quadrato unitario: mostra se l'orientamento si inverte
  const T = p => v2.mv(M, p);
  P.line(T([0.25, 0.15]), T([0.25, 0.85]), '#1f2933', { w: 3 });
  P.line(T([0.25, 0.85]), T([0.7, 0.85]), '#1f2933', { w: 3 });
  P.line(T([0.25, 0.5]), T([0.55, 0.5]), '#1f2933', { w: 3 });
}
function transformScene(o) {
  return { kind: 'plane', plane: {
    range: o.range || 8,
    // le colonne di A (Ae₁, Ae₂) si trascinano: niente caselle per scrivere i numeri della matrice;
    // le maniglie si nascondono durante l'animazione da I ad A
    pts: { e1: { at: [o.A[0][0], o.A[1][0]], col: RED, hidden: st => st.t < 1 }, e2: { at: [o.A[0][1], o.A[1][1]], col: GREEN, hidden: st => st.t < 1 },
      ...(o.noX ? {} : { x: { at: o.x || [1, 2], col: GREY } }) },
    vals: { A: o.A, t: o.start ?? 1 },
    autoMorph: o.autoMorph === false ? null : 't',
    onChange(st, k) {
      if (k === 'e1' || k === 'e2') { st.A = [[st.e1[0], st.e2[0]], [st.e1[1], st.e2[1]]]; st.t = 1; PL.anim = null; }
      else { st.e1 = [st.A[0][0], st.A[1][0]]; st.e2 = [st.A[0][1], st.A[1][1]]; }   // esempi e reset: le maniglie seguono A
    },
    ctl: [
      { type: 'morph', key: 't', label: 'da $\\mathbf{I}$ ad $\\mathbf{A}$' },
      { type: 'presets', label: 'esempi', items: o.presets.map(([label, A]) => ({ label, set: { A }, morph: 't' })) },
      ...(o.ctl || []),
    ],
    draw(P, st) {
      const M = v2.lerpM(st.A, st.t);
      P.gridT(M, 'rgba(49,86,211,0.16)');
      const a = [M[0][0], M[1][0]], b = [M[0][1], M[1][1]], d = v2.det(M);
      P.poly([[0, 0], a, v2.add(a, b), b], d >= 0 ? 'rgba(49,86,211,0.13)' : 'rgba(224,138,0,0.2)', d >= 0 ? '#3156d3' : ORANGE);
      if (o.showF) drawF(P, M);
      if (o.extra) o.extra(P, st, M);
      P.arrow([0, 0], a, RED, 'Ae₁'); P.arrow([0, 0], b, GREEN, 'Ae₂', { labSide: -1 });
      if (!o.noX) { P.arrow([0, 0], st.x, '#a3abb8', 'x', { w: 2 }); P.arrow([0, 0], v2.mv(M, st.x), PURPLE, 'Ax'); }
    },
    foot(st) {
      const A = st.A, d = v2.det(A);
      let h = fline(`$\\det(\\mathbf{A}) = ${ptex(A[0][0])} \\cdot ${ptex(A[1][1])} - ${ptex(A[0][1])} \\cdot ${ptex(A[1][0])} = ${fmt(d)}$`);
      if (o.areaInfo) h += fline(`aree moltiplicate per $|\\det(\\mathbf{A})| = ${fmt(Math.abs(d))}$` + (d < 0 ? ': <b style="color:#e08a00">orientamento invertito</b>' : Math.abs(d) < 1e-9 ? ': <b style="color:#dc2626">il piano collassa, non invertibile</b>' : ''));
      if (!o.noX) h += fline(`$\\mathbf{A}\\mathbf{x} = ${mtex(A)} ${ctex(st.x)} = ${ctex(v2.mv(A, st.x))}$`, PURPLE);
      return h;
    },
  } };
}
// autovalori/autovettori reali di una matrice 2×2
function eig2(A) {
  const [[a, b], [c, d]] = A, tr = a + d, det = a * d - b * c, disc = tr * tr / 4 - det;
  if (disc < -1e-12) return [];
  const s = Math.sqrt(Math.max(0, disc)), ls = s < 1e-12 ? [tr / 2] : [tr / 2 + s, tr / 2 - s];
  return ls.map(l => {
    if (Math.abs(b) > 1e-12) return { l, v: [b, l - a] };
    if (Math.abs(c) > 1e-12) return { l, v: [l - d, c] };
    return { l, v: Math.abs(l - a) < 1e-12 ? [1, 0] : [0, 1] };
  });
}
const parallel = (u, w) => v2.len(u) > 1e-9 && v2.len(w) > 1e-9 && Math.abs(v2.cross(u, w)) < 1e-9;

// rete neurale disegnata nel piano (senza griglia): cerchi = ingressi e neuroni, frecce = pesi
const netBg = P => P.fillAll('#fbfcfd');
const netText = (P, p, s, col = '#1f2933', size = 16) => P.textS(toS(p), s, col, size);
function netNode(P, c, s, col, o = {}) { P.circle(c, o.r || 0.5, col, { w: o.w || 2, fill: o.fill || '#fff' }); netText(P, c, s, col, o.size || 18); }
// freccia dal bordo del cerchio a al bordo del cerchio b; lab = peso, scritto sulla freccia alla frazione t
function netEdge(P, a, b, col, o = {}) {
  const d = v2.sub(b, a), u = v2.mul(d, 1 / v2.len(d)), r = o.r || 0.5;
  P.arrow(v2.add(a, v2.mul(u, r + 0.06)), v2.sub(b, v2.mul(u, (o.r2 || r) + 0.08)), col, null, { w: o.w || 1.8 });
  if (o.lab !== undefined) {   // sotto il peso un cerchietto pieno: la freccia si interrompe e non sembra un segno meno
    const q = v2.add(a, v2.mul(d, o.t || 0.5));
    P.circle(q, (o.lab.length > 2 ? 21 : 14) / PL.sc, '#fbfcfd', { fill: '#fbfcfd' }); netText(P, q, o.lab, col, 16);
  }
}

// bias di un neurone: freccia corta dall'alto, col valore scritto sopra
function netBias(P, c, b, col, w = 1.8) {
  P.arrow([c[0], c[1] + 1.2], [c[0], c[1] + 0.58], col, null, { w }); netText(P, [c[0], c[1] + 1.46], 'b = ' + minus(b), col, 16);
}

// la rete d'esempio di Reti neurali: posizioni dei nodi, pesi e bias dello strato nascosto (W, B: una riga per neurone) e dell'uscita (V, C)
const NN = { IN: [[-4, 2.2], [-4, 0], [-4, -2.2]], H: [[0, 1.3], [0, -1.3]], OUT: [4, 0], W: [[4, 1, -2], [1, -2, 3]], B: [5, -4], V: [2, 3], C: 1 };
const relu = z => Math.max(0, z), minus = v => String(v).replace('-', '−');
const lin = (w, x, b) => w.reduce((s, v, i) => s + v * x[i], b);
const linTex = (w, x, b) => [...w.map((v, i) => [v, Math.abs(v) + ' \\cdot ' + x[i]]), [b, Math.abs(b)]].map(([v, t], i) => (i ? (v < 0 ? ' - ' : ' + ') : v < 0 ? '-' : '') + t).join('');

// grafico con scale diverse sui due assi: x = [min, max, passo], y = [min, max, passo]; ritorna m (valori → piano) e le linee
function netChart(P, x, y, xl, yl) {
  const m = p => [-4.6 + 9.4 * (p[0] - x[0]) / (x[1] - x[0]), -3.6 + 7 * (p[1] - y[0]) / (y[1] - y[0])];
  netBg(P);
  for (let v = y[0]; v <= y[1]; v += y[2]) { P.line(m([x[0], v]), m([x[1], v]), v ? '#e6e9ef' : GREY, { w: v ? 1 : 1.6, noSeg: true }); const q = toS(m([x[0], v])); P.textS([q[0] - 8, q[1]], minus(v), GREY, 13, 'right'); }
  for (let v = x[0]; v <= x[1]; v += x[2]) { const q = toS(m([v, y[0]])); P.textS([q[0], q[1] + 15], minus(v), GREY, 13); }
  P.line(m([x[0], y[0]]), m([x[0], y[1]]), GREY, { w: 1.6, noSeg: true });
  const a = toS(m([x[1], y[0]])), b = toS(m([x[0], y[1]]));
  P.textS([a[0], a[1] + 36], xl, '#1f2933', 15, 'right'); P.textS([b[0] - 8, b[1] - 22], yl, '#1f2933', 15, 'left');
  return { m,
    seg: (p, q, col, o) => P.line(m(p), m(q), col, o),
    curve(f, col) { const n = 80; for (let i = 0; i < n; i++) { const [u, v] = [i, i + 1].map(k => x[0] + (x[1] - x[0]) * k / n); P.line(m([u, f(u)]), m([v, f(v)]), col, { w: 3.2 }); } },
    // retta per p con pendenza k, tagliata ai bordi del grafico
    slope(p, k, col) {
      let a = x[0], b = x[1];
      if (k) { const t = [y[0], y[1]].map(v => p[0] + (v - p[1]) / k).sort((c, d) => c - d); a = Math.max(a, t[0]); b = Math.min(b, t[1]); }
      P.line(m([a, p[1] + k * (a - p[0])]), m([b, p[1] + k * (b - p[0])]), col, { w: 2.4 });
    } };
}
// l'esempio delle card 1.6-1.8 di Reti neurali: ŷ = w·x, biglietti (1, 2) e spesa (8, 16); perdita media e sua derivata
const TK = { x: [1, 2], y: [8, 16], L: w => 5 * (w - 8) ** 2 / 2, d: w => 5 * (w - 8) };
const par = v => v < 0 ? '(' + v + ')' : String(v);
const lossChart = P => { const c = netChart(P, [0, 16, 2], [0, 160, 40], 'peso w', 'perdita L'); c.curve(TK.L, BLUE); return c; };

// ---------------------------------------------------------------- dati ricorrenti
const A23 = [[1, 2, 3], [4, 5, 6]];
const A22 = [[1, 2], [3, 4]], B22 = [[5, 6], [7, 8]];
const X223 = [[[1, 2, 3], [4, 5, 6]], [[7, 8, 9], [10, 11, 12]]];
const TILT = [-0.5, 0.38];   // vista inclinata per i tensori di ordine 3

// ---------------------------------------------------------------- le scene, una per card
const SCENES = {
  // ===== Introduzione
  '0-intro/0-vettori-matrici-e-tensori-intro': { kind: 'tensor', lock: true, steps: [
    { label: 'scalare', state: TT(5), cap: 'Uno **scalare**: un singolo numero, nessun asse. Shape $()$.' },
    { label: 'vettore', state: TT([2, 5, 3]), cap: 'Un **vettore**: numeri disposti lungo un asse. Shape $(3)$. Rappresenta, ad esempio, le feature di un campione.' },
    { label: 'matrice', state: TT(A23), cap: 'Una **matrice**: numeri disposti lungo due assi, righe e colonne. Shape $(2, 3)$. Rappresenta, ad esempio, un dataset.' },
    { label: 'tensore', state: TT(X223), keep: 'prefix', rot: TILT, cap: 'Un **tensore** di ordine 3: una pila di matrici. Shape $(2, 2, 3)$. Rappresenta, ad esempio, un\'immagine a colori.' },
  ] },

  // ===== 1. Vettori
  '1-vettori/1.1-che-cos-e-un-vettore': { kind: 'tensor', base: 1, steps: [
    { label: 'v', state: TT([2, 5, 3]), cap: '$\\mathbf{v} = (2, 5, 3) \\in \\mathbb{R}^3$: una **sequenza ordinata** di 3 numeri lungo un solo asse.' },
    { label: 'ordine', state: TT([5, 2, 3]), cap: 'L\'ordine conta: $(5, 2, 3)$ contiene gli stessi numeri, ma è un **vettore diverso**.' },
  ] },
  '1-vettori/1.2-vettori-riga-e-vettori-colonna': { kind: 'tensor', steps: [
    { label: 'riga 1×3', state: TT([[2, 5, 3]]), cap: 'Vettore **riga**: una matrice con una sola riga, dimensione $1 \\times 3$. In NumPy `np.array([[2, 5, 3]])`, shape `(1, 3)`.' },
    { label: 'colonna 3×1', op: ['perm', '1, 0'], cap: 'Vettore **colonna**: una matrice con una sola colonna, dimensione $3 \\times 1$. Shape `(3, 1)`: gli stessi elementi, disposti in verticale.' },
    { label: 'array (3,)', op: ['reshape', '3'], cap: '`np.array([2, 5, 3])` ha shape `(3,)`: un solo asse, **né riga né colonna**.' },
  ] },
  '1-vettori/1.3-le-componenti-di-un-vettore': { kind: 'tensor', base: 1, steps: [
    { label: 'v', state: TT([4, 7, 2, 9]), cap: '$\\mathbf{v} = (4, 7, 2, 9)$: ogni componente è identificata da un **indice**.' },
    ...[4, 7, 2, 9].map((x, i) => ({ label: `v${'₁₂₃₄'[i]}`, hl: [i], cap: `$v_${i + 1} = ${x}$: la componente in posizione ${i + 1}.` })),
    { label: 'feature', state: TT([80, 3, 2]), cap: 'Nel ML: $\\mathbf{x} = (80, 3, 2)$ descrive un appartamento: superficie, stanze, bagni. Un **campione** del dataset.' },
  ] },
  '1-vettori/1.4.1-addizione': { kind: 'eq', steps: [
    ...[0, 1, 2, 3].map(k => ({ label: k < 3 ? `componente ${k + 1}` : 'a + b',
      terms: [X([1, 2, 3], 'a', { hl: k < 3 ? [k] : null }), '+', X([4, 5, 6], 'b', { hl: k < 3 ? [k] : null }), '=',
        R_(partial([5, 7, 9], f => f <= k), 'a + b', { hl: k < 3 ? [k] : null })],
      cap: k < 3 ? `Componente per componente: $${k + 1} + ${k + 4} = ${2 * k + 5}$.` : '$\\mathbf{a} + \\mathbf{b} = (5, 7, 9)$: stessa dimensione degli addendi.' })),
    { label: 'a − b', terms: [X([1, 2, 3], 'a'), '−', X([4, 5, 6], 'b'), '=', R_([-3, -3, -3], 'a − b')], cap: 'La sottrazione funziona nello stesso modo: $\\mathbf{a} - \\mathbf{b} = (-3, -3, -3)$.' },
    { label: 'dimensioni diverse', terms: [X([1, 2, 3], 'a ∈ ℝ³'), '+', X([4, 5], 'ℝ²'), '=', txt('non definita', RED)], cap: 'Due vettori si sommano **solo se** hanno la stessa dimensione.' },
  ] },
  '1-vettori/1.4.2-moltiplicazione-per-uno-scalare': { kind: 'eq', steps: [0, 1, 2, 3].map(k => ({ label: k < 3 ? `componente ${k + 1}` : '3a',
    terms: [X(3, 'scalare'), '·', X([1, 2, 3], 'a', { hl: k < 3 ? [k] : null }), '=', R_(partial([3, 6, 9], f => f <= k), '3a', { hl: k < 3 ? [k] : null })],
    cap: k < 3 ? `Ogni componente viene moltiplicata per 3: $3 \\times ${k + 1} = ${3 * (k + 1)}$.` : '$3\\mathbf{a} = (3, 6, 9)$: stesso verso, lunghezza tripla.' })) },
  '1-vettori/1.4.3-prodotto-scalare-dot-product': { kind: 'eq', steps: [
    ...[0, 1, 2].map(k => ({ label: `${k + 1} × ${k + 4}`,
      terms: [X([1, 2, 3], 'a', { hl: [k] }), '·', X([4, 5, 6], 'b', { hl: [k] }), '=', R_(null, 'a · b')],
      cap: `Si moltiplicano le componenti corrispondenti: $${k + 1} \\times ${k + 4} = ${(k + 1) * (k + 4)}$.` })),
    { label: 'prodotti', terms: [X([1, 2, 3], 'a'), '×', X([4, 5, 6], 'b'), '=', X([4, 10, 18], 'prodotti')], cap: 'I tre prodotti delle componenti corrispondenti: $(4, 10, 18)$.' },
    { label: 'somma', terms: [X([4, 10, 18], 'prodotti'), txt('→ somma →'), R_(32, 'a · b')], cap: 'Si sommano: $4 + 10 + 18 = 32$. Il risultato è uno **scalare**, non un vettore.' },
    { label: 'aᵀb', terms: [X([[1, 2, 3]], 'aᵀ (1×3)'), '·', X([[4], [5], [6]], 'b (3×1)'), '=', R_([[32]], '1×1')], cap: 'Scritto come prodotto tra matrici: $\\mathbf{a}^\\top \\mathbf{b}$, riga per colonna, dà una matrice $1 \\times 1$, cioè un numero.' },
  ] },
  '1-vettori/1.4.4-norma-di-un-vettore': { kind: 'plane', plane: {
    range: 6, pts: { v: { at: [3, 4], col: BLUE } },
    draw(P, st) {
      const v = st.v, n1 = Math.abs(v[0]) + Math.abs(v[1]), n2 = v2.len(v), ni = Math.max(Math.abs(v[0]), Math.abs(v[1]));
      P.poly([[n1, 0], [0, n1], [-n1, 0], [0, -n1]], null, ORANGE, { dash: [4, 4], alpha: 0.6 });
      P.circle([0, 0], n2, BLUE, { dash: [4, 4], alpha: 0.5 });
      P.poly([[ni, ni], [-ni, ni], [-ni, -ni], [ni, -ni]], null, PURPLE, { dash: [4, 4], alpha: 0.6 });
      P.line([0, 0], [v[0], 0], ORANGE, { w: 4, alpha: 0.85 }); P.line([v[0], 0], v, ORANGE, { w: 4, alpha: 0.85 });
      const big = Math.abs(v[0]) >= Math.abs(v[1]) ? [[0, 0], [v[0], 0]] : [[v[0], 0], v];
      P.line(big[0], big[1], PURPLE, { w: 2, dash: [2, 3] });
      P.arrow([0, 0], v, BLUE, 'v');
    },
    foot: st => { const v = st.v;
      return fline(`$\\|\\mathbf{v}\\|_1 = |${fmt(v[0])}| + |${fmt(v[1])}| = ${fmt(Math.abs(v[0]) + Math.abs(v[1]))}$`, ORANGE) +
        fline(`$\\|\\mathbf{v}\\|_2 = \\sqrt{${ptex(v[0])}^2 + ${ptex(v[1])}^2} = ${fmt(v2.len(v))}$`, BLUE) +
        fline(`$\\|\\mathbf{v}\\|_\\infty = \\max(|${fmt(v[0])}|, |${fmt(v[1])}|) = ${fmt(Math.max(Math.abs(v[0]), Math.abs(v[1])))}$`, PURPLE); },
  }, cap: 'Trascina $\\mathbf{v}$. In arancione il percorso "a isolati" ($L_1$), in blu la lunghezza in linea d\'aria ($L_2$), in viola la componente più grande ($L_\\infty$). Le figure tratteggiate sono i punti con la stessa norma di $\\mathbf{v}$.' },
  '1-vettori/1.4.5-distanza-tra-vettori': { kind: 'plane', plane: {
    range: 5, center: [2.5, 3], pts: { a: { at: [2, 6], col: BLUE }, b: { at: [5, 2], col: RED } },
    draw(P, st) {
      const { a, b } = st;
      P.arrow([0, 0], a, BLUE, 'a', { alpha: 0.35, w: 2 }); P.arrow([0, 0], b, RED, 'b', { alpha: 0.35, w: 2 });
      P.line(a, [b[0], a[1]], GREY, { dash: [4, 4] }); P.line([b[0], a[1]], b, GREY, { dash: [4, 4] });
      P.arrow(a, b, GREEN, 'b − a');
      P.point(a, BLUE); P.point(b, RED);
    },
    foot: st => fline(`$d(\\mathbf{a}, \\mathbf{b}) = \\|${vtex(st.a)} - ${vtex(st.b)}\\|_2 = ${fmt(v2.len(v2.sub(st.a, st.b)))}$`, GREEN),
  }, cap: 'La distanza è la **lunghezza della differenza** $\\mathbf{b} - \\mathbf{a}$ (in verde). Trascina i due punti.' },
  '1-vettori/1.4.7-vector-normalization-normalizzazione': { kind: 'plane', plane: {
    range: 5, pts: { v: { at: [3, 4], col: BLUE } }, vals: { c: 0.5 },
    ctl: [{ type: 'slider', key: 'c', min: -2, max: 2, step: 0.1, label: 'scalare $c$' }],
    draw(P, st) {
      const n = v2.len(st.v);
      P.circle([0, 0], 1, GREY, { dash: [4, 4], fill: 'rgba(138,148,163,0.06)' });
      P.arrow([0, 0], v2.mul(st.v, st.c), GREEN, 'c·v', { w: 6, alpha: 0.35, labSide: -1 });
      P.arrow([0, 0], st.v, BLUE, 'v', { alpha: 0.6 });
      if (n > 1e-9) P.arrow([0, 0], v2.mul(st.v, 1 / n), RED, 'v / ‖v‖', { w: 3 });
    },
    foot: st => { const n = v2.len(st.v);
      return (n > 1e-9 ? fline(`$\\mathbf{v}_{\\text{norm}} = \\dfrac{${vtex(st.v)}}{\\|${vtex(st.v)}\\|_2} = ${vtex(v2.mul(st.v, 1 / n))}$`, RED) : fline('$\\mathbf{v}$ nullo: non si può normalizzare', RED)) +
        fline(`$c\\,\\mathbf{v} = ${fmt(st.c)} \\cdot ${vtex(st.v)} = ${vtex(v2.mul(st.v, st.c))}$`, GREEN); },
  }, cap: 'Moltiplicare per uno scalare cambia la lunghezza, non la direzione (con $c < 0$ si inverte il verso). Normalizzare significa usare $c = 1/\\|\\mathbf{v}\\|$: il vettore rosso finisce sul **cerchio di raggio 1**.' },
  '1-vettori/1.4.8-linear-combination-combinazione-lineare': { kind: 'plane', plane: {
    range: 5, center: [1.5, 1], pts: { u: { at: [1, 0], col: BLUE }, w: { at: [0, 1], col: RED } }, vals: { a: 3, b: 2 },
    ctl: [{ type: 'slider', key: 'a', min: -4, max: 4, step: 0.5, label: '$a$' }, { type: 'slider', key: 'b', min: -4, max: 4, step: 0.5, label: '$b$' },
      { type: 'presets', label: 'esempi', items: [{ label: 'u = (1, 0), w = (0, 1)', set: { u: [1, 0], w: [0, 1], a: 3, b: 2 } }, { label: 'u = (1, 1), w = (1, −1)', set: { u: [1, 1], w: [1, -1], a: 2.5, b: 0.5 } }] }],
    draw(P, st) {
      const au = v2.mul(st.u, st.a), v = v2.add(au, v2.mul(st.w, st.b));
      P.arrow([0, 0], au, BLUE, 'a·u', { w: 2, dash: [5, 4], alpha: 0.8 });
      P.arrow(au, v, RED, 'b·w', { w: 2, dash: [5, 4], alpha: 0.8 });
      P.arrow([0, 0], st.u, BLUE, 'u'); P.arrow([0, 0], st.w, RED, 'w', { labSide: -1 });
      P.arrow([0, 0], v, PURPLE, 'v', { w: 3 });
    },
    foot: st => { const v = v2.add(v2.mul(st.u, st.a), v2.mul(st.w, st.b));
      return fline(`$\\mathbf{v} = ${fmt(st.a)} \\cdot ${vtex(st.u)} + ${ptex(st.b)} \\cdot ${vtex(st.w)} = ${vtex(v)}$`, PURPLE); },
  }, cap: 'Scegli i coefficienti $a$ e $b$: il vettore viola è la combinazione lineare $a\\,\\mathbf{u} + b\\,\\mathbf{w}$, costruita mettendo i due contributi uno dopo l\'altro. Puoi trascinare anche $\\mathbf{u}$ e $\\mathbf{w}$.' },
  '1-vettori/1.4.6-prodotto-scalare-e-angolo-tra-vettori': { kind: 'plane', plane: (() => {
    // il grafico dell'esempio nel testo: a come riferimento; b, c, d colorati secondo l'angolo con a
    // (verde < 90°, blu = 90°, rosso > 90°). c parte perpendicolare ad a, ma è libero.
    const INK = '#4b5563', EX = { a: [3, 2], b: [3, -1], c: [-2, 3], d: [0, -3] };
    const OTH = [['b', 30], ['c', 42], ['d', 54]];
    const sgn = x => Math.abs(x) < 1e-6 ? 0 : Math.sign(x);
    const colOf = (a, v) => [RED, BLUE, GREEN][sgn(v2.dot(a, v)) + 1];
    const pts = { a: { at: EX.a, col: INK }, b: { at: EX.b, col: GREEN }, c: { at: EX.c, col: BLUE }, d: { at: EX.d, col: RED } };
    return {
      range: 5, center: [0.3, 0.6], pts,
      draw(P, st) {
        const a = st.a, na = v2.len(a);
        for (const [k] of OTH) pts[k].col = colOf(a, st[k]);   // anche le maniglie prendono il colore
        if (na > 1e-9) {
          const u = v2.mul(a, 1 / na), p = [-u[1], u[0]], F = 60;
          // semipiani a · x > 0 (verde) e a · x < 0 (rosso), separati dalla retta a · x = 0
          P.poly([v2.mul(p, F), v2.add(v2.mul(p, F), v2.mul(u, F)), v2.add(v2.mul(p, -F), v2.mul(u, F)), v2.mul(p, -F)], 'rgba(22,163,74,0.07)');
          P.poly([v2.mul(p, F), v2.add(v2.mul(p, F), v2.mul(u, -F)), v2.add(v2.mul(p, -F), v2.mul(u, -F)), v2.mul(p, -F)], 'rgba(220,38,38,0.07)');
          P.infLine(p, GREY, { dash: [6, 5], w: 1.4, noSeg: true });
          const line = [toS(v2.mul(p, -F)), toS(v2.mul(p, F))];
          for (const [k, r] of OTH) {
            const v = st[k], col = pts[k].col; if (v2.len(v) < 1e-9) continue;
            if (sgn(v2.dot(a, v)) === 0) P.rightAngle([0, 0], a, v, col); else P.arc([0, 0], a, v, r, col, 'θ');
          }
          // etichette delle due zone: punti dentro ciascuna metà, a distanze crescenti dalla retta
          const zone = sg => () => [[1.6, 4.2], [1.6, 3.2], [2.6, 3.6], [1.2, 2.4], [3, 2.4], [2.2, 1.4], [3.6, 1], [1.2, -2.4], [2.6, -3.6], [1.6, -4.2]]
            .map(([t, q]) => toS(v2.add(v2.mul(u, sg * t), v2.mul(p, -sg * q))));
          // etichetta della retta: lungo la retta, appena di lato
          const nS = [u[0], -u[1]];   // normale alla retta, in coordinate schermo
          P.labels([
            { pri: 3, text: 'a · x > 0', col: GREEN, size: 14, cands: zone(1) },
            { pri: 3, text: 'a · x < 0', col: RED, size: 14, cands: zone(-1) },
            { pri: 4, own: line, text: 'a · x = 0', col: GREY, size: 13, cands: (w, h) => [-4.2, 4.2, -3.4, 3.4, -2.6, 2.6, -1.8, 1.8].flatMap(t => [1, -1].map(sd => {
              const q = toS(v2.mul(p, t)), off = Math.abs(nS[0]) * w / 2 + Math.abs(nS[1]) * h / 2 + 4;
              return [q[0] + nS[0] * off * sd, q[1] + nS[1] * off * sd]; })) },
          ], [line]);
        }
        const O = toS([0, 0]);
        for (const k of ['a', 'b', 'c', 'd']) {
          const v = st[k], col = pts[k].col; P.arrow([0, 0], v, col);
          if (v2.len(v) < 1e-9) continue;
          const T = toS(v);
          P.labels([{ pri: 1, text: `${k} = ${fv(v)}`, col, size: 14, cands: (w, h) => ringAround(T, Math.atan2(T[1] - O[1], T[0] - O[0]), w, h) }]);
        }
      },
      // sotto il grafico: cosine similarity di b, c, d con a (formula con i vettori del caso e risultato), aggiornata mentre si trascina
      foot: st => { const a = st.a, na = v2.len(a);
        return '<div class="pfoot-t">Cosine similarity con $\\mathbf{a}$</div>' + OTH.map(([k]) => { const v = st[k], nv = v2.len(v), col = pts[k].col, d = v2.dot(a, v);
          const lhs = `\\cos(\\mathbf{a}, \\mathbf{${k}})`;
          if (na < 1e-9 || nv < 1e-9) return `<div class="cosrow" style="color:${col}">$${lhs}$ non definita (vettore nullo)</div>`;
          const A = v2.dot(a, a), B = v2.dot(v, v);
          return fcalc(k, lhs, [
            `\\dfrac{${vtex(a)} \\cdot ${vtex(v)}}{\\|${vtex(a)}\\|_2\\,\\|${vtex(v)}\\|_2}`,
            `\\dfrac{${ptex(a[0])} \\cdot ${ptex(v[0])} + ${ptex(a[1])} \\cdot ${ptex(v[1])}}{\\sqrt{${ptex(a[0])}^2 + ${ptex(a[1])}^2}\\,\\sqrt{${ptex(v[0])}^2 + ${ptex(v[1])}^2}}`,
            `\\dfrac{${fmt(d)}}{\\sqrt{${fmt(A)}} \\cdot \\sqrt{${fmt(B)}}}`,
            `\\dfrac{${fmt(d)}}{\\sqrt{${fmt(A * B)}}}`,
            `\\dfrac{${fmt(d)}}{${fmt(Math.sqrt(A * B), 3)}}`,
          ], fmt(d / na / nv, 3), col, 'cosrow'); }).join(''); },
    };
  })(), cap: '' },
  '1-vettori/1.5.2-linear-independence-indipendenza-lineare': { kind: 'plane', plane: {
    range: 5, pts: { u: { at: [1, 0], col: BLUE }, v: { at: [0, 1], col: RED } },
    ctl: [{ type: 'presets', label: 'casi', items: [{ label: 'caso 1: indipendenti', set: { u: [1, 0], v: [0, 1] } }, { label: 'caso 2: dipendenti', set: { u: [1, 2], v: [2, 4] } }] }],
    draw(P, st) {
      P.infLine(st.u, BLUE, { alpha: 0.25, w: 6 }); P.infLine(st.v, RED, { alpha: 0.25, w: 3 });
      P.arrow([0, 0], st.v, RED, 'v', { labSide: -1 }); P.arrow([0, 0], st.u, BLUE, 'u');
    },
    foot: st => { const { u, v } = st, dep = Math.abs(v2.cross(u, v)) < 1e-9;
      if (!dep) return fline('<b style="color:#16a34a">linearmente indipendenti</b>: due direzioni distinte') + fline('nessun $k$ con $\\mathbf{v} = k\\,\\mathbf{u}$');
      const k = v2.len(u) > 1e-9 ? (Math.abs(u[0]) > 1e-9 ? v[0] / u[0] : v[1] / u[1]) : null;
      return fline('<b style="color:#dc2626">linearmente dipendenti</b>: stessa retta') + (k !== null ? fline(`$\\mathbf{v} = k\\,\\mathbf{u}$: $${vtex(v)} = ${fmt(k)} \\cdot ${vtex(u)}$`) : ''); },
  }, cap: 'Le fasce colorate sono le rette generate da ciascun vettore. Se coincidono, un vettore è multiplo dell\'altro e **non aggiunge una nuova direzione**.' },
  '1-vettori/1.5.1-ortogonalita': { kind: 'plane', plane: {
    range: 4, pts: { a: { at: [1, 2], col: BLUE }, b: { at: [2, -1], col: RED } },
    draw(P, st) {
      const d = v2.dot(st.a, st.b);
      if (Math.abs(d) < 1e-9 && v2.len(st.a) > 1e-9 && v2.len(st.b) > 1e-9) P.rightAngle([0, 0], st.a, st.b, GREEN);
      else if (v2.len(st.a) > 1e-9 && v2.len(st.b) > 1e-9) P.arc([0, 0], st.a, st.b, 26, GREY);
      P.arrow([0, 0], st.a, BLUE, 'a'); P.arrow([0, 0], st.b, RED, 'b', { labSide: -1 });
    },
    foot: st => { const d = v2.dot(st.a, st.b);
      return fline(`$\\mathbf{a} \\cdot \\mathbf{b} = ${vtex(st.a)} \\cdot ${vtex(st.b)} = ${fmt(d)}$: ` +
        (Math.abs(d) < 1e-9 ? '<b style="color:#16a34a">ortogonali</b>' : `<span style="color:#6b7785">${d > 0 ? 'angolo acuto' : 'angolo ottuso'}, non ortogonali</span>`)); },
  }, cap: 'Due vettori sono **ortogonali** quando il prodotto scalare è zero: compare il simbolo dell\'angolo retto.' },
  '1-vettori/1.5.3-spazio': { kind: 'plane', plane: {
    range: 6, center: [2, 2.5], pts: { p: { at: [3, 2], col: BLUE }, q: { at: [1, 5], col: RED } },
    draw(P, st) { P.arrow([0, 0], st.p, BLUE, fv(st.p)); P.arrow([0, 0], st.q, RED, fv(st.q), { labSide: -1 }); },
  }, cap: 'Lo spazio $\\mathbb{R}^2$ contiene tutti i vettori a due componenti: ogni coppia $(x, y)$ è un vettore del piano.' },
  '1-vettori/1.5.4-basis-base': { kind: 'plane', plane: {
    range: 5, center: [1.5, 1], pts: { u: { at: [1, 0], col: BLUE }, v: { at: [0, 1], col: RED }, x: { at: [3, 2], col: PURPLE } },
    ctl: [{ type: 'presets', label: 'basi', items: [
      { label: 'canonica', set: { u: [1, 0], v: [0, 1] } }, { label: '(1, 1), (−1, 1)', set: { u: [1, 1], v: [-1, 1] } },
      { label: '(2, 1), (1, 2)', set: { u: [2, 1], v: [1, 2] } }, { label: 'non è una base', set: { u: [1, 2], v: [2, 4] } }] }],
    draw(P, st) {
      const { u, v, x } = st, d = v2.cross(u, v);
      if (Math.abs(d) > 1e-9) {
        P.gridT([[u[0], v[0]], [u[1], v[1]]], 'rgba(147,51,234,0.13)');
        const c1 = v2.cross(x, v) / d, c2 = v2.cross(u, x) / d, p = v2.mul(u, c1);
        P.arrow([0, 0], p, BLUE, null, { w: 2, dash: [5, 4] }); P.arrow(p, x, RED, null, { w: 2, dash: [5, 4] });
      }
      P.arrow([0, 0], u, BLUE, 'u'); P.arrow([0, 0], v, RED, 'v', { labSide: -1 }); P.arrow([0, 0], x, PURPLE, 'x', { w: 3 });
    },
    foot: st => { const { u, v, x } = st, d = v2.cross(u, v);
      if (Math.abs(d) < 1e-9) return fline('<b style="color:#dc2626">non è una base</b>: i vettori sono dipendenti e non generano il piano');
      const c1 = v2.cross(x, v) / d, c2 = v2.cross(u, x) / d;
      return fline(`$\\mathbf{x} = c_1\\,\\mathbf{u} + c_2\\,\\mathbf{v}$: $${vtex(x)} = ${fmt(c1)} \\cdot ${vtex(u)} + ${ptex(c2)} \\cdot ${vtex(v)}$`, PURPLE) +
        fline(`coordinate nella base: $(${fmt(c1)},\\ ${fmt(c2)})$`); },
  }, cap: 'La griglia viola è il sistema di riferimento della base. Le **coordinate** di $\\mathbf{x}$ dicono quanti passi fare lungo $\\mathbf{u}$ e lungo $\\mathbf{v}$. Cambia la base: il vettore resta lo stesso, le coordinate cambiano.' },
  '1-vettori/1.5.5-span': { kind: 'plane', plane: {
    range: 5, pts: { u: { at: [1, 0], col: BLUE }, v: { at: [0, 1], col: RED } }, vals: { a: 1.5, b: -1 },
    ctl: [{ type: 'slider', key: 'a', min: -3, max: 3, step: 0.5, label: '$a$' }, { type: 'slider', key: 'b', min: -3, max: 3, step: 0.5, label: '$b$' },
      { type: 'presets', label: 'esempi', items: [{ label: '(1, 0), (0, 1)', set: { u: [1, 0], v: [0, 1] } }, { label: '(1, 2), (2, 4)', set: { u: [1, 2], v: [2, 4] } }, { label: '(1, 1), (2, 2)', set: { u: [1, 1], v: [2, 2] } }] }],
    draw(P, st) {
      const { u, v } = st, nu = v2.len(u) > 1e-9, nv = v2.len(v) > 1e-9;
      if (Math.abs(v2.cross(u, v)) > 1e-9) P.fillAll('rgba(22,163,74,0.08)');
      else if (nu || nv) P.infLine(nu ? u : v, GREEN, { w: 8, alpha: 0.3 });
      const c = v2.add(v2.mul(u, st.a), v2.mul(v, st.b));
      P.arrow([0, 0], u, BLUE, 'u'); P.arrow([0, 0], v, RED, 'v', { labSide: -1 });
      P.arrow([0, 0], c, GREEN, 'a·u + b·v', { w: 2.4 });
    },
    foot: st => { const { u, v } = st, nu = v2.len(u) > 1e-9, nv = v2.len(v) > 1e-9, c = v2.add(v2.mul(u, st.a), v2.mul(v, st.b));
      return fline(`$a\\,\\mathbf{u} + b\\,\\mathbf{v} = ${fmt(st.a)} \\cdot ${vtex(u)} + ${ptex(st.b)} \\cdot ${vtex(v)} = ${vtex(c)}$`, GREEN) +
        fline(Math.abs(v2.cross(u, v)) > 1e-9 ? 'span = <b style="color:#16a34a">tutto il piano</b>' : (nu || nv) ? 'span = <b style="color:#16a34a">una retta</b>' : 'span = il solo vettore nullo'); },
  }, cap: 'In verde lo span: l\'insieme di **tutte** le combinazioni lineari. Muovi $a$ e $b$: la punta verde non esce mai dallo span.' },
  '1-vettori/1.4.9-proiezione': { kind: 'plane', plane: {
    range: 4, center: [1.2, 1.5], pts: { a: { at: [2, 3], col: BLUE }, b: { at: [1, 1], col: RED } },
    draw(P, st) {
      const { a, b } = st, bb = v2.dot(b, b);
      P.infLine(b, RED, { dash: [5, 5], alpha: 0.4 });
      if (bb > 1e-9) {
        const c = v2.dot(a, b) / bb, p = v2.mul(b, c);
        P.line(p, a, GREY, { dash: [4, 4] });
        if (v2.len(v2.sub(a, p)) > 1e-9 && v2.len(p) > 1e-9) P.rightAngle(p, v2.sub(a, p), v2.mul(b, -Math.sign(c) || 1), GREY);
        P.arrow([0, 0], p, GREEN, 'proj', { w: 4, labSide: -1 });
      }
      P.arrow([0, 0], b, RED, 'b', { labSide: -1 }); P.arrow([0, 0], a, BLUE, 'a');
    },
    foot: st => { const { a, b } = st, bb = v2.dot(b, b); if (bb < 1e-9) return fline('$\\mathbf{b}$ nullo: nessuna retta su cui proiettare');
      const c = v2.dot(a, b) / bb, p = v2.mul(b, c), r = v2.sub(a, p);
      return fline(`$\\text{proj}_{\\mathbf{b}}\\,\\mathbf{a} = \\dfrac{${vtex(a)} \\cdot ${vtex(b)}}{${vtex(b)} \\cdot ${vtex(b)}}\\,${vtex(b)} = ${vtex(p)}$`, GREEN) +
        fline(`$(\\mathbf{a} - \\text{proj}_{\\mathbf{b}}\\,\\mathbf{a}) \\cdot \\mathbf{b} = (${vtex(a)} - ${vtex(p)}) \\cdot ${vtex(b)} = ${fmt(v2.dot(r, b))}$`, GREY); },
  }, cap: 'La proiezione (verde) è l\'"ombra" di $\\mathbf{a}$ sulla retta di $\\mathbf{b}$. La parte restante, tratteggiata, è sempre **perpendicolare** a $\\mathbf{b}$.' },
  '1-vettori/1.6-esercizi-sui-vettori': exScene([
    [1, [
      { label: 'u + v', terms: [X([2, -1, 3], 'u'), '+', X([1, 4, -2], 'v'), '=', Q([3, 3, 1], 'u + v', 0)], cap: 'Scrivi tu le componenti di $\\mathbf{u} + \\mathbf{v}$ nelle caselle.' },
      { label: '3u', terms: [X(3), '·', X([2, -1, 3], 'u'), '=', Q([6, -3, 9], '3u', 1)], cap: 'Scrivi tu le componenti di $3\\mathbf{u}$ nelle caselle.' },
      { label: '2u − v', terms: [X(2), '·', X([2, -1, 3], 'u'), '=', Q([4, -2, 6], '2u'), '\n', txt('2u'), '−', X([1, 4, -2], 'v'), '=', Q([3, -6, 8], '2u − v', 2)], cap: 'Scrivi tu prima le componenti di $2\\mathbf{u}$, poi quelle di $2\\mathbf{u} - \\mathbf{v}$.' },
    ]],
    [2, [
      { label: 'u · v', terms: [X([2, -1, 3], 'u'), '·', X([1, 4, -2], 'v'), '=', Q(-8, 'u · v', true)], cap: 'Scrivi tu il valore di $\\mathbf{u} \\cdot \\mathbf{v}$; poi: l\'angolo è acuto, retto o ottuso?' },
    ]],
    [3, [
      { label: '‖a‖₁', terms: [X([3, -4, 12], 'a'), txt('→ Σ |aᵢ| →'), Q(19, '‖a‖₁', 0)], cap: 'Scrivi tu la norma 1 di $\\mathbf{a}$: la somma dei valori assoluti.' },
      { label: '‖a‖₂', terms: [X([3, -4, 12], 'a'), txt('→ √ Σ aᵢ² →'), Q(13, '‖a‖₂', 1)], cap: 'Scrivi tu la norma 2 di $\\mathbf{a}$: la radice della somma dei quadrati.' },
      { label: '‖a‖∞', terms: [X([3, -4, 12], 'a'), txt('→ max |aᵢ| →'), Q(12, '‖a‖∞', 2)], cap: 'Scrivi tu la norma infinito di $\\mathbf{a}$: il valore assoluto più grande.' },
    ]],
    [4, [
      { label: 'q − p', terms: [X([4, 6], 'q'), '−', X([1, 2], 'p'), '=', Q([3, 4], 'q − p')], cap: 'Prima la differenza: scrivi tu le componenti di $\\mathbf{q} - \\mathbf{p}$.' },
      { label: 'd(p, q)', needs: [0], terms: [X([4, 6], 'q'), '−', X([1, 2], 'p'), '=', R_([3, 4], 'w = q − p'), '\n', txt('√(w₁² + w₂²)'), '=', Q(5, 'd(p, q)', true)], cap: 'La distanza tra $\\mathbf{p}$ e $\\mathbf{q}$ è la norma 2 di $\\mathbf{q} - \\mathbf{p}$: la radice della somma dei quadrati delle sue componenti. Scrivi tu $d(\\mathbf{p}, \\mathbf{q})$.' },
    ]],
    [5, [
      { label: '‖b‖₂', terms: [X([2, -3, 6], 'b'), txt('→ √ Σ bᵢ² →'), Q(7, '‖b‖₂', 0)], cap: 'Scrivi tu $\\|\\mathbf{b}\\|_2$: la radice della somma dei quadrati delle componenti.' },
      { label: '2b', terms: [X(2), '·', X([2, -3, 6], 'b'), '=', Q([4, -6, 12], '2b', 1)], cap: 'Scrivi tu le componenti di $2\\mathbf{b}$.' },
      { label: '‖2b‖₂', needs: [1], terms: [R_([4, -6, 12], '2b'), txt('→ √ Σ (2bᵢ)² →'), Q(14, '‖2b‖₂', 2)], cap: 'Scrivi tu la norma 2 di $2\\mathbf{b}$, il risultato del passaggio 2.' },
      { label: 'confronto', needs: [0, 2], terms: [R_(14, '‖2b‖₂'), '/', R_(7, '‖b‖₂'), '=', Q(2, '‖2b‖₂ / ‖b‖₂', 3)], cap: 'Che relazione c\'è tra le due norme? Scrivi tu il loro rapporto.' },
    ]],
    [6, [
      { label: 'coppia 1', terms: [X([1, 2, 2], 'a'), '·', X([2, 1, -2], 'b'), '=', Q(0, 'a · b'), '\n',
        txt('√ Σ aᵢ²'), '=', Q(3, '‖a‖₂'), txt(','), txt('√ Σ bᵢ²'), '=', Q(3, '‖b‖₂'), '\n',
        txt('a · b / (‖a‖₂ · ‖b‖₂)'), '=', Q(0, 'cos θ', 0)],
        cap: 'Coppia 1, $\\mathbf{a} = (1, 2, 2)$ e $\\mathbf{b} = (2, 1, -2)$: scrivi tu prima $\\mathbf{a} \\cdot \\mathbf{b}$ e le due norme, poi la cosine similarity. Che cosa significa geometricamente?' },
      { label: 'coppia 2', terms: [X([3, 4], 'a'), '·', X([6, 8], 'b'), '=', Q(50, 'a · b'), '\n',
        txt('√ Σ aᵢ²'), '=', Q(5, '‖a‖₂'), txt(','), txt('√ Σ bᵢ²'), '=', Q(10, '‖b‖₂'), '\n',
        txt('a · b / (‖a‖₂ · ‖b‖₂)'), '=', Q(1, 'cos θ', 1)],
        cap: 'Coppia 2, $\\mathbf{a} = (3, 4)$ e $\\mathbf{b} = (6, 8)$: scrivi tu prima $\\mathbf{a} \\cdot \\mathbf{b}$ e le due norme, poi la cosine similarity. Che cosa significa geometricamente?' },
    ]],
    [7, [
      { label: 'k', terms: [X([2, 1], 'u', { quiz: [1], reveal: true }), '·', X([3, -6], 'v'), '=', X(0)], cap: 'Perché $\\mathbf{u} = (2, k)$ e $\\mathbf{v} = (3, -6)$ siano ortogonali il prodotto scalare deve essere $0$: scrivi tu il valore di $k$ nella casella.' },   // quiz: [1] → casella solo su k
    ]],
    [8, [
      { label: 'proj', terms: [txt('a'), '=', X([3, 4]), txt(','), txt('b'), '=', X([2, 1]), '\n',
        txt('a · b'), '=', Q(10, ''), txt(','), txt('b · b'), '=', Q(5, ''), '\n',
        txt('proj b a (proiezione di a su b)'), '=', Q([4, 2], '', 0)],
        cap: 'Scrivi tu prima $\\mathbf{a} \\cdot \\mathbf{b}$ e $\\mathbf{b} \\cdot \\mathbf{b}$, poi le componenti di $\\text{proj}_{\\mathbf{b}}\\,\\mathbf{a} = \\frac{\\mathbf{a} \\cdot \\mathbf{b}}{\\mathbf{b} \\cdot \\mathbf{b}}\\,\\mathbf{b}$.' },
      { label: 'a − proj', needs: [0], terms: [X([3, 4], 'a'), '−', X([4, 2], 'proj_b a'), '=', Q([-1, 2], 'a − proj_b a', 1)], cap: 'Scrivi tu la parte di $\\mathbf{a}$ che resta tolta la proiezione.' },
      { label: 'verifica', needs: [1], terms: [X([-1, 2], 'a − proj_b a'), '·', X([2, 1], 'b'), '=', Q(0, 'prodotto scalare', [2, 3])], cap: 'Verifica l\'ortogonalità: scrivi tu il prodotto scalare con $\\mathbf{b}$.' },
    ]],
    [9, [
      { label: 'c₁, c₂', terms: [Q(1, 'c₁', true), X([1, 2], 'v₁'), '+', Q(2, 'c₂', true), X([3, 1], 'v₂'), '=', X([7, 4], 'w')], cap: 'Scrivi tu i coefficienti $c_1$ e $c_2$ della combinazione lineare $\\mathbf{w} = c_1\\mathbf{v}_1 + c_2\\mathbf{v}_2$.' },
    ]],
    [10, [
      { label: 'insieme 1', terms: [Q(-2, 'c', arange(4)), X([1, 2]), '=', X([-2, -4])], cap: 'Esiste $c$ con $c\\,(1, 2) = (-2, -4)$? Scrivilo tu: i due vettori sono dipendenti o indipendenti?' },
      { label: 'insieme 2', terms: [Q(1, 'c₁', arange(3, 4)), X([1, 0, 1]), '+', Q(1, 'c₂', arange(3, 4)), X([0, 1, 1]), '=', X([1, 1, 2])], cap: 'Il terzo vettore è combinazione dei primi due? Scrivi tu $c_1$ e $c_2$: dipendenti o indipendenti?' },
      { label: 'insieme 3', terms: [Q(0, 'c₁', arange(5, 7)), X([1, 0, 0]), '+', Q(0, 'c₂', arange(5, 7)), X([1, 1, 0]), '+', Q(0, 'c₃', arange(5, 7)), X([1, 1, 1]), '=', X([0, 0, 0])], cap: 'Scrivi tu l\'unica soluzione del sistema: dipendenti o indipendenti?' },
    ]],
    [11, [
      { label: '{(1, 2)}', terms: [X([[1, 2]], 'vettori (righe)'), txt('→ dimensione dello span →'), Q(1, 'dim', 0)], cap: 'Scrivi tu la dimensione dello span ($1$ = retta, $2$ = piano). Com\'è fatto geometricamente?' },
      { label: '+ (2, 4)', terms: [X([[1, 2], [2, 4]], 'vettori (righe)'), txt('→ dimensione dello span →'), Q(1, 'dim', 1)], cap: 'Scrivi tu la dimensione dello span: il secondo vettore aggiunge una direzione nuova?' },
      { label: '+ (0, 1)', terms: [X([[1, 2], [0, 1]], 'vettori (righe)'), txt('→ dimensione dello span →'), Q(2, 'dim', arange(5, 2))], cap: 'Scrivi tu la dimensione dello span di $(1, 2)$ e $(0, 1)$.' },
      { label: 'e₁, e₂', terms: [X([[1, 0, 0], [0, 1, 0]], 'vettori (righe)'), txt('→ dimensione dello span →'), Q(2, 'dim', 7)], cap: 'Scrivi tu la dimensione dello span in $\\mathbb{R}^3$: quale piano è?' },
      { label: '(3, 5, 0)?', terms: [Q(3, 'c₁', 8), X([1, 0, 0]), '+', Q(5, 'c₂', 8), X([0, 1, 0]), '=', X([3, 5, 0])], cap: '$(3, 5, 0)$ appartiene allo span? Scrivi tu i coefficienti. E per $(1, 1, 1)$ esisterebbero?' },
    ]],
    [12, [
      { label: 'indipendenza', terms: [Q(0, 'c₁', arange(7)), X([1, 1]), '+', Q(0, 'c₂', arange(7)), X([1, -1]), '=', X([0, 0])], cap: 'Una base deve essere fatta di vettori indipendenti: scrivi tu l\'unica soluzione.' },
      { label: 'coordinate', terms: [Q(3, 'c₁', arange(7, 7)), X([1, 1]), '+', Q(2, 'c₂', arange(7, 7)), X([1, -1]), '=', X([5, 1])], cap: 'Scrivi tu le coordinate di $(5, 1)$ rispetto alla base $\\{(1, 1), (1, -1)\\}$.' },
    ]],
    [13, [
      { label: 'tre vettori', terms: [Q(2, 'c₁', 0), X([1, 0]), '+', Q(3, 'c₂', 0), X([0, 1]), '=', X([2, 3])], cap: '"Tre vettori di $\\mathbb{R}^2$ sono sempre dipendenti": prova con $(1, 0), (0, 1), (2, 3)$ e scrivi tu i coefficienti. Vero o falso?' },
      { label: 'u · v = 0', terms: [X([1, 1], 'u'), '·', X([1, -1], 'v'), '=', Q(0, 'u · v', [1, 2])], cap: '"Se $\\mathbf{u} \\cdot \\mathbf{v} = 0$ uno dei due è nullo": scrivi tu il prodotto scalare. Vero o falso?' },
      { label: 'cos θ = 1', terms: [X([4, 3], 'a'), '·', X([8, 6], 'b'), '=', Q(50, 'a · b'), '\n',
        txt('√ Σ aᵢ²'), '=', Q(5, '‖a‖₂'), txt(','), txt('√ Σ bᵢ²'), '=', Q(10, '‖b‖₂'), '\n',
        txt('a · b / (‖a‖₂ · ‖b‖₂)'), '=', Q(1, 'cos θ', arange(3, 3))],
        cap: '"Cosine similarity $1$ vuol dire vettori uguali": scrivi tu prima $\\mathbf{a} \\cdot \\mathbf{b}$ e le due norme, poi la cosine similarity. $\\mathbf{a}$ e $\\mathbf{b}$ sono uguali?' },
      { label: 'norme', terms: [X([3, -4, 12], 'a'), txt('→ ‖a‖∞, ‖a‖₂, ‖a‖₁ →'), Q([12, 13, 19], '(‖a‖∞, ‖a‖₂, ‖a‖₁)', arange(4, 6))], cap: '"$\\|\\mathbf{a}\\|_\\infty \\leq \\|\\mathbf{a}\\|_2 \\leq \\|\\mathbf{a}\\|_1$": scrivi tu le tre norme nell\'ordine e controlla. Vale sempre?' },
    ]],
  ], FX_VEC, { padOff: true }),   // padOff: pulsanti di rotazione in basso a sinistra disattivati

  // ===== 2. Matrici
  '2-matrici/2.1-che-cos-e-una-matrice': { kind: 'tensor', steps: [
    { label: 'A 2×3', state: TT(A23), cap: '$\\mathbf{A} \\in \\mathbb{R}^{2 \\times 3}$: **2 righe** e **3 colonne**. Prima le righe, poi le colonne.' },
    { label: '3×2', state: TT([[1, 2], [3, 4], [5, 6]]), keep: 'none', cap: 'Una matrice $3 \\times 2$ è una struttura **diversa**: 3 righe e 2 colonne.' },
  ] },
  '2-matrici/2.2-righe-e-colonne-come-vettori': { kind: 'tensor', steps: [
    { label: 'A', state: TT(A23), cap: 'La stessa matrice si può leggere per righe o per colonne.' },
    { label: 'riga 1', hl: row(0), cap: 'Riga 1: il vettore riga $\\begin{bmatrix} 1 & 2 & 3 \\end{bmatrix}$, dimensione $1 \\times 3$.' },
    { label: 'riga 2', hl: row(1), cap: 'Riga 2: $\\begin{bmatrix} 4 & 5 & 6 \\end{bmatrix}$.' },
    ...[0, 1, 2].map(j => ({ label: `colonna ${j + 1}`, hl: col(j), cap: `Colonna ${j + 1}: il vettore colonna $\\begin{bmatrix} ${j + 1} \\\\ ${j + 4} \\end{bmatrix}$, dimensione $2 \\times 1$.` })),
    { label: 'dataset', state: TT([[80, 3, 2], [120, 4, 2], [55, 2, 1], [95, 3, 1]]), keep: 'none', cap: 'Nel ML un dataset è una matrice $m \\times n$: una **riga per campione**, una **colonna per feature**.' },
    { label: 'un campione', hl: row(1), groups: GR([4], i => ({ hl: { 0: row(i) }, cap: `Una riga: le feature di un appartamento, $(${[[80, 3, 2], [120, 4, 2], [55, 2, 1], [95, 3, 1]][i].join(', ')})$.` })) },
    { label: 'una feature', hl: col(0), groups: GR([3], j => ({ hl: { 0: col(j) }, cap: `Una colonna: ${['la superficie', 'il numero di stanze', 'il numero di bagni'][j]} di tutti gli appartamenti.` })) },
  ] },
  '2-matrici/2.3-gli-elementi-di-una-matrice': { kind: 'tensor', base: 1, steps: [
    { label: 'A', state: TT(A23), cap: 'Ogni elemento ha due indici: **riga**, poi **colonna**. Qui gli indici partono da 1, come in matematica.' },
    ...[[0, 1], [1, 2]].map(p => ({ label: `a${SUB[p[0]]}${SUB[p[1]]}`, hl: [p], groups: GR([2, 3], (i, j) => ({ hl: { 0: at(i, j) }, label: `a${SUB[i]}${SUB[j]}`, cap: `$a_{${i + 1}${j + 1}} = ${A23[i][j]}$: riga ${i + 1}, colonna ${j + 1}.` })) })),
    { label: 'A[0, 1]', base: 0, hl: [[0, 1]], groups: GR([2, 3], (i, j) => ({ hl: { 0: at(i, j) }, label: `A[${i}, ${j}]`, cap: `In NumPy gli indici partono da **0**: $a_{${i + 1}${j + 1}}$ è \`A[${i}, ${j}]\`.` })) },
    { label: 'A[0]', base: 0, hl: row(0), groups: GR([2], i => ({ hl: { 0: row(i) }, label: `A[${i}]`, cap: `\`A[${i}]\`: la ${['prima', 'seconda'][i]} riga, \`[${A23[i].join(' ')}]\`.` })) },
    { label: 'A[:, 1]', base: 0, hl: col(1), groups: GR([3], j => ({ hl: { 0: col(j) }, label: `A[:, ${j}]`, cap: `\`A[:, ${j}]\`: la ${['prima', 'seconda', 'terza'][j]} colonna, \`[${A23.map(r => r[j]).join(' ')}]\` (shape \`(2,)\`).` })) },
  ] },
  // matrici particolari: una sola card, un foglio per ogni tipo (nomi dei fogli in SHEETS)
  '2-matrici/2.4-matrici-particolari': { kind: 'tensor', base: 1, steps: [
    { label: '2×2', state: TT(A22), cap: 'Stesso numero di righe e di colonne: $2 \\times 2$.' },
    { label: '0', state: TT([[0, 0], [0, 0]]), keep: 'none', cap: 'La matrice nulla $\\mathbf{0}$: tutti gli elementi valgono zero.' },
    { label: 'diagonale principale', state: TT([[1, 2, 3], [4, 5, 6], [7, 8, 9]]), keep: 'none', hl: idx => idx[0] === idx[1], cap: 'In una matrice quadrata la **diagonale principale** va da $a_{11}$ ad $a_{nn}$.' },
    { label: 'diagonale', state: TT([[3, 0, 0], [0, 5, 0], [0, 0, 2]]), keep: 'none', hl: idx => idx[0] === idx[1], cap: 'Gli unici elementi non nulli stanno sulla **diagonale principale**.' },
    { label: 'fuori diagonale', hl: idx => idx[0] !== idx[1], cap: 'Tutti gli elementi fuori dalla diagonale sono **zero**.' },
    { label: 'I₃', state: TT([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), keep: 'none', hl: idx => idx[0] === idx[1], cap: '$\\mathbf{I}_3$: una matrice diagonale con tutti **1** sulla diagonale.' },
    { label: 'S', state: TT([[1, 7, 4], [7, 2, 5], [4, 5, 3]]), keep: 'none', cap: 'Una matrice simmetrica è "specchiata" rispetto alla diagonale principale.' },
    { label: 'a₁₂ = a₂₁', hl: [[0, 1], [1, 0]], cap: '$a_{12} = a_{21} = 7$.' },
    { label: 'a₁₃ = a₃₁', hl: [[0, 2], [2, 0]], cap: '$a_{13} = a_{31} = 4$.' },
    { label: 'a₂₃ = a₃₂', hl: [[1, 2], [2, 1]], cap: '$a_{23} = a_{32} = 5$.' },
    { label: 'trasposta', op: ['perm', '1, 0'], cap: 'Trasponendo, gli elementi si scambiano di posto, ma la matrice resta **identica**: $\\mathbf{S} = \\mathbf{S}^\\top$.' },
  ] },
  '2-matrici/2.5.3-trasposizione-transpose': { kind: 'eq', steps: [
    { label: 'Aᵀ', terms: [X(A23, 'A (2×3)', { hl: row(0) }), txt('→ trasposta →'), R_(tp(A23), 'Aᵀ (3×2)', { hl: col(0) })],
      groups: GR([2], i => ({ hl: { 0: row(i), 2: col(i) },
        cap: `Le righe di $\\mathbf{A}$ diventano le **colonne** di $\\mathbf{A}^\\top$: la ${['prima', 'seconda'][i]} riga (evidenziata) è la ${['prima', 'seconda'][i]} colonna. L'elemento in posizione $(i, j)$ va in $(j, i)$, per esempio $(\\mathbf{A}^\\top)_{31} = a_{13} = 3$. Trasponendo due volte si torna ad $\\mathbf{A}$.` })) },
  ] },
  '2-matrici/2.5.1-addizione': { kind: 'eq', steps: [
    { label: 'A + B', terms: [X(A22, 'A'), '+', X(B22, 'B'), '=', R_([[6, 8], [10, 12]], 'A + B')], cap: 'La somma avviene elemento per elemento; il risultato ha la stessa dimensione degli addendi.' },
    { label: 'A − B', terms: [X(A22, 'A'), '−', X(B22, 'B'), '=', R_([[-4, -4], [-4, -4]], 'A − B')], cap: 'La sottrazione funziona nello stesso modo.' },
  ] },
  '2-matrici/2.5.2-moltiplicazione-per-uno-scalare': { kind: 'eq', steps: [
    { label: '3A', terms: [X(3), '·', X(A22, 'A'), '=', R_([[3, 6], [9, 12]], '3A')], cap: 'Ogni elemento viene moltiplicato per lo stesso scalare: $3 \\times 1 = 3$, $3 \\times 2 = 6$, $3 \\times 3 = 9$, $3 \\times 4 = 12$.' },
  ] },
  '2-matrici/2.5.4-norma-di-una-matrice-frobenius': { kind: 'eq', steps: [
    { label: '‖A‖F', terms: [
        txt('A'), '=', X([[1, 2], [2, 4]]), '\n',
        txt('‖A‖F'), '=', txt('√(1² + 2² + 2² + 4²)'), '\n',
        '=', txt('√(1 + 4 + 4 + 16)'), '\n',
        '=', txt('√25'), '\n',
        '=', R_(5)],
      cap: 'Si elevano al quadrato tutti gli elementi, si sommano e si prende la radice, come per la norma $L_2$ di un vettore: $\\|\\mathbf{A}\\|_F = \\sqrt{25} = 5$.' },
  ] },
  '2-matrici/2.5.5-prodotto-matrice-vettore': { kind: 'eq', steps: [
    { label: 'Ax', terms: [
        txt('Ax'), '=', X(A23), '·', X([[1], [0], [2]]), '\n',
        txt('(Ax)₁'), '=', txt('1 × 1 + 2 × 0 + 3 × 2 = 7'), '\n',
        txt('(Ax)₂'), '=', txt('4 × 1 + 5 × 0 + 6 × 2 = 16'), '\n',
        txt('Ax'), '=', R_([[7], [16]])],
      cap: 'Dimensioni $(2 \\times 3)(3 \\times 1)$: le **interne** coincidono ($3 = 3$), le **esterne** danno il risultato, $2 \\times 1$. Ogni componente del risultato è una riga di $\\mathbf{A}$ per il vettore: $(\\mathbf{A}\\mathbf{x})_i = \\sum_j a_{ij}\\,x_j$.' },
    { label: 'per colonne', terms: [
        txt('Ax'), '=', X(A23), '·', X([[1], [0], [2]]), '\n',
        '=', X(1), '·', X([[1], [4]]), '+', X(0), '·', X([[2], [5]]), '+', X(2), '·', X([[3], [6]]), '\n',
        '=', X([[1], [4]]), '+', X([[0], [0]]), '+', X([[6], [12]]), EQ, R_([[7], [16]])],
      cap: 'Lettura per colonne: $\\mathbf{A}\\mathbf{x} = x_1\\,\\mathbf{a}_{:,1} + x_2\\,\\mathbf{a}_{:,2} + x_3\\,\\mathbf{a}_{:,3}$ è una **combinazione lineare delle colonne** di $\\mathbf{A}$, con le componenti di $\\mathbf{x}$ come coefficienti.' },
    { label: 'x come riga', terms: [
        txt('Ax'), '=', X(A23), '·', X([[1, 0, 2]]), '\n',
        txt('dimensioni'), '=', txt('(2 × 3)(1 × 3):  3 ≠ 1  →  non definito', RED)],
      cap: 'Con un vettore riga $(2 \\times 3)(1 \\times 3)$ le dimensioni interne non coincidono: il prodotto **non è definito**.' },
    { label: 'Xw + b', terms: [
        txt('ŷ'), '=', X([[80, 3, 2], [120, 4, 2], [55, 2, 1]]), '·', X([[1], [10], [5]]), '+', X(20), '\n',
        txt('ŷ₁'), '=', txt('80 × 1 + 3 × 10 + 2 × 5 + 20 = 140'), '\n',
        txt('ŷ₂'), '=', txt('120 × 1 + 4 × 10 + 2 × 5 + 20 = 190'), '\n',
        txt('ŷ₃'), '=', txt('55 × 1 + 2 × 10 + 1 × 5 + 20 = 100'), '\n',
        txt('ŷ'), '=', R_([[140], [190], [100]])],
      cap: 'Nel ML: $\\hat{\\mathbf{y}} = \\mathbf{X}\\mathbf{w} + b$ calcola le previsioni di **tutti** i campioni (righe di $\\mathbf{X}$) con un solo prodotto: $\\hat{y}_i = \\sum_j x_{ij}\\,w_j + b$ (pesi $\\mathbf{w}$ e bias $b = 20$ di esempio).' },
  ] },
  '2-matrici/2.5.6-prodotto-elemento-per-elemento-hadamard': { kind: 'eq', steps: [
    { label: 'A ⊙ B e AB', terms: [HEAD('Prodotto di Hadamard'), '\n',
        X(A22, 'A'), '⊙', X(B22, 'B'), '=', R_([[5, 12], [21, 32]], 'A ⊙ B'), '\n',
        HEAD('Prodotto tra matrici'), '\n',
        X(A22, 'A'), '·', X(B22, 'B'), '=', R_(mm(A22, B22), 'AB')],
      cap: 'Posizione per posizione: $1 \\times 5 = 5$, $2 \\times 6 = 12$, $3 \\times 7 = 21$, $4 \\times 8 = 32$. Il prodotto di Hadamard: `A * B` in NumPy. Sotto, il prodotto tra matrici `A @ B`: un risultato **completamente diverso**.' },
  ] },
  '2-matrici/2.5.7-prodotto-tra-matrici-matrix-multiplication': { kind: 'eq', steps: [
    (() => { const C = mm(A22, B22), c = (i, j) => `c_{${i + 1}${j + 1}} = ${A22[i][0]} \\times ${B22[0][j]} + ${A22[i][1]} \\times ${B22[1][j]} = ${C[i][j]}`;
      return { label: 'AB', groups: GR([2, 2], (i, j) => ({ hl: { 0: row(i), 2: col(j), 4: at(i, j) }, data: { 4: partial(C, f => f === 2 * i + j) },
          s: { 6: `c${SUB[i]}${SUB[j]}`, 8: `${A22[i][0]} × ${B22[0][j]} + ${A22[i][1]} × ${B22[1][j]} = ${C[i][j]}` } })), terms: [
          X(A22, 'A', { hl: row(0) }), '·', X(B22, 'B', { hl: col(0) }), '=', R_(partial(C, f => f === 0), 'C', { hl: at(0, 0) }), '\n',
          txt('c₁₁'), '=', txt(`${A22[0][0]} × ${B22[0][0]} + ${A22[0][1]} × ${B22[1][0]} = ${C[0][0]}`), '\n',
          X(A22, 'A (2×2)'), '·', X(B22, 'B (2×2)'), '=', R_(C, 'C (2×2)')],
        cap: `$(m \\times n)(n \\times p) = m \\times p$: colonne di $\\mathbf{A}$ = righe di $\\mathbf{B}$. Ogni elemento è riga per colonna: $${c(0, 0)}$, $${c(0, 1)}$, $${c(1, 0)}$, $${c(1, 1)}$.` }; })(),
    { label: 'BA ≠ AB', groups: GR([2, 2], (i, j) => ({ hl: { 0: row(i), 2: col(j), 4: at(i, j), 6: row(i), 8: col(j), 10: at(i, j) } })), terms: [X(A22, 'A', { hl: row(0) }), '·', X(B22, 'B', { hl: col(0) }), '=', R_(mm(A22, B22), 'AB', { hl: at(0, 0) }), '\n',
        X(B22, 'B', { hl: row(0) }), '·', X(A22, 'A', { hl: col(0) }), '=', R_(mm(B22, A22), 'BA', { hl: at(0, 0) })],
      cap: 'Sopra $\\mathbf{AB}$, sotto le stesse matrici in ordine inverso: $\\mathbf{BA} \\neq \\mathbf{AB}$. Il prodotto tra matrici **non è commutativo**.' },
  ] },
  '2-matrici/2.7.1-matrici-come-trasformazioni-lineari': { ...transformScene({ A: [[1, 0], [0, 1]], presets: [['identità', [[1, 0], [0, 1]]], ['scalatura', [[2, 0], [0, 3]]], ['rotazione 90°', [[0, -1], [1, 0]]], ['riflessione asse x', [[1, 0], [0, -1]]], ['taglio', [[1, 1], [0, 1]]]] }),
    cap: 'La matrice trasforma tutto il piano: la griglia blu è l\'immagine di quella quadrata. Le frecce rossa e verde sono le **colonne** di $\\mathbf{A}$, cioè le immagini di $\\mathbf{e}_1$ ed $\\mathbf{e}_2$. Trascina le punte delle frecce, o $\\mathbf{x}$, e prova i diversi esempi.' },
  '2-matrici/2.7.2-vettori-della-base-canonica-e-colonne-di-una-mat': { kind: 'eq', steps: [
    { label: 'Ae₁', terms: [X([[1, -3, 5], [-2, 0, 1], [0, 3, 3]], 'A', { hl: col(0) }), '·', X([[1], [0], [0]], 'e₁', { hl: [0] }), '=', R_([[1], [-2], [0]], 'colonna 1')],
      groups: baseCols([[1, -3, 5], [-2, 0, 1], [0, 3, 3]], 1, j => ({ lab: { 2: 'e' + SUB[j], 4: `colonna ${j + 1}` },
        cap: `$\\mathbf{A}\\mathbf{e}_${j + 1}$ è la **colonna ${j + 1}** di $\\mathbf{A}$: gli zeri annullano tutto il resto. Allo stesso modo ${[0, 1, 2].filter(x => x !== j).map(x => `$\\mathbf{A}\\mathbf{e}_${x + 1}$`).join(' e ')} danno ${[0, 1, 2].filter(x => x !== j).map(x => `la colonna ${x + 1}`).join(' e ')}.` })) },
    { label: '(0, 5, 0)', groups: baseCols([[1, -3, 5], [-2, 0, 1], [0, 3, 3]], 5, j => ({ lab: { 2: '5e' + SUB[j], 4: `5 · colonna ${j + 1}` } })), terms: [X([[1, -3, 5], [-2, 0, 1], [0, 3, 3]], 'A', { hl: col(1) }), '·', X([[0], [5], [0]], '5e₂', { hl: [1] }), '=', R_([[-15], [0], [15]], '5 · colonna 2')], cap: 'Con $5$ al posto di $1$ la colonna risulta moltiplicata per 5.' },
    { label: 'non quadrata', groups: baseCols([[1, -3, 5, 2], [-2, 0, 1, 0], [0, 3, 3, 0]], 1, j => ({ lab: { 2: `e${SUB[j]} ∈ ℝ⁴` } })), terms: [X([[1, -3, 5, 2], [-2, 0, 1, 0], [0, 3, 3, 0]], 'A (3×4)', { hl: col(0) }), '·', X([[1], [0], [0], [0]], 'e₁ ∈ ℝ⁴', { hl: [0] }), '=', R_([[1], [-2], [0]], 'ℝ³')], cap: 'Una matrice $3 \\times 4$ trasforma vettori di $\\mathbb{R}^4$ in vettori di $\\mathbb{R}^3$.' },
  ] },
  '2-matrici/2.7.3-autovalori-e-autovettori-eigenvalues-and-eigenve': { kind: 'plane', plane: {
    range: 8, pts: { v: { at: [1, 0], col: BLUE } }, vals: { A: [[2, 1], [1, 2]] },   // la matrice si sceglie dagli esempi, non si scrive a mano
    ctl: [
      { type: 'presets', label: 'vettore v', items: [{ label: '(1, 1)', set: { v: [1, 1] } }, { label: '(1, −1)', set: { v: [1, -1] } }, { label: '(1, 0)', set: { v: [1, 0] } }] },
      { type: 'presets', label: 'matrice', items: [{ label: 'esempio', set: { A: [[2, 1], [1, 2]] } }, { label: 'λ < 0', set: { A: [[-1, 0], [0, 2]] } }, { label: 'rotazione (nessun autovettore)', set: { A: [[0, -1], [1, 0]] } }] }],
    draw(P, st) {
      eig2(st.A).forEach(e => P.infLine(e.v, PURPLE, { dash: [6, 5], alpha: 0.55, w: 1.6 }));
      const Av = v2.mv(st.A, st.v), ok = parallel(st.v, Av) || (v2.len(st.v) > 1e-9 && v2.len(Av) < 1e-9);
      P.arrow([0, 0], Av, ORANGE, 'Av', { w: ok ? 4 : 2.6, labSide: -1 });
      P.arrow([0, 0], st.v, BLUE, 'v');
    },
    foot: st => { const Av = v2.mv(st.A, st.v), es = eig2(st.A);
      const ok = v2.len(st.v) > 1e-9 && (parallel(st.v, Av) || v2.len(Av) < 1e-9);
      const lam = ok ? (Math.abs(st.v[0]) > 1e-9 ? Av[0] / st.v[0] : Av[1] / st.v[1]) : null;
      return fline(`$\\mathbf{A}\\mathbf{v} = ${mtex(st.A)} ${ctex(st.v)} = ${ctex(Av)}$` + (ok ? ` $= ${fmt(lam)} \\cdot ${ctex(st.v)}$` : ''), ORANGE) +
        fline(ok ? `<b style="color:#16a34a">autovettore</b>: $\\mathbf{A}\\mathbf{v} = \\lambda\\mathbf{v}$ con $\\lambda = ${fmt(lam)}$` : '<span style="color:#6b7785">la direzione cambia: non è un autovettore</span>') +
        fline('autovalori di $\\mathbf{A}$: ' + (es.length ? es.map(e => `$\\lambda = ${fmt(e.l)}$`).join(', ') : 'nessuno reale')); },
  }, cap: 'Le rette viola tratteggiate sono le direzioni degli **autovettori**. Trascina $\\mathbf{v}$ su una di esse: $\\mathbf{A}\\mathbf{v}$ (arancione) resta sulla stessa retta, moltiplicato per $\\lambda$.' },
  // determinante 2 × 2: la matrice con le frecce sulle due diagonali (blu: ad, rossa: bc, che si sottrae),
  // poi ad − bc con i suoi numeri, negli stessi colori, e la risoluzione
  // (+ l'area del parallelogramma delle colonne, |det|); 3 × 3: sviluppo lungo la prima riga,
  // ogni elemento per il determinante 2 × 2 che resta togliendo la sua riga e colonna
  '2-matrici/2.6.1-determinante': (() => {
    const DIAG = { arrows: [[0, 3, BLUE], [1, 2, RED]] };
    const det2 = ([[a, b], [c, d]], name, cap) => { const D = a * d - b * c; return { label: `det ${name}`, cap, terms: [
      txt(name), '=', X([[a, b], [c, d]], undefined, DIAG), '\n',
      txt(`det(${name})`), '=', txt(`${a} × ${d}`, BLUE), '−', txt(`${b} × ${c}`, RED), '\n',
      '=', txt(`${a * d}`, BLUE), '−', txt(`${b * c}`, RED), EQ, R_(D), '\n',
      txt('area'), '=', txt(`|det(${name})| = ${Math.abs(D)}`)] }; };    const B = [[2, 1, 1], [1, 3, 2], [0, 1, 4]];
    const minor = j => B.slice(1).map(r => r.filter((_, k) => k !== j));
    const d2 = ([[p, q], [r, s]]) => p * s - q * r;
    const ms = [0, 1, 2].map(minor), ds = ms.map(d2), v = B[0];
    return { kind: 'eq', noPad: true, lock: true, steps: [   // noPad: nessun pulsante di rotazione, in nessun foglio
      det2([[3, 1], [1, 2]], 'A', 'Freccia blu: diagonale principale, $3 \\times 2$. Freccia rossa: l\'altra diagonale, $1 \\times 1$, che si sottrae. Il valore assoluto, $5$, è l\'area del parallelogramma che ha per lati le colonne $(3, 1)$ e $(1, 2)$.'),
      det2([[1, 3], [2, 1]], 'A′', 'Le colonne di $\\mathbf{A}$ scambiate: il parallelogramma è lo stesso, l\'area resta $5$, ma il determinante diventa **negativo**. Il segno dipende dall\'ordine delle colonne.'),
      det2([[1, 2], [2, 4]], 'C', 'La seconda colonna $(2, 4)$ è il doppio della prima $(1, 2)$: le colonne sono **linearmente dipendenti**, stanno sulla stessa retta e il parallelogramma ha area nulla. Determinante **zero**: $\\mathbf{C}$ non ha inversa.'),
      // il significato geometrico: il piano interattivo (le colonne si trascinano), senza pulsanti di rotazione
      { label: 'area', plane: {
        range: 5, center: [0, 0], pts: { a: { at: [3, 1], col: RED }, b: { at: [1, 2], col: GREEN } },   // le colonne di A
        ctl: [{ type: 'presets', label: 'esempi', items: [{ label: 'A (det 5)', set: { a: [3, 1], b: [1, 2] } }, { label: 'A′: colonne scambiate', set: { a: [1, 2], b: [3, 1] } }, { label: 'C: colonne dipendenti', set: { a: [1, 2], b: [2, 4] } }] }],
        draw(P, st) {
          const { a, b } = st, d = v2.cross(a, b);
          P.poly([[0, 0], a, v2.add(a, b), b], Math.abs(d) < 1e-9 ? null : d > 0 ? 'rgba(49,86,211,0.16)' : 'rgba(224,138,0,0.22)', d >= 0 ? '#3156d3' : ORANGE);
          P.arrow([0, 0], a, RED, 'colonna 1'); P.arrow([0, 0], b, GREEN, 'colonna 2', { labSide: -1 });
        },
        foot: st => { const { a, b } = st, d = v2.cross(a, b);
          return fline(`$\\det ${mtex([[a[0], b[0]], [a[1], b[1]]])} = ${ptex(a[0])} \\cdot ${ptex(b[1])} - ${ptex(b[0])} \\cdot ${ptex(a[1])} = ${fmt(d)}$`) +
            fline(`area del parallelogramma $= |\\det| = ${fmt(Math.abs(d))}$` +
              (Math.abs(d) < 1e-9 ? ': <b style="color:#dc2626">colonne linearmente dipendenti</b>' : d < 0 ? ': <span style="color:#e08a00">segno negativo, ordine delle colonne invertito</span>' : '')); },
      }, cap: 'Le due colonne di $\\mathbf{A}$, $(3, 1)$ e $(1, 2)$, sono i lati del parallelogramma: la sua area è $|\\det|$. Trascina le colonne fino ad allinearle: l\'area, e il determinante, diventano **zero**.' },
      { label: 'det B (3 × 3)', groups: GR([3], j => ({ hl: { 2: at(0, j), [6 + 4 * j]: all, [8 + 4 * j]: all },
          cap: `$b_{1${j + 1}} = ${v[j]}$ moltiplica il determinante $2 \\times 2$ che resta togliendo la riga 1 e la colonna ${j + 1}, che vale $${ds[j]}$: il prodotto è $${v[j]} \\times ${signed(ds[j])} = ${v[j] * ds[j]}$, con il segno $${'+-+'[j]}$.` })), terms: [
          txt('B'), '=', X(B, undefined, { hl: row(0) }), '\n',
          txt('det(B)'), '=', X(v[0], undefined, { hl: all }), txt('det', undefined, { snug: true }), X(ms[0], undefined, DIAG),
            '−', X(v[1], undefined, { hl: all }), txt('det', undefined, { snug: true }), X(ms[1], undefined, DIAG),
            '+', X(v[2], undefined, { hl: all }), txt('det', undefined, { snug: true }), X(ms[2], undefined, DIAG), '\n',
          '=', txt(`${v[0]} × ${ds[0]} − ${v[1]} × ${ds[1]} + ${v[2]} × ${ds[2]}`), '\n',
          '=', txt(`${v[0] * ds[0]} − ${v[1] * ds[1]} + ${v[2] * ds[2]}`), EQ, R_(v[0] * ds[0] - v[1] * ds[1] + v[2] * ds[2])],
        cap: 'Ogni elemento della prima riga (evidenziata) moltiplica il determinante $2 \\times 2$ che resta togliendo la sua riga e la sua colonna; i tre prodotti si sommano con i segni $+$, $-$, $+$. Ogni $2 \\times 2$ si calcola con le due diagonali, come nel foglio precedente.' },
    ] }; })(),
  '2-matrici/2.6.2-matrice-aggiunta': { kind: 'eq', steps: [
    { label: 'adj(A)', terms: [
        txt('A'), '=', X([[3, 1], [1, 2]]), '\n',
        txt('cofattori'), '=', X([[2, -1], [-1, 3]]), '\n',
        txt('adj(A)'), '=', txt('(cofattori)ᵀ'), EQ, R_([[2, -1], [-1, 3]])],
      cap: 'Per ogni elemento si eliminano la sua riga e la sua colonna: resta un numero, con il segno a scacchiera. $C_{11} = +2$, $C_{12} = -1$, $C_{21} = -1$, $C_{22} = +3$. Trasponendo si ottiene $\\text{adj}(\\mathbf{A})$: $a$ e $d$ scambiati, $b$ e $c$ con il segno cambiato.' },
  ] },
  '2-matrici/2.6.3-matrice-inversa': { kind: 'eq', steps: [
    // la matrice di partenza, il suo determinante, poi l'aggiunta divisa per il determinante
    { label: 'A⁻¹', terms: [
        txt('A'), '=', X([[3, 1], [1, 2]]), '\n',
        txt('det(A)'), '=', txt('3 × 2 − 1 × 1 = 5'), '\n',
        txt('A⁻¹'), '=', Object.assign(X(0.2, '1 / det(A)'), { frac: true }), '·', X([[2, -1], [-1, 3]], 'adj(A)'), EQ, R_([[0.4, -0.2], [-0.2, 0.6]], 'A⁻¹')],
      cap: '$\\det(\\mathbf{A}) = 5 \\neq 0$, quindi $\\mathbf{A}$ è invertibile: l\'aggiunta si divide per 5. Moltiplicando, $\\mathbf{A}\\mathbf{A}^{-1} = \\mathbf{I}$, come $5 \\times \\frac{1}{5} = 1$.' },
    // il sistema da risolvere (x incognito), poi la soluzione con l'inversa
    { label: 'x = A⁻¹b', terms: [
        X([[3, 1], [1, 2]], 'A'), '·', X(nulls([2, 1]), 'x'), '=', X([[4], [3]], 'b'), '\n',
        X([[0.4, -0.2], [-0.2, 0.6]], 'A⁻¹'), '·', X([[4], [3]], 'b'), '=', R_([[1], [1]], 'x')],
      cap: 'Il sistema $\\mathbf{A}\\mathbf{x} = \\mathbf{b}$, con $\\mathbf{x}$ incognito, si risolve moltiplicando per l\'inversa: $\\mathbf{x} = \\mathbf{A}^{-1}\\mathbf{b}$. Verifica: $3 + 1 = 4$, $1 + 2 = 3$.' },
  ] },
  // un solo foglio: A e B affiancate; sotto, la somma delle prime due colonne di B che dà la terza
  '2-matrici/2.6.4-rango-rank': { kind: 'eq', steps: [
    { label: 'A e B', groups: GR([3], j => ({ hl: { 5: col(j), [7 + 2 * j]: all },
        ...(j === 2 ? {} : { cap: `In $\\mathbf{A}$ nessuna colonna è combinazione lineare delle altre: **rango 3** (pieno). In $\\mathbf{B}$ la colonna ${j + 1} (evidenziata) è uno dei due addendi: sommata alla colonna ${2 - j} dà la terza, che quindi non aggiunge direzioni, **rango 2**.` }) })), terms: [
        txt('A'), '=', X([[1, 0, 2], [0, 1, 3], [0, 0, 1]]), txt('B'), '=', X([[1, 2, 3], [2, 4, 6], [1, 1, 2]], undefined, { hl: col(2) }), '\n',
        X([[1], [2], [1]], 'colonna 1 di B'), '+', X([[2], [4], [1]], 'colonna 2 di B'), '=', X([[3], [6], [2]], 'colonna 3 di B', { hl: all })],
      cap: 'In $\\mathbf{A}$ nessuna colonna è combinazione lineare delle altre: **rango 3** (pieno). In $\\mathbf{B}$ la terza colonna (evidenziata) è la somma delle prime due: non aggiunge direzioni, **rango 2**.' },
  ] },
  '2-matrici/2.7.4-determinante-e-trasformazioni-lineari': { ...transformScene({ A: [[2, 0], [0, 3]], noX: true, showF: true, areaInfo: true,
    presets: [['scalatura (det 6)', [[2, 0], [0, 3]]], ['riflessione (det −1)', [[1, 0], [0, -1]]], ['rotazione (det 1)', [[0, -1], [1, 0]]], ['singolare (det 0)', [[1, 2], [2, 4]]]] }),
    cap: 'Il quadrato unitario diventa il parallelogramma delle colonne: la sua area è $|\\det|$. La "F" mostra l\'orientamento: con determinante negativo appare **specchiata**; con determinante nullo il piano si schiaccia su una retta.' },
  '2-matrici/2.6.5-matrici-singolari': { ...transformScene({ A: [[1, 2], [2, 4]], x: [2, -1], autoMorph: false,
    presets: [['singolare', [[1, 2], [2, 4]]], ['invertibile', [[1, 2], [0, 4]]]],
    ctl: [{ type: 'presets', label: 'vettore x', items: [{ label: '(2, −1)', set: { x: [2, -1] } }, { label: '(4, −2)', set: { x: [4, -2] } }, { label: '(1, 1)', set: { x: [1, 1] } }] }],
    extra(P, st, M) {
      if (Math.abs(v2.det(st.A)) > 1e-9 || st.t < 0.999) return;
      const k = Math.abs(st.A[0][1]) > 1e-9 || Math.abs(st.A[0][0]) > 1e-9 ? [-st.A[0][1], st.A[0][0]] : [1, 0];
      P.infLine(k, RED, { dash: [6, 5], alpha: 0.6, w: 2 });
      P.text(v2.mul(k, 1.6 / v2.len(k)), 'Av = 0', RED, 13, [0, -14]);
    } }),
    cap: '' },   // nessuna didascalia
  '2-matrici/2.8-esercizi-sulle-matrici': (() => {
    const A1 = [[1, -2, 0], [3, 5, 4]], B = [[0, 2], [-1, 2]], C = [[1, 0, 2], [-1, 3, 1]];
    const SQ = [[0, 1, 1, 0], [0, 0, 1, 1]], R90 = [[0, -1], [1, 0]], SX = [[1, 0], [0, -1]];
    const ND = { undef: false };   // es. 5: ogni dimensione ha anche la spunta "non definito"
    const dims = (na, a, nb, b) => [X(nulls(a), `${na} (${a.join(' × ')})`), '·', X(nulls(b), `${nb} (${b.join(' × ')})`)];   // nome e dimensione di ogni matrice
    const Xr = [[50, 2], [80, 3], [120, 4]], w = [[2], [10]], Xw = mm(Xr, w);
    const Xr2 = [[40, 1], [60, 2], [90, 3]], w2 = [[3], [5]], Xw2 = mm(Xr2, w2);   // es. 15, secondo passaggio: altri numeri
    return exScene([
      [1, [
        { label: 'dimensione', terms: [X(A1, 'A'), txt('→ righe × colonne →'), Q([2, 3], '(righe, colonne)', 0)], cap: 'Scrivi tu la dimensione di $\\mathbf{A}$.' },
        { label: 'a₁₂, a₂₃', terms: [X(A1, 'A'), txt('→'), Q([-2, 4], '(a₁₂, a₂₃)', 1)], cap: 'Scrivi tu gli elementi $a_{12}$ e $a_{23}$.' },
        { label: 'riga 2', terms: [X(A1, 'A'), txt('→'), Q([3, 5, 4], 'seconda riga', 2)], cap: 'Scrivi tu la seconda riga come vettore.' },
        { label: 'colonna 3', terms: [X(A1, 'A'), txt('→'), Q([[0], [4]], 'terza colonna', 3)], cap: 'Scrivi tu la terza colonna come vettore.' },
      ]],
      // un solo foglio: ogni matrice ha di fianco le sue opzioni (pick) da spuntare, poi "verifica"; ok = indici delle risposte giuste, [] = nessuna
      [2, [{ label: 'classifica', terms: [
        X([[3, 0], [0, 3]], 'M1', { pick: { items: CLASSI, ok: [0, 2, 4] }, reveal: 0 }), X([[1, 7], [7, 2]], 'M2', { pick: { items: CLASSI, ok: [0, 4] }, reveal: 1 }), '\n',
        X([[0, 0], [0, 0]], 'M3', { pick: { items: CLASSI, ok: [0, 1, 2, 4] }, reveal: 2 }), X([[1, 2, 3]], 'M4', { pick: { items: CLASSI, ok: [] }, reveal: 3 })],
        cap: 'Per ogni matrice spunta tutte le sue proprietà, poi premi **verifica**. Una matrice può averne più di una, o nessuna.' }]],
      [3, [
        { label: 'A + B', terms: [X(A22, 'A'), '+', X(B, 'B'), '=', Q(ew(A22, B, (x, y) => x + y), 'A + B', 0)], cap: 'Scrivi tu gli elementi di $\\mathbf{A} + \\mathbf{B}$ nelle caselle.' },
        { label: '2A − B', terms: [X(2), '·', X(A22, 'A'), '=', Q(deep(A22, x => 2 * x), '2A', 1), '\n', txt('2A'), '−', X(B, 'B'), '=', Q(ew(A22, B, (x, y) => 2 * x - y), '2A − B', 2)], cap: 'Scrivi tu prima gli elementi di $2\\mathbf{A}$, poi quelli di $2\\mathbf{A} - \\mathbf{B}$.' },
        { label: 'Aᵀ', terms: [X(A22, 'A'), txt('→ trasposta →'), Q(tp(A22), 'Aᵀ', 3)], cap: 'Scrivi tu gli elementi di $\\mathbf{A}^\\top$ nelle caselle.' },
        { label: '‖B‖F', terms: [X(B, 'B'), txt('→ √ Σ b²ᵢⱼ →'), Q(3, '‖B‖F', 4)], cap: 'Scrivi tu $\\|\\mathbf{B}\\|_F$: la radice della somma dei quadrati degli elementi.' },
      ]],
      [4, [
        { label: 'Cx', terms: [X(C, 'C'), '·', X([[1], [2], [3]], 'x'), '=', Q(mm(C, [[1], [2], [3]]), 'Cx', 0)], cap: 'Scrivi tu le componenti di $\\mathbf{C}\\mathbf{x}$ nelle caselle.' },
        { label: 'colonne', terms: [txt('1'), X([[1], [-1]], 'colonna 1'), '+', txt('2'), X([[0], [3]], 'colonna 2'), '+', txt('3'), X([[2], [1]], 'colonna 3'), '=', Q([[7], [8]], 'Cx', 1)], cap: '$\\mathbf{C}\\mathbf{x}$ è la combinazione delle colonne di $\\mathbf{C}$ con i pesi $1, 2, 3$: ricalcolala così.' },
      ]],
      [5, [
        { label: 'AB', terms: [...dims('A', [2, 3], 'B', [3, 4]), '=', Q([2, 4], 'dimensione di AB', 0, ND)], cap: '$\\mathbf{A}\\mathbf{B}$: è definito? Scrivi tu la dimensione del risultato, oppure spunta **non definito**.' },
        { label: 'BA', terms: [...dims('B', [3, 4], 'A', [2, 3]), '=', Q(nulls([2]), 'dimensione di BA', 1, { undef: true })], cap: '$\\mathbf{B}\\mathbf{A}$: è definito? Confronta le colonne di $\\mathbf{B}$ con le righe di $\\mathbf{A}$: scrivi tu la dimensione del risultato, oppure spunta **non definito**.' },
        { label: 'BC', terms: [...dims('B', [3, 4], 'C', [4, 2]), '=', Q([3, 2], 'dimensione di BC', 2, ND)], cap: '$\\mathbf{B}\\mathbf{C}$: scrivi tu la dimensione del risultato, oppure spunta **non definito**.' },
        { label: 'CA', terms: [...dims('C', [4, 2], 'A', [2, 3]), '=', Q([4, 3], 'dimensione di CA', 3, ND)], cap: '$\\mathbf{C}\\mathbf{A}$: scrivi tu la dimensione del risultato, oppure spunta **non definito**.' },
        { label: 'ABC', terms: [X(nulls([2, 3]), 'A (2 × 3)'), '·', X(nulls([3, 4]), 'B (3 × 4)'), '·', X(nulls([4, 2]), 'C (4 × 2)'), '=', Q([2, 2], 'dimensione di ABC', 4, ND)], cap: '$\\mathbf{A}\\mathbf{B}\\mathbf{C}$: scrivi tu la dimensione del risultato, oppure spunta **non definito**.' },
        { label: 'AᵀA', terms: [...dims('Aᵀ', [3, 2], 'A', [2, 3]), '=', Q([3, 3], 'dimensione di AᵀA', 5, ND)], cap: '$\\mathbf{A}^\\top\\mathbf{A}$: scrivi tu la dimensione del risultato, oppure spunta **non definito**.' },
      ]],
      [6, [
        { label: 'AB', terms: [X(A22, 'A'), '·', X(B, 'B'), '=', Q(mm(A22, B), 'AB', 0)], cap: 'Scrivi tu gli elementi di $\\mathbf{A}\\mathbf{B}$ (riga per colonna).' },
        { label: 'BA', terms: [X(B, 'B'), '·', X(A22, 'A'), '=', Q(mm(B, A22), 'BA', 1)], cap: 'Scrivi tu gli elementi di $\\mathbf{B}\\mathbf{A}$: è uguale ad $\\mathbf{A}\\mathbf{B}$?' },
        { label: 'A ⊙ B', terms: [X(A22, 'A'), '⊙', X(B, 'B'), '=', Q(ew(A22, B, (x, y) => x * y), 'A ⊙ B', [2, 5])], cap: 'Scrivi tu il prodotto di Hadamard, elemento per elemento. In NumPy: `A * B`.' },
        { label: '(AB)ᵀ', needs: [0], terms: [X(mm(A22, B), 'AB'), txt('→ trasposta →'), Q(tp(mm(A22, B)), '(AB)ᵀ', 3)], cap: 'Scrivi tu $(\\mathbf{A}\\mathbf{B})^\\top$.' },
        { label: 'AᵀBᵀ', terms: [txt('A'), '=', X(A22), txt(','), txt('B'), '=', X(B), '\n',
          txt('Aᵀ'), '=', Q(tp(A22), ''), txt(','), txt('Bᵀ'), '=', Q(tp(B), ''), '\n',
          txt('Aᵀ · Bᵀ'), '=', Q(mm(tp(A22), tp(B)), '', 4)],
          cap: 'Scrivi tu prima $\\mathbf{A}^\\top$ e $\\mathbf{B}^\\top$, poi $\\mathbf{A}^\\top\\mathbf{B}^\\top$: è uguale a $(\\mathbf{A}\\mathbf{B})^\\top$?' },
      ]],
      [7, [[[3, 1], [2, 4]], [[2, 6], [1, 3]], [[0, -1], [1, 0]]].map((M, i) => ({ label: 'matrice ' + (i + 1), terms: [X(M, 'M' + (i + 1)), txt('→ det →'), Q(M[0][0] * M[1][1] - M[0][1] * M[1][0], 'det', i)],
        cap: 'Scrivi tu il determinante. Che area ha il quadrato di lato $1$ dopo la trasformazione? La matrice è invertibile?' }))],
      [8, [[[-1, 0], [0, 1]], [[3, 0], [0, 3]], [[0, 1], [1, 0]], [[1, 1], [0, 1]]].map((M, i) => ({ label: 'matrice ' + (i + 1),
        terms: [X(M, 'M' + (i + 1)), '·', X(SQ, 'V (vertici del quadrato)'), '=', X(mm(M, SQ), 'M' + (i + 1) + 'V (vertici trasformati)', { col: RES, quiz: true, pick: { items: TRASF, ok: [[0], [1], [0], [3]][i] }, reveal: i })],
        cap: `Le colonne di $\\mathbf{V}$ sono i vertici del quadrato di lato $1$: $(0, 0)$, $(1, 0)$, $(1, 1)$, $(0, 1)$. Scrivi tu $\\mathbf{M}_${i + 1}\\mathbf{V}$: ogni colonna è un vertice trasformato. Poi spunta che trasformazione è e premi **verifica**.` }))],
      [9, [
        { label: 'matrice', terms: [txt('A'), '·', X([[1], [0]]), '=', X([[2], [-1]]), txt(','), txt('A'), '·', X([[0], [1]]), '=', X([[1], [3]]), '\n',
          txt('A'), '=', Q([[2, 1], [-1, 3]], '', 0)],
          cap: 'La matrice $\\mathbf{A}$ trasforma $(1, 0)$ in $(2, -1)$ e $(0, 1)$ in $(1, 3)$. La prima colonna di $\\mathbf{A}$ è dove va $(1, 0)$, la seconda è dove va $(0, 1)$: scrivi tu $\\mathbf{A}$.' },
        { label: '(4, −2)', terms: [txt('4'), X([[2], [-1]], 'Ae₁'), '−', txt('2'), X([[1], [3]], 'Ae₂'), '=', Q([[6], [-10]], 'A(4, −2)', 1)], cap: '$(4, -2) = 4\\mathbf{e}_1 - 2\\mathbf{e}_2$: scrivi tu il vettore trasformato combinando le colonne.' },
      ]],
      [10, [
        { label: 'prima R, poi S', terms: [X(SX, 'S'), '·', X(R90, 'R'), '=', Q(mm(SX, R90), 'SR', 0)], cap: 'Prima $\\mathbf{R}$ e poi $\\mathbf{S}$ si scrive $\\mathbf{S}\\mathbf{R}$: scrivi tu la matrice.' },
        { label: 'prima S, poi R', terms: [X(R90, 'R'), '·', X(SX, 'S'), '=', Q(mm(R90, SX), 'RS', 1)], cap: 'Prima $\\mathbf{S}$ e poi $\\mathbf{R}$: scrivi tu $\\mathbf{R}\\mathbf{S}$.' },
        { label: 'SRv', needs: [0], terms: [X(mm(SX, R90), 'SR'), '·', X([[1], [0]], 'v'), '=', Q(mm(mm(SX, R90), [[1], [0]]), 'SRv', 2)], cap: 'Verifica su $\\mathbf{v} = (1, 0)$: scrivi tu $\\mathbf{S}\\mathbf{R}\\mathbf{v}$.' },
        { label: 'RSv', needs: [1], terms: [X(mm(R90, SX), 'RS'), '·', X([[1], [0]], 'v'), '=', Q(mm(mm(R90, SX), [[1], [0]]), 'RSv', 3)], cap: 'E con $\\mathbf{R}\\mathbf{S}$? Scrivi tu $\\mathbf{R}\\mathbf{S}\\mathbf{v}$: perché i due risultati sono diversi?' },
      ]],
      [11, [
        ...[[1, 1], [1, -2], [1, 0]].map((v, i) => ({ label: `v${'₁₂₃'[i]}`, terms: [X([[4, 1], [2, 3]], 'A'), '·', X(v.map(x => [x]), `v${'₁₂₃'[i]}`), '=', Q(mm([[4, 1], [2, 3]], v.map(x => [x])), `Av${'₁₂₃'[i]}`, i)],
          cap: `Scrivi tu $\\mathbf{A}\\mathbf{v}_${i + 1} = \\mathbf{A}${ctex(v)}$: è un multiplo del vettore? Se sì, di quanto (l'autovalore)?` })),
        { label: 'Δ', terms: [X([[4, 1], [2, 3]], 'A'), txt('→ (a − d)² + 4bc →'), Q(9, 'Δ', 3)], cap: 'Scrivi tu $\\Delta$: quante direzioni caratteristiche ci sono?' },
        { label: 'diagonale', terms: [X([[5, 0], [0, -2]], 'D'), txt('→ autovalori →'), Q([5, -2], '(λ₁, λ₂)', 4)], cap: 'Senza calcoli: scrivi tu gli autovalori. Quali sono gli autovettori? E per la rotazione di $90°$?' },
      ]],
      [12, [
        { label: 'A⁻¹', terms: [txt('A'), '=', X([[3, 1], [5, 2]]), '\n', txt('det A'), '=', Q(1, '', 0), '\n', txt('A⁻¹'), '=', Q([[2, -1], [-5, 3]], '', 1)], cap: 'Scrivi tu prima $\\det \\mathbf{A}$, poi gli elementi di $\\mathbf{A}^{-1}$.' },
        { label: 'AA⁻¹', needs: [0], terms: [X([[3, 1], [5, 2]], 'A'), '·', X([[2, -1], [-5, 3]], 'A⁻¹'), '=', Q([[1, 0], [0, 1]], 'AA⁻¹', 2)], cap: 'Verifica: scrivi tu il prodotto $\\mathbf{A}\\mathbf{A}^{-1}$.' },
        { label: 'x = A⁻¹b', needs: [0], terms: [X([[2, -1], [-5, 3]], 'A⁻¹'), '·', X([[1], [2]], 'b'), '=', Q([[0], [1]], 'x', 3)], cap: 'Scrivi tu la soluzione di $\\mathbf{A}\\mathbf{x} = \\mathbf{b}$, con $\\mathbf{b} = (1, 2)$.' },
      ]],
      [13, [
        ...[[[1, 2, 3], [2, 4, 6]], [[1, 0, 1], [0, 1, 1]], [[1, 2, 3], [4, 5, 6], [7, 8, 9]]].map((M, i) => ({ label: 'matrice ' + (i + 1), terms: [X(M, 'M' + (i + 1)), txt('→ rango →'), Q([1, 2, 2][i], 'rango', i)],
          cap: 'Scrivi tu il rango: quante righe (o colonne) indipendenti ci sono?' })),
        { label: 'det', terms: [X([[1, 2, 3], [4, 5, 6], [7, 8, 9]], 'M3'), txt('→ det →'), Q(0, 'det', 3)], cap: 'Scrivi tu il determinante di $\\mathbf{M}_3$: è singolare?' },
        { label: 'Av = 0', terms: [X([[1, 2, 3], [4, 5, 6], [7, 8, 9]], 'M3'), '·', X([[1], [-2], [1]], 'v', { quiz: [1], reveal: [4, 5] }), '=', X([[0], [0], [0]], '0')], cap: 'Con $v_1 = v_3 = 1$, scrivi tu $v_2$ nella casella perché $\\mathbf{M}_3\\mathbf{v} = \\mathbf{0}$. Che cosa implica per gli autovalori?' },
      ]],
      [14, [
        { label: 'AB = BA?', terms: [X([[1, 1], [0, 1]], 'A'), '·', X([[1, 0], [1, 1]], 'B'), '=', Q([[2, 1], [1, 1]], 'AB'), '\n',
          X([[1, 0], [1, 1]], 'B'), '·', X([[1, 1], [0, 1]], 'A'), '=', Q([[1, 1], [1, 2]], 'BA', 0)],
          cap: '"$\\mathbf{A}\\mathbf{B} = \\mathbf{B}\\mathbf{A}$ sempre": scrivi tu $\\mathbf{A}\\mathbf{B}$ e $\\mathbf{B}\\mathbf{A}$. Vero o falso?' },
        { label: 'rango 3 × 5', terms: [X(nulls([3, 5]), 'A (3 × 5)'), txt('→ rango massimo →'), Q(3, 'rango max', 1)], cap: '"Una $3 \\times 5$ può avere rango $4$": scrivi tu il rango massimo possibile. Vero o falso?' },
        { label: 'det = 0', terms: [X([[1, 2], [2, 4]], 'A'), '·', X([[2], [-1]], 'v'), '=', Q([[0], [0]], 'Av', 2)], cap: '"Determinante $0$ ⇒ autovalore $0$": $\\det \\mathbf{A} = 0$, scrivi tu $\\mathbf{A}\\mathbf{v}$. Vero o falso?' },
        { label: 'colonna di zeri', terms: [X([[1, 0], [3, 0]], 'A'), txt('→ det →'), Q(0, 'det', 3)], cap: '"Una colonna di zeri ⇒ singolare": scrivi tu il determinante. Vero o falso?' },
        { label: '2 × 3', terms: [X([[1, 0, 2], [0, 1, 1]], 'A (2 × 3)'), '·', X([[1], [1], [1]], 'v ∈ ℝ³'), '=', Q([[3], [2]], 'Av', 4)], cap: '"Una $2 \\times 3$ porta $\\mathbb{R}^3$ in $\\mathbb{R}^2$": scrivi tu il risultato. In che spazio sta?' },
        { label: 'simmetrica', terms: [X([1, 1], 'v₁'), '·', X([1, -1], 'v₂'), '=', Q(0, 'v₁ · v₂', 5)], cap: '"Le simmetriche hanno autovettori ortogonali": per $\\begin{bmatrix} 2 & 1 \\\\ 1 & 2 \\end{bmatrix}$ gli autovettori sono $\\mathbf{v}_1 = (1, 1)$ e $\\mathbf{v}_2 = (1, -1)$. Scrivi tu il prodotto scalare.' },
      ]],
      [15, [
        { label: 'Xw', terms: [X(Xr, 'X (3 × 2)'), '·', X(w, 'w (2 × 1)'), '=', Q(Xw, 'Xw (3 × 1)', [0, 1])], cap: 'Scrivi tu $\\mathbf{X}\\mathbf{w}$: una riga per appartamento. Controlla le dimensioni di ogni termine.' },
        { label: 'Xw + b', terms: [X(Xr2, 'X (3 × 2)'), '·', X(w2, 'w (2 × 1)'), '=', Q(Xw2, 'Xw (3 × 1)', 2), '\n',
          txt('Xw'), '+', X(10, 'b'), '=', Q(deep(Xw2, x => x + 10), 'ŷ', 3)],
          cap: 'Altri tre appartamenti, con un altro modello: scrivi tu prima $\\mathbf{X}\\mathbf{w}$, poi le previsioni $\\hat{\\mathbf{y}} = \\mathbf{X}\\mathbf{w} + b$ ($b$ si somma a ogni riga).' },
      ]],
    ], FX_MAT);
  })(),

  // ===== 3. Tensori
  '3-tensori/3.1-che-cos-e-un-tensore': { kind: 'tensor', steps: [
    { label: 'ordine 0', state: TT(1), cap: 'Uno scalare: **ordine 0**, nessun asse.' },
    { label: 'ordine 1', state: TT([1, 2, 3]), keep: 'prefix', cap: 'Un vettore: **ordine 1**, un asse.' },
    { label: 'ordine 2', state: TT([[1, 2, 3], [4, 5, 6]]), keep: 'prefix', cap: 'Una matrice: **ordine 2**, due assi (righe e colonne).' },
    { label: 'ordine 3', state: TT(X223), keep: 'prefix', rot: TILT, cap: 'Due matrici $2 \\times 3$ sovrapposte: un tensore di **ordine 3**, $\\mathbf{A} \\in \\mathbb{R}^{2 \\times 2 \\times 3}$. Il primo asse indica lo **strato**, il secondo la riga, il terzo la colonna.' },
  ] },
  '3-tensori/3.2-shape-e-assi': { kind: 'tensor', steps: [
    { label: '()', state: TT(7), cap: 'Scalare: shape $()$, ordine 0, 1 elemento.' },
    { label: '(3)', state: TT([1, 2, 3]), cap: 'Vettore: shape $(3)$, ordine 1.' },
    { label: '(3, 2)', state: TT([[1, 2], [3, 4], [5, 6]]), cap: 'Matrice: shape $(3, 2)$, ordine 2, $3 \\cdot 2 = 6$ elementi.' },
    { label: '(2, 3, 2)', state: TT([[[1, 2], [3, 4], [5, 6]], [[7, 8], [9, 10], [11, 12]]]), keep: 'prefix', rot: TILT, cap: 'Shape $(2, 3, 2)$: ordine 3 (la lunghezza della shape), $2 \\cdot 3 \\cdot 2 = 12$ elementi (il prodotto).' },
    { label: '(4, 2, 3, 2)', state: RS(rints(48, 7), 4, 2, 3, 2), keep: 'none', rot: TILT, cap: 'Shape $(4, 2, 3, 2)$: ordine 4, $4 \\cdot 2 \\cdot 3 \\cdot 2 = 48$ elementi. I blocchi 3D affiancati sono i valori del primo asse.' },
    { label: '(3, 4, 2, 3, 2)', state: RS(rints(144, 11), 3, 4, 2, 3, 2), keep: 'none', rot: TILT, cap: 'Shape $(3, 4, 2, 3, 2)$: ordine 5, $3 \\cdot 4 \\cdot 2 \\cdot 3 \\cdot 2 = 144$ elementi. Il primo asse ripete tre volte il tensore di ordine 4.' },
  ] },
  '3-tensori/3.3-gli-elementi-di-un-tensore': { kind: 'tensor', base: 1, rot: TILT, steps: [
    { label: 'aᵢⱼₖ', state: TT(X223), cap: '$\\mathbf{A} \\in \\mathbb{R}^{2 \\times 2 \\times 3}$: ogni elemento ha 3 indici, $a_{ijk}$ = strato $i$, riga $j$, colonna $k$. Per esempio $a_{111} = 1$, $a_{123} = 6$, $a_{212} = 8$: clicca un blocco per evidenziarlo. Fissando un indice resta una matrice ($\\mathbf{A}_{1,:,:}$ è lo strato 1, $\\mathbf{A}_{:,2,:}$ la seconda riga di ogni strato), fissandone due un vettore: $\\mathbf{A}_{2,1,:} = (7, 8, 9)$. In NumPy/PyTorch gli indici partono da 0: $a_{123}$ è `A[0, 1, 2]`.' },
  ] },
  // 3.4: stessi dati del testo della card; axn = significato di ogni asse, scritto accanto alla lettera
  '3-tensori/3.4-tensori-e-dati': (() => {
    const mirror = img => img.map(ch => ch.map(r => [...r].reverse()));                        // immagine specchiata
    const IMG = [[[255, 0, 0, 255], [0, 255, 100, 255]], [[0, 255, 0, 255], [0, 255, 100, 0]], [[0, 0, 255, 255], [0, 0, 100, 255]]];   // (C, H, W)
    const HWC = range(2).map(h => range(4).map(w => range(3).map(c => IMG[c][h][w])));
    return { kind: 'tensor', base: 1, rot: TILT, steps: [
      { label: 'tabella', state: TT([[50, 2, 30], [80, 3, 10], [120, 5, 5], [65, 2, 40]]), keep: 'none', rot: [0, 0], axn: ['appartamento', 'feature'],
        cap: '**4 appartamenti, 3 feature** (1 = m², 2 = stanze, 3 = anni). Ogni riga è un appartamento: il primo ha 50 m², 2 stanze e 30 anni.' },
      { label: 'serie temporali', state: TT([[[18, 60], [19, 58], [21, 55], [20, 57]], [[15, 70], [16, 68], [18, 65], [17, 66]]]), keep: 'none', rot: TILT, axn: ['sensore', 'ora', 'misura'],
        cap: '**2 sensori, 4 ore, 2 misure** (1 = temperatura, 2 = umidità). Ogni strato è la tabella di un sensore: davanti il sensore 1, dietro il sensore 2.' },
      { label: 'testo', state: TT([[[1, 0, 2, 1], [7, 3, 5, 2], [2, 8, 1, 6]], [[1, 0, 2, 1], [6, 4, 5, 3], [3, 9, 2, 7]]]), keep: 'none', rot: TILT, axn: ['frase', 'parola', 'embedding'],
        cap: '**2 frasi, 3 parole, 4 numeri per parola**. Ogni strato è una frase, ogni riga una parola: davanti "il gatto dorme", dietro "il cane corre".' },
      { label: '(C, H, W)', state: TT(IMG), keep: 'none', rot: TILT, axn: ['canale', 'riga', 'colonna'],
        cap: '**3 canali, 2 righe, 4 colonne** di pixel. Ogni strato è un colore: davanti il rosso, poi il verde, in fondo il blu. I 3 numeri nella stessa posizione formano un pixel.' },
      { label: '(H, W, C)', state: TT(HWC), keep: 'none', rot: TILT, axn: ['riga', 'colonna', 'canale'],
        cap: 'La **stessa immagine** con il canale come ultimo asse: **2 righe, 4 colonne, 3 canali**. Ora i 3 numeri di un pixel sono affiancati: il primo pixel è $(255, 0, 0)$, rosso.' },
      { label: 'batch', state: TT([IMG, mirror(IMG)]), keep: 'none', rot: TILT, axn: ['immagine', 'canale', 'riga', 'colonna'],
        cap: '**2 immagini, 3 canali, 2 righe, 4 colonne**. Ogni gruppo di blocchi è un\'immagine intera: la seconda è la prima specchiata.' },
      { label: 'video', state: TT([0, 1].map(t => range(3).map(c => range(2).map(h => range(4).map(w => c === 0 && h === 0 && w === t ? 255 : 0))))), keep: 'none', rot: TILT, axn: ['fotogramma', 'canale', 'riga', 'colonna'],
        cap: '**2 fotogrammi, 3 canali, 2 righe, 4 colonne**. Ogni gruppo di blocchi è un fotogramma. Guarda il $255$ nello strato davanti (il rosso): dal fotogramma 1 al 2 passa dalla colonna 1 alla 2. Il pixel rosso si è spostato.' },
      { label: 'batch di video', state: TT([[[0, 0], [0, 1]], [[1, 3], [1, 2]]].map(v => v.map(([r, k]) => range(3).map(c => range(2).map(h => range(4).map(w => c === 0 && h === r && w === k ? 255 : 0)))))), keep: 'none', rot: TILT, axn: ['video', 'fotogramma', 'canale', 'riga', 'colonna'],
        cap: '**2 video, 2 fotogrammi, 3 canali, 2 righe, 4 colonne**. In alto il video 1, in basso il video 2; da sinistra a destra i fotogrammi. Segui il $255$: nel video 1 il pixel rosso va verso destra, nel video 2 verso sinistra.' },
    ] };
  })(),
  '3-tensori/3.5.1-operazioni-elemento-per-elemento': { kind: 'eq', steps: [
    { label: 'A + B', rot: TILT, terms: [X([[[1, 2], [3, 4]], [[5, 6], [7, 8]]], 'A'), '+', X([[[1, 1], [1, 1]], [[2, 2], [2, 2]]], 'B'), '=', R_([[[2, 3], [4, 5]], [[7, 8], [9, 10]]], 'A + B')], cap: '$(\\mathbf{A} + \\mathbf{B})_{ijk} = a_{ijk} + b_{ijk}$: posizione per posizione, per qualsiasi ordine.' },
    { label: 'cA', rot: TILT, terms: [X(2), '·', X([[[1, 2], [3, 4]], [[5, 6], [7, 8]]], 'A'), '=', R_([[[2, 4], [6, 8]], [[10, 12], [14, 16]]], '2A')], cap: '$(c\\,\\mathbf{A})_{ijk} = c \\cdot a_{ijk}$.' },
    { label: 'A ⊙ B', rot: TILT, terms: [X([[[1, 2], [3, 4]], [[5, 6], [7, 8]]], 'A'), '⊙', X([[[1, 1], [1, 1]], [[2, 2], [2, 2]]], 'B'), '=', R_([[[1, 2], [3, 4]], [[10, 12], [14, 16]]], 'A ⊙ B')], cap: '$(\\mathbf{A} \\odot \\mathbf{B})_{ijk} = a_{ijk} \\cdot b_{ijk}$.' },
    { label: 'ReLU', rot: [0, 0], groups: [{ key: [0], hl: { 1: (i, v) => v < 0, 3: (i, v) => v === 0 } }, { key: [1], hl: { 1: (i, v) => v > 0, 3: (i, v) => v > 0 }, cap: 'Una funzione applicata a ogni elemento: la ReLU, $\\max(0, x)$, lascia uguali i positivi.' }], terms: [txt('ReLU'), X([[-1, 2], [3, -4]], '', { hl: (i, v) => v < 0 }), '=', R_([[0, 2], [3, 0]], '', { hl: (i, v) => v === 0 })], cap: 'Una funzione applicata a ogni elemento: la ReLU, $\\max(0, x)$, azzera i negativi.' },
  ] },
  '3-tensori/3.5.2-broadcasting': { kind: 'eq', noPad: true, lock: true, steps: [
    { label: '(2,3) + (3)', terms: [X(A23, 'A (2, 3)'), '+', X([[10, 20, 30], [10, 20, 30]], 'b (3) ripetuto', { dim: row(1) }), '=', R_([[11, 22, 33], [14, 25, 36]], '(2, 3)')],
      cap: 'Shape diverse: si confrontano partendo dall\'**ultimo asse**: $3 = 3$; a $\\mathbf{b}$ manca il primo asse, e lungo quell\'asse viene ripetuto **virtualmente** (la copia sbiadita non occupa memoria). Il vettore viene sommato a ogni riga.' },
    { label: '(2,3) + (2,1)', terms: [X(A23, 'A (2, 3)'), '+', X([[100, 100, 100], [200, 200, 200]], '(2, 1) ripetuto', { dim: col => col[1] > 0 }), '=', R_([[101, 102, 103], [204, 205, 206]], '(2, 3)')], cap: 'Shape $(2, 1)$: l\'asse con **un solo elemento** viene ripetuto, e il vettore colonna si somma a ogni colonna.' },
    { label: '(3,1) + (3)', terms: [X([[1], [2], [3]], 'c (3, 1)'), '+', X([1, 2, 3], 'a (3)'), '=', R_([[2, 3, 4], [3, 4, 5], [4, 5, 6]], '(3, 3)!')], cap: '**Attenzione**: $(3, 1) + (3)$ dà una matrice $3 \\times 3$, non un vettore. Nessun errore viene segnalato.' },
    { label: '(2,3) + (2)', terms: [X(A23, 'A (2, 3)'), '+', X([1, 2], '(2)'), '=', txt('errore: 3 ≠ 2', RED)], cap: 'Ultimi assi $3$ e $2$: diversi e nessuno vale $1$, quindi **errore**.' },
  ] },
  '3-tensori/3.5.3-riduzioni-lungo-un-asse': { kind: 'eq', noPad: true, lock: true, steps: [
    { label: 'somma asse 0', terms: [X(A23, 'A (2, 3)'), txt('→ A.sum(axis=0) →'), R_([5, 7, 9], '(3)')], cap: '`A.sum(axis=0)`: si sommano gli elementi di ogni colonna, $(5, 7, 9)$. L\'asse 0 **scompare**: shape $(3)$.' },
    { label: 'somma asse 1', terms: [X(A23, 'A (2, 3)'), txt('→ A.sum(axis=1) →'), X([6, 15], '(2)'), txt('→ somma →'), R_(21, '()')], cap: '`A.sum(axis=1)`: si sommano gli elementi di ogni riga, $(6, 15)$, shape $(2)$. Sommando anche quello che resta: $21$, uno scalare.' },
    { label: 'keepdims', terms: [X(A23, 'A (2, 3)'), txt('→ A.sum(axis=1, keepdims=True) →'), R_([[6], [15]], '(2, 1)')], cap: 'Con `keepdims=True` l\'asse ridotto resta con un solo elemento: shape $(2, 1)$, pronta per il broadcasting con $\\mathbf{A}$.' },
    { label: 'media asse 0', terms: [X(A23, 'A (2, 3)'), txt('→ A.mean(axis=0) →'), R_([2.5, 3.5, 4.5], '(3)')], cap: '`A.mean(axis=0)`: la media di ogni colonna, $(2.5, 3.5, 4.5)$. È il calcolo usato nella standardizzazione delle feature.' },
  ] },
  '3-tensori/3.5.4-reshape': { kind: 'eq', noPad: true, lock: true, steps: [
    { label: '(6) → (2, 3) → (3, 2)', terms: [X(arange(6, 1), '(6)'), txt('→ reshape →'), X(A23, '(2, 3)'), txt('→ reshape →'), R_([[1, 2], [3, 4], [5, 6]], '(3, 2)')],
      cap: 'Un vettore di 6 elementi, in $(2, 3)$ e poi in $(3, 2)$: gli elementi, letti riga per riga, restano **nello stesso ordine**.' },
    { label: 'reshape ≠ trasposta', terms: [X(A23, 'A (2, 3)'), txt('→'), R_([[1, 2], [3, 4], [5, 6]], 'A.reshape(3, 2)'), txt('≠'), R_([[1, 4], [2, 5], [3, 6]], 'A.T')],
      cap: 'Reshape e trasposta danno entrambe shape $(3, 2)$, ma matrici **diverse**: la trasposta scambia righe e colonne, il reshape no.' },
    { label: 'flatten', terms: [X([[1, 2, 3], [4, 5, 6], [7, 8, 9]], 'immagine (3, 3)'), txt('→ flatten →'), R_(arange(9, 1), '(9)')],
      cap: 'Un\'immagine $3 \\times 3$ in scala di grigi diventa un vettore di 9 componenti (una $28 \\times 28$ diventa un vettore di 784).' },
    { label: 'reshape(2, −1)', rot: [-0.55, 0.5], clear: true, gap: 0.9, terms: [X([[[1, 2, 3], [4, 5, 6]], [[7, 8, 9], [10, 11, 12]]], '(2, 2, 3)'), txt('→ reshape(2, -1) →'), R_([[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]], '(2, 6)')],
      cap: '`reshape(2, -1)`: il $-1$ viene calcolato in base al numero di elementi, $12 / 2 = 6$. È il modo di appiattire mantenendo l\'asse del batch.' },
  ] },
  '3-tensori/3.5.5-permutazione-degli-assi': (() => {
    const v = (c, h, w) => (c + 1) * 100 + h * 10 + w, ch = c => (_, x) => Math.floor(x / 100) === c + 1, ch1 = ch(0);
    const HWC = range(3).map(h => range(4).map(w => range(2).map(c => v(c, h, w))));
    const CHW = range(2).map(c => range(3).map(h => range(4).map(w => v(c, h, w))));
    const fl = HWC.flat(2), BAD = range(2).map(a => range(3).map(b => range(4).map(c => fl[a * 12 + b * 4 + c])));
    return { kind: 'eq', rot: TILT, steps: [
      { label: 'permute(2, 0, 1)', terms: [X(HWC, '(H, W, C) = (3, 4, 2)', { hl: ch1 }), txt('→ permute(2, 0, 1) →'), R_(CHW, '(C, H, W) = (2, 3, 4)', { hl: ch1 })],
        groups: GR([2], c => ({ hl: { 0: ch(c), 2: ch(c) }, cap: `Valori $1hw$ = canale 1${c ? '' : ' (evidenziato)'}, $2hw$ = canale 2${c ? ' (evidenziato)' : ''}. \`permute(2, 0, 1)\`: l'elemento $(i, j, k)$ va in $(k, i, j)$, e ogni canale diventa una matrice intera.` })) },
      { label: 'reshape (sbagliato)', groups: GR([2], c => ({ hl: { 0: ch(c), 2: ch(c) } })), terms: [X(HWC, '(H, W, C) = (3, 4, 2)', { hl: ch1 }), txt('→ reshape(2, 3, 4) →'), R_(BAD, '(2, 3, 4)', { hl: ch1 })],
        cap: 'Con `reshape(2, 3, 4)` la shape è giusta, ma i valori dei due canali si **mescolano** (vedi gli elementi evidenziati).' },
    ] };
  })(),
  '3-tensori/3.5.6-prodotto-tra-tensori': (() => {
    const A = [[[1, 0, 2], [0, 1, 1]], [[2, 1, 0], [1, 0, 1]]], B = [[[1, 2], [0, 1], [1, 0]], [[1, 0], [2, 1], [0, 1]]];
    const C = [mm(A[0], B[0]), mm(A[1], B[1])], M = [[1, 0], [0, 1], [1, 1]], CM = [mm(A[0], M), mm(A[1], M)];
    return { kind: 'eq', rot: TILT, steps: [
      { label: '(2,2,3) @ (2,3,2)', terms: [X(A, 'A (2, 2, 3)'), '@', X(B, 'B (2, 3, 2)'), '=', R_(C, 'C (2, 2, 2)')], cap: 'Gli ultimi due assi sono righe e colonne, il primo è un asse di **batch**: due prodotti $(2 \\times 3)(3 \\times 2)$ indipendenti, $\\mathbf{C}_{1,:,:} = \\mathbf{A}_{1,:,:}\\,\\mathbf{B}_{1,:,:}$ e $\\mathbf{C}_{2,:,:} = \\mathbf{A}_{2,:,:}\\,\\mathbf{B}_{2,:,:}$.' },
      { label: '(2,2,3) @ (3,2)', groups: GR([2], i => ({ hl: { 0: row(i), 2: all, 4: row(i) }, cap: `Con il broadcasting, la **stessa matrice** moltiplica ognuna delle matrici del tensore. Evidenziato: lo strato ${i + 1} per $\\mathbf{M}$ dà lo strato ${i + 1} del risultato.` })), terms: [X(A, 'A (2, 2, 3)'), '@', X(M, 'M (3, 2)', { hl: all }), '=', R_(CM, '(2, 2, 2)')], cap: 'Con il broadcasting, la **stessa matrice** moltiplica ognuna delle matrici del tensore.' },
    ] };
  })(),
  '3-tensori/3.5.7-concatenazione-e-stacking': { kind: 'eq', steps: [
    { label: 'cat asse 0', groups: GR([2], m => ({ hl: { [2 * m]: all, 4: c => (c[0] >= 2) === !!m }, cap: `Due matrici $2 \\times 2$ (${'AB'[m]} evidenziata), concatenate lungo l'asse 0 (righe): shape $(4, 2)$.` })), terms: [X(A22, 'A (2, 2)'), txt(','), X(B22, 'B (2, 2)', { hl: all }), txt('→'), R_([...A22, ...B22], 'concatenate(axis=0) (4, 2)', { hl: row => row[0] >= 2 })], cap: 'Due matrici $2 \\times 2$ (B evidenziata), concatenate lungo l\'asse 0 (righe): shape $(4, 2)$.' },
    { label: 'cat asse 1', groups: GR([2], m => ({ hl: { [2 * m]: all, 4: c => (c[1] >= 2) === !!m } })), terms: [X(A22, 'A'), txt(','), X(B22, 'B', { hl: all }), txt('→'), R_(A22.map((r, i) => [...r, ...B22[i]]), 'concatenate(axis=1) (2, 4)', { hl: c => c[1] >= 2 })], cap: 'Concatenazione lungo l\'asse 1 (colonne): shape $(2, 4)$.' },
    { label: 'stack', rot: TILT, btns: { label: 'Strato evidenziato:', names: ['1 (A)', '2 (B)'] }, groups: GR([2], m => ({ hl: { [2 * m]: all, 4: row(m) } })),
      terms: [X(A22, 'A'), txt(','), X(B22, 'B', { hl: all }), txt('→'), R_([A22, B22], 'stack (2, 2, 2)', { hl: row(1) })], cap: 'Stacking lungo un **nuovo** asse 0: $\\mathbf{A}$ e $\\mathbf{B}$ diventano gli strati di un tensore $(2, 2, 2)$. È così che si forma un batch.' },
  ] },
  '3-tensori/3.6.1-prodotto-esterno-tra-vettori-prodotto-tensoriale': { kind: 'eq', steps: [
    { label: 'u ⊗ v', terms: [X([1, 2], 'u (2)', { vert: true }), '⊗', X([3, 4, 5], 'v (3)', { vert: true }), '=', R_([[3, 4, 5], [6, 8, 10]], 'u ⊗ v (2, 3)')], cap: '$(\\mathbf{u} \\otimes \\mathbf{v})_{ij} = u_i\\,v_j$: tutti i prodotti tra una componente di $\\mathbf{u}$ e una di $\\mathbf{v}$. La riga 1 è $1 \\cdot \\mathbf{v}$, la riga 2 è $2 \\cdot \\mathbf{v}$, e ogni colonna è un multiplo di $\\mathbf{u}$: la matrice ha **rango 1**.' },
    { label: 'uvᵀ', terms: [X([[1], [2]], 'u (2×1)'), '·', X([[3, 4, 5]], 'vᵀ (1×3)'), '=', R_([[3, 4, 5], [6, 8, 10]], '(2×3)')], cap: '$\\mathbf{u} \\otimes \\mathbf{v} = \\mathbf{u}\\mathbf{v}^T$: $(m \\times 1)(1 \\times n)$. Il prodotto esterno **aumenta** l\'ordine, quello scalare lo riduce.' },
    { label: 'u ⊗ v ⊗ w', rot: TILT, terms: [X([1, 2], 'u', { vert: true }), '⊗', X([3, 4, 5], 'v', { vert: true }), '⊗', X([1, -1], 'w'), '=', R_([1, 2].map(a => [3, 4, 5].map(b => [a * b, -a * b])), '(2, 3, 2)')], cap: 'Con tre vettori: un tensore di ordine 3, $u_i\\,v_j\\,w_k$, detto **di rango 1**.' },
  ] },
  '3-tensori/3.6.2-contrazione-e-notazione-di-einstein': (() => {
    const A = [[0, 1, 2], [3, 4, 5]], B = [[0, 1], [2, 3], [4, 5]];
    return { kind: 'eq', steps: [
      { label: 'aᵢbᵢ', groups: GR([3], i => ({ hl: { 0: [i], 2: [i] }, cap: `Prodotto scalare \`einsum('i,i->', a, b)\`: l'indice $i$ è ripetuto, si somma e scompare. Evidenziato: $i = ${i + 1}$, cioè $a_${i + 1}\\,b_${i + 1} = ${i + 1} \\cdot ${i + 4} = ${(i + 1) * (i + 4)}$.` })), terms: [X([1, 2, 3], 'a (i)', { hl: all }), '·', X([4, 5, 6], 'b (i)', { hl: all }), '=', R_(32, 'scalare')], cap: 'Prodotto scalare `einsum(\'i,i->\', a, b)`: l\'indice $i$ è ripetuto, si somma e scompare.' },
      { label: 'aᵢⱼxⱼ', groups: GR([2], i => ({ hl: { 0: row(i), 2: all, 4: [i] }, cap: `Prodotto matrice-vettore \`ij,j->i\`: si contrae $j$; resta l'indice libero $i$. Evidenziato: $y_${i + 1} = ${A[i].map((a, j) => `${a} \\cdot ${j + 1}`).join(' + ')} = ${A[i].reduce((s, a, j) => s + a * (j + 1), 0)}$.` })), terms: [X(A, 'A (i, j)', { hl: row(0) }), '·', X([1, 2, 3], 'x (j)', { hl: all }), '=', R_(mm(A, [[1], [2], [3]]).map(r => r[0]), 'y (i)', { hl: [0] })], cap: 'Prodotto matrice-vettore `ij,j->i`: si contrae $j$; resta l\'indice libero $i$.' },
      { label: 'aᵢⱼbⱼₖ', groups: GR([2, 2], (i, k) => ({ hl: { 0: row(i), 2: col(k), 4: at(i, k) }, cap: `Prodotto tra matrici \`ij,jk->ik\`: $c_{ik} = a_{ij}\\,b_{jk}$, si contraggono le colonne di $\\mathbf{A}$ con le righe di $\\mathbf{B}$. Evidenziato: $c_{${i + 1}${k + 1}} = ${A[i].map((a, j) => `${a} \\cdot ${B[j][k]}`).join(' + ')} = ${mm(A, B)[i][k]}$.` })), terms: [X(A, 'A (i, j)', { hl: row(0) }), '·', X(B, 'B (j, k)', { hl: col(1) }), '=', R_(mm(A, B), 'C (i, k)', { hl: at(0, 1) })], cap: 'Prodotto tra matrici `ij,jk->ik`: $c_{ik} = a_{ij}\\,b_{jk}$, si contraggono le colonne di $\\mathbf{A}$ con le righe di $\\mathbf{B}$.' },
      { label: 'traccia aᵢᵢ', groups: GR([2], i => ({ hl: { 0: at(i, i) }, cap: `Traccia \`ii->\`: si contraggono i due assi della stessa matrice, $1 + 4 = 5$. Evidenziato: $a_{${i + 1}${i + 1}} = ${A22[i][i]}$.` })), terms: [X(A22, 'A (i, i)', { hl: idx => idx[0] === idx[1] }), txt('→ somma →'), R_(5, 'tr(A)')], cap: 'Traccia `ii->`: si contraggono i due assi della stessa matrice, $1 + 4 = 5$.' },
    ] };
  })(),
  '3-tensori/3.6.3-prodotto-lungo-un-asse-mode-n-product': (() => {
    // N ha 2 colonne: gli assi 1 e 3 di A hanno 2 elementi, quindi M (2, 3) lì non si può usare
    const Xt = [[[1, 2], [3, 4], [5, 6]], [[0, 1], [1, 0], [2, 2]]], M = [[1, 0, 1], [0, 1, -1]], N = [[1, 0], [0, 1], [1, -1]];
    // prodotto di Xt per la matrice W (di nome nm) lungo l'asse ax (da 0): le fibre si scelgono con gli altri due indici
    const mode = (ax, W, nm, name, ein) => {
      const dim = [2, 3, 2], out = dim.map((d, a) => a === ax ? W.length : d), oth = [0, 1, 2].filter(a => a !== ax), n = ax + 1;
      const full = (p, v) => { const q = [0, 0, 0]; oth.forEach((a, i) => { q[a] = p[i]; }); q[ax] = v; return q; };
      const get = (T, q) => T[q[0]][q[1]][q[2]], fiber = p => range(dim[ax]).map(l => get(Xt, full(p, l)));
      const val = (p, r) => r.reduce((s, m, l) => s + m * fiber(p)[l], 0);
      const Y = range(out[0]).map(a => range(out[1]).map(b => range(out[2]).map(c => { const q = [a, b, c]; return val(oth.map(o => q[o]), W[q[ax]]); })));
      const fib = p => idx => oth.every((a, i) => idx[a] === p[i]);
      // gli elementi della fibra del prodotto, un calcolo di fianco all'altro
      const calc = p => W.map((r, j) => `<span>$b_{${full(p, j).map(v => v + 1).join('')}} = ${r.map((m, l) => `${signed(m)} \\cdot ${signed(fiber(p)[l])}`).join(' + ')} = ${val(p, r)}$</span>`).join('');
      return { label: `A ×${SUB[ax]} ${nm}`, gap: ax === 1 ? undefined : 1.3, terms: [X(Xt, 'A (2, 3, 2)', { hl: fib([0, 0]) }), txt('×' + SUB[ax]), X(W, `${nm} (${W.length}, ${W[0].length})`), '=', R_(Y, `B (${out.join(', ')})`, { hl: fib([0, 0]) })],
        groups: GR(oth.map(a => dim[a]), (...p) => ({ hl: { 0: fib(p), 4: fib(p) }, cap: `Prodotto lungo l'asse ${n} (${name}): $b_{ijk} = ${ein}$. L'asse ${n} passa da ${dim[ax]} a ${out[ax]} elementi, gli altri restano. Ogni fibra lungo l'asse ${n} viene trasformata dalla **stessa** matrice: quella evidenziata, $(${fiber(p).join(', ')})$, diventa $\\mathbf{${nm}}\\mathbf{x} = (${W.map(r => val(p, r)).join(', ')})$.<div class="capcalc">${calc(p)}</div>` })) };
    };
    return { kind: 'eq', rot: TILT, steps: [
      mode(1, M, 'M', 'le righe', 'm_{jl}\\,a_{ilk}'),
      mode(0, N, 'N', 'gli strati', 'n_{il}\\,a_{ljk}'),
      mode(2, N, 'N', 'le colonne', 'n_{kl}\\,a_{ijl}'),
    ] };
  })(),
  '3-tensori/3.6.4-matricizzazione-unfolding': { kind: 'eq', rot: TILT, steps: [
    { label: 'A(1)', terms: [X(X223, 'A (2, 2, 3)'), txt('→ unfolding modo 1 →'), R_([[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]], 'A₍₁₎ (2 × 6)')],
      cap: '$\\mathbf{A}_{(1)}$, $2 \\times 6$: ogni riga è uno strato. Le colonne, come $(1, 7)$, sono le fibre lungo il primo asse.' },
    { label: 'A(2)', terms: [X(X223, 'A (2, 2, 3)'), txt('→ unfolding modo 2 →'), R_([[1, 2, 3, 7, 8, 9], [4, 5, 6, 10, 11, 12]], 'A₍₂₎ (2 × 6)')],
      cap: 'Per $\\mathbf{A}_{(2)}$ si porta l\'asse 2 (le righe) in prima posizione e si appiattisce.' },
    { label: 'A(3)', terms: [X(X223, 'A (2, 2, 3)'), txt('→ unfolding modo 3 →'), R_([[1, 4, 7, 10], [2, 5, 8, 11], [3, 6, 9, 12]], 'A₍₃₎ (3 × 4)')],
      cap: 'Per $\\mathbf{A}_{(3)}$ si porta davanti l\'asse delle colonne e si appiattisce (`np.moveaxis(A, 2, 0).reshape(3, -1)`).' },
  ] },
  '3-tensori/3.6.5-prodotto-esterno-tra-tensori-di-ordine-qualsiasi': { kind: 'eq', rot: TILT, steps: [
    { label: 'u ⊗ A', terms: [X([1, 2], 'u (2)', { vert: true }), '⊗', X(A22, 'A (2, 2)'), '=', R_([A22, deep(A22, x => 2 * x)], '(2, 2, 2)')], cap: 'Vettore ⊗ matrice: le shape si **concatenano**, $(2) \\otimes (2, 2) \\to (2, 2, 2)$, e l\'ordine si somma. Lo strato 1 è $u_1\\,\\mathbf{A} = 1 \\cdot \\mathbf{A}$, lo strato 2 è $u_2\\,\\mathbf{A} = 2 \\cdot \\mathbf{A}$.' },
    { label: 'A ⊗ u', terms: [X(A22, 'A (2, 2)'), '⊗', X([1, 2], 'u (2)', { vert: true }), '=', R_(A22.map(r => r.map(x => [x, 2 * x])), '(2, 2, 2)')], cap: 'Invertendo i fattori: gli stessi numeri con gli assi in un ordine diverso. Il prodotto esterno **non è commutativo**.' },
  ] },
  '3-tensori/3.6.6-contrazione-su-piu-assi': { kind: 'eq', rot: TILT, steps: [
    { label: 'aᵢⱼₖ bⱼₖ', clear: true, terms: [X(X223, 'A (2, 2, 3)'), txt('contratto con'), X([[1, 0, 1], [0, 1, 0]], 'B (2, 3)'), '=', R_([9, 27], 'c (2)')],
      cap: 'Contraendo 2 coppie di assi: ordine $3 + 2 - 4 = 1$. $c_i = a_{ijk}\\,b_{jk}$: ogni strato per $\\mathbf{B}$ elemento per elemento, poi la somma.<div class="capcalc rows"><span>$c_1 = 1 \\cdot 1 + 2 \\cdot 0 + 3 \\cdot 1 + 4 \\cdot 0 + 5 \\cdot 1 + 6 \\cdot 0 = 9$</span><span>$c_2 = 7 \\cdot 1 + 8 \\cdot 0 + 9 \\cdot 1 + 10 \\cdot 0 + 11 \\cdot 1 + 12 \\cdot 0 = 27$</span></div>' },
  ] },
  '3-tensori/3.6.7-prodotto-di-kronecker': (() => {
    const B = [[0, 1], [1, 0]], T = A22.map(r => r.map(a => deep(B, b => a * b)));
    const K = range(4).map(r => range(4).map(c => T[r >> 1][c >> 1][r & 1][c & 1]));
    return { kind: 'eq', steps: [
      { label: 'A ⊗ B (4, 4)', terms: [X(A22, 'A', { hl: at(0, 1) }), txt('⊗ (Kronecker)'), X(B, 'B', { hl: all }), '=', R_(K, '(4, 4)', { hl: idx => idx[0] < 2 && idx[1] >= 2 })],
        groups: GR([2, 2], (i, j) => ({ hl: { 0: at(i, j), 2: all, 4: x => x[0] >> 1 === i && x[1] >> 1 === j }, cap: `Il prodotto esterno di $\\mathbf{A}$ e $\\mathbf{B}$ è un tensore di ordine 4, $a_{ij}\\,b_{kl}$; permutando gli assi in $(m, p, n, q)$ e facendo il reshape in $(mp, nq) = (4, 4)$ si ottiene il **prodotto di Kronecker**: ogni $a_{ij}$ sostituito da $a_{ij}\\,\\mathbf{B}$. Il blocco evidenziato è $a_{${i + 1}${j + 1}}\\,\\mathbf{B} = ${A22[i][j]}\\,\\mathbf{B}$.` })) },
    ] };
  })(),
  '3-tensori/3.7.1-rango-di-un-tensore': { kind: 'eq', steps: [
    { label: 'I = Σ rango 1', terms: [R_([[1, 0], [0, 1]], 'I'), '=', X([[1, 0], [0, 0]], 'e₁ ⊗ e₁'), '+', X([[0, 0], [0, 1]], 'e₂ ⊗ e₂')], cap: 'La matrice identità $2 \\times 2$ è la somma di **due** prodotti esterni, e non si può scrivere con uno solo: rango 2.' },
    { label: 'rango 1', rot: TILT, terms: [X([1, 2], 'a'), '⊗', X([1, -1], 'b'), '⊗', X([2, 1], 'c'), '=', R_([1, 2].map(x => [1, -1].map(y => [2, 1].map(z => x * y * z))), 'X (rango 1)')], cap: 'Un tensore di **rango 1**: un solo prodotto esterno $\\mathbf{a} \\otimes \\mathbf{b} \\otimes \\mathbf{c}$. Il rango di un tensore è il minimo numero di questi "mattoni" da sommare.' },
  ] },
  '3-tensori/3.7.2-decomposizioni-tensoriali-cp-e-tucker': (() => {
    // colonna 0 = vettori di T₁, colonna 1 = vettori di T₂ (stessi numeri del testo della card)
    const A = [[1, 2], [2, 1]], B = [[2, 0], [0, 2], [1, 1]], C = [[3, 1], [1, 2]], G = [[[1, 1], [0, 0]], [[0, 0], [0, 1]]];
    const comb = (p, q, r) => A.map(a => B.map(b => C.map(c => a[p] * b[q] * c[r])));
    const add3 = (S1, S2) => ew(S1, S2, (x, y) => x + y);
    const T1 = comb(0, 0, 0), T2 = comb(1, 1, 1), Xs = add3(T1, T2), Xt = add3(Xs, comb(0, 0, 1));
    const a = [1, 2, 3], b = [2, 1, 4, 3], M = a.map(x => b.map(y => x * y));
    const who = (i, j, k) => 'strato ' + (i + 1) + ', riga ' + (j + 1) + ', colonna ' + (k + 1);
    const el = (i, j, k) => 'x_{' + (i + 1) + (j + 1) + (k + 1) + '}';
    const pr = (i, j, k, p, q, r) => [A[i][p], B[j][q], C[k][r]].join(' \\cdot ');
    const calc = s => '<div class="capcalc"><span>$' + s + '$</span></div>';
    const cp = (i, j, k) => calc(el(i, j, k) + ' = ' + pr(i, j, k, 0, 0, 0) + ' + ' + pr(i, j, k, 1, 1, 1) + ' = ' + T1[i][j][k] + ' + ' + T2[i][j][k] + ' = ' + Xs[i][j][k]);
    const D = [2, 3, 2];   // gap: spazio tra i termini (più largo: i blocchi inclinati si toccherebbero)
    return { kind: 'eq', gap: 1, rot: TILT, steps: [
      { label: 'matrice', rot: [0, 0], gap: 0.45, terms: [X(a, 'a (3)', { vert: true, hl: [0] }), '⊗', X(b, 'b (4)', { vert: true, hl: [0] }), '=', R_(M, '(3, 4)', { hl: at(0, 0) })],
        groups: GR([3, 4], (i, j) => ({ hl: { 0: [i], 2: [j], 4: at(i, j) }, cap: 'Ogni riga è $(2, 1, 4, 3)$ moltiplicata per un numero di $\\mathbf{a}$: bastano 7 numeri per ricavarne 12.' + calc('a_' + (i + 1) + '\\,b_' + (j + 1) + ' = ' + a[i] + ' \\cdot ' + b[j] + ' = ' + M[i][j]) })) },
      { label: 'T₁', rot: TILT, terms: [X(A.map(x => x[0]), 'a₁', { vert: true, hl: [0] }), '⊗', X(B.map(x => x[0]), 'b₁', { vert: true, hl: [0] }), '⊗', X(C.map(x => x[0]), 'c₁', { hl: [0] }), '=', R_(T1, 'T₁ (2, 3, 2)', { hl: at(0, 0, 0) })],
        groups: GR(D, (i, j, k) => ({ hl: { 0: [i], 2: [j], 4: [k], 6: at(i, j, k) }, cap: '$\\mathbf{a}_1$ dà lo strato, $\\mathbf{b}_1$ la riga, $\\mathbf{c}_1$ la colonna: ogni elemento è il prodotto di **un numero per vettore**. Evidenziato: ' + who(i, j, k) + '.' + calc(pr(i, j, k, 0, 0, 0) + ' = ' + T1[i][j][k]) })) },
      { label: 'CP, R = 2', rot: TILT, gap: 1.4, terms: [X(T1, 'T₁ = a₁ ⊗ b₁ ⊗ c₁', { hl: at(0, 2, 0) }), '+', X(T2, 'T₂ = a₂ ⊗ b₂ ⊗ c₂', { hl: at(0, 2, 0) }), '=', R_(Xs, 'X (2, 3, 2)', { hl: at(0, 2, 0) })],
        groups: GR(D, (i, j, k) => ({ hl: { 0: at(i, j, k), 2: at(i, j, k), 4: at(i, j, k) }, cap: 'Decomposizione CP con $R = 2$: $\\mathbf{X}$ è la somma di due tensori di rango 1, elemento per elemento. Evidenziato: ' + who(i, j, k) + '.' + calc(el(i, j, k) + ' = ' + T1[i][j][k] + ' + ' + T2[i][j][k] + ' = ' + Xs[i][j][k]) })) },
      { label: 'fattori', rot: TILT, terms: [X(A, 'A', { hl: row(0) }), X(B, 'B', { hl: row(2) }), X(C, 'C', { hl: row(0) }), txt('→'), R_(Xs, 'X (2, 3, 2)', { hl: at(0, 2, 0) })],
        groups: GR(D, (i, j, k) => ({ hl: { 0: row(i), 1: row(j), 2: row(k), 4: at(i, j, k) }, cap: 'Per un elemento di $\\mathbf{X}$ servono **una riga di ogni matrice fattore**: si moltiplicano i numeri della stessa colonna, poi si sommano le colonne. Evidenziato: ' + who(i, j, k) + '.' + cp(i, j, k) })) },
      { label: 'Tucker', rot: TILT, terms: [X(G, 'G (2, 2, 2)', { hl: (p, v) => v !== 0 }), txt('×₁'), X(A, 'A', { hl: row(0) }), txt('×₂'), X(B, 'B', { hl: row(0) }), txt('×₃'), X(C, 'C', { hl: row(0) }), '\n', '=', R_(Xt, 'X (2, 3, 2)', { hl: at(0, 0, 0) })],
        groups: GR(D, (i, j, k) => ({ hl: { 0: (p, v) => v !== 0, 2: row(i), 4: row(j), 6: row(k), 9: at(i, j, k) }, cap: 'Tucker: si somma un prodotto per ogni peso diverso da zero, nell\'ordine $g_{111}$, $g_{112}$, $g_{222}$. Quello con $g_{112}$ nella CP non c\'è. Evidenziato: ' + who(i, j, k) + '.' + calc(el(i, j, k) + ' = ' + [[0, 0, 0], [0, 0, 1], [1, 1, 1]].map(g => pr(i, j, k, ...g)).join(' + ') + ' = ' + [T1, comb(0, 0, 1), T2].map(t => t[i][j][k]).join(' + ') + ' = ' + Xt[i][j][k]) })) },
    ] };
  })(),
  // ===== 4. Reti neurali
  'reti-neurali/1.1-che-cos-e-una-rete-neurale': (() => {
    const { IN, H, OUT, W, B, V, C } = NN;
    const heads = P => [[-4, 'ingressi', GREY], [0, 'strato nascosto', BLUE], [4, 'strato di uscita', GREEN]].forEach(([x, t, c]) => netText(P, [x, 3.4], t, c, 15));
    const nodes = P => { IN.forEach((c, i) => netNode(P, c, 'x' + SUB[i], GREY)); H.forEach((c, i) => netNode(P, c, 'h' + SUB[i], BLUE)); netNode(P, OUT, 'ŷ', GREEN); };
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'struttura', plane: { range: 4.6, draw(P) {
          netBg(P); heads(P);
          H.forEach(h => { IN.forEach(x => netEdge(P, x, h, '#a3abb8')); netEdge(P, h, OUT, '#a3abb8'); });
          nodes(P);
        } },
        cap: 'I cerchi **blu** e **verde** sono neuroni, quelli grigi sono gli ingressi. I numeri vanno da sinistra a destra: ogni neurone riceve **tutti** i valori dello strato precedente e ne calcola **uno solo**, che passa allo strato successivo.' },
      { label: 'pesi e bias', plane: { range: 4.6, vals: { n: 0 },
        ctl: [{ type: 'presets', label: 'neurone', items: ['$h_1$', '$h_2$', '$\\hat{y}$'].map((label, n) => ({ label, set: { n } })) }],
        draw(P, st) {
          netBg(P); heads(P);
          const all = [...H.flatMap((h, n) => IN.map((x, i) => ({ n, a: x, b: h, w: W[n][i] }))), ...H.map((h, i) => ({ n: 2, a: h, b: OUT, w: V[i] }))];
          [...all.filter(e => e.n !== st.n), ...all.filter(e => e.n === st.n)].forEach(e => { const on = e.n === st.n;
            netEdge(P, e.a, e.b, on ? ORANGE : '#a3abb8', { w: on ? 3 : 1.6, lab: String(e.w).replace('-', '−'), t: e.n === 2 ? 0.5 : 0.3 }); });
          [...H, OUT].forEach((c, n) => netBias(P, c, [...B, C][n], n === st.n ? ORANGE : '#7c8798', n === st.n ? 3 : 1.6));
          nodes(P);
        },
        foot: st => fline(['Pesi di $h_1$: $(4, 1, -2)$, uno per ogni ingresso. Bias: $5$.', 'Pesi di $h_2$: $(1, -2, 3)$, uno per ogni ingresso. Bias: $-4$.', 'Pesi di $\\hat{y}$: $(2, 3)$, uno per ogni neurone dello strato nascosto. Bias: $1$.'][st.n]) },
        cap: 'Su ogni freccia tra due cerchi c\'è il suo **peso**. La freccia corta dall\'alto è il **bias** $b$: ogni neurone ha il suo. Scegli un neurone per evidenziare i suoi pesi e il suo bias.' },
    ] }; })(),
  'reti-neurali/1.2-il-neurone': (() => {
    const x = [2, 3, 1], IN = [[-3, 2.4], [-3, 0], [-3, -2.4]], N = [0.8, 0], COLS = [BLUE, GREEN, PURPLE], m = v => String(v).replace('-', '−');
    const ws = st => [st.w1, st.w2, st.w3], sum = (a, t = v => v) => a.map((v, i) => i ? (v < 0 ? ' - ' : ' + ') + t(Math.abs(v)) : t(v)).join('');
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'disegno', plane: { range: 4, vals: { w1: 4, w2: 1, w3: -2, b: 5 },
        ctl: [['w1', 'w_1'], ['w2', 'w_2'], ['w3', 'w_3'], ['b', 'b']].map(([key, t]) => ({ type: 'slider', key, min: -5, max: 5, step: 1, label: '$' + t + '$' })),
        draw(P, st) {
          netBg(P);
          const w = ws(st), z = w.reduce((s, v, i) => s + v * x[i], st.b);
          IN.forEach((c, i) => { netEdge(P, c, N, COLS[i], { w: 2.4, r2: 0.8, lab: '× ' + m(w[i]), t: 0.45 }); netNode(P, c, m(x[i]), COLS[i]); netText(P, [c[0] - 0.85, c[1]], 'x' + SUB[i], COLS[i]); });
          P.arrow([0.8, 2.2], [0.8, 0.88], ORANGE, null, { w: 2.4 }); netText(P, [0.8, 2.5], 'b = ' + m(st.b), ORANGE);
          P.arrow([1.68, 0], [2.6, 0], '#1f2933', null, { w: 2.4 }); netText(P, [3.4, 0], 'z = ' + m(z), '#1f2933', 20);
          netNode(P, N, 'somma', '#1f2933', { r: 0.8, size: 15 });
        },
        foot: st => { const w = ws(st), p = w.map((v, i) => v * x[i]), z = p.reduce((a, v) => a + v, st.b);
          return fline('$z = ' + w.map((v, i) => ptex(v) + ' \\cdot ' + x[i]).join(' + ') + ' + ' + ptex(st.b) + '$') + fline('$\\phantom{z} = ' + sum([...p, st.b]) + ' = ' + z + '$'); } },
        cap: 'Ogni ingresso viene moltiplicato per il suo peso, poi si somma tutto e si aggiunge il bias. Cambia i pesi e il bias: gli ingressi restano $(2, 3, 1)$.' },
      { label: 'formula', terms: [
          txt('z'), '=', X([[4, 1, -2]], 'wᵀ'), '·', X([[2], [3], [1]], 'x'), '+', X(5, 'b'), '\n',
          '=', txt('4 × 2 + 1 × 3 − 2 × 1 + 5'), '\n',
          '=', txt('8 + 3 − 2 + 5'), EQ, R_(14, 'z')],
        cap: 'Lo stesso calcolo con i vettori: $z = \\mathbf{w}^\\top \\mathbf{x} + b$, un **prodotto scalare** più il bias.' },
    ] }; })(),
  'reti-neurali/1.3-la-funzione-di-attivazione': (() => {
    const only = k => (st, key) => { const v = Math.max(-5, Math.min(5, st[k][0])); st[k] = [v, 0]; };   // il punto si muove solo sull'asse orizzontale
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'ReLU', plane: { range: 6, pts: { z: { at: [3, 0], col: BLUE } }, onChange: only('z'),
        ctl: [{ type: 'presets', label: 'esempi', items: [3, 0, -4].map(v => ({ label: '$z = ' + v + '$', set: { z: [v, 0] } })) }],
        draw(P, st) {
          const z = st.z[0], h = relu(z);
          P.line([-14, 0], [0, 0], BLUE, { w: 3.5 }); P.line([0, 0], [14, 14], BLUE, { w: 3.5 });
          if (h) { P.line([z, 0], [z, h], ORANGE, { w: 2, dash: [5, 4] }); P.line([z, h], [0, h], ORANGE, { w: 2, dash: [5, 4] }); }
          P.point([z, h], ORANGE, 7); P.point([z, 0], BLUE, 5);
          P.text([z, h], 'ReLU(' + minus(z) + ') = ' + h, ORANGE, 16, [h ? 70 : 0, h ? 4 : -26]);
        },
        foot: st => { const z = st.z[0]; return fline('$\\text{ReLU}(' + z + ') = \\max(0, ' + z + ') = ' + relu(z) + '$'); } },
        cap: 'In orizzontale $z$, in verticale $\\text{ReLU}(z)$. Trascina il punto $z$: se è positivo il risultato è uguale a $z$, se è negativo il risultato è **0**.' },
      { label: 'retta e piega', plane: { range: 6, pts: { x: { at: [-2, 0], col: GREY } }, onChange: only('x'),
        ctl: [{ type: 'presets', label: 'esempi', items: [2, 0, -2].map(v => ({ label: '$x = ' + v + '$', set: { x: [v, 0] } })) }],
        draw(P, st) {
          const x = st.x[0], y0 = 2 * x - 1, y = 2 * relu(x + 1) - 3;
          P.line([-8, -17], [8, 15], GREY, { w: 2.5, dash: [7, 5] });
          P.line([-14, -3], [-1, -3], BLUE, { w: 3.5 }); P.line([-1, -3], [8, 15], BLUE, { w: 3.5 });
          P.line([x, 0], [x, y0], ORANGE, { w: 1.5, dash: [4, 4] }); P.line([x, 0], [x, y], ORANGE, { w: 1.5, dash: [4, 4] });
          P.point([x, y0], GREY, 6); P.point([x, y], BLUE, 7); P.point([x, 0], GREY, 5);
          P.text([-4.6, -3], 'con ReLU', BLUE, 15, [0, -16]); P.text([-1.8, -4.6], 'senza funzione di attivazione', GREY, 15, [-126, 0]);
        },
        foot: st => { const x = st.x[0], z = x + 1, p = v => v < 0 ? '(' + v + ')' : v;
          return fline('senza funzione di attivazione: $y = 2 \\cdot ' + p(z) + ' - 3 = ' + (2 * z - 3) + '$', GREY) + fline('con ReLU: $y = 2 \\cdot \\text{ReLU}(' + z + ') - 3 = 2 \\cdot ' + relu(z) + ' - 3 = ' + (2 * relu(z) - 3) + '$', BLUE); } },
        cap: 'Due neuroni in fila, $z = x + 1$ e $y = 2z - 3$. Senza funzione di attivazione si ottiene una **retta**, con la ReLU una linea con una **piega** in $x = -1$, dove $z = 0$. Trascina $x$.' },
      { label: 'tanh', plane: { range: 3, pts: { z: { at: [2, 0], col: GREY } }, onChange: (st, key) => { st.z = [Math.max(-3, Math.min(3, st.z[0])), 0]; },
        ctl: [{ type: 'presets', label: 'esempi', items: [2, 0, -2].map(v => ({ label: '$z = ' + v + '$', set: { z: [v, 0] } })) }],
        draw(P, st) {
          const z = st.z[0], h = Math.tanh(z), n = 160, at = i => -8 + 16 * i / n;
          P.line([-8, -8], [8, 8], GREY, { w: 2.5, dash: [7, 5] });
          for (let i = 0; i < n; i++) P.line([at(i), Math.tanh(at(i))], [at(i + 1), Math.tanh(at(i + 1))], BLUE, { w: 3.5, noSeg: true });
          if (z) P.line([z, 0], [z, z], ORANGE, { w: 1.5, dash: [4, 4] });
          P.point([z, z], GREY, 6); P.point([z, h], BLUE, 7); P.point([z, 0], GREY, 5);
          P.text([-2.6, -1], 'con tanh', BLUE, 15, [0, 20]); P.text([-2.5, -2.5], 'senza funzione di attivazione', GREY, 15, [126, 0]);
        },
        // i valori della tanh non sono interi (tranne in 0): si scrive solo tra quali interi si trovano
        foot: st => { const z = st.z[0];
          return fline('senza funzione di attivazione: $h = z = ' + z + '$', GREY) + fline('con tanh: $' + (z > 0 ? '0 < \\text{tanh}(' + z + ') < 1' : z < 0 ? '-1 < \\text{tanh}(' + z + ') < 0' : '\\text{tanh}(0) = 0') + '$', BLUE); } },
        cap: 'In orizzontale $z$, in verticale il risultato $h$ del neurone. Senza funzione di attivazione $h = z$: una **retta**, che cresce senza limiti. Con la tanh si ottiene una **curva**, che resta sempre tra $-1$ e $1$. Trascina $z$.' },
    ] }; })(),
  'reti-neurali/1.4-lo-strato': (() => {
    const { IN, H, W, B } = NN, x = [2, 3, 1], Z = W.map((w, i) => lin(w, x, B[i])), XI = IN.map(c => [c[0] + 0.8, c[1]]), HI = H.map(c => [c[0] + 1, c[1]]);
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'disegno', plane: { range: 4.2, vals: { n: 0 },
        ctl: [{ type: 'presets', label: 'neurone', items: ['$h_1$', '$h_2$'].map((label, n) => ({ label, set: { n } })) }],
        draw(P, st) {
          netBg(P); netText(P, [XI[0][0], 3.3], 'ingressi', GREY, 15); netText(P, [HI[0][0], 3.3], 'strato', BLUE, 15);
          [1 - st.n, st.n].forEach(n => { const on = n === st.n;
            XI.forEach((a, i) => netEdge(P, a, HI[n], on ? ORANGE : '#a3abb8', { w: on ? 3 : 1.6, lab: minus(W[n][i]), t: 0.3 }));
            netBias(P, HI[n], B[n], on ? ORANGE : '#7c8798', on ? 3 : 1.6);
            netNode(P, HI[n], String(relu(Z[n])), BLUE);
            netText(P, [HI[n][0] + 1.15, HI[n][1]], 'h' + SUB[n] + ' = ' + relu(Z[n]), on ? '#1f2933' : GREY, 17); });
          XI.forEach((c, i) => netNode(P, c, String(x[i]), GREY));
        },
        foot: ({ n }) => fline('$z_' + (n + 1) + ' = ' + linTex(W[n], x, B[n]) + ' = ' + Z[n] + '$') + fline('$h_' + (n + 1) + ' = \\text{ReLU}(' + Z[n] + ') = ' + relu(Z[n]) + '$') },
        cap: 'I due neuroni ricevono gli **stessi ingressi**, $(2, 3, 1)$, ma hanno pesi e bias diversi. Scegli un neurone per vedere i suoi pesi, il suo bias (la freccia dall\'alto) e il suo calcolo.' },
      { label: 'Wx + b', terms: [
          txt('z'), '=', X(W, 'W', { hl: row(0) }), '·', X(x.map(v => [v]), 'x', { hl: all }), '+', X(B.map(v => [v]), 'b', { hl: row(0) }), '\n',
          txt('z₁'), '=', txt('4 × 2 + 1 × 3 − 2 × 1 + 5 = 14'), '\n',
          txt('z₂'), '=', txt('1 × 2 − 2 × 3 + 3 × 1 − 4 = −5'), '\n',
          txt('h'), '=', txt('ReLU'), X(Z.map(v => [v]), 'z', { hl: row(0) }), EQ, R_(Z.map(v => [relu(v)]), 'h', { hl: row(0) })],
        groups: GR([2], i => ({ hl: { 2: row(i), 4: all, 6: row(i), 19: row(i), 21: row(i) },
          cap: 'La riga ' + (i + 1) + ' di $\\mathbf{W}$ contiene i pesi del neurone $h_' + (i + 1) + '$. Moltiplicata per $\\mathbf{x}$, più il bias $' + B[i] + '$, dà $z_' + (i + 1) + ' = ' + Z[i] + '$. Dopo la ReLU: $h_' + (i + 1) + ' = ' + relu(Z[i]) + '$.' })) },
    ] }; })(),
  'reti-neurali/1.5-forward-pass': (() => {
    const { IN, H, OUT, W, B, V, C } = NN;
    const run = x => { const z = W.map((w, i) => lin(w, x, B[i])), h = z.map(relu); return { z, h, y: lin(V, h, C) }; };
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'rete', plane: { range: 4.6, vals: { x1: 2, x2: 3, x3: 1 },
        ctl: [1, 2, 3].map(i => ({ type: 'slider', key: 'x' + i, min: 0, max: 5, step: 1, label: '$x_' + i + '$' })),
        draw(P, st) {
          netBg(P);
          const x = [st.x1, st.x2, st.x3], { h, y } = run(x);
          [[-4, 'ingressi', GREY], [0, 'strato nascosto', BLUE], [4, 'uscita', GREEN]].forEach(([p, t, c]) => netText(P, [p, 3.4], t, c, 15));
          H.forEach((c, n) => { const off = !h[n];   // neurone spento: in grigio chiaro
            IN.forEach((a, i) => netEdge(P, a, c, '#7c8798', { lab: minus(W[n][i]), t: 0.3 }));
            netEdge(P, c, OUT, off ? '#cfd5de' : '#7c8798', { lab: minus(V[n]) }); });
          [...H, OUT].forEach((c, n) => netBias(P, c, [...B, C][n], '#7c8798'));
          IN.forEach((c, i) => netNode(P, c, String(x[i]), GREY));
          H.forEach((c, n) => netNode(P, c, String(h[n]), h[n] ? BLUE : '#b4bcc8'));
          netNode(P, OUT, String(y), GREEN);
        },
        foot: st => { const x = [st.x1, st.x2, st.x3], { z, h, y } = run(x);
          return [0, 1].map(n => fline('$h_' + (n + 1) + ' = \\text{ReLU}(' + linTex(W[n], x, B[n]) + ') = \\text{ReLU}(' + z[n] + ') = ' + h[n] + '$', BLUE)).join('') + fline('$\\hat{y} = ' + linTex(V, h, C) + ' = ' + y + '$', GREEN); } },
        cap: 'Cambia gli ingressi: i valori si ricalcolano da sinistra a destra, mentre i pesi e i bias (le frecce dall\'alto) restano fissi. Un neurone **in grigio** è spento: la ReLU ha portato il suo valore a 0.' },
      { label: 'formule', terms: [
          txt('h'), '=', txt('ReLU ('), X(W, 'W₁'), '·', X([[2], [3], [1]], 'x'), '+', X([[5], [-4]], 'b₁'), txt(')'), EQ, R_([[14], [0]], 'h'), '\n',
          txt('ŷ'), '=', X([V], 'W₂'), '·', X([[14], [0]], 'h'), '+', X(C, 'b₂'), '\n',
          '=', txt('2 × 14 + 3 × 0 + 1'), EQ, R_(29, 'ŷ')],
        cap: 'Il risultato $\\mathbf{h}$ del primo strato diventa l\'ingresso del secondo: $\\mathbf{h} = \\text{ReLU}(\\mathbf{W}_1\\mathbf{x} + \\mathbf{b}_1)$, poi $\\hat{y} = \\mathbf{W}_2\\mathbf{h} + b_2$.' },
    ] }; })(),
  'reti-neurali/1.6-la-funzione-di-perdita': (() => {
    const ctl = [{ type: 'slider', key: 'w', min: 0, max: 16, step: 2, label: 'peso $w$' }];
    const err = w => TK.x.map((x, i) => w * x - TK.y[i]);
    const foot = ({ w }) => { const e = err(w);
      return fline('errori: $' + TK.x.map((x, i) => w + ' \\cdot ' + x + ' - ' + TK.y[i] + ' = ' + e[i]).join(' \\qquad ') + '$', ORANGE)
        + fline('$L = (' + par(e[0]) + '^2 + ' + par(e[1]) + '^2) : 2 = (' + e[0] ** 2 + ' + ' + e[1] ** 2 + ') : 2 = ' + TK.L(w) + '$', BLUE); };
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'errori', plane: { range: 4.6, vals: { w: 4 }, ctl,
        draw(P, { w }) {
          const c = netChart(P, [0, 3, 1], [0, 32, 8], 'biglietti x', 'spesa');
          c.seg([0, 0], [w > 10 ? 32 / w : 3, w > 10 ? 32 : 3 * w], BLUE, { w: 3 });
          TK.x.forEach((x, i) => { const y = TK.y[i], e = err(w)[i];
            if (e) { c.seg([x, y], [x, w * x], ORANGE, { w: 3, dash: [5, 4] }); P.text(c.m([x, (y + w * x) / 2]), 'errore ' + minus(e), ORANGE, 15, [52, 0]); }
            P.point(c.m([x, w * x]), BLUE, 6); P.point(c.m([x, y]), GREEN, 7); });
        }, foot },
        cap: 'In **verde** le risposte corrette, in **blu** le previsioni $\\hat{y} = w \\cdot x$, in **arancione** gli errori. Cambia $w$ e cerca il valore che porta la perdita a 0.' },
      { label: 'curva', plane: { range: 4.6, vals: { w: 4 }, ctl,
        draw(P, { w }) {
          const c = lossChart(P), L = TK.L(w);
          if (L) c.seg([w, 0], [w, L], ORANGE, { w: 1.8, dash: [5, 4] });
          P.point(c.m([w, L]), ORANGE, 8); P.text(c.m([w, L]), 'L = ' + L, ORANGE, 17, [w < 8 ? 48 : w > 8 ? -48 : 0, L ? 0 : -24]);
        }, foot },
        cap: 'In orizzontale il peso $w$, in verticale la perdita. Ogni valore di $w$ dà un punto della curva: il più basso è in $w = 8$.' },
      { label: 'formula', terms: [
          X(4, 'w'), '·', X([1, 2], 'x', { hl: at(0) }), EQ, X([4, 8], 'ŷ', { hl: at(0) }), '\n',
          X([4, 8], 'ŷ', { hl: at(0) }), '−', X([8, 16], 'y', { hl: at(0) }), EQ, X([-4, -8], 'errori', { hl: at(0) }), '\n',
          txt('L'), '=', txt('( (−4)² + (−8)² ) : 2'), '\n', '=', txt('(16 + 64) : 2'), EQ, R_(40, 'L')],
        cap: 'La perdita con $w = 4$, sui due esempi insieme. Clicca un numero per seguire un singolo esempio.',
        groups: GR([2], i => ({ hl: { 2: at(i), 4: at(i), 6: at(i), 8: at(i), 10: at(i) },
          cap: 'Esempio ' + (i + 1) + ': la previsione è $4 \\cdot ' + TK.x[i] + ' = ' + 4 * TK.x[i] + '$, l\'errore è $' + 4 * TK.x[i] + ' - ' + TK.y[i] + ' = ' + err(4)[i] + '$ e il suo quadrato è $' + err(4)[i] ** 2 + '$. La perdita è la **media** dei quadrati.' })) },
    ] }; })(),
  'reti-neurali/1.7-derivata-e-gradiente': (() => {
    const says = d => d > 0 ? 'positiva: la curva sale' : d < 0 ? 'negativa: la curva scende' : 'zero: la curva è piatta';
    // tangente con il gradino "1 a destra, d in verticale"
    const tang = (P, c, p, d) => { c.slope(p, d, ORANGE);
      if (d) { const q = [p[0] + 1, p[1]], r = [p[0] + 1, p[1] + d]; c.seg(p, q, '#4b5563', { w: 2 }); c.seg(q, r, '#4b5563', { w: 2 });
        P.text(c.m([p[0] + 0.5, p[1]]), '1', '#4b5563', 15, [0, d > 0 ? 14 : -14]); P.text(c.m([q[0], p[1] + d / 2]), minus(d), '#4b5563', 15, [20, 0]); }
      P.point(c.m(p), ORANGE, 8); };
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'x²', plane: { range: 4.6, vals: { x: 1 }, ctl: [{ type: 'slider', key: 'x', min: -3, max: 3, step: 1, label: '$x$' }],
        draw(P, { x }) { const c = netChart(P, [-4, 4, 1], [-4, 16, 4], 'x', 'x²'); c.curve(v => v * v, BLUE); tang(P, c, [x, x * x], 2 * x); },
        foot: ({ x }) => fline('derivata $= 2x = 2 \\cdot ' + par(x) + ' = ' + 2 * x + '$') + fline(says(2 * x), ORANGE) },
        cap: 'In **blu** la curva $x^2$, in **arancione** la retta tangente. Il gradino mostra la pendenza: 1 verso destra, e in verticale il valore della derivata.' },
      { label: 'perdita', plane: { range: 4.6, vals: { w: 4 }, ctl: [{ type: 'slider', key: 'w', min: 0, max: 14, step: 2, label: 'peso $w$' }],
        draw(P, { w }) { tang(P, lossChart(P), [w, TK.L(w)], TK.d(w)); },
        foot: ({ w }) => { const g = TK.x.map((x, i) => 2 * (w * x - TK.y[i]) * x), d = TK.d(w);
          return TK.x.map((x, i) => fline('esempio ' + (i + 1) + ': $2 \\cdot ' + par(w * x - TK.y[i]) + ' \\cdot ' + x + ' = ' + g[i] + '$')).join('')
            + fline('media: $(' + g[0] + (g[1] < 0 ? ' - ' : ' + ') + Math.abs(g[1]) + ') : 2 = ' + d + (d ? '$, quindi $w$ va **' : '$: $w$ è già il **').replace('**', '<b>') + (d < 0 ? 'aumentato' : d > 0 ? 'diminuito' : 'valore giusto') + '</b>', ORANGE); } },
        cap: 'La perdita dei biglietti del cinema e la sua tangente. A sinistra di 8 la derivata è **negativa**, a destra è **positiva**, in $w = 8$ è **zero**.' },
      { label: 'gradiente', terms: [
          txt('2'), '·', X([-4, -8], 'errori', { hl: all }), '·', X([1, 2], 'x', { hl: all }), EQ, X([-8, -32], 'esempi 1 e 2', { hl: all }), '\n',
          txt('(−8 − 32) : 2'), EQ, R_(-20, '∂L/∂w', { hl: all }), '\n',
          txt('2'), '·', X([-4, -8], 'errori'), EQ, X([-8, -16], 'esempi 1 e 2'), '\n',
          txt('(−8 − 16) : 2'), EQ, R_(-12, '∂L/∂b'), '\n',
          R_([[-20], [-12]], '∇L', { hl: row(0) })],
        cap: 'Il gradiente con $w = 4$ e $b = 0$: una derivata per il peso e una per il bias. Clicca un numero per evidenziare il calcolo di una componente.',
        groups: GR([2], k => ({ hl: k ? { 14: all, 16: all, 20: all, 22: row(1) } : { 2: all, 4: all, 6: all, 10: all, 22: row(0) },
          cap: k ? 'Derivata rispetto al **bias**: per ogni esempio $2 \\cdot \\text{errore}$, poi la media. È la seconda componente del gradiente, $-12$.'
            : 'Derivata rispetto al **peso**: per ogni esempio $2 \\cdot \\text{errore} \\cdot x$, poi la media. È la prima componente del gradiente, $-20$.' })) },
    ] }; })(),
  'reti-neurali/1.8-l-addestramento': (() => {
    // i pesi visitati, uno per passo; k = quanti decimi della derivata
    const walk = (ws, k, frac, last) => ({ range: 4.6, vals: { t: 0 }, ctl: [{ type: 'slider', key: 't', min: 0, max: ws.length - 1, step: 1, label: 'passi fatti' }],
      draw(P, { t }) {
        const c = lossChart(P);
        for (let i = 0; i < t; i++) P.arrow(c.m([ws[i], TK.L(ws[i])]), c.m([ws[i + 1], TK.L(ws[i + 1])]), i === t - 1 ? ORANGE : '#f0c27a', null, { w: 2.4 });
        for (let i = 0; i < t; i++) P.point(c.m([ws[i], TK.L(ws[i])]), '#f0c27a', 6);
        const w = ws[t]; P.point(c.m([w, TK.L(w)]), ORANGE, 8); P.text(c.m([w, TK.L(w)]), 'w = ' + w, ORANGE, 17, [w > 8 ? -46 : 46, 0]);
      },
      foot({ t }) {
        const w = ws[t], d = TK.d(w), s = d * k / 10;
        if (last && t === ws.length - 1) return last;
        return fline('$w = ' + w + '$: perdita $' + TK.L(w) + '$, derivata $' + d + '$', BLUE)
          + fline(frac + ' di $' + d + '$ è $' + s + '$: nuovo $w = ' + w + ' - ' + par(s) + ' = ' + (w - s) + '$', ORANGE);
      } });
    return { kind: 'eq', noPad: true, lock: true, steps: [
      { label: 'discesa', plane: walk([0, 4, 6, 7], 1, 'un decimo', fline('dopo 3 passi: $w = 7$', BLUE) + fline('il valore giusto è 8, e ogni passo dimezza la distanza che manca', ORANGE)),
        cap: 'Learning rate di **un decimo**. Fai avanzare i passi: il peso scende lungo la curva verso $w = 8$, con spostamenti sempre più corti.' },
      { label: 'troppo grande', plane: walk([0, 16, 0, 16], 4, 'quattro decimi'),
        cap: 'Learning rate di **quattro decimi**: ogni passo supera il punto più basso e arriva dall\'altra parte, alla stessa altezza. La perdita non diminuisce mai.' },
    ] }; })(),
  'reti-neurali/1.9-esercizi-sulle-reti-neurali': (() => {
    const c = v => v.map(x => [x]);   // vettore colonna
    const NEU = '$z = \\mathbf{w}^\\top \\mathbf{x} + b$', RELU = '$\\text{ReLU}(z) = \\max(0, z)$', LAY = '$\\mathbf{z} = \\mathbf{W}\\mathbf{x} + \\mathbf{b}$';
    const MSE = '$L = \\dfrac{1}{n} \\displaystyle\\sum_{i=1}^{n} (\\hat{y}_i - y_i)^2$', DW = '$\\dfrac{dL}{dw} = $ media di $2 \\cdot \\text{errore} \\cdot x$', STEP = '$w_{\\text{nuovo}} = w - \\eta \\cdot \\dfrac{dL}{dw}$';
    return exScene([
      [1, [
        { label: 'prodotti', terms: [X([2, -4, 1], 'w'), txt('×'), X([3, 1, 2], 'x'), '=', Q([6, -4, 2], 'prodotti', 0)], cap: 'Scrivi tu i tre prodotti, ogni peso per il suo ingresso.' },
        { label: 'z, h', needs: [0], terms: [txt('6 − 4 + 2 − 5'), '=', Q(-1, 'z', 1), '\n', txt('ReLU(z)'), '=', Q(0, 'h', 1)], cap: 'Somma dei prodotti più il bias $-5$: scrivi tu $z$, poi $h = \\text{ReLU}(z)$.' },
        { label: 'x₁ = 4', terms: [X([2, -4, 1], 'w'), '·', X([4, 1, 2], 'x'), '+', X(-5, 'b'), '=', Q(1, 'z', 2), '\n', txt('ReLU(z)'), '=', Q(1, 'h', 2)], cap: 'Ora $x_1 = 4$: scrivi tu $z$ e $h$. Di quanto è cambiato $z$ rispetto a prima?' },
      ]],
      [2, [
        { label: 'neuroni e ingressi', terms: [X([[2, -1], [1, 3], [-2, 1]], 'W'), '\n', txt('quanti neuroni?'), Q(3, '', 0), '\n', txt('quanti ingressi?'), Q(2, '', 0)], cap: 'Ogni riga di $\\mathbf{W}$ contiene i pesi di un neurone, ogni colonna corrisponde a un ingresso. Conta le righe e le colonne.' },
        { label: 'Wx + b', terms: [X([[2, -1], [1, 3], [-2, 1]], 'W'), '·', X(c([3, 2]), 'x'), '=', Q(c([4, 9, -4]), 'Wx', 1), '\n', txt('Wx'), '+', X(c([1, -2, 1]), 'b'), '=', Q(c([5, 7, -3]), 'z', 2)], cap: 'Scrivi tu prima il prodotto $\\mathbf{W}\\mathbf{x}$, poi aggiungi i bias: $\\mathbf{z} = \\mathbf{W}\\mathbf{x} + \\mathbf{b}$.' },
        { label: 'h', needs: [1], terms: [txt('ReLU'), X(c([5, 7, -3]), 'z'), '=', Q(c([5, 7, 0]), 'h', 3)], cap: 'Scrivi tu $\\mathbf{h}$: la ReLU si applica a ogni componente. Quale neurone è spento?' },
      ]],
      [3, [
        { label: 'z', terms: [X([[2, 1], [3, -2]], 'W₁'), '·', X(c([1, 3]), 'x'), '+', X(c([-1, 1]), 'b₁'), '=', Q(c([4, -2]), 'z', 0)], cap: 'Strato nascosto: scrivi tu $\\mathbf{z} = \\mathbf{W}_1\\mathbf{x} + \\mathbf{b}_1$.' },
        { label: 'h', needs: [0], terms: [txt('ReLU'), X(c([4, -2]), 'z'), '=', Q(c([4, 0]), 'h', 1)], cap: 'Scrivi tu i valori che escono dallo strato nascosto.' },
        { label: 'ŷ', needs: [1], terms: [X([[3, 5]], 'W₂'), '·', X(c([4, 0]), 'h'), '+', X(-2, 'b₂'), '=', Q(10, 'ŷ', 2)], cap: 'Strato di uscita, senza ReLU: scrivi tu la previsione.' },
      ]],
      [4, [
        { label: 'un neurone', terms: [txt('2 · (3x − 2) + 1'), '=', Q(6, 'peso', 0), txt('· x  +'), Q(-3, 'bias', 0)], cap: 'Sostituisci $z = 3x - 2$ in $y = 2z + 1$: scrivi tu il peso e il bias del neurone equivalente.' },
        { label: 'x = 0', terms: [txt('senza ReLU:  2 · (−2) + 1'), '=', Q(-3, 'y', 1), '\n', txt('con ReLU:  2 · ReLU(−2) + 1'), '=', Q(1, 'y', 2)], cap: 'Con $x = 0$ si ha $z = -2$: scrivi tu $y$ senza e con la ReLU.' },
      ]],
      [5, [
        { label: 'errori', terms: [X([5, 2, 4], 'ŷ'), '−', X([2, 2, 7], 'y'), '=', Q([3, 0, -3], 'errori', 0)], cap: 'Scrivi tu gli errori: previsione meno risposta corretta.' },
        { label: 'L', needs: [0], terms: [txt('quadrati di'), X([3, 0, -3], 'errori'), '=', Q([9, 0, 9], 'quadrati', 1), '\n', txt('media dei quadrati'), '=', Q(6, 'L', 2)], cap: 'Scrivi tu i quadrati degli errori, poi la loro media.' },
      ]],
      [6, [
        { label: '2x', terms: [X(2), '·', X([5, 0, -4], 'x'), '=', Q([10, 0, -8], 'derivata', [0, 1, 2])], cap: 'Scrivi tu la derivata di $x^2$ nei tre punti. Dove la curva sale, dove scende e dove è piatta?' },
      ]],
      [7, [
        { label: 'errori', terms: [X(14, 'w'), '·', X([1, 2], 'x'), '=', Q([14, 28], 'ŷ', 0), '\n', txt('ŷ'), '−', X([10, 20], 'y'), '=', Q([4, 8], 'errori', 0)], cap: 'Scrivi tu le previsioni, poi gli errori.' },
        { label: 'L', needs: [0], terms: [txt('media dei quadrati di'), X([4, 8], 'errori'), '=', Q(40, 'L', 1)], cap: 'Scrivi tu la perdita: la media dei quadrati degli errori.' },
        { label: 'derivata', needs: [0], terms: [X(2), '·', X([4, 8], 'errori'), txt('×'), X([1, 2], 'x'), '=', Q([8, 32], 'esempi 1 e 2', 2), '\n', txt('media'), '=', Q(20, 'dL/dw', 2)], cap: 'Per ogni esempio $2 \\cdot \\text{errore} \\cdot x$, poi la media: scrivi tu la derivata.' },
        { label: 'nuovo w', needs: [2], terms: [txt('un decimo di 20'), '=', Q(2, 'spostamento', 3), '\n', X(14, 'w'), '−', txt('spostamento'), '=', Q(12, 'nuovo w', 3)], cap: 'Learning rate di **un decimo**: scrivi tu lo spostamento e il nuovo peso.' },
        { label: 'nuova L', needs: [3], terms: [X(12, 'w'), '·', X([1, 2], 'x'), '−', X([10, 20], 'y'), '=', Q([2, 4], 'errori', 4), '\n', txt('media dei quadrati'), '=', Q(10, 'nuova L', 4)], cap: 'Scrivi tu gli errori con il nuovo peso e la nuova perdita. È diminuita?' },
      ]],
      [8, [
        { label: 'nuovo w', terms: [txt('la metà di 20'), '=', Q(10, 'spostamento', 0), '\n', X(14, 'w'), '−', txt('spostamento'), '=', Q(4, 'nuovo w', 0)], cap: 'Learning rate di **cinque decimi**: scrivi tu lo spostamento e il nuovo peso.' },
        { label: 'nuova L', needs: [0], terms: [X(4, 'w'), '·', X([1, 2], 'x'), '−', X([10, 20], 'y'), '=', Q([-6, -12], 'errori', 1), '\n', txt('media dei quadrati'), '=', Q(90, 'nuova L', [1, 2])], cap: 'Scrivi tu gli errori e la nuova perdita. Prima era $40$: che cosa è successo?' },
      ]],
      [9, [
        { label: 'errori', terms: [X(2, 'w'), '·', X([1, 3], 'x'), '+', X(1, 'b'), '=', Q([3, 7], 'ŷ', 0), '\n', txt('ŷ'), '−', X([5, 11], 'y'), '=', Q([-2, -4], 'errori', 0)], cap: 'Scrivi tu le previsioni, con il bias sommato a ciascuna, poi gli errori.' },
        { label: '∂L/∂w', needs: [0], terms: [X(2), '·', X([-2, -4], 'errori'), txt('×'), X([1, 3], 'x'), '=', Q([-4, -24], 'esempi 1 e 2', 1), '\n', txt('media'), '=', Q(-14, '∂L/∂w', 1)], cap: 'Derivata rispetto al peso: scrivi tu $2 \\cdot \\text{errore} \\cdot x$ per ogni esempio, poi la media.' },
        { label: '∂L/∂b', needs: [0], terms: [X(2), '·', X([-2, -4], 'errori'), '=', Q([-4, -8], 'esempi 1 e 2', 2), '\n', txt('media'), '=', Q(-6, '∂L/∂b', [2, 3])], cap: 'Derivata rispetto al bias: scrivi tu $2 \\cdot \\text{errore}$ per ogni esempio, poi la media. Come vanno modificati $w$ e $b$?' },
      ]],
      [10, [
        { label: 'ReLU', terms: [txt('ReLU(−7)'), '=', Q(0, '', 0)], cap: '"Il risultato di un neurone con ReLU può essere negativo": scrivi tu $\\text{ReLU}(-7)$. Vero o falso?' },
        { label: 'errori 3 e −3', terms: [txt('media dei quadrati di'), X([3, -3], 'errori'), '=', Q(9, 'L', 1)], cap: '"Con errori $3$ e $-3$ l\'errore quadratico medio è $0$": calcolalo tu. Vero o falso?' },
        { label: 'derivata −30', terms: [X(5, 'w'), '−', txt('un decimo di'), X(-30, 'dL/dw'), '=', Q(8, 'nuovo w', 2)], cap: '"Se la derivata è negativa il peso va diminuito": scrivi tu il nuovo peso. Vero o falso?' },
        { label: 'un ingresso in più', terms: [txt('4 neuroni, un ingresso in più → parametri aggiunti'), '=', Q(4, '', 3)], cap: '"In uno strato con 4 neuroni, aggiungere un ingresso aggiunge 4 parametri": scrivi tu quanti se ne aggiungono. Vero o falso?' },
      ]],
    ], { 1: [NEU, RELU], 2: [LAY, RELU], 3: [LAY, RELU, '$\\hat{y} = \\mathbf{W}_2\\mathbf{h} + b_2$'], 4: [RELU],
      5: [MSE], 6: ["$f(x) = x^2 \;\\Rightarrow\; f'(x) = 2x$"], 7: [MSE, DW, STEP], 8: [STEP, MSE], 9: [DW, '$\\dfrac{\\partial L}{\\partial b} = $ media di $2 \\cdot \\text{errore}$'], 10: [RELU, MSE, STEP] }, { noPad: true, lock: true });
  })(),

  // ===== 5. PyTorch
  'pytorch/1.1-tensori-in-pytorch': { kind: 'tensor', steps: [
    { label: 'scalare', state: TT(5), cap: '`torch.tensor(5)`: uno scalare. Tipo `torch.Tensor`, shape $()$, `ndim` = 0.' },
    { label: 'vettore', state: TT([2, 5, 3]), keep: 'none', cap: '`torch.tensor([2, 5, 3])`: un vettore. Tipo `torch.Tensor`, shape $(3)$, `ndim` = 1.' },
    { label: 'matrice', state: TT(A23), keep: 'none', cap: '`torch.tensor([[1, 2, 3], [4, 5, 6]])`: una matrice. Tipo `torch.Tensor`, shape $(2, 3)$, `ndim` = 2.' },
    { label: 'ordine 3', state: TT(X223), keep: 'none', rot: TILT, cap: 'Due matrici $2 \\times 3$ una dietro l\'altra: un tensore di ordine 3. Tipo `torch.Tensor`, shape $(2, 2, 3)$, `ndim` = 3.' },
  ] },
  'pytorch/1.2-tipo-di-dato-dtype': { kind: 'tensor', steps: [
    { label: 'int64', state: TT([1, 2, 3]), cap: '`torch.tensor([1, 2, 3])`: interi, `dtype = torch.int64` (8 byte per elemento).' },
    { label: 'float32', state: TT([1.5, 2.25]), keep: 'none', cap: '`torch.tensor([1.5, 2.25])`: decimali, `torch.float32` (4 byte), il tipo standard per l\'addestramento.' },
    { label: 'zeros', state: TT([[0, 0, 0], [0, 0, 0]]), keep: 'none', cap: '`torch.zeros(2, 3)`.' },
    { label: 'ones', state: TT([[1, 1, 1], [1, 1, 1]]), cap: '`torch.ones(2, 3)`.' },
    { label: 'rand', state: RS(rints(6, 23, 0, 99).map(x => x / 100), 2, 3), cap: '`torch.rand(2, 3)`: valori uniformi in $[0, 1)$.' },
    { label: 'arange', state: TT(arange(6)), keep: 'none', cap: '`torch.arange(6)`: $0, 1, \\dots, 5$.' },
  ] },
  'pytorch/1.3-dispositivo-cpu-e-gpu': { kind: 'tensor', steps: [
    { label: 'cpu', state: RS(rints(12, 29, -9, 9), 3, 4), cap: '`x = torch.randn(64, 784)` (qui in piccolo): `x.device` è `cpu`. `x.to(device)` crea una **copia** sulla GPU: stessi valori, memoria diversa. Tutti gli operandi di un\'operazione devono stare sullo stesso dispositivo.' },
  ] },
  'pytorch/1.4-memoria-storage-e-stride': { kind: 'eq', steps: [
    { label: 'shape (2, 3)', terms: [X(arange(6, 1), 'storage', { hl: [4] }), txt('→ shape (2, 3), stride (3, 1) →'), R_(A23, '(2, 3)', { hl: at(1, 1) })],
      groups: GR([2, 3], (i, j) => ({ hl: { 0: [3 * i + j], 2: at(i, j) }, cap: `Lo **storage** tiene gli elementi in una sola sequenza. Con stride $(3, 1)$, per scendere di una riga si avanza di 3 posizioni, per spostarsi di una colonna di 1: l'elemento $(${i}, ${j})$ (indici da 0) è in posizione $3 \\cdot ${i} + ${j} = ${3 * i + j}$, il valore $${A23[i][j]}$.` })),
      cap: 'Lo **storage** tiene gli elementi in una sola sequenza. Con stride $(3, 1)$, per scendere di una riga si avanza di 3 posizioni, per spostarsi di una colonna di 1: l\'elemento $(1, 1)$ (indici da 0) è in posizione $3 \\cdot 1 + 1 = 4$, il valore $5$.' },
    { label: 'trasposta', terms: [X(arange(6, 1), 'storage', { hl: [3] }), txt('→ .T: shape (3, 2), stride (1, 3) →'), R_(tp(A23), '(3, 2)', { hl: at(0, 1) })],
      groups: GR([3, 2], (i, j) => ({ hl: { 0: [i + 3 * j], 2: at(i, j) }, cap: `La trasposta usa lo stesso storage: **nessun elemento viene spostato**, cambia solo il modo di leggerla. L'elemento $(${i}, ${j})$ è in posizione $${i} \\cdot 1 + ${j} \\cdot 3 = ${i + 3 * j}$, il valore $${A23[j][i]}$. Leggendola riga per riga non si percorre lo storage in ordine: **non è contigua**.` })),
      cap: 'La trasposta usa lo stesso storage: **nessun elemento viene spostato**, cambia solo il modo di leggerla. L\'elemento $(0, 1)$ è in posizione $0 \\cdot 1 + 1 \\cdot 3 = 3$, il valore $4$. Leggendola riga per riga non si percorre lo storage in ordine: **non è contigua**.' },
  ] },
  'pytorch/1.5-viste-e-copie': { kind: 'eq', steps: [
    { label: 'B = A[0]', groups: [{ key: [0], hl: { 0: row(0), 2: at(0, 0) }, hit: { 2: row(0) } },
        { key: [1], hl: { 0: row(1), 2: row(1) }, cap: 'La seconda riga di `A` non fa parte della vista `B = A[0]`: modificando `B`, resta uguale.' }], terms: [X([[0, 1, 2], [3, 4, 5]], 'A', { hl: row(0) }), txt('→ B = A[0];  B[0] = 100 →'), R_([[100, 1, 2], [3, 4, 5]], 'A', { hl: at(0, 0) })],
      cap: '`A = torch.arange(6).reshape(2, 3)`. `B = A[0]` è una **vista**: usa lo stesso storage di `A`, quindi modificando la vista si modifica anche l\'originale: `A[0, 0]` vale ora 100.' },
    { label: 'T = A.T', terms: [X([[100, 1, 2], [3, 4, 5]], 'A'), txt('→ T = A.T →'), R_([[100, 3], [1, 4], [2, 5]], 'T')],
      cap: '`A.T` è una vista trasposta, con stride $(1, 3)$: non contigua, quindi `T.view(6)` dà errore.' },
    { label: 'expand(4, 3)', terms: [X([1, 2, 3], 'torch.tensor([1, 2, 3])'), txt('→ .expand(4, 3) →'), R_([[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3]], '(4, 3)')],
      cap: '`.expand(4, 3)`: le righe sono ripetute con **stride 0**, senza copiare nulla.' },
  ] },
  'pytorch/1.6-autograd-tensori-e-gradienti': { kind: 'eq', steps: [
    { label: 'f = Σ x²', terms: [X([1, 2, 3], 'x'), txt('→ x² →'), X([1, 4, 9]), txt('→ somma →'), R_(14, 'f')], cap: '`x = torch.tensor([1., 2., 3.], requires_grad=True)`. $f(\\mathbf{x}) = x_1^2 + x_2^2 + x_3^2 = 14$: le operazioni vengono registrate nel grafo computazionale.' },
    { label: 'gradiente', terms: [txt('f.backward() →'), X([1, 2, 3], 'x'), txt('→ x.grad = 2x →'), R_([2, 4, 6], 'x.grad')], cap: 'Il gradiente ha la **stessa shape** di $\\mathbf{x}$: ogni elemento è la pendenza $2x_i$, quindi $(2, 4, 6)$.' },
  ] },
};

// ---------------------------------------------------------------- fogli
// Una card con più esempi ha un foglio per esempio (le schede in alto a sinistra nel grafico).
// Per ogni card: [indice del primo passaggio del foglio, nome del foglio]; i passaggi successivi
// appartengono allo stesso foglio fino all'inizio del foglio seguente. Le card non elencate hanno un solo foglio.
const SHEETS = {
  '0-intro/0-vettori-matrici-e-tensori-intro': [[0, "Scalare: un solo numero"], [1, "Vettore: numeri lungo un asse"], [2, "Matrice: righe e colonne"], [3, "Tensore: pila di matrici"]],
  '1-vettori/1.1-che-cos-e-un-vettore': [[0, "Il vettore v = (2, 5, 3)"], [1, "L'ordine delle componenti conta"]],
  '1-vettori/1.2-vettori-riga-e-vettori-colonna': [[0, "Vettore riga (1 × 3)"], [1, "Vettore colonna (3 × 1)"], [2, "Array NumPy di shape (3,)"]],
  '1-vettori/1.3-le-componenti-di-un-vettore': [[0, "Componenti e indici di v"], [5, "Campione come vettore di feature"]],
  '1-vettori/1.4.1-addizione': [[0, "Somma a + b"], [4, "Differenza a − b"], [5, "Dimensioni diverse: non definita"]],
  '1-vettori/1.4.3-prodotto-scalare-dot-product': [[0, "Prodotto scalare a · b"], [5, "Come prodotto di matrici aᵀb"]],
  '2-matrici/2.1-che-cos-e-una-matrice': [[0, "Matrice A di dimensione 2 × 3"], [1, "Matrice di dimensione 3 × 2"]],
  '2-matrici/2.2-righe-e-colonne-come-vettori': [[0, "Righe e colonne di A"], [6, "Un dataset: campioni e feature"]],
  '2-matrici/2.5.1-addizione': [[0, "Somma A + B"], [1, "Differenza A − B"]],
  '2-matrici/2.5.5-prodotto-matrice-vettore': [[0, "Prodotto Ax"], [1, "Lettura per colonne"], [2, "x come riga: non definito"], [3, "Nel ML: previsioni ŷ = Xw + b"]],
  '2-matrici/2.5.7-prodotto-tra-matrici-matrix-multiplication': [[0, "Prodotto AB"], [1, "BA ≠ AB: non commutativo"]],
  '2-matrici/2.7.2-vettori-della-base-canonica-e-colonne-di-una-mat': [[0, "Aeᵢ: le colonne di A"], [1, "A(5eⱼ): 5 volte la colonna j"], [2, "Matrice non quadrata 3 × 4"]],
  '2-matrici/2.4-matrici-particolari': [[0, "Matrice quadrata"], [1, "Matrice nulla"], [2, "Matrice diagonale"], [5, "Matrice identità"], [6, "Matrice simmetrica"]],
  '2-matrici/2.6.1-determinante': [[0, "Matrice 2 × 2"], [1, "Colonne scambiate: segno"], [2, "Colonne dipendenti: zero"], [3, "Area del parallelogramma"], [4, "Matrice 3 × 3"]],
  '2-matrici/2.6.3-matrice-inversa': [[0, "Inversa A⁻¹"], [1, "Sistema lineare: x = A⁻¹b"]],
  '3-tensori/3.1-che-cos-e-un-tensore': [[0, "Ordine 0: scalare"], [1, "Ordine 1: vettore"], [2, "Ordine 2: matrice"], [3, "Ordine 3"]],
  '3-tensori/3.2-shape-e-assi': [[0, "Shape (): scalare"], [1, "Shape (3): vettore"], [2, "Shape (3, 2): matrice"], [3, "Shape (2, 3, 2): ordine 3"], [4, "Shape (4, 2, 3, 2): ordine 4"], [5, "Shape (3, 4, 2, 3, 2): ordine 5"]],
  '3-tensori/3.4-tensori-e-dati': [[0, "Tabella (N, F)"], [1, "Serie temporali (N, T, F)"], [2, "Testo (N, L, d)"], [3, "Immagine (C, H, W)"], [4, "Stessa immagine (H, W, C)"], [5, "Batch di immagini (N, C, H, W)"], [6, "Video (T, C, H, W)"], [7, "Batch di video (N, T, C, H, W)"]],
  '3-tensori/3.5.1-operazioni-elemento-per-elemento': [[0, "Somma di tensori A + B"], [1, "Prodotto per uno scalare cA"], [2, "Prodotto di Hadamard A ⊙ B"], [3, "Funzione elemento per elemento"]],
  '3-tensori/3.5.2-broadcasting': [[0, "Matrice (2, 3) + vettore (3)"], [1, "Matrice (2, 3) + colonna (2, 1)"], [2, "Colonna (3, 1) + vettore (3)"], [3, "Incompatibili: (2, 3) + (2)"]],
  '3-tensori/3.5.3-riduzioni-lungo-un-asse': [[0, "Somma lungo l'asse 0"], [1, "Somma lungo l'asse 1 e totale"], [2, "keepdims=True"], [3, "Media lungo l'asse 0"]],
  '3-tensori/3.5.4-reshape': [[0, "Reshape (6) → (2, 3) → (3, 2)"], [1, "Reshape e trasposta a confronto"], [2, "Flatten di un'immagine 3 × 3"], [3, "Reshape con −1 dedotto"]],
  '3-tensori/3.5.5-permutazione-degli-assi': [[0, "permute: (H, W, C) → (C, H, W)"], [1, "reshape: canali mescolati"]],
  '3-tensori/3.5.6-prodotto-tra-tensori': [[0, "Prodotto per batch A @ B"], [1, "Tensore @ matrice (broadcasting)"]],
  '3-tensori/3.5.7-concatenazione-e-stacking': [[0, "Concatenazione lungo l'asse 0"], [1, "Concatenazione lungo l'asse 1"], [2, "Stacking: nuovo asse"]],
  '3-tensori/3.6.1-prodotto-esterno-tra-vettori-prodotto-tensoriale': [[0, "Prodotto esterno u ⊗ v"], [1, "Come prodotto di matrici uvᵀ"], [2, "Tre vettori: u ⊗ v ⊗ w"]],
  '3-tensori/3.6.2-contrazione-e-notazione-di-einstein': [[0, "Prodotto scalare aᵢbᵢ"], [1, "Matrice per vettore aᵢⱼxⱼ"], [2, "Prodotto tra matrici aᵢⱼbⱼₖ"], [3, "Traccia aᵢᵢ"]],
  '3-tensori/3.6.3-prodotto-lungo-un-asse-mode-n-product': [[0, "Lungo l'asse 2: A ×₂ M"], [1, "Lungo l'asse 1: A ×₁ N"], [2, "Lungo l'asse 3: A ×₃ N"]],
  '3-tensori/3.6.4-matricizzazione-unfolding': [[0, "Unfolding modo 1: A₍₁₎"], [1, "Unfolding modo 2: A₍₂₎"], [2, "Unfolding modo 3: A₍₃₎"]],
  '3-tensori/3.6.5-prodotto-esterno-tra-tensori-di-ordine-qualsiasi': [[0, "Vettore ⊗ matrice: u ⊗ A"], [1, "Fattori invertiti: A ⊗ u"]],
  '3-tensori/3.7.1-rango-di-un-tensore': [[0, "I come somma di rango 1"], [1, "Tensore di rango 1: a ⊗ b ⊗ c"]],
  '3-tensori/3.7.2-decomposizioni-tensoriali-cp-e-tucker': [[0, "Matrice di rango 1: a ⊗ b"], [1, "Tensore di rango 1: a ⊗ b ⊗ c"], [2, "CP: X = T₁ + T₂"], [3, "CP con le matrici fattore"], [4, "Decomposizione di Tucker"]],
  'reti-neurali/1.1-che-cos-e-una-rete-neurale': [[0, "Struttura della rete"], [1, "Pesi e bias di ogni neurone"]],
  'reti-neurali/1.2-il-neurone': [[0, "Neurone con tre ingressi"], [1, "Formula: z = wᵀx + b"]],
  'reti-neurali/1.3-la-funzione-di-attivazione': [[0, "ReLU: max(0, z)"], [1, "Con e senza ReLU"], [2, "Con e senza tanh"]],
  'reti-neurali/1.4-lo-strato': [[0, "Strato con due neuroni"], [1, "Formula: h = ReLU(Wx + b)"]],
  'reti-neurali/1.5-forward-pass': [[0, "La rete completa"], [1, "Formule dei due strati"]],
  'reti-neurali/1.6-la-funzione-di-perdita': [[0, "Previsioni ed errori"], [1, "La perdita al variare di w"], [2, "Formula: calcolo con w = 4"]],
  'reti-neurali/1.7-derivata-e-gradiente': [[0, "Derivata di x²"], [1, "Derivata della perdita"], [2, "Gradiente: formula coi numeri"]],
  'reti-neurali/1.8-l-addestramento': [[0, "Discesa del gradiente"], [1, "Learning rate troppo grande"]],
  'pytorch/1.1-tensori-in-pytorch': [[0, "Scalare: ndim = 0"], [1, "Vettore: ndim = 1"], [2, "Matrice: ndim = 2"], [3, "Tensore di ordine 3: ndim = 3"]],
  'pytorch/1.2-tipo-di-dato-dtype': [[0, "Interi: int64"], [1, "Decimali: float32"], [2, "torch.zeros"], [3, "torch.ones"], [4, "torch.rand"], [5, "torch.arange"]],
  'pytorch/1.4-memoria-storage-e-stride': [[0, "Storage, shape e stride"], [1, "Trasposta: stride invertiti"]],
  'pytorch/1.5-viste-e-copie': [[0, "Vista A[0]: modifiche condivise"], [1, "Trasposta A.T: una vista"], [2, "expand: ripetizione senza copia"]],
  'pytorch/1.6-autograd-tensori-e-gradienti': [[0, "Calcolo di f = Σ x²"], [1, "Gradiente: x.grad = 2x"]],
};
const SHEET_MAX = 32;   // lunghezza massima del nome di un foglio
for (const [id, list] of Object.entries(SHEETS)) list.forEach(([k, name]) => {
  if ([...name.replace(/\\[a-z]+|[${}_]/gi, '')].length > SHEET_MAX) console.warn(`foglio troppo lungo (> ${SHEET_MAX} caratteri) in ${id}: ${name}`);
  SCENES[id].steps[k].sheet = name;
});
// fogli di una scena: [{ name, from, to }] (to escluso)
function sheetsOf(sc) {
  const steps = sc.steps || [], res = [];
  steps.forEach((st, k) => { if (k === 0 || st.sheet) res.push({ name: st.sheet || '', from: k, to: steps.length }); });
  res.forEach((r, i) => { if (res[i + 1]) r.to = res[i + 1].from; });
  return res;
}

// ---------------------------------------------------------------- stato della pagina delle lezioni
const LS = { card: 'tml.card', seen: 'tml.seen', split: 'tml.scratchSplit' };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignora */ } } };
const L = { mode: null, cur: 0, seen: new Set(store.get(LS.seen, [])),
  scene: null, steps: null, step: 0, play: null, freeOpt: null };
// ---------------------------------------------------------------- contenuti: lessons/*.md
// lessons/course.json elenca capitoli, sezioni e card (id = percorso del file senza ".md").
// "part" è il blocco della dashboard (Teoria, Pratica), "group" il percorso dentro il blocco (Algebra lineare, Reti neurali, PyTorch).
// I percorsi sono indipendenti: ognuno ha la sua numerazione, e barra dei capitoli, indice, avanzamento, Precedente e Successiva restano nel percorso corrente.
// Nei file: la matematica tra $…$ / $$…$$ (resa con KaTeX), i box "nel Machine Learning" e "codice"
// in blocchi "::: ml" / "::: code" chiusi da ":::", le soluzioni degli esercizi tra ||…|| (una per riga).
const LESSON_DIR = 'lessons/';
let LESSON_CHAPTERS = [], CARDS = [];
const escHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let mdBase = location.href;   // per risolvere i percorsi relativi delle immagini rispetto al file .md
const MD = new marked.Marked({ gfm: true, breaks: true });
MD.use({
  extensions: [
    { name: 'mathBlock', level: 'block',
      start: s => s.indexOf('$$'),
      tokenizer(src) { const m = /^\s*\$\$([\s\S]+?)\$\$[^\S\n]*(?:\n|$)/.exec(src); if (m) return { type: 'mathBlock', raw: m[0], tex: m[1].trim() }; },
      renderer: t => `<div class="tex" data-display="1">${escHtml(t.tex)}</div>\n` },
    { name: 'mathInline', level: 'inline',
      start: s => { const i = s.indexOf('$'); return i < 0 ? undefined : i; },
      tokenizer(src) {
        let m = /^\$\$([\s\S]+?)\$\$/.exec(src);
        if (m) return { type: 'mathInline', raw: m[0], tex: m[1].trim(), display: true };
        m = /^\$(?!\s)((?:\\.|[^$\\])+?)\$/.exec(src);
        if (m) return { type: 'mathInline', raw: m[0], tex: m[1], display: false };
      },
      renderer: t => `<span class="tex"${t.display ? ' data-display="1"' : ''}>${escHtml(t.tex)}</span>` },
    { name: 'solution', level: 'inline',
      start: s => { const i = s.indexOf('||'); return i < 0 ? undefined : i; },
      tokenizer(src) { const m = /^\|\|([^\n]+?)\|\|(?=[^\S\n]*(?:\n|$))/.exec(src); if (m) return { type: 'solution', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) }; },
      renderer(t) { return `<span class="sol">${this.parser.parseInline(t.tokens)}</span>`; } },
  ],
  renderer: {
    image({ href, title, text }) {
      const src = new URL(href, mdBase).href;
      return `<figure class="cimg"><img src="${src}" alt="${escHtml(text || '')}"${title ? ` title="${escHtml(title)}"` : ''}></figure>`;
    },
  },
});
// abbina ogni id a uno dei nomi disponibili, anche se il file è stato rinominato, rinumerato o spostato:
// prima il nome identico, poi lo stesso titolo con un altro numero o capitolo, poi lo stesso numero con un altro titolo
const idSlug = id => id.replace(/^.*\//, '').replace(/^[\d.]+-/, '');
const idNum = id => { const m = /^(\d+(?=-)|[^/]+)[^/]*\/(\d+(?:\.\d+)*)/.exec(id); return m ? m[1] + '/' + m[2] : id; };
function matchIds(ids, names) {
  const free = new Set(names), found = new Map();
  for (const f of [id => id, idSlug, idNum]) for (const id of ids) {
    if (found.has(id)) continue;
    const n = [...free].find(x => f(x) === f(id));
    if (n !== undefined) { found.set(id, n); free.delete(n); }
  }
  return found;
}
let sceneIds = new Map();   // card → chiave in SCENES (uguali, se l'id in course.json non è cambiato)
// card mostrata al posto di una che non si può leggere: le altre devono restare utilizzabili
const brokenCard = (id, err) => ({ title: idSlug(id), extras: [], missing: true,
  html: `<h2>${escHtml(idSlug(id))}</h2><p>Questa card non si può caricare. File cercato: <code>lessons/${escHtml(id)}.md</code></p><p>Controlla che il file esista e che il suo nome in <code>lessons/course.json</code> sia giusto.</p><p>Errore: ${escHtml(String(err && err.message || err))}</p>` });
function parseCard(id, text) {
  mdBase = new URL(LESSON_DIR + id + '.md', location.href).href;
  const extras = [];
  // i blocchi "::: tipo … :::" diventano i box in fondo alla card
  text = text.replace(/^::: *(ml|code) *\n([\s\S]*?)\n:::[^\S\n]*$/gm, (_, kind, body) => { extras.push({ kind, html: MD.parse(body) }); return ''; });
  // i rientri di 4 spazi (es. elenchi annidati) non devono diventare blocchi di codice:
  // i blocchi di codice sono sempre recintati da ```
  text = text.split(/(```[\s\S]*?```)/).map((p, i) => i % 2 ? p : p.replace(/^ {4,}(?=\S)/gm, '   ')).join('');
  const head = (text.match(/^#{1,6}\s+(.+)$/m) || [, id])[1];
  // il numero della card all'inizio del primo titolo diventa un'etichetta blu (.cnum)
  const html = MD.parse(text).trim().replace(/<(h[1-6])([^>]*)>(\d+(?:\.\d+)*)\s+/, '<$1$2><span class="cnum">$3</span> ');
  return { title: head.replace(/\*\*/g, '').trim(), html, extras };
}
// schermata di caricamento (#boot in index.html): avanzamento e chiusura
function bootStep(f, msg) {
  const b = document.getElementById('bootBar'); if (b) b.style.width = Math.round(f * 100) + '%';
  if (msg) { const m = document.getElementById('bootMsg'); if (m) m.textContent = msg; }
}
async function bootDone() {
  bootStep(0.9, 'preparazione…');
  // aspetta immagini, fogli di stile e font (anche quelli di KaTeX usati dalla card corrente)
  if (document.readyState !== 'complete') await new Promise(r => { addEventListener('load', r, { once: true }); setTimeout(r, 5000); });
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 5000))]); } catch (e) { /* ignora */ }
  bootStep(1);
  // primo disegno completato; in una scheda nascosta il browser non disegna (requestAnimationFrame resta fermo), quindi non si aspetta più di 1 secondo
  await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 1000); });
  const el = document.getElementById('boot'); if (!el) return;
  el.classList.add('out'); setTimeout(() => el.remove(), 400);
}
async function loadCourse() {
  // se il file manca, alcuni server rispondono con index.html: va trattato come un file mancante, non come il testo di una card
  const get = async (p, how) => { const r = await fetch(LESSON_DIR + p);
    if (!r.ok || /text\/html/.test(r.headers.get('content-type') || '')) throw new Error(p + ': file non trovato');
    return r[how](); };
  const course = await get('course.json', 'json');
  const ids = course.chapters.flatMap(ch => ch.sections.flatMap(s => s.cards));
  let done = 0; bootStep(0.1, 'caricamento lezioni…');
  // files.json: i file presenti davvero (lo genera vite.config.mjs); senza elenco si usano i nomi di course.json
  const files = await get('files.json', 'json').catch(() => ids), fileOf = matchIds(ids, files);
  sceneIds = matchIds(ids, Object.keys(SCENES));
  // un file mancante o illeggibile non blocca le altre card
  const parsed = await Promise.all(ids.map(async id => {
    const file = fileOf.get(id) || id;
    if (file !== id) console.warn(`lessons/course.json: "${id}" non esiste più, uso "${file}"`);
    try { return parseCard(file, await get(file + '.md', 'text')); }
    catch (e) { console.error(e); return brokenCard(id, e); }
    finally { bootStep(0.1 + 0.75 * ++done / ids.length); }
  }));
  const byId = new Map(ids.map((id, i) => [id, parsed[i]]));
  LESSON_CHAPTERS = course.chapters.map(ch => ({ id: ch.id, title: ch.title, part: ch.part || '', desc: ch.desc || '', group: ch.group || '', course: (ch.part || '') + '/' + (ch.group || ''),
    cards: ch.sections.flatMap(s => s.cards.map(id => ({ id, section: s.title || '', kind: s.exercise ? 'exercise' : 'lesson', ...byId.get(id) }))) }));
  CARDS = LESSON_CHAPTERS.flatMap((ch, ci) => ch.cards.map(c => ({ ...c, ch: ci, part: ch.part, course: ch.course, courseName: ch.group || ch.part })));
  // card viste e ultima card: gli id salvati si ritrovano anche se cambiano i numeri di cartelle e file
  const key = id => id.replace(/^\d+-/, '').replace(/\/[\d.]+-/, '/'), byKey = new Map(CARDS.map(c => [key(c.id), c.id]));
  const slug = id => id.replace(/^.*\/[\d.]+-/, ''), bySlug = new Map(CARDS.map(c => [slug(c.id), c.id]));   // card spostate in un altro capitolo
  const byNum = new Map(CARDS.map(c => [idNum(c.id), c.id]));   // card rinominate
  const current = id => byKey.get(key(id)) || bySlug.get(slug(id)) || byNum.get(idNum(id)) || id;
  L.resolve = current;   // anche per gli indirizzi (dashboard.js)
  L.seen = new Set([...L.seen].map(current));
  L.cur = Math.max(0, CARDS.findIndex(c => c.id === current(store.get(LS.card, ''))));
}
const stage = $('stage'), stageHome = { parent: stage.parentNode, next: stage.nextSibling };

// ---------------------------------------------------------------- scene: preparazione dei passaggi
const defSel = () => ({ mode: 'none', elem: null, free: 0, pair: [0, 1], idx: [0, 0, 0, 0, 0] });
// calcola in anticipo lo stato (shape, data, ids) di ogni passaggio di una scena 'tensor'
function buildTensorSteps(sc) {
  const states = [], save = { shape: S.shape, data: S.data, ids: S.ids };
  sc.steps.forEach((st, k) => {
    const baseIdx = st.from ?? k - 1, base = states[baseIdx];
    let s;
    if (st.op) {
      S.shape = base.shape; S.data = base.data; S.ids = base.ids;
      const [kind, ...args] = st.op;
      const p = kind === 'perm' ? planPerm(args[0]) : kind === 'reshape' ? planReshape(args[0]) : kind === 'reduce' ? planReduce(...args)
        : kind === 'bcast' ? planBcast(args[0]) : kind === 'expand' ? planExpand(args[0]) : planOuterV(args[0], args[1]);
      s = { shape: p.nsh, data: p.nd, ids: p.nid, from: p.from || null, fromIdx: baseIdx };
    } else if (st.state) {
      const nd = st.state.data, nsh = st.state.shape;
      let ids;
      if (base && (st.keep === 'prefix' || (!st.keep && base.shape.join() === nsh.join())))
        ids = nd.map((_, f) => f < base.ids.length ? base.ids[f] : nextId++);
      else ids = freshIds(nd.length);
      s = { shape: nsh, data: [...nd], ids };
    } else s = { ...base };          // solo evidenziazione o didascalia diversa
    states.push(s);
  });
  S.shape = save.shape; S.data = save.data; S.ids = save.ids;
  return states;
}
// impostazioni "ereditate": un passaggio senza base/axes/rot usa quelle della scena
const stepOpt = (st, key) => st[key] !== undefined ? st[key] : L.scene[key];

function showStep(k, instant) {
  const sc = L.scene, st = sc.steps[k], prev = L.step;
  L.step = k; L.grp = null; S.cells = null;
  // un passaggio con plane: al suo posto il piano interattivo (come una scena 'plane', senza pulsanti di rotazione)
  stage.classList.toggle('planeMode', !!st.plane);
  stage.classList.toggle('eqMode', !st.plane && sc.kind === 'eq');
  if (st.plane) {
    S.eq = null; eqQuizClear(); $('sceneCtl').innerHTML = '';
    planeShow(st.plane, $('sceneCtl'));
    renderSceneBar();
    requestAnimationFrame(planeResize);   // riaprendo lo stesso foglio la barra cambia altezza e poi torna uguale: il ResizeObserver non scatta
    return;
  }
  if (PL.scene) planeHide();
  $('sceneCtl').innerHTML = '';
  if (sc.kind === 'tensor') {
    const s = L.steps[k];
    S.opt.base = stepOpt(st, 'base') ?? 0;
    const from = !instant && k === prev + 1 && s.from && s.fromIdx === prev ? s.from : fromIds(s.ids);
    transition(s.shape, [...s.data], [...s.ids], from);
    if (instant) S.anim = null;
    S.sel = defSel();
    S.hl = toSet(st.hl, s.shape, s.data);
    S.axn = st.axn || null;   // significato degli assi (facoltativo)
    setupCells(st, k);
    refreshSel();
  } else if (sc.kind === 'eq') {
    S.eq = { terms: st.terms.map(tm => tm === '\n' ? { t: 'br' } : typeof tm === 'string' ? { t: 'op', s: tm } : st.groups ? { ...tm } : tm),   // '\n': a capo
    t0: performance.now(), prev: instant ? null : S.eq, gap: st.gap ?? sc.gap, clear: !!st.clear || !!st.groups, center: /^\d+-tensori\//.test(CARDS[L.cur].id) };   // center: nelle card dei tensori il disegno sta al centro dello stage
    setupCells(st, k);
    if (S.cells) S.eq.clear = true;   // i numeri da cliccare restano leggibili anche se non evidenziati
    requestDraw();
  }
  if (st.rot) spinTo(rotFromYawPitch(...st.rot), false);
  else if (rotLocked() && !axisAligned(S.rot)) spinTo(rotFromYawPitch(0, 0), false);   // grafico bloccato: si torna paralleli allo schermo
  renderSceneBar();
}
// ---- gruppi evidenziati scelti dall'utente
// groups (sul passaggio): elenco di gruppi, costruito con GR(). Cliccando una cella si evidenzia il gruppo che la contiene; se sono più d'uno
// (la riga di A sta in tutti gli elementi di quella riga del risultato) quello più vicino al gruppo attuale. Ogni gruppo:
//   { key, hl: { termine: celle }, hit: { termine: altre celle cliccabili }, data / lab / s: { termine: nuovi valori / etichetta / testo }, cap, label }
// (in una scena 'tensor' il termine è 0). Il gruppo iniziale è quello uguale agli hl scritti nei termini; se non c'è, ricliccando il gruppo scelto si torna all'inizio.
// Senza groups, in un foglio con più passaggi il clic porta al passaggio che evidenzia quella cella.
const sameSet = (a, b) => (a ? a.size : 0) === (b ? b.size : 0) && (!a || [...a].every(x => b.has(x)));
function setupCells(st, k) {
  const eq = S.eq, T = eq ? eq.terms : [{ t: 'T', shape: S.shape, data: S.data, hl: S.hl }];
  if (st.groups) {
    const base = T.map(tm => ({ ...tm })), set = (h, ti) => h && h[ti] ? toSet(h[ti], T[ti].shape, base[ti].data) : null;
    const gs = st.groups.map(g => ({ g, hl: T.map((tm, ti) => tm.t === 'T' ? set(g.hl, ti) : null), hit: T.map((tm, ti) => tm.t === 'T' ? set(g.hit, ti) : null) }));
    const first = gs.findIndex(x => T.every((tm, ti) => tm.t !== 'T' || sameSet(tm.hl, x.hl[ti])));
    let cur = first;
    const apply = n => {
      cur = n; const x = gs[n], g = x ? x.g : {};
      T.forEach((tm, ti) => {
        Object.assign(tm, base[ti]);
        if (!x) return;
        if (tm.t === 'T') tm.hl = x.hl[ti];
        if (g.data && g.data[ti]) tm.data = TT(g.data[ti]).data;
        if (g.lab && g.lab[ti]) tm.label = g.lab[ti];
        if (g.s && g.s[ti]) tm.s = g.s[ti];
      });
      if (eq) eq._lay = null; else S.hl = T[0].hl;
      L.grp = x ? g : null;
      $('sceneCtl').querySelectorAll('.seg button').forEach((b, j) => { b.classList.toggle('on', j === n); b.setAttribute('aria-pressed', j === n); });
      requestDraw();
    };
    const find = (ti, f) => {
      const has = gs.map((x, n) => n).filter(n => (gs[n].hl[ti] && gs[n].hl[ti].has(f)) || (gs[n].hit[ti] && gs[n].hit[ti].has(f)));
      if (gs.length > 1 && has.length === gs.length) return -1;   // cella in tutti i gruppi (es. B nella 3.6.7): non c'è niente da scegliere
      const far = n => cur < 0 ? 0 : gs[n].g.key.filter((v, a) => v !== gs[cur].g.key[a]).length;
      return has.length ? has.reduce((a, b) => far(b) < far(a) ? b : a) : -1;
    };
    const choose = n => { apply(n === cur ? first : n); renderSceneBar(); };
    if (st.btns) {   // gli stessi gruppi anche come bottoni
      const row = document.createElement('div'); row.className = 'pctl';
      row.innerHTML = `<span class="plab">${st.btns.label}</span><div class="seg"></div>`;
      st.btns.names.forEach((s, n) => { const b = document.createElement('button'); b.textContent = s; b.addEventListener('click', () => { if (n !== cur) choose(n); }); row.lastChild.appendChild(b); });
      $('sceneCtl').appendChild(row);
    }
    S.cells = { can: (ti, f) => find(ti, f) >= 0, hit: (ti, f) => choose(find(ti, f)) };
    apply(first);
    return;
  }
  if (st.ex || !T.some(tm => tm.hl)) return;
  const sh = lessonSheet(), sizeOf = hl => hl.reduce((s, h) => s + (h ? h.size : 0), 0);
  const steps = range(sh.to - sh.from).map(i => {
    const n = sh.from + i, o = L.scene.steps[n];
    if (eq) return { n, hl: (o.terms || []).map(tm => tm && tm.hl) };
    const d = L.steps[n]; return { n, hl: [d.data.join() === S.data.join() && d.shape.join() === S.shape.join() ? toSet(o.hl, d.shape, d.data) : null] };
  }).filter(x => x.hl.some(Boolean));
  const mine = sizeOf(T.map(tm => tm.hl));
  const find = (ti, f) => {   // prima un gruppo dello stesso tipo (riga → riga); ricliccando, l'altro gruppo che contiene la cella (riga → colonna)
    const has = steps.filter(x => x.n !== k && x.hl[ti] && x.hl[ti].has(f));
    return has.find(x => sizeOf(x.hl) === mine) || has[0] || null;
  };
  if (steps.length > 1) S.cells = { can: (ti, f) => !!find(ti, f), hit: (ti, f) => { const x = find(ti, f); stopPlay(); showStep(x.n); } };
}
function capHtml(s) {
  return texify(String(s || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>'));
}
// foglio che contiene il passaggio corrente
function lessonSheet() { return sheetsOf(L.scene).find(r => L.step >= r.from && L.step < r.to) || { name: '', from: 0, to: 0 }; }
function renderSheetTabs() {
  const box = $('lessonSheets'), sh = L.scene && L.scene.kind !== 'plane' ? sheetsOf(L.scene) : [];
  box.innerHTML = '';
  box.hidden = sh.length < 2;
  // formule da applicare nel foglio corrente (esercizi)
  const fxBox = $('sheetFormulas'), fxFrom = lessonSheet().from, fx = sh.length && L.scene.steps[fxFrom].fx, fxKey = fx ? L.cur + ':' + fxFrom : '';
  fxBox.hidden = !fx || !fx.length;   // fx vuoto: niente formule, ma il foglio resta di esercizi (appunti)
  if (fxBox.dataset.k !== fxKey) {   // si ridisegna solo cambiando foglio
    fxBox.dataset.k = fxKey;
    fxBox.innerHTML = fx && fx.length ? fx.map(f => `<span class="fx">${capHtml(f)}</span>`).join('') : '';
    if (fx) renderTexIn(fxBox);
  }
  // appunti: visibili nei fogli di esercizi, svuotati a ogni cambio di esercizio (o di card)
  const notes = $('scratch'), nKey = fx ? fxKey : '';
  notes.hidden = !fx;
  if (notes.dataset.k !== nKey) { notes.dataset.k = nKey; notes.querySelectorAll('textarea').forEach(t => { t.value = ''; }); }
  if (sh.length < 2) return;
  const cur = lessonSheet();
  sh.forEach(r => {
    const b = document.createElement('button'); b.className = r.from === cur.from ? 'active' : '';
    b.innerHTML = capHtml(r.name);
    b.addEventListener('click', () => { if (r.from === cur.from) return; stopPlay(); showStep(r.from); });
    box.appendChild(b);
  });
  renderTexIn(box);
}
function renderSceneBar() {
  const sc = L.scene, box = $('sceneSteps');
  box.innerHTML = '';
  renderSheetTabs();
  // i passaggi mostrati sono quelli del foglio corrente
  const all = sc.steps || [], sh = lessonSheet(), steps = all.slice(sh.from, sh.to), cur = L.step - sh.from;
  if (steps.length > 1) {
    const chips = document.createElement('div'); chips.className = 'chips';
    steps.forEach((st, i) => {
      const b = document.createElement('button'); b.className = 'chip' + (i === cur ? ' on' : '') + (i < cur ? ' done' : '');
      b.innerHTML = `<span>${i + 1}</span>${(i === cur && L.grp && L.grp.label) || st.label || ''}`; b.dataset.k = sh.from + i;
      b.addEventListener('click', () => { if (stepLocked(sh.from + i)) return; stopPlay(); showStep(sh.from + i); });
      chips.appendChild(b);
    });
    box.appendChild(chips);
    refreshLocks();
    const on = box.querySelector('.chip.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  box.hidden = steps.length <= 1;
  const st = all[L.step] || {};
  let info = '';
  if (sc.kind === 'tensor') info = `<span class="sinfo">shape <b>${shapeStr(S.shape)}</b> · ${lt('order')} <b>${S.shape.length}</b> · ${lt('elems', size(S.shape))}</span>`;
  const capEl = $('sceneCaption');
  capEl.innerHTML = info + capHtml((L.grp && L.grp.cap) || st.cap || (sc.cap ?? (sc.kind === 'plane' ? lt('planeHint') : '')));
  const pl = st.plane || (sc.kind === 'plane' ? sc.plane : null);
  // i calcoli (planeFoot) stanno sotto la didascalia, come fratello: a sinistra dei comandi (vedi lessons.css)
  const oldFoot = $('planeFoot'); if (oldFoot) oldFoot.remove();
  if (pl && pl.foot) { capEl.insertAdjacentHTML('afterend', '<div id="planeFoot"></div>'); planeRequest(); }
}
// passaggi bloccati: servono i risultati (needs) di passaggi quiz non ancora risolti correttamente
// (un termine con pick, le opzioni da spuntare, conta come risolto quando la risposta è giusta)
const stepSolved = k => (L.scene.steps[k].terms || []).every(tm => !tm || ((!tm.pick || tm.pick.done) && (!tm.quiz || (tm.qz && tm.qz.done && tm.qz.ok.every(Boolean)))));
const stepLocked = k => { const st = L.scene && L.scene.steps && L.scene.steps[k]; return !!(st && st.needs && st.needs.some(j => !stepSolved(j))); };
function refreshLocks() {   // restituisce i bottoni appena sbloccati
  const opened = [];
  $('sceneSteps').querySelectorAll('.chip').forEach(b => {
    const k = +b.dataset.k, st = L.scene.steps[k], lock = stepLocked(k), miss = lock ? st.needs.find(j => !stepSolved(j)) : -1;
    if (b.disabled && !lock) opened.push(b);
    b.disabled = lock; b.classList.toggle('locked', lock);
    b.title = lock ? lt('locked', miss - lessonSheet().from + 1) : '';
  });
  return opened;
}
// esercizio risolto: una nota allegra (arpeggio do-mi-sol-do, breve e a basso volume)
// il contesto audio si prepara al primo tasto/clic dell'utente: crearlo al momento della risposta giusta farebbe arrivare il suono in ritardo
let audioCtx = null;
function audioReady() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { audioCtx = null; }
  return audioCtx;
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, audioReady, { capture: true, passive: true }));
function playCheer() {
  try {
    if (!audioReady()) return;
    const t0 = audioCtx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = t0 + i * 0.075;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + (i === 3 ? 0.55 : 0.22));
      o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.6);
    });
  } catch (e) { /* audio non disponibile: si va avanti in silenzio */ }
}
function stopPlay() { if (L.play) { clearInterval(L.play); L.play = null; } }

// modalità di rotazione con cui parte la card: bloccata se il grafico mostra al massimo oggetti 2D
// (scalari, vettori, matrici: ruotarli non serve); altrimenti ancora agli assi. lock: true/false sulla scena la impone.
function sceneRotMode(sc) {
  if (sc.lock !== undefined) return sc.lock ? 'lock' : 'snap';
  const orders = sc.kind === 'eq' ? sc.steps.flatMap(st => (st.terms || []).filter(t => t && t.t === 'T').map(t => t.shape.length))
    : L.steps.map(x => x.shape.length);
  return Math.max(0, ...orders) <= 2 ? 'lock' : 'snap';
}
// quiz nelle equazioni: completate le caselle, si mostra nella card la soluzione indicata da reveal
document.addEventListener('eqquiz', e => {
  if (L.scene && L.scene.kind === 'eq') refreshLocks();   // i passaggi che servivano sono risolti: si sbloccano
  // un passaggio può avere più caselle (es. i coefficienti c₁, c₂ dentro l'equazione): conta il passaggio intero
  const k = L.scene && L.scene.steps ? L.scene.steps.findIndex(s => s.terms && s.terms.includes(e.detail.tm)) : -1, st0 = k >= 0 ? L.scene.steps[k] : null;
  if (e.detail.ok && st0 && stepSolved(k) && !st0.cheered) {   // passaggio risolto (la prima volta): suono, e si illumina il suo bottone
    st0.cheered = true; playCheer();
    const b = $('sceneSteps').querySelector(`.chip[data-k="${k}"]`);
    if (b) { b.classList.remove('solved'); void b.offsetWidth; b.classList.add('solved');
      b.addEventListener('animationend', () => b.classList.remove('solved'), { once: true }); }
  }
  if (!e.detail.done || !st0 || !st0.ex) return;
  // opzioni da spuntare: la soluzione di quella matrice si mostra dopo "verifica"
  if (e.detail.tm && e.detail.tm.pick) { if (e.detail.pick && e.detail.tm.reveal !== undefined) showSols(st0.ex, [e.detail.tm.reveal]); return; }
  if (!st0.terms.every(tm => !tm || !tm.quiz || (tm.qz && tm.qz.done))) return;   // soluzione: a caselle tutte piene
  const rs = st0.terms.filter(tm => tm && tm.quiz && tm.reveal !== undefined).map(tm => tm.reveal);   // reveal di tutte le caselle del passaggio
  if (rs.length) showSols(st0.ex, rs);
});
// mostra nella card le soluzioni indicate (indici tra quelle dell'esercizio n; true = tutte)
function showSols(n, rs) {
  const mine = exSols(n), sols = rs.includes(true) ? mine : [...new Set(rs.flat())].sort((a, b) => a - b).map(i => mine[i]).filter(Boolean);
  sols.forEach(x => x.classList.add('show'));
  if (sols.length) sols[sols.length - 1].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// soluzioni (.sol) dell'esercizio n della card: quelle che seguono il suo punto dell'elenco numerato, fino al punto successivo
function exSols(n) {
  const res = []; let cur = null;
  $('lessonCard').querySelectorAll('.cbody > ol > li, .cbody .sol').forEach(el => {
    if (el.matches('.sol')) { if (cur === n) res.push(el); return; }
    cur = (+el.parentElement.getAttribute('start') || 1) + [...el.parentElement.children].indexOf(el);
  });
  return res;
}
function loadScene(card) {
  stopPlay();
  const sc = SCENES[sceneIds.get(card.id)] || { kind: 'tensor', steps: [{ state: TT(A23) }] };
  if (sc.kind === 'eq') sc.steps.forEach(st => { st.cheered = false;
    (st.terms || []).forEach(tm => { if (tm && tm.quiz) tm.qz = null; if (tm && tm.pick) Object.assign(tm.pick, { sel: null, checked: false, done: false }); }); });   // quiz da rifare
  eqQuizClear();
  L.scene = sc;
  stage.classList.toggle('planeMode', sc.kind === 'plane');
  stage.classList.toggle('eqMode', sc.kind === 'eq');
  // noPad: pulsanti di rotazione nascosti in tutti i fogli; sempre nelle card di vettori e matrici
  stage.classList.toggle('noPad', !!sc.noPad || /^\d+-(vettori|matrici)\//.test(card.id));
  $('sceneCtl').innerHTML = '';
  S.cells = null; L.grp = null;
  setHover(null);
  if (sc.kind === 'plane') {
    S.eq = null; S.hl = null; S.axn = null;
    $('valView').hidden = true; renderViewBtn();
    planeShow(sc.plane, $('sceneCtl'));
    L.step = 0; renderSceneBar();
    return;
  }
  planeHide();
  S.padOff = !!sc.padOff; if (sc.padOff) sc.lock = true;   // pulsanti di rotazione disattivati: rotazione bloccata
  S.rot = sc.rot ? rotFromYawPitch(...sc.rot) : rotFromYawPitch(0, 0);
  S.zoom = sc.kind === 'tensor' ? 0.82 : 1;   // lo stage è più piccolo che nella modalità libera
  if (sc.kind === 'eq') {
    S.hl = null;
    $('valView').hidden = true; renderViewBtn();
    setRotMode(sceneRotMode(sc), false);
    S.eq = null; L.step = 0; showStep(0, true);
  } else {
    S.eq = null;
    L.steps = buildTensorSteps(sc);
    setRotMode(sceneRotMode(sc), false);
    L.step = 0; showStep(0);
  }
}

// ---------------------------------------------------------------- card
function renderCard() {
  const card = CARDS[L.cur];
  const el = $('lessonCard');
  // niente percorso (capitolo · sezione) in alto: solo il titolo della card, che resta fisso scorrendo (.ctitle)
  let h = `<div class="cbody ${card.kind}">${card.html}</div>`;
  for (const x of card.extras) h += `<aside class="cbox ${x.kind}"><div class="cbt">${lt(x.kind)}</div>${x.html}</aside>`;
  if (card.kind === 'exercise' && card.html.includes('class="sol"')) h = h.replace('<div class="cbody exercise">', `<div class="solbar"><button id="solAll">${lt('showSol')}</button><span class="hint">${lt('solHint')}</span></div><div class="cbody exercise">`);
  el.innerHTML = h;
  renderTexIn(el);
  // il primo titolo del testo esce dal corpo e diventa l'intestazione fissa della card
  const t0 = el.querySelector('.cbody > :first-child');
  if (t0 && /^H[1-6]$/.test(t0.tagName)) { const head = document.createElement('div'); head.className = 'ctitle'; head.appendChild(t0); el.prepend(head);
    // accanto al titolo, in grigio: la sottosezione, con lo stesso testo dell'indice (renderToc) ma senza numero; non negli esercizi, dove ripeterebbe il titolo
    if (card.section && card.section !== card.title && card.kind !== 'exercise') { const s = document.createElement('span'); s.className = 'csec'; s.textContent = ' - ' + card.section.replace(/^[\d.]+\s+/, ''); t0.appendChild(s); } }
  el.onscroll = () => { const hd = el.querySelector('.ctitle'); if (hd) hd.classList.toggle('stuck', el.scrollTop > 0); };
  const sols = [...el.querySelectorAll('.cbody .sol')];
  if (sols.length) {
    sols.forEach(m => m.addEventListener('click', () => m.classList.toggle('show')));
    const btn = $('solAll');
    btn.addEventListener('click', () => {
      const show = !sols.every(m => m.classList.contains('show'));
      sols.forEach(m => m.classList.toggle('show', show));
      btn.textContent = lt(show ? 'hideSol' : 'showSol');
    });
  }
  el.scrollTop = 0;
  // navigazione
  const inCourse = CARDS.filter(c => c.course === card.course), pos = inCourse.indexOf(card) + 1;   // posizione nel percorso corrente
  $('lessonPos').textContent = `${pos} / ${inCourse.length}`;
  $('lessonProgress').firstElementChild.style.width = (pos / inCourse.length * 100) + '%';
  const prev = nearCard(-1), next = nearCard(1);
  $('prevCard').disabled = !prev; $('nextCard').disabled = !next;
  $('prevCard').innerHTML = `<b>${lt('prev')}</b>${prev ? `<small>${prev.title}</small>` : ''}`;
  $('nextCard').innerHTML = `<b>${next ? lt('next') : lt('end', card.courseName)}</b>${next ? `<small>${next.title}</small>` : ''}`;
  $('lessonCrumb').textContent = '';
  renderChapTabs(); renderToc();
}
function renderChapTabs() {
  const box = $('chapTabs'); box.innerHTML = '';
  LESSON_CHAPTERS.forEach((ch, i) => {
    if (ch.course !== CARDS[L.cur].course) return;
    const b = document.createElement('button'); b.textContent = ch.title;
    b.classList.toggle('on', CARDS[L.cur].ch === i);
    b.addEventListener('click', () => goCard(CARDS.findIndex(c => c.ch === i)));
    box.appendChild(b);
  });
  $('tocBtn').textContent = '☰ ' + lt('toc');
}
function renderToc() {
  const box = $('toc'); box.innerHTML = '';
  LESSON_CHAPTERS.forEach((ch, ci) => {
    if (ch.course !== CARDS[L.cur].course) return;
    const h = document.createElement('div'); h.className = 'tch'; h.textContent = ch.title; box.appendChild(h);
    let sec = null;
    CARDS.forEach((c, i) => {
      if (c.ch !== ci) return;
      if (c.section && c.section !== sec && c.section !== c.title) { sec = c.section; const s = document.createElement('div'); s.className = 'tsec'; s.textContent = sec; box.appendChild(s); }
      else if (c.section === c.title) sec = c.section;
      const b = document.createElement('button'); b.className = 'tcard' + (i === L.cur ? ' on' : '') + (L.seen.has(c.id) ? ' seen' : '');
      if (c.section && c.section !== c.title) b.classList.add('sub');
      b.textContent = c.title;
      b.addEventListener('click', () => { tocOpen(false); goCard(i); });
      box.appendChild(b);
    });
  });
}
function tocOpen(open) {
  $('toc').hidden = !open; $('tocBtn').setAttribute('aria-expanded', String(open));
  if (open) { const on = $('toc').querySelector('.tcard.on'); if (on) on.scrollIntoView({ block: 'center' }); }
}
$('tocBtn').addEventListener('click', e => { e.stopPropagation(); tocOpen($('toc').hidden); });
document.addEventListener('click', e => { if (!$('toc').hidden && !$('toc').contains(e.target)) tocOpen(false); });

function goCard(i) {
  if (i < 0 || i >= CARDS.length) return;
  L.cur = i;
  const card = CARDS[i];
  L.seen.add(card.id); store.set(LS.seen, [...L.seen]); store.set(LS.card, card.id); cardOpened(card);
  renderCard();
  cancelSpins();
  loadScene(card);
}
// card precedente (-1) o successiva (1), solo dentro lo stesso percorso
const nearCard = d => { const c = CARDS[L.cur + d]; return c && c.course === CARDS[L.cur].course ? c : null; };
const stepCard = d => { if (nearCard(d)) goCard(L.cur + d); };
$('prevCard').addEventListener('click', () => stepCard(-1));
$('nextCard').addEventListener('click', () => stepCard(1));
// appunti: barra di divisione trascinabile (posizione in %, ricordata tra le sessioni)
(() => {
  const box = $('scratch'), bar = box.querySelector('.sbar');
  const setSplit = p => { box.style.setProperty('--split', p + '%'); return p; };
  let split = setSplit(store.get(LS.split, 50));
  bar.addEventListener('pointerdown', e => {
    e.preventDefault(); bar.setPointerCapture(e.pointerId); box.classList.add('drag');
    const move = ev => { const r = box.getBoundingClientRect(); split = setSplit(Math.min(90, Math.max(10, (ev.clientX - r.left) / r.width * 100))); };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
      box.classList.remove('drag'); store.set(LS.split, Math.round(split * 10) / 10); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  // Ctrl+A dopo un clic negli appunti seleziona solo gli appunti, mai la pagina: dentro una colonna ci pensa il browser;
  // altrove nel riquadro (la barra, il bordo) si seleziona la colonna più vicina al clic
  let hitX = null;
  document.addEventListener('pointerdown', e => { hitX = e.target.closest && e.target.closest('#scratch') ? e.clientX : null; }, true);
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'a' || hitX === null || box.hidden) return;
    if (box.contains(document.activeElement)) return;
    e.preventDefault();
    const ts = [...box.querySelectorAll('textarea')], mid = t => { const r = t.getBoundingClientRect(); return Math.abs(hitX - (r.left + r.width / 2)); };
    const t = ts.reduce((a, b) => mid(b) < mid(a) ? b : a);
    t.focus(); t.select();
  }, true);
})();
document.addEventListener('keydown', e => {
  if (L.mode !== 'learn' || document.body.classList.contains('home') || e.target.closest('input, textarea, select') || document.querySelector('.dlg:not([hidden])')) return;
  if (e.key === 'ArrowRight' && !e.shiftKey) { e.preventDefault(); stepCard(1); }
  else if (e.key === 'ArrowLeft' && !e.shiftKey) { e.preventDefault(); stepCard(-1); }
  // Maiusc + frecce: passaggi della scena
  else if (e.key === 'ArrowRight' && L.scene.steps && L.step < lessonSheet().to - 1) { stopPlay(); showStep(L.step + 1); }
  else if (e.key === 'ArrowLeft' && L.scene.steps && L.step > lessonSheet().from) { stopPlay(); showStep(L.step - 1); }
  else if (e.key === 'Escape') tocOpen(false);
});

// ---------------------------------------------------------------- cambio di modalità
function setMode(m) {
  if (m === L.mode) return;
  if (m === 'learn') {
    if (!CARDS.length) return;   // lezioni non ancora caricate
    if (L.mode === 'free' || L.mode === null) saveSheet();
    L.freeOpt = { ...S.opt }; L.freeRot = S.rotMode;
    $('graphHost').appendChild(stage);
    $('app').hidden = true; $('learn').hidden = false;
    stage.classList.add('lesson');
    L.mode = m;
    goCard(L.cur);
  } else {
    stopPlay(); planeHide();
    S.cells = null; cv.style.cursor = '';
    S.eq = null; S.hl = null; S.axn = null;
    if (L.freeOpt) S.opt = { ...L.freeOpt };
    S.padOff = false;
    const notes = $('scratch'); notes.hidden = true; notes.dataset.k = '';   // appunti solo negli esercizi
    notes.querySelectorAll('textarea').forEach(t => { t.value = ''; });
    if (L.freeRot) setRotMode(L.freeRot, false); else renderSnapBtn();
    $('optBase').value = String(S.opt.base);
    stage.classList.remove('lesson', 'planeMode', 'eqMode', 'noPad');
    stageHome.parent.insertBefore(stage, stageHome.next);
    $('learn').hidden = true; $('app').hidden = false;
    L.mode = m;
    spinQueue = spinQueue.then(() => loadSheet(curSheet));
  }
  document.body.classList.toggle('free', m === 'free');   // tensori o reti neurali: classe freeNet (network.js)
}

// ---------------------------------------------------------------- avvio
loadCourse().then(startPage).then(bootDone, err => {
  console.error(err);
  try { startPage(); } catch (e) { console.error(e); }   // in ogni caso la schermata di caricamento si chiude
  bootDone().then(() => alert(lt('loadErr')));
});
