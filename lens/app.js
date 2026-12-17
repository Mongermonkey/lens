'use strict';
/* LENS — visualizzazione 3D di tensori di ordine 0–5.
   Convenzione: asse 0 (x) orizzontale verso destra, asse 1 (y) verticale verso l'alto,
   asse 2 (z) in profondità, lontano dall'osservatore.
   Ordine 4–5: più tensori 3D affiancati; asse 3 (α) su una retta orizzontale,
   asse 4 (β) in verticale, così i blocchi formano un piano. */

const $ = id => document.getElementById(id);
const AX_COL = ['#dc2626', '#2563eb', '#e0a800', '#16a34a', '#9333ea'];   // x rosso, y blu, z giallo, α verde, β viola
// nomi e colori degli assi seguono la posizione nella scena, sempre la stessa:
// x = orizzontale (→), y = verticale (↓), z = profondità, α = blocchi 3D in orizzontale, β = blocchi 3D in verticale.
// Come si scrive una matrice sulla carta: l'ultimo asse del tensore è x (colonne), il penultimo y (righe), poi z, α, β.
const LET = ['x', 'y', 'z', 'α', 'β'];
const axL = (a, n = S.shape.length) => LET[n - 1 - a];       // nome dell'asse a di un tensore di ordine n
const axC = (a, n = S.shape.length) => AX_COL[n - 1 - a];    // colore dell'asse a di un tensore di ordine n
const MAXO = 5;          // ordine massimo
const MAXN = 1000;       // numero massimo di elementi (per la fluidità del disegno)
const OUT_GAP = 1.8;     // spazio tra i tensori 3D affiancati (ordine 4–5)
const G = 1.32;          // passo tra i centri dei cubi
const MAXD = 10;         // dimensione massima per asse

// ---------------------------------------------------------------- testi dell'interfaccia (italiano)
const TXT = {
    subtitle: 'Learn & Experiment with Neural Systems',
    order: 'Ordine',
    ord0: '0 · scalare', ord1: '1 · vettore', ord2: '2 · matrice', ord3: '3 · tensore', ord4: '4 · tensore', ord5: '5 · tensore',
    applyShape: 'Applica shape', fill: 'Riempi:', fillRand: 'casuali', fillZero: 'zeri', fillOne: 'uni',
    values: 'Valori', viewValues: 'Data', viewGraph: 'Grafico', listNotation: 'Notazione NumPy', loadTxt: 'Carica dal testo',
    ops: 'Operazioni', permAxes: 'Permuta assi', permPh: 'es. 2, 0, 1', permBtn: 'Permuta',
    reshNote: 'ordine degli elementi invariato', reshPh: 'es. 4, 6  (−1 = dedotto)',
    outerLabel: 'Prodotto esterno con un vettore v', outPh: 'v, es. 2, 3',
    sumLabel: 'Somma lungo un asse', sumBtn: 'Somma', undo: '↶ Annulla',
    opsUnary: 'Sul tensore corrente', opsBinary: 'Tra due tensori',
    opsBinaryHint: 'Il risultato si apre in un nuovo foglio.',
    opNames: { perm: 'Permuta assi', reshape: 'Reshape', expand: 'Aggiungi un asse di lunghezza 1', squeeze: 'Togli gli assi di lunghezza 1',
      bcast: 'Broadcasting a una shape', reduce: 'Riduzione lungo un asse', outerV: 'Prodotto esterno con un vettore',
      matmul: 'Prodotto matriciale', add: 'Somma', sub: 'Differenza', mul: 'Prodotto elemento per elemento',
      outer: 'Prodotto esterno', dot: 'Contrazione su un asse' },
    opDescs: {
      perm: 'Riordina gli assi: in posizione k si scrive quale vecchio asse diventa il nuovo asse k. I valori non cambiano, cambia solo come sono disposti.',
      reshape: 'Cambia la shape mantenendo l\'ordine degli elementi (come NumPy). Il prodotto delle dimensioni deve restare lo stesso; −1 = dimensione dedotta.',
      outerV: 'Moltiplica ogni elemento del tensore per ogni componente di v: si aggiunge un asse, all\'inizio (v ⊗ X) o alla fine (X ⊗ v).',
      expand: 'Inserisce un nuovo asse di lunghezza 1 nella posizione scelta. I valori restano gli stessi: serve per esempio a preparare il broadcasting.',
      squeeze: 'Elimina tutti gli assi di lunghezza 1. I valori restano gli stessi, l\'ordine diminuisce.',
      bcast: 'Replica il tensore fino alla shape indicata, con le regole di NumPy: gli assi si allineano a destra e ogni asse deve essere uguale alla nuova lunghezza oppure 1 (gli assi di lunghezza 1 vengono copiati). Si possono aggiungere assi all\'inizio.',
      reduce: 'Riduce ogni fibra lungo l\'asse scelto a un solo numero (somma, media, massimo, minimo o prodotto). L\'asse scompare, oppure resta con lunghezza 1 se si sceglie keepdims.',
      matmul: 'Come A @ B in NumPy: si somma sull\'ultimo asse di A e sul penultimo di B. I vettori fanno da riga o da colonna; per ordini maggiori gli assi iniziali fanno da "lotto".',
      add: 'Somma elemento per elemento. Le shape devono essere uguali o compatibili secondo il broadcasting di NumPy.',
      sub: 'Differenza elemento per elemento, con il broadcasting di NumPy.',
      mul: 'Prodotto elemento per elemento (di Hadamard), con il broadcasting di NumPy.',
      outer: 'Ogni elemento di A moltiplicato per ogni elemento di B: la shape del risultato è quella di A seguita da quella di B.',
      dot: 'Moltiplica e somma lungo un asse di A e un asse di B della stessa lunghezza; restano gli altri assi, prima quelli di A e poi quelli di B.' },
    fPerm: 'Nuovo ordine', fShape: 'Nuova shape', fV: 'Vettore v', fSide: 'Posizione di v', fAxis: 'Asse',
    fA: 'Tensore A', fB: 'Tensore B', fAxA: 'Asse di A', fAxB: 'Asse di B',
    fPos: 'Posizione del nuovo asse', fTarget: 'Shape di arrivo', fRed: 'Riduzione', fKeep: 'keepdims', no: 'no', yes: 'sì',
    bcastPh: 'es. 2, 3, 4',
    errBcastShort: (n, m) => `la shape di arrivo ha ${m} ${m === 1 ? 'asse' : 'assi'}, ma il tensore ne ha già ${n}`,
    errBcastAxis: (k, d, e) => `l'asse ${k} ha lunghezza ${d}: per il broadcasting a ${e} dovrebbe valere ${e} oppure 1`,
    errNoSqueeze: 'non ci sono assi di lunghezza 1 da togliere',
    expandMsg: a => `Stessi elementi nello stesso ordine; il nuovo asse ${a} ha un solo indice (0).`,
    squeezeMsg: 'Stessi elementi nello stesso ordine; gli assi con un solo indice sono stati tolti.',
    bcastMsg: 'Ogni elemento è stato copiato lungo gli assi che avevano lunghezza 1 (o che non esistevano): le copie hanno tutte lo stesso valore.',
    redMsg: (a, f, k) => `Ogni fibra lungo l'asse ${a} si riduce a un numero (${f})` + (k ? `: l'asse resta, con lunghezza 1.` : `: l'asse scompare.`),
    redNames: { sum: 'somma', mean: 'media', max: 'massimo', min: 'minimo', prod: 'prodotto' },
    opApply: 'Applica', opCompute: 'Calcola → nuovo foglio', opOn: (n, sh) => `Si applica al tensore corrente: ${n}, shape ${sh}.`,
    binAxOpt: (w, a, n) => `asse ${a} (${axL(a, n)}) di ${w}`,
    errBroadcast: (a, b) => `shape non compatibili: ${a} e ${b} (ogni asse deve essere uguale, oppure 1)`,
    errMatInner: (k1, k2) => `dimensioni interne diverse: ${k1} ≠ ${k2} (l'ultimo asse di A deve essere lungo quanto il penultimo di B)`,
    errMatScalar: 'il prodotto matriciale richiede tensori di ordine ≥ 1',
    errDotLen: (a, b) => `gli assi contratti hanno lunghezze diverse: ${a} ≠ ${b}`,
    errDotScalar: 'la contrazione richiede tensori di ordine ≥ 1',
    errResOrder: n => `il risultato avrebbe ordine ${n} (massimo 5)`,
    errResDim: m => `il risultato avrebbe un asse più lungo di ${m}`,
    errSheetsFull: m => `ci sono già ${m} fogli: eliminane uno per fare spazio al risultato`,
    binResult: (a, b, c) => `${c} = risultato di ${a} e ${b}`,
    binMsg: { add: 'Somma elemento per elemento (con broadcasting NumPy).',
      sub: 'Differenza elemento per elemento (con broadcasting NumPy).',
      mul: 'Prodotto elemento per elemento (Hadamard, con broadcasting NumPy).',
      matmul: 'Prodotto matriciale NumPy: si somma sull\'ultimo asse di A e sul penultimo di B; gli assi precedenti fanno da "lotto".',
      outer: 'Prodotto esterno: ogni elemento di A moltiplicato per ogni elemento di B; gli ordini si sommano.',
      dot: 'Contrazione: si moltiplicano gli elementi e si somma sull\'asse scelto di A e su quello di B.' },
    indices: 'indici', base0: 'da 0 (NumPy)', base1: 'da 1 (matematica)',
    rotPad: 'Ruota di 90°', rotUp: 'Ruota in su di 90°', rotLeft: 'Ruota a sinistra di 90°',
    rotRight: 'Ruota a destra di 90°', rotDown: 'Ruota in giù di 90°',
    rotCcw: 'Ruota in senso antiorario di 90°', rotCw: 'Ruota in senso orario di 90°',
    rotHome: 'Torna alla vista frontale',
    snap: 'Ancora agli assi (clic: rotazione bloccata)', rotFree: 'Rotazione libera (clic: ancora agli assi)', rotLock: 'Rotazione bloccata (clic: rotazione libera)', addTensor: 'Aggiungi tensore', delTensor: 'Elimina tensore',
    delTitle: n => `Eliminare il tensore ${n}?`,
    delBody: 'Il tensore verrà eliminato insieme ai suoi valori, alla selezione e alla cronologia delle modifiche.',
    delRenum: m => `I fogli successivi verranno rinumerati: ${m}.`,
    delWarn: "L'operazione non si può annullare.",
    delShape: 'forma', delScalar: 'scalare', delVals: n => n === 1 ? '1 valore' : `${n} valori`,
    cancel: 'Annulla', delOk: 'Elimina',
    selection: 'Selezione', modeNone: 'nessuna', modeElem: 'elemento', modeFiber: 'fibra', modeLayer: 'strato',
    axis: a => `asse ${a} (${axL(a)})`,
    axisRow: a => `${axL(a)} (asse ${a})`,
    scalarNoAxes: 'Uno scalare ha shape () e nessun asse.',
    newShape: sh => `Nuova shape ${sh}: i valori nelle posizioni comuni sono conservati, le nuove posizioni valgono 0.`,
    tblHints: ['Scalar: a single number, no indices.', 'Vector: a single index (x, left to right).',
      'Matrix, as written on paper: rows = axis 0 (y, top to bottom), columns = axis 1 (x, left to right).',
      'One matrix for each value of axis 0 (z, layer); in each matrix rows = y, columns = x.',
      'One group for each value of axis 0 (α); in each group one matrix for each value of z, rows = y, columns = x.',
      'One group for each pair of values of axes 0 (β) and 1 (α); in each group one matrix for each value of z, rows = y, columns = x.'],
    tblLayer: (i, lab) => `strato z = ${i}   →   ${lab}`,
    errNonNumeric: 'valori non numerici', errEmptyList: 'lista vuota', errMaxOrder: 'ordine massimo 5', errMaxElems: m => `al massimo ${m} elementi in tutto`,
    errMaxDim: m => `dimensione massima per asse: ${m}`,
    errNotRectNum: 'struttura non rettangolare o valori non numerici', errNotRect: 'struttura non rettangolare',
    loaded: sh => `Caricato tensore di shape ${sh}.`,
    error: 'Errore: ', errSyntax: 'sintassi non valida (usare [ , ] come in Python)',
    errNeed2: 'servono almeno 2 assi', errPerm: s => `indicare una permutazione di ${s}`,
    permMsg: 'Stessi elementi, assi in ordine diverso: il nuovo asse a è il vecchio asse perm[a].',
    errBadDims: 'dimensioni non valide', errNotDiv: (N, p) => `${N} non è divisibile per ${p}`,
    errProd: N => `il prodotto delle dimensioni deve essere ${N} (numero di elementi)`,
    reshMsg: 'Gli elementi, letti riga per riga (ultimo indice più veloce), restano nello stesso ordine; cambia solo come vengono raggruppati negli assi.',
    errNoV: 'inserire le componenti di v', errVMax: m => `v può avere al massimo ${m} componenti`,
    errOuterOrder: k => `il risultato avrebbe ordine ${k}: massimo visualizzabile 5`,
    outerL: 'Fissando il primo indice si ottengono le copie v[c]·X.',
    outerR: 'Ogni elemento di X genera, lungo il nuovo ultimo asse, il vettore X[…]·v.',
    errScalarNoAxes: 'uno scalare non ha assi',
    sumMsg: a => `Ogni fibra lungo l'asse ${a} si riduce alla somma dei suoi elementi: l'asse scompare.`,
    nothingUndo: 'Nessuna operazione da annullare.', undone: 'Operazione annullata.',
    selHintNone: 'Fibra: vettore che si estende lungo un asse (gli altri indici fissati). Strato: matrice che si estende lungo due assi (gli altri indici fissati). Un clic su un cubo seleziona l\'elemento.',
    selHintElem: 'Cliccare un cubo per selezionarlo (di nuovo per deselezionarlo).',
    extendsAlong: 'si estende lungo', pick1: 'scegli 1 asse', pick2: 'scegli 2 assi', allValues: ':  (tutti i valori)',
    fixedIdx: 'indici fissati', inBlock: 'posizione nel blocco 3D', whichBlock: 'quale blocco 3D',
    descElem: 'elemento: tutti gli indici fissati → scalare (ordine 0)',
    descFiber: (l, a, sh) => `fibra lungo ${l}: libero solo l'asse ${a}, gli altri fissati → vettore (ordine 1), shape ${sh}`,
    descLayer: (pair, fixed, k, sh) => `strato lungo ${pair}: ${k === 1 ? 'fissato solo l\'asse' : 'fissati gli assi'} ${fixed} → matrice (ordine 2), shape ${sh}`,
    roles: ['orizzontale, da sinistra a destra', 'verticale, dall\'alto in basso', 'profondità', 'blocchi 3D affiancati in orizzontale', 'blocchi 3D affiancati in verticale'],
    infoOrder: 'Ordine', infoElems: 'Elementi',
    infoAxis: (a, l, n) => `asse ${a} (${l}, ${n} valori)`,
    infoScalar: 'Scalare: nessun asse, un solo valore.',
    infoNoSel: b => `Indici ${b ? 'da 1' : 'da 0, come in NumPy/PyTorch'}. Nessuna selezione attiva.`,
};
// testo dell'interfaccia: le voci possono essere stringhe, liste o funzioni con parametri
function t(key, ...args) {
  const v = TXT[key];
  return typeof v === 'function' ? v(...args) : v;
}
// errori con chiave del testo: il messaggio si compone quando viene mostrato
class TrError extends Error { constructor(key, ...args) { super(key); this.key = key; this.args = args; } }
const fail = (key, ...args) => { throw new TrError(key, ...args); };
const errText = err => err instanceof TrError ? t(err.key, ...err.args) : t('errSyntax');

// ---------------------------------------------------------------- stato
const S = {
  shape: [], data: [], ids: [],
  rot: null, zoom: 1,          // rot: matrice di rotazione 3×3 (righe) mondo → camera
  // fiber: un solo asse libero (free); slice: matrice che si estende lungo i due assi di pair, gli altri fissati
  sel: { mode: 'none', elem: null, free: 0, pair: [0, 1], idx: [0, 0, 0, 0, 0] },
  hover: null,
  anim: null,
  hist: [],
  opt: { base: 0 },
  hl: null,        // evidenziazione libera: Set di indici piatti (usata dalle lezioni), ha la precedenza sulla selezione
  eq: null,        // "equazione": più tensori affiancati con operatori (usata dalle lezioni)
};
let nextId = 0;
const freshIds = n => Array.from({ length: n }, () => nextId++);

// ---------------------------------------------------------------- utilità
const size = sh => sh.reduce((a, b) => a * b, 1);
const range = n => Array.from({ length: n }, (_, i) => i);
function unravel(f, sh) {
  const idx = new Array(sh.length);
  for (let a = sh.length - 1; a >= 0; a--) { idx[a] = f % sh[a]; f = Math.floor(f / sh[a]); }
  return idx;
}
function ravel(idx, sh) { let f = 0; for (let a = 0; a < sh.length; a++) f = f * sh[a] + idx[a]; return f; }
function fmtNum(v) {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1000) / 1000);
}
// come frazione p/q (q fino a 999) se il numero è razionale; altrimenti come fmtNum (equazioni degli esercizi: mai decimali)
function fmtFrac(v) {
  if (Number.isInteger(v)) return String(v);
  for (let q = 2; q < 1000; q++) { const p = Math.round(v * q); if (Math.abs(v * q - p) < 1e-9) return p + '/' + q; }
  return fmtNum(v);
}
// numero scritto in una casella: intero, decimale (con . o ,) oppure frazione p/q
function parseAns(a) {
  const s = a.trim().replace(/−/g, '-').replace(',', '.');
  if (s === '') return NaN;
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
  return m ? (+m[2] ? +m[1] / +m[2] : NaN) : Number(s);
}
const shapeStr = sh => '(' + sh.join(', ') + (sh.length === 1 ? ',' : '') + ')';
function idxLabel(idx) {
  const b = S.opt.base;
  const parts = idx.map(v => v === ':' ? ':' : v + b);
  return b ? `x(${parts.join(', ')})` : `X[${parts.join(', ')}]`;
}
function parseNums(str) {
  const t = str.trim().replace(/[()\[\]]/g, ' ').split(/[\s,;]+/).filter(Boolean);
  const v = t.map(Number);
  if (v.some(x => !Number.isFinite(x))) fail('errNonNumeric');
  return v;
}

function formatArray(sh, d) {
  if (sh.length === 0) return fmtNum(d[0]);
  const strs = d.map(fmtNum);
  const w = Math.max(...strs.map(s => s.length));
  function rec(dim, off, indent) {
    const n = sh[dim], st = size(sh.slice(dim + 1));
    if (dim === sh.length - 1)
      return '[' + range(n).map(i => strs[off + i].padStart(w)).join(', ') + ']';
    const parts = range(n).map(i => rec(dim + 1, off + i * st, indent + 1));
    const sep = ',\n' + (dim === sh.length - 3 ? '\n' : '') + ' '.repeat(indent + 1);
    return '[' + parts.join(sep) + ']';
  }
  return rec(0, 0, 0);
}

// tensore iniziale (e shape dei nuovi fogli): 2×3×4 con valori 0…23
const START = { shape: [2, 3, 4], data: range(24) };

// ---------------------------------------------------------------- geometria
// asse a del tensore → asse a del mondo: x → destra, y → alto, z → profondità (−Z, verso l'interno dello schermo)
// ordine 4–5: il blocco 3D (assi x, y, z) viene ripetuto, affiancato lungo x per l'asse α e lungo y per l'asse β
// posto ("slot") di ciascun asse del tensore nella scena e verso degli indici crescenti:
// slot 0 = x (orizzontale, →), 1 = y (verticale, ↓), 2 = z (profondità), 3 = α (blocchi 3D in orizzontale),
// 4 = β (blocchi 3D in verticale, ↓). L'ultimo asse del tensore va nello slot 0, il penultimo nello slot 1, e così via.
const SLOTS = [{ s: 0, d: 1 }, { s: 1, d: -1 }, { s: 2, d: 1 }, { s: 3, d: 1 }, { s: 4, d: -1 }];
function slots(n) { return range(n).map(a => SLOTS[n - 1 - a]); }
function dimsN(sh) { const d = [1, 1, 1, 1, 1], sl = slots(sh.length); sh.forEach((v, a) => { d[sl[a].s] = v; }); return d; }
const blockSize = d => [0, 1, 2].map(a => (d[a] - 1) * G + 1);               // ingombro di un blocco 3D
const blockStep = d => { const b = blockSize(d); return [b[0] + OUT_GAP, b[1] + OUT_GAP]; };   // passo tra blocchi
// posizione negli slot (con il verso già applicato)
function slotIdx(idx, sh) {
  const c = [0, 0, 0, 0, 0], d = dimsN(sh), sl = slots(sh.length);
  idx.forEach((v, a) => { const { s, d: g } = sl[a]; c[s] = g > 0 ? v : d[s] - 1 - v; });
  return c;
}
function worldPos(idx, sh) {
  const d = dimsN(sh), st = blockStep(d), c = slotIdx(idx, sh);
  return [(c[0] - (d[0] - 1) / 2) * G + (c[3] - (d[3] - 1) / 2) * st[0],
          (c[1] - (d[1] - 1) / 2) * G + (c[4] - (d[4] - 1) / 2) * st[1],
          -(c[2] - (d[2] - 1) / 2) * G];
}
function extentR(sh) {
  const d = dimsN(sh), b = blockSize(d), st = blockStep(d);
  const h = [b[0] / 2 + (d[3] - 1) * st[0] / 2, b[1] / 2 + (d[4] - 1) * st[1] / 2, b[2] / 2];
  return Math.hypot(...h) + 1.6 + (sh.length > 3 ? 1.2 : 0);
}
// chiave del blocco 3D a cui appartiene un elemento (posizione negli slot dei blocchi)
const blockKey = (idx, sh) => { const c = slotIdx(idx, sh); return c[3] + ',' + c[4]; };
const V = { W: 0, H: 0, sc: 1, D: 10, cx: 0, cy: 0, drawn: [] };
function rotFromYawPitch(yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [[cy, 0, sy], [sp * sy, cp, -sp * cy], [-cp * sy, sp, cp * cy]];
}
const matMul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
// rotazione attorno a un asse dello schermo (0 = orizzontale, 1 = verticale, 2 = perpendicolare)
function screenRot(axis, a) {
  const c = Math.cos(a), s = Math.sin(a);
  if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
  if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}
// ruota liberamente (senza limiti) e ri-ortonormalizza per evitare deriva numerica
function rotate(axis, a) {
  const R = matMul(screenRot(axis, a), S.rot);
  const nrm = v => { const m = Math.hypot(...v); return v.map(x => x / m); };
  const r0 = nrm(R[0]), d = r0[0] * R[1][0] + r0[1] * R[1][1] + r0[2] * R[1][2];
  const r1 = nrm(R[1].map((x, i) => x - d * r0[i]));
  const r2 = [r0[1] * r1[2] - r0[2] * r1[1], r0[2] * r1[0] - r0[0] * r1[2], r0[0] * r1[1] - r0[1] * r1[0]];
  S.rot = [r0, r1, r2];
}
S.rot = rotFromYawPitch(0, 0);   // vista frontale predefinita
function cam(v) {
  const R = S.rot;
  return [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
          R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
          R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];
}
// grafico bloccato in una vista allineata agli assi: proiezione ortogonale, così ogni elemento è perfettamente
// parallelo allo schermo (la prospettiva mostrerebbe i fianchi dei cubi lontani dal centro)
const axisAligned = R => R.every(r => r.every(x => Math.abs(x) < 1e-6 || Math.abs(Math.abs(x) - 1) < 1e-6));
const ortho = () => S.rotMode === 'lock' && axisAligned(S.rot);
// faccia visibile: verso l'osservatore (in proiezione ortogonale, solo se rivolta verso lo schermo)
const faceSeen = (nC, fcen) => ortho() ? nC[2] > 1e-6 : nC[0] * -fcen[0] + nC[1] * -fcen[1] + nC[2] * (V.D - fcen[2]) > 0;
function proj(p) { const f = ortho() ? 1 : V.D / (V.D - p[2]); return [V.cx + p[0] * f * V.sc, V.cy - p[1] * f * V.sc, f]; }
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const CORNERS = range(8).map(k => [k & 1 ? 0.5 : -0.5, k & 2 ? 0.5 : -0.5, k & 4 ? 0.5 : -0.5]);
const FACES = [
  { n: [1, 0, 0], c: [1, 3, 7, 5] }, { n: [-1, 0, 0], c: [0, 4, 6, 2] },
  { n: [0, 1, 0], c: [2, 6, 7, 3] }, { n: [0, -1, 0], c: [0, 1, 5, 4] },
  { n: [0, 0, 1], c: [4, 5, 7, 6] }, { n: [0, 0, -1], c: [0, 2, 3, 1] },
];
const LIGHT = (() => { const l = [-0.35, 0.65, 0.7]; const m = Math.hypot(...l); return l.map(x => x / m); })();

const BLOCK_RGB = [150, 160, 240];   // azzurro/lilla (pervinca)
// colore dei numeri: un solo blu; le uniche sfumature sono quelle date dalla vicinanza (schiarimento verso il bianco)
const NUM_RGB = [35, 45, 150];

// ---------------------------------------------------------------- selezione
function selActive() {
  if (S.hl) return true;
  const m = S.sel.mode;
  return m === 'elem' ? !!S.sel.elem : m !== 'none';
}
function isHL(idx) {
  if (S.hl) return S.hl.has(ravel(idx, S.shape));
  const s = S.sel;
  if (s.mode === 'elem') return !!s.elem && idx.every((v, a) => v === s.elem[a]);
  if (s.mode === 'fiber') return idx.every((v, a) => a === s.free || v === s.idx[a]);
  if (s.mode === 'slice') return idx.every((v, a) => s.pair.includes(a) || v === s.idx[a]);
  return true;
}
// elemento cliccato: si colorano le file di blocchi che passano per esso (blocchi che differiscono in UNA
// sola coordinata). Matrice: la colonna (stessa x) nel colore di x, la riga (stessa y) nel colore di y.
// Ordine 1 e ≥ 3: ogni fila nel colore dell'asse lungo cui corre. null = nessun colore.
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function shareRGB(idx) {
  const e = S.sel.elem;
  if (S.hl || S.sel.mode !== 'elem' || !e) return null;
  const diff = idx.map((v, a) => v !== e[a] ? a : -1).filter(a => a >= 0);
  if (diff.length !== 1) return null;
  return hexRgb(axC(idx.length === 2 ? 1 - diff[0] : diff[0]));
}
const isSelElem = idx => !S.hl && S.sel.mode === 'elem' && !!S.sel.elem && idx.every((v, a) => v === S.sel.elem[a]);
function fixSel() {
  const n = S.shape.length, s = S.sel;
  s.idx = s.idx.map((v, a) => a < n ? Math.min(v, S.shape[a] - 1) : 0);
  s.elem = null;
  if (s.free >= n) s.free = Math.max(0, n - 1);
  if (s.mode === 'fiber' && n < 1) s.mode = 'none';
  if (s.mode === 'slice' && n < 3) s.mode = 'none';   // uno strato (2 assi liberi, 1 fissato) richiede ordine 3
  if (s.pair.some(a => a >= n)) s.pair = [0, 1];
}
// coppie di assi lungo cui può estendersi uno strato (gli altri assi restano fissati)
function layerPairs(n) { const r = []; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) r.push([a, b]); return r; }
const pairName = p => p.map(a => axL(a)).join('–');
function selSub() {
  const sh = S.shape, n = sh.length, s = S.sel;
  if (s.mode === 'elem' && s.elem) {
    return { label: idxLabel(s.elem), shape: [], data: [S.data[ravel(s.elem, sh)]],
      desc: t('descElem') };
  }
  if (s.mode === 'fiber' && n >= 1) {
    const a = s.free, d = [];
    for (let t = 0; t < sh[a]; t++) { const idx = s.idx.slice(0, n); idx[a] = t; d.push(S.data[ravel(idx, sh)]); }
    const lab = s.idx.slice(0, n).map((v, b) => b === a ? ':' : v);
    return { label: idxLabel(lab), shape: [sh[a]], data: d,
      desc: t('descFiber', axL(a), a, shapeStr([sh[a]])) };
  }
  if (s.mode === 'slice' && n >= 3) {
    const [a0, a1] = [...s.pair].sort((p, q) => p - q), rsh = [sh[a0], sh[a1]], d = [];
    for (let r = 0; r < rsh[0]; r++) for (let c = 0; c < rsh[1]; c++) {
      const idx = s.idx.slice(0, n); idx[a0] = r; idx[a1] = c;
      d.push(S.data[ravel(idx, sh)]);
    }
    const lab = range(n).map(b => s.pair.includes(b) ? ':' : s.idx[b]);
    const fixed = range(n).filter(b => !s.pair.includes(b));
    return { label: idxLabel(lab), shape: rsh, data: d,
      desc: t('descLayer', pairName([a0, a1]), fixed.map(b => `${b} (${axL(b)})`).join(', '), fixed.length, shapeStr(rsh)) };
  }
  return null;
}

// ---------------------------------------------------------------- disegno
const cv = $('cv'), ctx = cv.getContext('2d');
let rafPending = false;
function requestDraw() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(t => { rafPending = false; draw(t); });
}
function resize() {
  const r = $('stage').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  V.W = r.width; V.H = r.height;
  draw(performance.now());
}

function draw(now) {
  ctx.clearRect(0, 0, V.W, V.H);
  if (S.eq) { drawEq(now); return; }
  eqQuizClear();
  let t = 1;
  if (S.anim) t = Math.min(1, (now - S.anim.t0) / S.anim.dur);
  const e = ease(t);
  let R = extentR(S.shape);
  if (S.anim) R = R + (Math.max(R, S.anim.R0) - R) * (1 - e);
  V.sc = Math.min(V.W, V.H) * 0.68 / R * S.zoom;   // scala di base (zoom 1 = vista predefinita)
  V.D = R * 5; V.cx = V.W / 2; V.cy = V.H / 2;

  const N = size(S.shape);
  const items = [];
  for (let f = 0; f < N; f++) {
    const idx = unravel(f, S.shape);
    let p = worldPos(idx, S.shape), s = 1;
    if (S.anim && t < 1) {
      const fr = S.anim.from[f];
      if (fr) p = lerp(fr, p, e); else s = Math.max(0.02, e);
    }
    items.push({ f, idx, p, pc: cam(p), s, bk: blockKey(idx, S.shape) });
  }
  items.sort((a, b) => a.pc[2] - b.pc[2]);

  const camCorners = CORNERS.map(cam);
  const camNormals = FACES.map(fc => cam(fc.n));
  const active = selActive();
  V.drawn = [];

  for (const it of items) {
    const sc = shareRGB(it.idx), me = isSelElem(it.idx);
    const hl = !active || isHL(it.idx) || !!sc;
    const strong = active && hl;
    const hov = S.hover === it.f;
    // tinta azzurro/lilla uguale per tutti i blocchi (il valore è nel colore del numero);
    // i blocchi che condividono una coordinata con quello cliccato prendono il colore dell'asse
    const rgb = sc || BLOCK_RGB;
    // blocchi quasi invisibili: servono solo come traccia della struttura
    const alpha = me ? 0.32 : sc ? 0.26 : hl ? 0.1 : 0.035;
    const polys = [];
    FACES.forEach((fc, fi) => {
      const nC = camNormals[fi];
      if (!faceSeen(nC, add(it.pc, mul(nC, 0.5 * it.s)))) return;
      const pts = fc.c.map(ci => proj(add(it.pc, mul(camCorners[ci], it.s))));
      const lum = 0.62 + 0.38 * Math.max(0, nC[0] * LIGHT[0] + nC[1] * LIGHT[1] + nC[2] * LIGHT[2]);
      const col = rgb.map(x => Math.min(255, Math.round(x * lum)));
      ctx.beginPath();
      pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.closePath();
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
      ctx.fill();
      ctx.lineWidth = hov || me ? 1.6 : 1;
      ctx.strokeStyle = hov || me ? 'rgba(70,70,170,0.6)' : sc ? `rgba(${sc[0]},${sc[1]},${sc[2]},0.55)`
        : `rgba(100,105,200,${strong ? 0.3 : hl ? 0.18 : 0.07})`;
      ctx.stroke();
      polys.push(pts);
    });
    V.drawn.push({ f: it.f, polys });
  }

  // numeri sempre visibili, al centro del rispettivo blocco, sopra a tutti i blocchi
  {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const eye = mul(S.rot[2], V.D);   // posizione dell'osservatore nelle coordinate del mondo
    const lab = items.map(it => {
      const c = proj(it.pc), fs = Math.max(9, Math.min(24, 0.36 * V.sc * c[2] * it.s));
      return { c, fs, str: fmtNum(S.data[it.f]) };
    });
    const onShownFace = shownFaces(items, eye);
    // i numeri scelti (elemento cliccato o selezione) si disegnano per ultimi e restano pieni anche dietro ad altri blocchi
    const chosen = it => active && isHL(it.idx);
    const order = items.map((_, i) => i).sort((a, b) => chosen(items[a]) - chosen(items[b]) || a - b);
    order.forEach(i => {
      const it = items[i];
      // se una faccia esterna è visualizzata, TUTTI i suoi numeri sono pieni (salvo altri blocchi 3D davanti);
      // gli altri numeri: quanti blocchi stanno tra l'osservatore e il numero (al centro del blocco)
      const k = chosen(it) ? 0 : onShownFace(it) ? layersInFront(it, items, eye, true) : layersInFront(it, items, eye);
      const near = Math.pow(0.5, k);                              // 1 = nessun blocco davanti
      const fade = 0.12 + 0.88 * Math.pow(near, 1.4);             // curva più ripida: i lontani calano in fretta
      const hl = !active || isHL(it.idx) || !!shareRGB(it.idx);
      const rgb = NUM_RGB;
      const { c, fs } = lab[i];
      // colore del valore: scuro e saturo da vicino, schiarito verso il bianco da lontano
      const txt = rgb.map(x => Math.round(x + (255 - x) * 0.7 * (1 - near)));
      ctx.globalAlpha = (hl ? 1 : 0.35) * fade;
      ctx.font = `${active && hl ? 700 : 600} ${fs.toFixed(1)}px Consolas, monospace`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeText(lab[i].str, c[0], c[1]);
      ctx.fillStyle = `rgb(${txt[0]},${txt[1]},${txt[2]})`;
      ctx.fillText(lab[i].str, c[0], c[1]);
    });
    ctx.globalAlpha = 1;
  }
  if (S.anim && t >= 1) S.anim = null;
  drawAxes();
  if (S.anim) requestDraw();
}

// ---------------------------------------------------------------- equazioni (lezioni)
// S.eq = { terms, t0, prev }: termini affiancati da sinistra a destra. Ogni termine è
//   { t: 'T', shape, data, label, hl: Set|null, dim: Set|null, col: [r,g,b] }   un tensore (data può contenere null = "?")
//   quiz: true (sul termine)  → i numeri non si vedono: l'utente li scrive in caselle sopra le celle;
//          completate tutte, ogni cella diventa verde (giusta) o rossa (sbagliata); a ogni modifica parte l'evento 'eqquiz'
//          (detail: { tm, done, ok }); reveal: indice (o lista di indici) delle soluzioni della card da mostrare (lessons.js)
//   { t: 'op', s: '+' }                                                       un operatore
//   { t: 'txt', s: 'non definito', col: '#…' }                                un testo (snug: true → attaccato al termine che segue, es. '√' prima di una casella)
//   { t: 'br' }                                                               a capo: i termini seguenti vanno nella riga sotto
// hl: elementi evidenziati (nel termine, gli elementi non evidenziati si attenuano);
// dim: elementi attenuati (es. le copie virtuali del broadcasting).
const HL_RGB = [255, 214, 90];
const eqSig = tm => tm.t === 'T' ? tm.shape.join('x') + (tm.vert ? 'v' : '') + ':' + tm.data.join(',') + ':' + (tm.label || '') : tm.t + ':' + tm.s;
const EQ_TXT = 0.3;   // dimensione del testo nelle equazioni, in unità del grafico
const eqMeasure = document.createElement('canvas').getContext('2d');
function eqTextW(str) { eqMeasure.font = '700 100px "Segoe UI", sans-serif'; return eqMeasure.measureText(str).width / 100 * EQ_TXT; }
function eqLayout(eq) {
  if (eq._lay) return eq._lay;
  const GAP = eq.gap ?? 0.45, parts = [], rows = [{ parts: [], x: 0, hy: 0.5 }];
  let hz = 0.5;
  for (const tm of eq.terms) {
    const row = rows[rows.length - 1];
    if (tm.t === 'br') { parts.push({ tm, br: true }); rows.push({ parts: [], x: 0, hy: 0.5 }); continue; }
    let x = row.x;
    if (tm.t === 'T') {
      // vert: un vettore (ordine 1) disegnato in colonna, come quando nel testo è scritto in verticale
      const gsh = tm.vert && tm.shape.length === 1 ? [tm.shape[0], 1] : tm.shape;
      const N = size(tm.shape), pos = range(N).map(f => worldPos(unravel(f, gsh), gsh));
      const lo = [0, 1, 2].map(a => Math.min(...pos.map(p => p[a])) - 0.5);
      const hi = [0, 1, 2].map(a => Math.max(...pos.map(p => p[a])) + 0.5);
      const w = hi[0] - lo[0], c = [0, 1, 2].map(a => (lo[a] + hi[a]) / 2);
      const pt = { tm, x0: x, w, pos: pos.map(p => [p[0] - c[0], p[1] - c[1], p[2] - c[2]]), h: hi[1] - lo[1] };
      parts.push(pt); row.parts.push(pt);
      row.hy = Math.max(row.hy, (hi[1] - lo[1]) / 2); hz = Math.max(hz, (hi[2] - lo[2]) / 2);
      x += w + GAP;
      if (tm.pick) x += tm.pick.wc || 4;   // opzioni da spuntare a destra della matrice: larghezza misurata da eqPickPlace, in celle
    } else {
      // testo: larghezza misurata davvero (alla dimensione con cui si disegna, 0.34 unità per px di font);
      // la punteggiatura (',') si attacca al termine prima
      const punct = tm.t === 'txt' && /^[,;.]$/.test(tm.s);
      if (punct && row.parts.length) x -= GAP - 0.12;
      const w = tm.t === 'op' ? 0.3 + 0.25 * tm.s.length : punct ? 0.25 : eqTextW(tm.s) + 0.2;
      const pt = { tm, x0: x, w }; parts.push(pt); row.parts.push(pt); x += w + (tm.snug ? 0.05 : GAP);
    }
    row.x = x;
  }
  // ogni riga è centrata; se ogni riga ha un solo '=', le righe si allineano sul primo '=' (come le equazioni in colonna).
  // Le righe si impilano dall'alto, con lo spazio per le etichette sotto ciascuna
  const labels = eq.terms.some(tm => tm.label), ROWGAP = labels ? 2 : 0.9;
  // riga titolo (solo testo con head: true): il nome dell'operazione sotto, bassa e attaccata alla riga che segue
  rows.forEach(r => { r.head = r.parts.length > 0 && r.parts.every(p => p.tm.head); if (r.head) r.hy = 0.3; });
  // lo spazio per le etichette serve solo sotto le righe che ne hanno
  const gapAfter = r => r.head ? 0.3 : r.parts.some(p => p.tm.label) ? ROWGAP : 0.9;
  const T = rows.reduce((a, r) => a + 2 * r.hy, 0) + rows.slice(0, -1).reduce((a, r) => a + gapAfter(r), 0);
  // un solo '=' per riga (un '=' con free: true, come un secondo uguale nella stessa riga, non conta)
  rows.forEach(r => { r.W = Math.max(0, r.x - GAP); const e = r.parts.filter(p => p.tm.t === 'op' && p.tm.s === '=' && !p.tm.free); r.eq = e.length === 1 ? e[0].x0 + e[0].w / 2 : null; });
  // le righe titolo non contano per l'allineamento: restano centrate
  const eqRows = rows.filter(r => !r.head);
  const align = eqRows.length > 1 && eqRows.every(r => r.eq !== null);
  const A = align ? Math.max(...eqRows.map(r => r.eq)) : 0, B = align ? Math.max(...eqRows.map(r => r.W - r.eq)) : 0;
  let y = T / 2, hw = align ? (A + B) / 2 : 0;
  rows.forEach(r => {
    if (!align || r.head) hw = Math.max(hw, r.W / 2);
    const off = align && !r.head ? A - (A + B) / 2 - r.eq : -r.W / 2;   // x della riga: '=' nella colonna comune, oppure riga centrata
    const cy = y - r.hy; y -= 2 * r.hy + gapAfter(r);
    r.parts.forEach(p => { p.cx = p.x0 + p.w / 2 + off; p.cy = cy; p.rhy = r.hy; });
  });
  eq._lay = { parts, hw, hy: T / 2, hz, rows: rows.length };
  return eq._lay;
}
function drawEq(now) {
  const eq = S.eq, lay = eqLayout(eq);
  const hasLabels = eq.terms.some(tm => tm.label);
  // scala: tutta l'equazione (più le etichette sotto) deve stare nello stage
  // (le formule degli esercizi, scritte in alto sul grafico, tolgono spazio: l'equazione sta sotto di esse)
  // (anche gli appunti in basso tolgono spazio: l'equazione sta sopra di essi)
  const fx = document.getElementById('sheetFormulas'), fxOn = fx && !fx.hidden && fx.offsetParent, top = fxOn ? fx.offsetHeight + 24 : 0;
  const nt = document.getElementById('scratch'), bot = nt && !nt.hidden && nt.offsetParent ? nt.offsetHeight + 24 : 0, H = V.H - top - bot;
  // con le opzioni da spuntare il disegno usa tutto lo spazio: le matrici restano grandi come in un foglio con una sola matrice
  const picks = eq.terms.some(tm => tm.pick);
  V.sc = (picks ? Math.min(V.W * 0.99 / (2 * lay.hw + 0.1), H / (2 * lay.hy + 2.1), 56)
    : Math.min(V.W * 0.92 / (2 * lay.hw + 1.2), H * (lay.rows > 1 ? 0.92 : 0.8) / (2 * lay.hy + (hasLabels ? (lay.rows > 1 ? 2.2 : 2.6) : 1.2)), 56)) * S.zoom;   // 56: anche le equazioni piccole restano a misura
  // (più righe, una sotto l'altra: si usa più altezza, altrimenti le matrici vengono troppo piccole)
  // in verticale: il disegno parte dall'alto (con un margine di una cella), non centrato con spazio vuoto sopra
  V.D = Math.max(lay.hw, lay.hy, 3) * 5; V.cx = V.W / 2;
  // (con i tensori 3D, inclinati, la profondità sporge verso l'alto: si aggiunge al margine)
  V.cy = Math.min(top + H / 2 - (hasLabels ? 0.5 * V.sc : 0), top + (lay.hy + 1 + Math.max(0, lay.hz - 0.5)) * V.sc);
  // center: il disegno (blocchi ed etichette, come appaiono sullo schermo) sta al centro dello stage, anche inclinato
  if (eq.center) {
    const xs = [], ys = [];
    lay.parts.forEach(p => {
      if (p.br) return;
      if (p.tm.t !== 'T') { for (const s of [-0.5, 0.5]) { const q = proj(cam([p.cx + s * p.w, p.cy, 0])); xs.push(q[0]); ys.push(q[1]); } return; }
      p.pos.forEach(w => CORNERS.forEach(k => { const q = proj(cam([w[0] + p.cx + k[0], w[1] + p.cy + k[1], w[2] + k[2]])); xs.push(q[0]); ys.push(q[1]); }));
      if (p.tm.label) ys.push(proj(cam([p.cx, p.cy - p.rhy - 0.75, 0]))[1] + 8);
    });
    V.cx += V.W / 2 - (Math.min(...xs) + Math.max(...xs)) / 2;
    V.cy += top + H / 2 - (Math.min(...ys) + Math.max(...ys)) / 2;
  }
  V.drawn = [];
  const fadeT = eq.t0 ? Math.min(1, (now - eq.t0) / 380) : 1, fe = ease(fadeT);
  const camCorners = CORNERS.map(cam), camNormals = FACES.map(fc => cam(fc.n));
  const eye = mul(S.rot[2], V.D);
  const items = [];
  lay.parts.forEach((p, ti) => {
    const tm = p.tm;
    const same = eq.prev && eq.prev.terms[ti] && eqSig(eq.prev.terms[ti]) === eqSig(tm);
    p.alpha = same ? 1 : fe;
    if (tm.t !== 'T') return;
    tm.data.forEach((v, f) => {
      const w = [p.pos[f][0] + p.cx, p.pos[f][1] + p.cy, p.pos[f][2]];
      const hl = tm.hl && !eq.clear ? tm.hl.has(f) : true;   // un termine senza evidenziazione resta pieno; con clear anche i numeri non evidenziati (quelli dietro sfumano comunque)
      const qc = quizCell(tm, f), qz = qc && tm.qz && tm.qz.done && !tm.qz.nd ? (tm.qz.ok[f] ? 'ok' : 'bad') : null;   // con "non definito" spuntato si colora solo la spunta
      items.push({ quiz: qc, qz, f, ti, p: w, pc: cam(w), s: 1, v, hl, strong: !!(tm.hl && tm.hl.has(f)), dim: !!(tm.dim && tm.dim.has(f)),
        bk: String(ti), col: tm.col || NUM_RGB, alpha: p.alpha, frac: !!tm.frac });
    });
  });
  items.sort((a, b) => a.pc[2] - b.pc[2]);
  let minY = Infinity;   // bordo superiore del disegno
  V.eqHit = S.cells ? items.map(it => ({ ti: it.ti, f: it.f, c: proj(it.pc), polys: [] })) : [];   // celle cliccabili
  for (const [n, it] of items.entries()) {
    const alpha = (it.qz ? 0.38 : it.strong ? 0.42 : it.hl ? 0.1 : 0.035) * (it.dim ? 0.5 : 1) * it.alpha;
    const rgb = it.qz === 'ok' ? QUIZ_OK : it.qz === 'bad' ? QUIZ_BAD : it.strong ? HL_RGB : BLOCK_RGB;
    FACES.forEach((fc, fi) => {
      const nC = camNormals[fi];
      if (!faceSeen(nC, add(it.pc, mul(nC, 0.5)))) return;
      const pts = fc.c.map(ci => proj(add(it.pc, camCorners[ci])));
      pts.forEach(q => { if (q[1] < minY) minY = q[1]; });
      if (S.cells) V.eqHit[n].polys.push(pts);
      const lum = 0.62 + 0.38 * Math.max(0, nC[0] * LIGHT[0] + nC[1] * LIGHT[1] + nC[2] * LIGHT[2]);
      const col = rgb.map(x => Math.min(255, Math.round(x * lum)));
      ctx.beginPath();
      pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
      ctx.closePath();
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`; ctx.fill();
      ctx.lineWidth = it.strong ? 1.4 : 1;
      ctx.strokeStyle = it.strong ? `rgba(200,150,0,${0.8 * it.alpha})` : `rgba(100,105,200,${(it.hl ? 0.2 : 0.07) * it.alpha * (it.dim ? 0.5 : 1)})`;
      ctx.stroke();
    });
  }
  // formule degli esercizi: centrate (come blocco) nello spazio tra il bordo superiore e il disegno
  if (fxOn) { const y = Math.max(4, Math.round(((Number.isFinite(minY) ? minY : top) - fx.offsetHeight) / 2)); if (Math.abs((parseFloat(fx.style.top) || 0) - y) > 1) fx.style.top = y + 'px'; }
  // numeri
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const byTerm = new Map();
  items.forEach(it => { if (!byTerm.has(it.ti)) byTerm.set(it.ti, []); byTerm.get(it.ti).push(it); });
  const shown = new Map([...byTerm].map(([ti, its]) => [ti, shownFaces(its, eye)]));
  const quizCells = [];
  items.forEach(it => {
    if (it.quiz) { const c = proj(it.pc); quizCells.push({ it, c, px: V.sc * c[2] }); return; }   // al posto del numero, una casella
    const its = byTerm.get(it.ti);
    const k = shown.get(it.ti)(it) ? 0 : layersInFront(it, its, eye), low = eq.clear ? 0.4 : 0.12;   // clear: i numeri dietro sono più chiari, ma sempre leggibili
    const near = Math.pow(0.5, k), fade = low + (1 - low) * Math.pow(near, 1.4);
    const c = proj(it.pc), fs = Math.max(9, Math.min(24, 0.36 * V.sc * c[2]));
    const unknown = it.v === null || it.v === undefined;
    const str = unknown ? '?' : (it.frac ? fmtFrac : fmtNum)(it.v);
    const rgb = unknown ? [150, 155, 170] : it.col;
    const txt = rgb.map(x => Math.round(x + (255 - x) * (eq.clear ? 0.35 : 0.7) * (1 - near)));
    ctx.globalAlpha = (it.hl ? 1 : 0.3) * (it.dim ? 0.45 : 1) * fade * it.alpha;
    ctx.font = `${it.strong ? 700 : 600} ${fs.toFixed(1)}px Consolas, monospace`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeText(str, c[0], c[1]);
    ctx.fillStyle = `rgb(${txt[0]},${txt[1]},${txt[2]})`;
    ctx.fillText(str, c[0], c[1]);
  });
  // frecce tra celle dello stesso termine (arrows: [[da, a, colore], ...], indici piatti): mostrano quali elementi si combinano.
  // Partono e arrivano a bordo numero, per non coprirlo
  lay.parts.forEach(p => {
    const tm = p.tm;
    if (tm.t !== 'T' || !tm.arrows) return;
    ctx.globalAlpha = p.alpha; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    tm.arrows.forEach(([i, j, col]) => {
      const a = proj(cam([p.pos[i][0] + p.cx, p.pos[i][1] + p.cy, p.pos[i][2]])), b = proj(cam([p.pos[j][0] + p.cx, p.pos[j][1] + p.cy, p.pos[j][2]]));
      let vx = b[0] - a[0], vy = b[1] - a[1]; const m = Math.hypot(vx, vy) || 1; vx /= m; vy /= m;
      const s0 = 0.3 * V.sc * a[2], s1 = 0.3 * V.sc * b[2];
      const p0 = [a[0] + vx * s0, a[1] + vy * s0], p1 = [b[0] - vx * s1, b[1] - vy * s1];
      const L = Math.min(10, 0.19 * V.sc), Wd = 0.6 * L;   // punta proporzionata alle celle
      ctx.lineWidth = Math.min(2.5, Math.max(1.5, 0.045 * V.sc));
      ctx.strokeStyle = col; ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0] - vx * 0.6 * L, p1[1] - vy * 0.6 * L); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1[0] + vx * 0.3 * L, p1[1] + vy * 0.3 * L);
      ctx.lineTo(p1[0] - vx * L - vy * Wd, p1[1] - vy * L + vx * Wd);
      ctx.lineTo(p1[0] - vx * L + vy * Wd, p1[1] - vy * L - vx * Wd);
      ctx.closePath(); ctx.fill();
    });
  });
  ctx.lineCap = 'butt';
  // operatori, testi ed etichette
  lay.parts.forEach(p => {
    if (p.br) return;
    ctx.globalAlpha = p.alpha;
    const tm = p.tm, c = proj(cam([p.cx, p.cy, 0]));
    if (tm.t === 'op') label(tm.s, c, '#1f2933', Math.max(16, Math.min(30, 0.55 * V.sc)) * (tm.s === '·' ? 1.7 : 1), true);
    else if (tm.t === 'txt') {
      const fs = Math.max(11, Math.min(22, EQ_TXT * V.sc));   // come in eqLayout (la larghezza del testo è calcolata lì)
      if (tm.snug) {   // allineato a destra, contro il termine che segue
        const r = proj(cam([p.cx + p.w / 2, p.cy, 0]));
        ctx.font = `700 ${fs}px "Segoe UI", sans-serif`;
        label(tm.s, [r[0] - ctx.measureText(tm.s).width / 2, r[1]], tm.col || '#1f2933', fs, true);
      } else label(tm.s, c, tm.col || '#1f2933', fs, true);
    }
    if (tm.t === 'T' && tm.label) {
      const lp = proj(cam([p.cx, p.cy - p.rhy - 0.75, 0]));
      label(tm.label, lp, '#1f2933', Math.max(11, Math.min(16, 0.3 * V.sc)), true);
    }
  });
  ctx.globalAlpha = 1;
  eqPickPlace(lay);
  eqQuizPlace(lay, quizCells);
  if (fadeT < 1) requestDraw();
}
// ---- caselle dei termini quiz (sopra il canvas, nello stage)
const QUIZ_OK = [34, 170, 90], QUIZ_BAD = [225, 60, 60];
let eqQuizSeq = 0;
function eqQuizBox() {
  let b = document.getElementById('eqQuiz');
  if (!b) { b = document.createElement('div'); b.id = 'eqQuiz'; cv.parentElement.appendChild(b); }
  return b;
}
function eqQuizClear() { const b = document.getElementById('eqQuiz'); if (b && b.firstChild) b.innerHTML = '';
  const pb = document.getElementById('eqPicks'); if (pb && pb.firstChild) pb.innerHTML = ''; }
// ---- opzioni da spuntare (pick: { items, ok }) a destra di una matrice: tutte le proprietà vere (o "nessuna"), poi "verifica".
// La prima opzione parte dal bordo superiore della riga, "verifica" sta all'altezza delle etichette; matrice bassa → due colonne.
// Risposta giusta: evento 'eqquiz' (come le caselle), così il passaggio conta come risolto (lessons.js)
function eqPickBuild(tm) {
  const p = tm.pick, box = document.createElement('div'); box.className = 'eqPick'; box.dataset.k = tm.qid;
  p.sel = p.sel || new Set();
  const NONE = -1, idx = [...p.items.keys(), NONE], right = p.ok.length ? p.ok : [NONE];
  const opts = idx.map(i => {
    const lab = document.createElement('label'); lab.className = 'popt';
    const cb = document.createElement('input'); cb.type = 'checkbox';
    lab.append(cb, document.createTextNode(i === NONE ? 'nessuna' : p.items[i]));
    cb.addEventListener('change', () => {
      if (p.done) return;
      if (!cb.checked) p.sel.delete(i);
      else { if (i === NONE) p.sel.clear(); else p.sel.delete(NONE); p.sel.add(i); }   // "nessuna" esclude le altre
      p.checked = false; paint();
    });
    box.appendChild(lab); return { lab, cb };
  });
  const foot = document.createElement('div'); foot.className = 'pfoot';
  const go = document.createElement('button'); go.className = 'pgo'; go.textContent = 'verifica';
  const msg = document.createElement('span'); msg.className = 'pmsg';
  go.addEventListener('click', () => {
    if (p.done || !p.sel.size) return;
    p.checked = true; paint();
    document.dispatchEvent(new CustomEvent('eqquiz', { detail: { tm, pick: true, done: true, ok: !!p.done } }));   // data una risposta: si mostra la soluzione
  });
  foot.append(go, msg); box.appendChild(foot);
  function paint() {
    const sel = p.sel, wrong = [...sel].filter(i => !right.includes(i)), miss = right.filter(i => !sel.has(i));
    if (p.checked && !wrong.length && !miss.length) p.done = true;
    opts.forEach(({ lab, cb }, j) => { const i = idx[j];
      cb.checked = sel.has(i);
      lab.classList.toggle('ok', (p.checked || p.done) && sel.has(i) && right.includes(i));
      lab.classList.toggle('ko', p.checked && !p.done && sel.has(i) && !right.includes(i));
      cb.tabIndex = p.done ? -1 : 0; });
    box.classList.toggle('done', !!p.done);   // risolto: le spunte restano verdi ma non si cambiano più
    go.disabled = !!p.done;
    msg.className = 'pmsg' + (p.done ? ' ok' : p.checked ? ' ko' : '');
    msg.textContent = p.done ? 'giusto!' : !p.checked ? '' : wrong.length ? 'sbagliate' : 'incompleta';   // brevi: stanno nello spazio riservato
  }
  paint();
  return box;
}
const PICK_GAP = 28, PICK_MSG = 76;   // px: dalla matrice alle opzioni; spazio per il messaggio a destra di "verifica"
function eqPickPlace(lay) {
  let cont = document.getElementById('eqPicks');
  if (!cont) { cont = document.createElement('div'); cont.id = 'eqPicks'; cv.parentElement.appendChild(cont); }
  const keep = new Set();
  let relayout = false;
  lay.parts.forEach(p => {
    const tm = p.tm;
    if (tm.t !== 'T' || !tm.pick) return;
    if (!tm.qid) tm.qid = ++eqQuizSeq;
    keep.add(String(tm.qid));
    let box = cont.querySelector(`.eqPick[data-k="${tm.qid}"]`);
    if (!box) { box = eqPickBuild(tm); cont.appendChild(box); }
    // la prima opzione parte dal bordo superiore della riga (la matrice più alta), "verifica" sta all'altezza delle etichette;
    // riga bassa (solo matrici di una riga) → due colonne
    const tp = proj(cam([p.cx + p.w / 2, p.cy + p.rhy, 0])), lb = proj(cam([p.cx, p.cy - p.rhy - (tm.label ? 0.75 : 0), 0]));
    const ft = box.querySelector('.pfoot'), fh = ft ? ft.offsetHeight : 0, h = Math.round(lb[1] + fh / 2 - tp[1]);
    const two = p.rhy < 1; if (box.classList.contains('two') !== two) box.classList.toggle('two', two);
    const x = Math.round(tp[0] + PICK_GAP), y = Math.round(tp[1]);
    if (box.style.left !== x + 'px') box.style.left = x + 'px';
    if (box.style.top !== y + 'px') box.style.top = y + 'px';
    if (box.style.height !== h + 'px') box.style.height = h + 'px';
    box.style.opacity = p.alpha;
    // spazio riservato nella riga: larghezza vera delle opzioni, messaggio compreso (in celle, misurate a schermo);
    // se cambia, si rifà l'impaginazione
    const ppc = proj(cam([p.cx + 0.5, p.cy, 0]))[0] - proj(cam([p.cx - 0.5, p.cy, 0]))[0];
    const wpx = Math.max(box.offsetWidth, (ft ? ft.offsetWidth : 0) + PICK_MSG);
    const wc = (PICK_GAP + wpx + 14) / ppc - 0.45;
    if (Math.abs(wc - (tm.pick.wc || 0)) > 0.2) { tm.pick.wc = wc; relayout = true; }
  });
  cont.querySelectorAll('.eqPick').forEach(b => { if (!keep.has(b.dataset.k)) b.remove(); });
  if (relayout) { S.eq._lay = null; requestDraw(); }
}
// quiz: true → tutte le celle del termine sono caselle; lista di indici → solo quelle celle (le altre mostrano il numero)
const quizCell = (tm, f) => Array.isArray(tm.quiz) ? tm.quiz.includes(f) : !!tm.quiz;
function eqQuizCheck(tm) {
  const q = tm.qz, vals = q.ans.map((a, f) => quizCell(tm, f) ? parseAns(a) : tm.data[f]);   // celle non quiz: già giuste
  if (q.nd) { q.done = true; q.ok = tm.data.map(() => !!tm.undef); }   // spuntato "non definito": giusto solo se lo è davvero
  else {
    q.done = vals.every(v => Number.isFinite(v));
    // valore esatto (anche scritto come frazione, es. 3/13); un decimale arrotondato a due cifre è comunque accettato
    q.ok = vals.map((v, f) => { const x = tm.data[f]; return !tm.undef && Math.abs(v - x) < (Number.isInteger(x) ? 1e-9 : 0.0051); });
  }
  document.dispatchEvent(new CustomEvent('eqquiz', { detail: { tm, done: q.done, ok: q.done && q.ok.every(Boolean) } }));   // a ogni modifica (i blocchi dei passaggi si aggiornano)
  requestDraw();
}
// dimensione del testo: come i numeri del grafico, ma più piccola se il numero scritto è lungo (es. 2.449)
const eqQuizFont = (v, sz, px) => Math.max(9, Math.min(24, 0.36 * px, (sz - 8) / (0.56 * Math.max(1, v.length))));
function eqQuizPlace(lay, cells) {
  const box = eqQuizBox(), keep = new Set();
  cells.forEach(({ it, c, px }) => {
    const tm = lay.parts[it.ti].tm;
    if (!tm.qid) tm.qid = ++eqQuizSeq;   // ogni termine ha le sue caselle (anche se in passi diversi sta nella stessa posizione)
    const key = tm.qid + ':' + it.f;
    if (!tm.qz) tm.qz = { ans: tm.data.map(() => ''), done: false, ok: [] };
    keep.add(key);
    let inp = box.querySelector(`input[data-k="${key}"]`);
    if (!inp) {
      inp = document.createElement('input'); inp.type = 'text'; inp.inputMode = tm.frac ? 'text' : 'decimal'; inp.dataset.k = key;
      inp.autocomplete = 'off'; inp.spellcheck = false; inp.value = tm.qz.ans[it.f];
      inp.addEventListener('input', () => { tm.qz.ans[it.f] = inp.value; eqQuizCheck(tm); requestDraw(); });
      inp.addEventListener('keydown', e => {   // Invio: casella successiva
        if (e.key !== 'Enter') return;
        const all = [...box.querySelectorAll('input')], nx = all[all.indexOf(inp) + 1];
        if (nx) nx.focus(); else inp.blur();
      });
      box.appendChild(inp);
    }
    const sz = Math.max(26, 0.78 * px);
    Object.assign(inp.style, { left: (c[0] - sz / 2) + 'px', top: (c[1] - sz / 2) + 'px', width: sz + 'px', height: sz + 'px',
      fontSize: eqQuizFont(inp.value, sz, px) + 'px', opacity: it.alpha });
    inp.classList.toggle('ok', it.qz === 'ok'); inp.classList.toggle('bad', it.qz === 'bad');
    inp.disabled = !!tm.qz.nd;   // con "non definito" spuntato le caselle non si scrivono
  });
  // spunta "non definito" (undef), centrata subito sotto le caselle del termine
  lay.parts.forEach(p => {
    const tm = p.tm;
    if (tm.t !== 'T' || tm.undef === undefined || !tm.qz) return;
    const key = tm.qid + ':nd';
    keep.add(key);
    let lab = box.querySelector(`label[data-k="${key}"]`);
    if (!lab) {
      lab = document.createElement('label'); lab.className = 'qnd'; lab.dataset.k = key;
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!tm.qz.nd;
      cb.addEventListener('change', () => { tm.qz.nd = cb.checked; eqQuizCheck(tm); });
      lab.append(cb, document.createTextNode('non definito'));
      box.appendChild(lab);
    }
    const c = proj(cam([p.cx, p.cy - p.h / 2 - 0.45, 0]));
    Object.assign(lab.style, { left: Math.round(c[0] - lab.offsetWidth / 2) + 'px', top: Math.round(c[1] - lab.offsetHeight / 2) + 'px', opacity: p.alpha });
    lab.classList.toggle('ok', !!tm.qz.nd && !!tm.undef); lab.classList.toggle('bad', !!tm.qz.nd && !tm.undef);
  });
  box.querySelectorAll('input[data-k], label[data-k]').forEach(i => { if (!keep.has(i.dataset.k)) i.remove(); });
}

// facce esterne della griglia rivolte verso l'osservatore con un'inclinazione di almeno FACE_MIN
// (sotto questa soglia la faccia è vista quasi di taglio e non conta come visualizzata)
const FACE_MIN = Math.sin(30 * Math.PI / 180);
// (ordine 4–5: calcolate separatamente per ciascun blocco 3D)
function shownFaces(items, eye) {
  const groups = new Map();
  for (const it of items) { const k = it.bk; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const faces = new Map();
  for (const [key, g] of groups) {
    const lo = [0, 1, 2].map(a => Math.min(...g.map(o => o.p[a])));
    const hi = [0, 1, 2].map(a => Math.max(...g.map(o => o.p[a])));
    const mid = [0, 1, 2].map(a => (lo[a] + hi[a]) / 2);
    const fs = [];
    for (let a = 0; a < 3; a++) for (const sg of [1, -1]) {
      const fc = mid.slice(); fc[a] = (sg > 0 ? hi[a] : lo[a]) + sg * 0.5;   // centro della faccia esterna
      const v = [eye[0] - fc[0], eye[1] - fc[1], eye[2] - fc[2]];
      if (sg * v[a] / Math.hypot(...v) > FACE_MIN) fs.push({ a, val: sg > 0 ? hi[a] : lo[a] });
    }
    faces.set(key, fs);
  }
  return it => faces.get(it.bk).some(f => Math.abs(it.p[f.a] - f.val) < 1e-6);
}

// conta i blocchi attraversati dal segmento osservatore → centro del blocco (dove sta il numero);
// ogni blocco occupa un box invisibile largo quanto il passo G, così non restano spazi tra blocchi adiacenti
// otherBlocksOnly: conta solo i blocchi degli altri tensori 3D affiancati (ordine 4–5)
function layersInFront(it, items, eye, otherBlocksOnly = false) {
  const dir = [it.p[0] - eye[0], it.p[1] - eye[1], it.p[2] - eye[2]];
  const key = otherBlocksOnly ? it.bk : null;
  let k = 0;
  for (const o of items) {
    if (o === it || (key !== null && o.bk === key)) continue;
    const h = 0.5 * G * o.s;
    let t0 = 0, t1 = 1, hit = true;
    for (let a = 0; a < 3 && hit; a++) {
      const lo = o.p[a] - h - eye[a], hi = o.p[a] + h - eye[a];
      if (Math.abs(dir[a]) < 1e-12) { if (lo > 0 || hi < 0) hit = false; continue; }
      let ta = lo / dir[a], tb = hi / dir[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) hit = false;
    }
    if (hit) k++;
  }
  return k;
}

function label(text, p, col, size = 12, bold = false) {
  ctx.font = `${bold ? 700 : 500} ${size}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(246,247,249,0.95)';
  ctx.strokeText(text, p[0], p[1]);
  ctx.fillStyle = col; ctx.fillText(text, p[0], p[1]);
}

function drawAxes() {
  const sh = S.shape, n = sh.length;
  if (!n || S.anim) return;
  const d = dimsN(sh), bs = blockSize(d), st = blockStep(d);
  const c0 = worldPos(new Array(n).fill(0), sh);
  // verso degli indici crescenti in ciascuno slot (vedi slots())
  const sl = slots(n), g = [1, 1, 1, 1, 1];
  sl.forEach(({ s, d: dd }) => { g[s] = dd; });
  // origine: lo spigolo esterno (sinistra-alto-davanti) dell'elemento di indici tutti 0; tutti gli assi passano da qui
  const C = [c0[0] - 0.5 * g[0], c0[1] - 0.5 * g[1], c0[2] + 0.5];
  const back = 0.6;   // prolungamento oltre l'origine, così gli assi si vedono incrociare
  // parti degli assi nascoste dietro al tensore (a uno qualsiasi dei blocchi 3D): molto sbiadite
  const FADED = 0.12;
  const eps = 0.03;   // gli assi corrono sugli spigoli: il box è appena ristretto per non coprirli da sé
  const bmap = new Map();
  for (let f = 0; f < size(sh); f++) {
    const idx = unravel(f, sh), p = worldPos(idx, sh), k = blockKey(idx, sh);
    const b = bmap.get(k) || { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    for (let a = 0; a < 3; a++) { b.lo[a] = Math.min(b.lo[a], p[a] - 0.5 + eps); b.hi[a] = Math.max(b.hi[a], p[a] + 0.5 - eps); }
    bmap.set(k, b);
  }
  const boxes = [...bmap.values()];
  const eye = mul(S.rot[2], V.D);
  const vis = q => boxes.some(b => hiddenBehindBox(eye, q, b.lo, b.hi)) ? FADED : 1;
  // indici degli assi: se la posizione solita copre un numero, un altro asse o un altro indice, se ne prova una più esterna
  const nums = [];
  for (let f = 0; f < size(sh); f++) {
    const c = proj(cam(worldPos(unravel(f, sh), sh))), fs = Math.max(9, Math.min(24, 0.36 * V.sc * c[2]));
    nums.push([c[0], c[1], 0.28 * fs * fmtNum(S.data[f]).length + 6, 0.4 * fs + 7]);
  }
  const lines = sl.map(({ s: w }) => {
    const dir = [[g[0], 0, 0], [0, g[1], 0], [0, 0, -1], [g[3], 0, 0], [0, g[4], 0]][w];
    const L = w < 3 ? (d[w] - 1) * G + 1 + 0.35 : (d[w] - 1) * st[w - 3] + bs[w - 3] + 0.35;
    const from = w === 3 ? add(C, [0, -1.5 * g[1], 0]) : w === 4 ? add(C, [-1.5 * g[0], 0, 0]) : C;
    return [proj(cam(add(from, mul(dir, -back)))), proj(cam(add(from, mul(dir, L))))];
  });
  const segDist = (p, [u, v]) => {
    const dx = v[0] - u[0], dy = v[1] - u[1], k = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - u[0] - k * dx, p[1] - u[1] - k * dy);
  };
  const pO = proj(cam(C)), placed = [[pO[0] - 12, pO[1] - 12]];   // la lettera O
  const clashes = p => nums.filter(q => Math.abs(p[0] - q[0]) < q[2] && Math.abs(p[1] - q[1]) < q[3]).length
    + lines.filter(l => segDist(p, l) < 9).length + placed.filter(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 14).length;
  for (let a = 0; a < n; a++) {
    const w = sl[a].s, col = axC(a, n);
    const dir = [[g[0], 0, 0], [0, g[1], 0], [0, 0, -1], [g[3], 0, 0], [0, g[4], 0]][w];
    // indici dalla parte esterna del tensore
    const toff0 = [[0, -0.42 * g[1], 0.42], [-0.42 * g[0], 0, 0.42], [-0.32 * g[0], -0.32 * g[1], 0], [0, -0.45 * g[1], 0], [-0.45 * g[0], 0, 0]][w];
    // assi dei blocchi: corrono paralleli agli assi orizzontale e verticale, spostati all'esterno; un indice al centro di ciascun blocco 3D
    const start = w === 3 ? add(C, [0, -1.5 * g[1], 0]) : w === 4 ? add(C, [-1.5 * g[0], 0, 0]) : C;
    const L = w < 3 ? (d[w] - 1) * G + 1 + 0.35 : (d[w] - 1) * st[w - 3] + bs[w - 3] + 0.35;
    const tickAt = k => w < 3 ? 0.5 + k * G : bs[w - 3] / 2 + k * st[w - 3];
    const end = add(start, mul(dir, L));
    const p0 = proj(cam(add(start, mul(dir, -back)))), p1 = proj(cam(end)), pb = proj(cam(add(start, mul(dir, L - 0.25))));
    // linea a piccoli tratti, ognuno pieno o sbiadito a seconda che stia davanti o dietro al tensore
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'butt';
    const SEG = 48;
    for (let k = 0; k < SEG; k++) {
      const u0 = -back + (L + back) * k / SEG, u1 = -back + (L + back) * (k + 1) / SEG;
      const q0 = add(start, mul(dir, u0)), q1 = add(start, mul(dir, u1));
      ctx.globalAlpha = vis(lerp(q0, q1, 0.5));
      const a0 = proj(cam(q0)), a1 = proj(cam(q1));
      ctx.beginPath(); ctx.moveTo(a0[0], a0[1]); ctx.lineTo(a1[0], a1[1]); ctx.stroke();
    }
    // punta della freccia
    let vx = p1[0] - pb[0], vy = p1[1] - pb[1]; const m = Math.hypot(vx, vy) || 1; vx /= m; vy /= m;
    ctx.globalAlpha = vis(end);
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(p1[0] + vx * 4, p1[1] + vy * 4);
    ctx.lineTo(p1[0] - vx * 8 - vy * 5, p1[1] - vy * 8 + vx * 5);
    ctx.lineTo(p1[0] - vx * 8 + vy * 5, p1[1] - vy * 8 - vx * 5);
    ctx.closePath(); ctx.fill();
    // indici lungo l'asse (tutti con lo stesso scostamento: il primo senza sovrapposizioni, o quello che ne ha meno)
    const tries = w === 0 ? [toff0, ...[0.42, 0.6, 0.8, 1].map(v => [0, -v * g[1], 0])]
      : w === 1 ? [toff0, ...[0.42, 0.6, 0.8].map(v => [-v * g[0], 0, 0])]
      : w === 2 ? [toff0, ...[[0.5, 0.15], [0.7, 0.2], [0.15, 0.6], [0.9, 0.2]].map(([x, y]) => [-x * g[0], -y * g[1], 0])] : [toff0];
    // o è uno scostamento nello spazio, oppure { px }: distanza in pixel dall'asse, da una parte o dall'altra
    const sx = p1[0] - p0[0], sy = p1[1] - p0[1], sm = Math.hypot(sx, sy) || 1;
    if (w < 3 && sm > 20) for (const px of [13, -13, 18, -18, 24, -24]) tries.push({ px });
    const tickP = (t, o) => {
      const q = add(start, mul(dir, tickAt(t)));
      if (o.px === undefined) return proj(cam(add(q, o)));
      const c = proj(cam(q)); return [c[0] + sy / sm * o.px, c[1] - sx / sm * o.px];
    };
    let toff = toff0, least = Infinity;
    for (const o of tries) {
      const c = range(d[w]).reduce((s, t) => s + clashes(tickP(t, o)), 0);
      if (c < least) { least = c; toff = o; }
      if (!c) break;
    }
    range(d[w]).forEach(t => placed.push(tickP(t, toff)));
    for (let t = 0; t < d[w]; t++) {
      const q = add(start, mul(dir, tickAt(t)));
      ctx.globalAlpha = toff.px === undefined ? vis(add(q, toff)) : 1;
      label(String(t + S.opt.base), tickP(t, toff), col, 12, true);
    }
    const ql = add(end, mul(dir, 0.4));   // lettera dell'asse, appena oltre la punta della freccia
    ctx.globalAlpha = vis(ql);
    const pq = proj(cam(ql)), nm = S.axn && S.axn[a];
    label(axL(a, n), pq, col, 16, true);
    if (nm) {   // significato dell'asse, accanto alla lettera (verso l'interno se uscirebbe dal riquadro)
      ctx.font = '700 13px "Segoe UI", sans-serif';
      const tw = ctx.measureText(nm).width, right = pq[0] + 12 + tw < V.W - 6;
      label(nm, right ? [pq[0] + 12 + tw / 2, pq[1]] : [Math.min(pq[0], V.W - 6 - tw / 2), pq[1] + 18], col, 13, true);
    }
  }
  const po = proj(cam(C));
  ctx.globalAlpha = vis(C);
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(po[0], po[1], 3.5, 0, 2 * Math.PI); ctx.fill();
  label('O', [po[0] - 12, po[1] - 12], '#222', 12, true);
  ctx.globalAlpha = 1;
}

// true se il segmento osservatore → q attraversa il box [lo, hi] (cioè q è nascosto dietro al tensore)
function hiddenBehindBox(eye, q, lo, hi) {
  let t0 = 0, t1 = 1;
  for (let a = 0; a < 3; a++) {
    const dv = q[a] - eye[a];
    if (Math.abs(dv) < 1e-12) { if (eye[a] < lo[a] || eye[a] > hi[a]) return false; continue; }
    let ta = (lo[a] - eye[a]) / dv, tb = (hi[a] - eye[a]) / dv;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 >= t1) return false;
  }
  return true;
}

// ---------------------------------------------------------------- interazione canvas
const tip = $('tip');
let drag = null;
function pickAt(x, y) {
  for (let i = V.drawn.length - 1; i >= 0; i--) {
    for (const poly of V.drawn[i].polys) if (inPoly(x, y, poly)) return V.drawn[i].f;
  }
  return null;
}
// lezioni: S.cells = { can(ti, f), hit(ti, f) } → cliccando una cella (termine ti, elemento f) cambia il gruppo evidenziato.
// Nelle equazioni conta la cella il cui numero è sotto il puntatore (anche se sta dietro), altrimenti il blocco più vicino
function cellAt(x, y) {
  if (!S.cells) return null;
  if (!S.eq) { const f = pickAt(x, y); return f !== null && S.cells.can(0, f) ? { ti: 0, f } : null; }
  const hit = (V.eqHit || []).filter(h => S.cells.can(h.ti, h.f)), r = 0.22 * V.sc, d = h => Math.hypot(h.c[0] - x, h.c[1] - y);
  const num = hit.filter(h => d(h) < r).sort((a, b) => d(a) - d(b))[0];
  return num || [...hit].reverse().find(h => h.polys.some(p => inPoly(x, y, p))) || null;
}
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function setHover(f, x, y) {
  if (S.hover !== f) { S.hover = f; requestDraw(); markTableHover(); }
  if (f === null || x === undefined) { tip.style.display = 'none'; return; }
  const idx = unravel(f, S.shape);
  tip.textContent = `${idxLabel(idx)} = ${fmtNum(S.data[f])}`;
  tip.style.display = 'block';
  tip.style.left = (x + 14) + 'px'; tip.style.top = (y + 14) + 'px';
}
cv.addEventListener('pointerdown', e => {
  drag = { x: e.offsetX, y: e.offsetY, moved: false };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (drag) {
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    if (rotLocked()) return;                       // rotazione bloccata: il trascinamento non ruota
    cv.classList.add('drag');
    if (e.shiftKey) rotate(2, dx * 0.01);          // Maiusc + trascina: rotazione nel piano dello schermo
    else { rotate(1, dx * 0.01); rotate(0, dy * 0.01); }
    drag.x = e.offsetX; drag.y = e.offsetY;
    setHover(null); requestDraw();
    return;
  }
  cv.style.cursor = cellAt(e.offsetX, e.offsetY) ? 'pointer' : '';
  setHover(pickAt(e.offsetX, e.offsetY), e.offsetX, e.offsetY);
});
cv.addEventListener('pointerup', e => {
  const wasClick = drag && !drag.moved, wasRotate = drag && drag.moved && !rotLocked();
  drag = null; cv.classList.remove('drag');
  const cell = wasClick && cellAt(e.offsetX, e.offsetY);
  if (cell) S.cells.hit(cell.ti, cell.f);
  else if (wasClick) clickCube(pickAt(e.offsetX, e.offsetY));
  if (wasRotate) snapToAxes();
});
cv.addEventListener('pointerleave', () => { if (!drag) setHover(null); });
cv.addEventListener('wheel', e => {
  e.preventDefault();
  S.zoom = Math.max(0.3, Math.min(4, S.zoom * Math.exp(-e.deltaY * 0.0012)));
  requestDraw();
}, { passive: false });

function clickCube(f) {
  const s = S.sel;
  if (f === null) { if (s.mode === 'elem') { s.elem = null; refreshSel(); } return; }
  const idx = unravel(f, S.shape);
  if (s.mode === 'none' || s.mode === 'elem') {
    s.mode = 'elem';
    s.elem = (s.elem && s.elem.every((v, a) => v === idx[a])) ? null : idx;
  } else {
    idx.forEach((v, a) => s.idx[a] = v);
  }
  refreshSel();
}

// ---------------------------------------------------------------- pannello shape
function renderShapeUI() {
  const n = S.shape.length;
  $('order').value = String(n);
  renderDimInputs(n, S.shape);
}
function renderDimInputs(n, sh) {
  const box = $('dims'); box.innerHTML = '';
  for (let a = 0; a < n; a++) {
    const l = document.createElement('label');
    l.style.color = axC(a, n);
    l.textContent = t('axis', a);
    const inp = document.createElement('input');
    inp.type = 'number'; inp.min = 1; inp.max = MAXD; inp.value = sh[a] || 2; inp.dataset.axis = a;
    l.appendChild(inp); box.appendChild(l);
  }
  if (!n) box.innerHTML = `<span class="hint">${t('scalarNoAxes')}</span>`;
}
$('order').addEventListener('change', () => {
  const n = +$('order').value;
  const cur = [...document.querySelectorAll('#dims input')].map(i => +i.value);
  renderDimInputs(n, range(n).map(a => cur[a] || (a < 3 ? 3 : 2)));
});
$('applyShape').addEventListener('click', () => {
  const nsh = [...document.querySelectorAll('#dims input')]
    .map(i => Math.max(1, Math.min(MAXD, Math.round(+i.value) || 1)));
  if (size(nsh) > MAXN) { setMsg(() => t('error') + t('errMaxElems', MAXN), true); return; }
  const sh = S.shape;
  pushHist();
  const N = size(nsh), nd = new Array(N).fill(0), nid = freshIds(N);
  if (nsh.length === sh.length) {
    for (let f = 0; f < N; f++) {
      const idx = unravel(f, nsh);
      if (idx.every((v, a) => v < sh[a])) { const of = ravel(idx, sh); nd[f] = S.data[of]; nid[f] = S.ids[of]; }
    }
  }
  transition(nsh, nd, nid, fromIds(nid));
  setMsg(() => t('newShape', shapeStr(nsh)));
});
document.querySelectorAll('[data-fill]').forEach(b => b.addEventListener('click', () => {
  pushHist();
  const N = size(S.shape), k = b.dataset.fill;
  S.data = range(N).map(i => k === 'seq' ? i : k === 'zero' ? 0 : k === 'one' ? 1 : Math.floor(Math.random() * 19) - 9);
  renderAll();
}));

// ---------------------------------------------------------------- tabelle dei valori
function cellInput(f) {
  const inp = document.createElement('input');
  inp.value = fmtNum(S.data[f]); inp.dataset.f = f;
  inp.addEventListener('input', () => {
    const v = Number(inp.value.replace(',', '.'));
    if (inp.value.trim() === '' || !Number.isFinite(v)) return;
    S.data[f] = v; afterEdit();
  });
  inp.addEventListener('focus', () => { inp.select(); setHover(f); });
  inp.addEventListener('mouseenter', () => setHover(f));
  inp.addEventListener('mouseleave', () => { if (document.activeElement !== inp) setHover(null); });
  inp.addEventListener('blur', () => { inp.value = fmtNum(S.data[f]); setHover(null); });
  return inp;
}
function th(text, col) { const e = document.createElement('th'); e.textContent = text; if (col) e.style.color = col; return e; }
function makeTable(sh, idxOf, rowAx, colAx) {
  // rowAx/colAx: indici degli assi del tensore (null se assente); idxOf(r, c): indice completo della cella.
  // Come nel grafico e sulla carta: indici di colonna (x) in alto, righe (y) dall'alto in basso
  const tbl = document.createElement('table'); tbl.className = 'vt';
  const n = sh.length, nr = rowAx === null ? 1 : sh[rowAx], nc = sh[colAx], b = S.opt.base;
  const hr = document.createElement('tr');
  const corner = th(rowAx === null ? '' : `${axL(rowAx, n)}↓ ${axL(colAx, n)}→`); corner.className = 'corner';
  hr.appendChild(corner);
  for (let c = 0; c < nc; c++) hr.appendChild(th(String(c + b), axC(colAx, n)));
  tbl.appendChild(hr);
  for (let r = 0; r < nr; r++) {
    const tr = document.createElement('tr');
    tr.appendChild(th(rowAx === null ? '' : String(r + b), rowAx === null ? null : axC(rowAx, n)));
    for (let c = 0; c < nc; c++) {
      const td = document.createElement('td');
      td.appendChild(cellInput(ravel(idxOf(r, c), sh)));
      tr.appendChild(td);
    }
    tbl.appendChild(tr);
  }
  return tbl;
}
function renderTables() {
  const box = $('tables'), sh = S.shape, n = sh.length, b = S.opt.base;
  box.innerHTML = '';
  $('tablesHint').textContent = t('tblHints')[n];
  const block = el => { const d = document.createElement('div'); d.className = 'tblock'; d.appendChild(el); return d; };
  if (n === 0) {
    const tb = document.createElement('table'); tb.className = 'vt';
    const tr = document.createElement('tr'), td = document.createElement('td');
    td.appendChild(cellInput(0)); tr.appendChild(td); tb.appendChild(tr); box.appendChild(block(tb));
  }
  else if (n === 1) box.appendChild(block(makeTable(sh, (r, c) => [c], null, 0)));
  else if (n === 2) box.appendChild(block(makeTable(sh, (r, c) => [r, c], 0, 1)));
  else {
    // una matrice per ogni valore di z (asse n−3); ordine 4–5: un gruppo per ogni blocco 3D (valori di β, α)
    const gsh = sh.slice(0, n - 3);
    for (let g = 0; g < size(gsh); g++) {
      const gi = unravel(g, gsh);
      let grp = box;
      if (n > 3) {
        const gEl = document.createElement('div'); gEl.className = 'tgroup';
        const gt = document.createElement('div'); gt.className = 'gttl';
        gt.innerHTML = gi.map((v, k) => `<span style="color:${axC(k, n)}">${axL(k, n)} = ${v + b}</span>`).join(' · ');
        grp = document.createElement('div'); grp.className = 'tgblocks';
        gEl.appendChild(gt); gEl.appendChild(grp); box.appendChild(gEl);
      }
      for (let i = 0; i < sh[n - 3]; i++) {
        const d = document.createElement('div'); d.className = 'tblock';
        const ttl = document.createElement('div'); ttl.className = 'ttl'; ttl.style.color = axC(n - 3, n);
        ttl.textContent = t('tblLayer', i + b, idxLabel([...gi, i, ':', ':']));
        d.appendChild(ttl); d.appendChild(makeTable(sh, (r, c) => [...gi, i, r, c], n - 2, n - 1)); grp.appendChild(d);
      }
    }
  }
  markTableHL();
}
function markTableHL() {
  const active = selActive();
  document.querySelectorAll('#tables input').forEach(inp => {
    const idx = unravel(+inp.dataset.f, S.shape);
    inp.classList.toggle('hl', active && isHL(idx));
    const sc = shareRGB(idx);
    inp.style.background = sc ? `rgba(${sc[0]},${sc[1]},${sc[2]},0.22)` : '';
  });
  markTableHover();
}
function markTableHover() {
  document.querySelectorAll('#tables input').forEach(inp => inp.classList.toggle('hov', +inp.dataset.f === S.hover));
}

// ---------------------------------------------------------------- notazione a liste
function renderText() {
  const ta = $('txt');
  if (document.activeElement !== ta) ta.value = formatArray(S.shape, S.data);
  setTxtErr('');
}
$('loadTxt').addEventListener('click', () => {
  try {
    const v = JSON.parse($('txt').value.trim());
    const sh = [];
    (function shapeOf(x, d) {
      if (Array.isArray(x)) { if (!x.length) fail('errEmptyList'); if (sh.length === d) sh.push(x.length); x.forEach(y => shapeOf(y, d + 1)); }
    })(v, 0);
    if (sh.length > MAXO) fail('errMaxOrder');
    if (sh.some(x => x > MAXD)) fail('errMaxDim', MAXD);
    if (size(sh) > MAXN) fail('errMaxElems', MAXN);
    const flat = [];
    (function check(x, d) {
      if (d === sh.length) { if (typeof x !== 'number') fail('errNotRectNum'); flat.push(x); return; }
      if (!Array.isArray(x) || x.length !== sh[d]) fail('errNotRect');
      x.forEach(y => check(y, d + 1));
    })(v, 0);
    pushHist();
    S.shape = sh; S.data = flat; S.ids = freshIds(flat.length); S.anim = null;
    fixSel(); renderAll();
    setMsg(() => t('loaded', shapeStr(sh)));
  } catch (err) {
    setTxtErr(() => t('error') + errText(err));
  }
});

// ---------------------------------------------------------------- operazioni
function pushHist() {
  S.hist.push({ shape: [...S.shape], data: [...S.data], ids: [...S.ids] });
  if (S.hist.length > 60) S.hist.shift();
}
function fromIds(nid) {
  const m = new Map();
  S.ids.forEach((id, f) => m.set(id, worldPos(unravel(f, S.shape), S.shape)));
  return nid.map(id => m.get(id) || null);
}
function transition(nsh, nd, nid, from) {
  const R0 = extentR(S.shape);
  S.shape = nsh; S.data = nd; S.ids = nid;
  S.anim = { t0: performance.now(), dur: 1100, from, R0 };
  fixSel(); renderAll();
}
let lastMsg = { text: '', bad: false }, lastTxtErr = '';
const resolve = x => typeof x === 'function' ? x() : x;
function setMsg(text, bad = false) {
  lastMsg = { text, bad };
  const m = $('opMsg'); m.textContent = resolve(text); m.classList.toggle('bad', bad);
}
function setTxtErr(text) { lastTxtErr = text; $('txtErr').textContent = resolve(text); }
function letters(n) { return range(n).map(a => axL(a, n)); }

// operazioni sul tensore corrente: ogni "plan" verifica i parametri (errori → TrError) e calcola il
// risultato senza applicarlo (serve anche per l'anteprima nel popup); applyPlan lo applica (annullabile)
function planPerm(str) {
  const sh = S.shape, n = sh.length;
  if (n < 2) fail('errNeed2');
  const perm = parseNums(str).map(Math.round);
  if (perm.length !== n || [...perm].sort().some((v, i) => v !== i)) fail('errPerm', range(n).join(', '));
  const nsh = perm.map(p => sh[p]), N = size(sh), nd = new Array(N), nid = new Array(N);
  for (let f = 0; f < N; f++) {
    const ni = unravel(f, nsh), oi = new Array(n);
    perm.forEach((p, a) => oi[p] = ni[a]);
    const of = ravel(oi, sh); nd[f] = S.data[of]; nid[f] = S.ids[of];
  }
  const L = letters(n), old = new Array(n); perm.forEach((p, a) => old[p] = L[a]);
  return { nsh, nd, nid, head: `Y = X.transpose(${perm.join(', ')})\nshape ${shapeStr(sh)} → ${shapeStr(nsh)}\nY[${L.join(', ')}] = X[${old.join(', ')}]`,
    note: () => t('permMsg') };
}
function planReshape(str) {
  const sh = S.shape, N = size(sh);
  let nsh = parseNums(str).map(Math.round);
  if (nsh.length > MAXO) fail('errMaxOrder');
  const neg = nsh.filter(x => x === -1).length;
  if (neg > 1 || nsh.some(x => x < -1 || x === 0)) fail('errBadDims');
  if (neg) { const p = -size(nsh); if (N % p) fail('errNotDiv', N, p); nsh = nsh.map(x => x === -1 ? N / p : x); }
  if (size(nsh) !== N) fail('errProd', N);
  if (nsh.some(x => x > MAXD)) fail('errMaxDim', MAXD);
  return { nsh, nd: [...S.data], nid: [...S.ids], head: `Y = X.reshape(${nsh.join(', ')})\nshape ${shapeStr(sh)} → ${shapeStr(nsh)}`,
    note: () => t('reshMsg') };
}
function planOuterV(str, left) {
  const sh = S.shape, n = sh.length, N = size(sh);
  const v = parseNums(str);
  if (!v.length) fail('errNoV');
  if (v.length > MAXD) fail('errVMax', MAXD);
  if (n + 1 > MAXO) fail('errOuterOrder', n + 1);
  if (N * v.length > MAXN) fail('errMaxElems', MAXN);
  const m = v.length;
  const nsh = left ? [m, ...sh] : [...sh, m];
  const nd = new Array(N * m), from = new Array(N * m);
  const oldPos = range(N).map(f => worldPos(unravel(f, sh), sh));
  for (let f = 0; f < N; f++) for (let c = 0; c < m; c++) {
    const g = left ? c * N + f : f * m + c;
    nd[g] = v[c] * S.data[f]; from[g] = oldPos[f];
  }
  const L = letters(n + 1);
  const xs = left ? L.slice(1) : L.slice(0, n), vs = left ? L[0] : L[n];
  const xi = n ? `X[${xs.join(', ')}]` : 'X';
  return { nsh, nd, nid: freshIds(N * m), from,
    head: `${left ? 'v ⊗ X' : 'X ⊗ v'}:  shape ${left ? shapeStr([m]) + ' ⊗ ' + shapeStr(sh) : shapeStr(sh) + ' ⊗ ' + shapeStr([m])} → ${shapeStr(nsh)}\nY[${L.join(', ')}] = ${left ? `v[${vs}] · ${xi}` : `${xi} · v[${vs}]`}`,
    note: () => t(left ? 'outerL' : 'outerR') };
}
const REDF = {
  sum: v => v.reduce((x, y) => x + y, 0), prod: v => v.reduce((x, y) => x * y, 1),
  mean: v => v.reduce((x, y) => x + y, 0) / v.length, max: v => Math.max(...v), min: v => Math.min(...v),
};
const REDSYM = { sum: 'Σ', prod: 'Π', mean: 'mean', max: 'max', min: 'min' };
function planReduce(a, fn, keep) {
  const sh = S.shape, n = sh.length;
  if (!n) fail('errScalarNoAxes');
  const rsh = sh.filter((_, b) => b !== a), M = size(rsh), nd = new Array(M), from = new Array(M);
  for (let g = 0; g < M; g++) {
    const r = unravel(g, rsh), vals = []; let c = [0, 0, 0];
    for (let k = 0; k < sh[a]; k++) {
      const idx = [...r.slice(0, a), k, ...r.slice(a)];
      vals.push(S.data[ravel(idx, sh)]);
      c = add(c, worldPos(idx, sh));
    }
    nd[g] = REDF[fn](vals); from[g] = mul(c, 1 / sh[a]);
  }
  const nsh = keep ? sh.map((d, b) => b === a ? 1 : d) : rsh;
  const L = letters(n), R = keep ? L.map((l, b) => b === a ? '0' : l) : L.filter((_, b) => b !== a);
  return { nsh, nd, nid: freshIds(M), from,
    head: `Y = X.${fn}(axis=${a}${keep ? ', keepdims=True' : ''})\nshape ${shapeStr(sh)} → ${shapeStr(nsh)}\nY${R.length ? '[' + R.join(', ') + ']' : ''} = ${REDSYM[fn]}_${L[a]} X[${L.join(', ')}]`,
    note: () => t('redMsg', a, t('redNames')[fn], keep) };
}
function planExpand(a) {
  const sh = S.shape, n = sh.length;
  if (n + 1 > MAXO) fail('errResOrder', n + 1);
  const nsh = [...sh.slice(0, a), 1, ...sh.slice(a)], L = letters(n + 1);
  const yi = L.map((l, b) => b === a ? '0' : l), xi = L.filter((_, b) => b !== a);
  return { nsh, nd: [...S.data], nid: [...S.ids],
    head: `Y = np.expand_dims(X, ${a})\nshape ${shapeStr(sh)} → ${shapeStr(nsh)}\nY[${yi.join(', ')}] = X${xi.length ? '[' + xi.join(', ') + ']' : ''}`,
    note: () => t('expandMsg', a) };
}
function planSqueeze() {
  const sh = S.shape;
  if (!sh.includes(1)) fail('errNoSqueeze');
  const nsh = sh.filter(d => d !== 1);
  const L = letters(nsh.length); let j = 0;
  const xi = sh.map(d => d === 1 ? '0' : L[j++]);
  return { nsh, nd: [...S.data], nid: [...S.ids],
    head: `Y = X.squeeze()\nshape ${shapeStr(sh)} → ${shapeStr(nsh)}\nY${L.length ? '[' + L.join(', ') + ']' : ''} = X[${xi.join(', ')}]`,
    note: () => t('squeezeMsg') };
}
function planBcast(str) {
  const sh = S.shape, n = sh.length;
  const nsh = parseNums(str).map(Math.round);
  if (nsh.some(x => x < 1)) fail('errBadDims');
  if (nsh.length < n) fail('errBcastShort', n, nsh.length);
  const off = nsh.length - n;
  sh.forEach((d, k) => { if (d !== 1 && d !== nsh[off + k]) fail('errBcastAxis', k, d, nsh[off + k]); });
  checkResult(nsh);
  const M = size(nsh), nd = new Array(M), from = new Array(M);
  const oldPos = range(size(sh)).map(f => worldPos(unravel(f, sh), sh));
  for (let g = 0; g < M; g++) {
    const f = ravel(bIdx(unravel(g, nsh), sh), sh);
    nd[g] = S.data[f]; from[g] = oldPos[f];
  }
  const L = letters(nsh.length), xi = sh.map((d, k) => d === 1 && nsh[off + k] !== 1 ? '0' : L[off + k]);
  return { nsh, nd, nid: freshIds(M), from,
    head: `Y = np.broadcast_to(X, (${nsh.join(', ')}${nsh.length === 1 ? ',' : ''}))\nshape ${shapeStr(sh)} → ${shapeStr(nsh)}\nY${L.length ? '[' + L.join(', ') + ']' : ''} = X${xi.length ? '[' + xi.join(', ') + ']' : ''}`,
    note: () => t('bcastMsg') };
}
function applyPlan(p) {
  const from = p.from || fromIds(p.nid);
  pushHist();
  transition(p.nsh, p.nd, p.nid, from);
  setMsg(() => p.head + '\n' + p.note());
}

$('undo').addEventListener('click', () => {
  const h = S.hist.pop();
  if (!h) { setMsg(() => t('nothingUndo'), true); return; }
  transition(h.shape, h.data, h.ids, fromIds(h.ids));
  setMsg(() => t('undone'));
});

// ---------------------------------------------------------------- selezione UI
document.querySelectorAll('#selMode button').forEach(b => b.addEventListener('click', () => {
  S.sel.mode = b.dataset.mode;
  if (S.sel.mode !== 'elem') S.sel.elem = null;
  refreshSel();
}));
// riga di pulsanti a scelta singola (es. l'asse della fibra o la coppia di assi dello strato)
function choiceRow(name, opts, onPick) {
  const row = document.createElement('div'); row.className = 'ctl';
  const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = name; row.appendChild(nm);
  const seg = document.createElement('div'); seg.className = 'seg';
  opts.forEach(o => {
    const bt = document.createElement('button');
    bt.innerHTML = o.html; bt.classList.toggle('on', o.on); bt.disabled = !!o.disabled;
    bt.addEventListener('click', () => onPick(o.value));
    seg.appendChild(bt);
  });
  row.appendChild(seg);
  return row;
}
const axSpan = a => `<span style="color:${axC(a)};font-weight:700">${axL(a)}</span>`;
function renderSelUI() {
  const n = S.shape.length, s = S.sel;
  document.querySelectorAll('#selMode button').forEach(btn => {
    const m = btn.dataset.mode;
    btn.classList.toggle('on', m === s.mode);
    btn.disabled = (m === 'fiber' && n < 1) || (m === 'slice' && n < 3);
  });
  const box = $('selCtl'), ext = $('selExt'); box.innerHTML = ''; ext.innerHTML = '';
  if (s.mode === 'none') { box.innerHTML = `<p class="hint">${t('selHintNone')}</p>`; return; }
  if (s.mode === 'elem') { box.innerHTML = `<p class="hint">${t('selHintElem')}</p>`; return; }

  // "si estende lungo": un bottone per asse; fibra = 1 asse, strato = 2 assi
  // (per lo strato, scegliendo un terzo asse si sostituisce quello scelto per primo)
  const fiber = s.mode === 'fiber';
  const ext1 = choiceRow(t('extendsAlong'), range(n).map(a => ({
    html: axSpan(a), value: a, on: fiber ? a === s.free : s.pair.includes(a),
  })), a => {
    if (fiber) s.free = a;
    else if (!s.pair.includes(a)) s.pair = [s.pair[1], a];
    refreshSel();
  });
  const hint = document.createElement('span'); hint.className = 'pick';
  hint.textContent = '(' + t(fiber ? 'pick1' : 'pick2') + ')';
  ext1.appendChild(hint);
  box.appendChild(ext1);

  // indici fissati, a destra; ordine 4–5: a sinistra la posizione nel blocco (x, y, z), a destra il blocco (α, β)
  const cols = n > 3 ? [range(n).slice(n - 3), range(n).slice(0, n - 3)] : [range(n)];
  const heads = n > 3 ? [t('inBlock'), t('whichBlock')] : [t('fixedIdx')];
  ext.classList.toggle('two', n > 3);
  cols.forEach((axes, ci) => {
    const col = document.createElement('div'); col.className = 'axcol';
    const h = document.createElement('div'); h.className = 'axhead'; h.textContent = heads[ci]; col.appendChild(h);
    axes.forEach(a => col.appendChild(axisRow(a)));
    ext.appendChild(col);
  });
}
// riga di un asse: bottoni con gli indici se l'asse è fissato, "tutti i valori" se la selezione si estende lungo di esso
function axisRow(a) {
  const s = S.sel, b = S.opt.base;
  const fixed = s.mode === 'fiber' ? a !== s.free : !s.pair.includes(a);
  const row = document.createElement('div'); row.className = 'ctl';
  const nm = document.createElement('span'); nm.className = 'nm'; nm.style.color = axC(a);
  nm.textContent = t('axisRow', a); row.appendChild(nm);
  if (fixed) {
    // indice dell'asse fissato: un bottone per ciascun valore
    const seg = document.createElement('div'); seg.className = 'seg idx';
    range(S.shape[a]).forEach(i => {
      const bt = document.createElement('button');
      bt.textContent = i + b; bt.classList.toggle('on', i === s.idx[a]);
      bt.addEventListener('click', () => { s.idx[a] = i; refreshSel(); });
      seg.appendChild(bt);
    });
    row.appendChild(seg);
  } else {
    const f = document.createElement('span'); f.className = 'free'; f.textContent = t('allValues'); row.appendChild(f);
  }
  return row;
}
function refreshSel(rebuild = true) { if (rebuild) renderSelUI(); renderInfo(); markTableHL(); requestDraw(); }

// ---------------------------------------------------------------- info
function renderInfo() {
  const sh = S.shape, n = sh.length, b = S.opt.base;
  const roles = t('roles');
  let h = `<div class="kv"><span>${t('infoOrder')} <b>${n}</b></span><span>Shape <b>${shapeStr(sh)}</b></span><span>${t('infoElems')} <b>${size(sh)}</b></span></div>`;
  if (n) h += '<div class="axes">' + range(n).map(a => `<span style="color:${axC(a, n)}">${t('infoAxis', a, axL(a, n), sh[a])}</span> → ${roles[n - 1 - a]}`).join(' · ') + '</div>';
  else h += `<div class="axes">${t('infoScalar')}</div>`;
  const sub = selSub();
  if (sub) {
    h += `<div class="sel"><b>${sub.label}</b> — ${sub.desc}</div><pre>${formatArray(sub.shape, sub.data)}</pre>`;
  } else {
    h += `<div class="sel">${t('infoNoSel', b)}</div>`;
  }
  $('info').innerHTML = h;
}
function afterEdit() { renderText(); renderInfo(); requestDraw(); }
function renderAll() {
  renderShapeUI(); renderTables(); renderText(); renderSelUI(); renderInfo();
  requestDraw();
}

// ---------------------------------------------------------------- toolbar
// rotazione animata di 90° attorno a un asse dello schermo; i clic ravvicinati vengono messi in coda
let spinQueue = Promise.resolve();
// annulla le rotazioni in corso o in coda (cambio di scena nelle lezioni)
let spinGen = 0;
function cancelSpins() { spinGen++; spinQueue = Promise.resolve(); }
function spin(axis, sign) {
  const gen = spinGen;   // annullata se nel frattempo cambia la scena
  spinQueue = spinQueue.then(() => new Promise(done => {
    if (gen !== spinGen) { done(); return; }
    const total = sign * Math.PI / 2, dur = 280, t0 = performance.now();
    let doneAng = 0;
    function step(now) {
      if (gen !== spinGen) { done(); return; }
      const t = Math.min(1, (now - t0) / dur), ang = total * ease(t);
      rotate(axis, ang - doneAng); doneAng = ang;
      draw(now);
      if (t < 1) requestAnimationFrame(step); else done();
    }
    requestAnimationFrame(step);
  }));
}
document.querySelectorAll('[data-rot]').forEach(b => b.addEventListener('click', () => {
  if (rotLocked()) return;
  const [axis, sign] = b.dataset.rot.split(',').map(Number);
  spin(axis, sign);
}));
const FRONT_VIEW = [0, 0];   // vista frontale: x orizzontale, y verticale, z in profondità
// croce celtica: torna alla vista frontale
// interpolazione tra rotazioni tramite quaternioni (slerp): percorso più breve, velocità uniforme
function matToQuat(R) {
  const tr = R[0][0] + R[1][1] + R[2][2];
  let w, x, y, z;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = s / 4; x = (R[2][1] - R[1][2]) / s; y = (R[0][2] - R[2][0]) / s; z = (R[1][0] - R[0][1]) / s;
  } else if (R[0][0] > R[1][1] && R[0][0] > R[2][2]) {
    const s = Math.sqrt(1 + R[0][0] - R[1][1] - R[2][2]) * 2;
    w = (R[2][1] - R[1][2]) / s; x = s / 4; y = (R[0][1] + R[1][0]) / s; z = (R[0][2] + R[2][0]) / s;
  } else if (R[1][1] > R[2][2]) {
    const s = Math.sqrt(1 + R[1][1] - R[0][0] - R[2][2]) * 2;
    w = (R[0][2] - R[2][0]) / s; x = (R[0][1] + R[1][0]) / s; y = s / 4; z = (R[1][2] + R[2][1]) / s;
  } else {
    const s = Math.sqrt(1 + R[2][2] - R[0][0] - R[1][1]) * 2;
    w = (R[1][0] - R[0][1]) / s; x = (R[0][2] + R[2][0]) / s; y = (R[1][2] + R[2][1]) / s; z = s / 4;
  }
  return [w, x, y, z];
}
function quatToMat([w, x, y, z]) {
  return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > 0.9995) { const q = a.map((v, i) => v + (b[i] - v) * t), m = Math.hypot(...q); return q.map(v => v / m); }
  const th = Math.acos(d), s = Math.sin(th);
  const ka = Math.sin((1 - t) * th) / s, kb = Math.sin(t * th) / s;
  return a.map((v, i) => ka * v + kb * b[i]);
}
// rotazione animata fino a una vista data (in coda alle altre rotazioni)
function spinTo(target, resetZoom = true) {
  const gen = spinGen;
  spinQueue = spinQueue.then(() => new Promise(done => {
    if (gen !== spinGen) { done(); return; }
    const q0 = matToQuat(S.rot), q1 = matToQuat(target), z0 = S.zoom, z1 = resetZoom ? 1 : z0;
    const d = Math.abs(q0[0] * q1[0] + q0[1] * q1[1] + q0[2] * q1[2] + q0[3] * q1[3]);
    const ang = 2 * Math.acos(Math.min(1, d));                     // angolo da percorrere
    const dur = 250 + 450 * ang / Math.PI, t0 = performance.now();
    function step(now) {
      if (gen !== spinGen) { done(); return; }
      const t = Math.min(1, (now - t0) / dur), e = ease(t);
      S.rot = t < 1 ? quatToMat(slerp(q0, q1, e)) : target;
      S.zoom = z0 + (z1 - z0) * e;
      draw(now);
      if (t < 1) requestAnimationFrame(step); else done();
    }
    requestAnimationFrame(step);
  }));
}
// croce: torna alla vista frontale ruotando
$('rotHome').addEventListener('click', () => { if (!rotLocked()) spinTo(rotFromYawPitch(...FRONT_VIEW)); });

// ancoraggio agli assi: al rilascio di una rotazione libera il grafico ruota fino alla vista
// "ortogonale" più vicina (ogni asse del mondo allineato a un asse dello schermo)
const AXIS_VIEWS = (() => {
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], out = [];
  for (const p of perms) for (let sg = 0; sg < 8; sg++) {
    const M = [0, 1, 2].map(i => [0, 0, 0].map((_, j) => j === p[i] ? (sg >> i & 1 ? -1 : 1) : 0));
    const det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
              + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    if (det > 0) out.push(M);   // solo rotazioni proprie (24)
  }
  return out;
})();
function nearestAxisView(R) {
  let best = null, bs = -Infinity;
  for (const M of AXIS_VIEWS) {
    let s = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += M[i][j] * R[i][j];
    if (s > bs) { bs = s; best = M; }
  }
  return best;
}
// modalità di rotazione, a giro con un clic sul pulsante:
//   'snap' ancora agli assi (al rilascio il grafico si allinea) → 'lock' rotazione bloccata → 'free' rotazione libera
S.rotMode = 'snap';   // predefinita
const ROT_MODES = ['snap', 'lock', 'free'];
const rotLocked = () => S.rotMode === 'lock';
function snapToAxes() { if (S.rotMode === 'snap' || S.rotMode === 'lock') spinTo(nearestAxisView(S.rot), false); }
const ICON_ANCHOR = $('snapBtn').innerHTML;
// rotazione bloccata: la stessa ancora, più quattro "L" agli angoli del pulsante (vertice verso l'esterno)
const ICON_LOCK = ICON_ANCHOR + '<svg class="lockc" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6V1h5M20 1h5v5M25 20v5h-5M6 25H1v-5"/></svg>';
function renderSnapBtn() {
  const b = $('snapBtn'), m = S.rotMode;
  b.classList.toggle('active', m !== 'free');
  b.innerHTML = m === 'lock' ? ICON_LOCK : ICON_ANCHOR;
  const tx = t(m === 'snap' ? 'snap' : m === 'free' ? 'rotFree' : 'rotLock');
  b.title = tx; b.setAttribute('aria-label', tx);   // testo solo in overlay (tooltip)
  // rotazione bloccata: anche i pulsanti di rotazione e della vista frontale sono disattivati;
  // S.padOff (scene delle lezioni con padOff): tutti i pulsanti, compreso questo, sono disattivati
  document.querySelectorAll('#rotPad [data-rot], #rotHome').forEach(x => { x.disabled = m === 'lock' || !!S.padOff; });
  b.disabled = !!S.padOff;
  cv.classList.toggle('locked', m === 'lock');
}
function setRotMode(m, align = true) { S.rotMode = m; renderSnapBtn(); if (align) snapToAxes(); }
$('snapBtn').addEventListener('click', () => setRotMode(ROT_MODES[(ROT_MODES.indexOf(S.rotMode) + 1) % ROT_MODES.length]));
$('optBase').addEventListener('change', e => { S.opt.base = +e.target.value; renderTables(); renderSelUI(); renderInfo(); requestDraw(); });

// testi statici (data-i18n*) e parti generate dal codice, presi da TXT
function applyTexts() {
  document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach(e => { e.title = t(e.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-ph]').forEach(e => { e.placeholder = t(e.dataset.i18nPh); });
  // etichette delle dimensioni: conserva i valori già digitati ma non ancora applicati
  const cur = [...document.querySelectorAll('#dims input')].map(i => +i.value);
  renderDimInputs(+$('order').value, cur);
  renderTables(); renderSelUI(); renderInfo(); renderOpList();
  setMsg(lastMsg.text, lastMsg.bad); setTxtErr(lastTxtErr);
  renderViewBtn(); renderSnapBtn(); renderSheets();
}
// passaggio grafico ⇄ valori: la schermata dei valori copre il grafico, che resta sotto e si aggiorna
const ICON_TABLE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15"/></svg>';
const ICON_CUBE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>';
function renderViewBtn() {
  const onValues = !$('valView').hidden;
  $('viewToggle').innerHTML = (onValues ? ICON_CUBE : ICON_TABLE) + `<span>${t(onValues ? 'viewGraph' : 'viewValues')}</span>`;
}
$('viewToggle').addEventListener('click', () => {
  $('valView').hidden = !$('valView').hidden;
  if (S.hover !== null) { S.hover = null; markTableHover(); }
  requestDraw();
  renderViewBtn();
});
// tasto destro: nessun menu contestuale (resta solo nei campi di testo, per copia/incolla)
document.addEventListener('contextmenu', e => {
  if (!e.target.closest('input, textarea, select')) e.preventDefault();
});

// ---------------------------------------------------------------- fogli (fino a MAX_SHEETS tensori)
// ogni foglio ha il proprio tensore, la propria vista, la propria selezione e la propria cronologia
const MAX_SHEETS = 16;
const SHEET_KEYS = ['shape', 'data', 'ids', 'rot', 'zoom', 'sel', 'hist'];
const sheets = [];
let curSheet = 0;
function saveSheet() {
  const sh = sheets[curSheet];
  SHEET_KEYS.forEach(k => { sh[k] = S[k]; });
}
function loadSheet(i) {
  curSheet = i;
  const sh = sheets[i];
  SHEET_KEYS.forEach(k => { S[k] = sh[k]; });
  S.anim = null; S.hover = null; tip.style.display = 'none';
  setMsg(''); setTxtErr('');
  fixSel(); renderAll(); renderSheets();
}
function newSheetState(shape, data) {
  return { shape, data, ids: freshIds(data.length), rot: rotFromYawPitch(...FRONT_VIEW), zoom: 1,
    sel: { mode: 'none', elem: null, free: 0, pair: [0, 1], idx: [0, 0, 0, 0, 0] }, hist: [] };
}
// il cambio di foglio aspetta la fine di eventuali rotazioni animate (che agiscono sulla vista corrente)
function switchSheet(i) {
  spinQueue = spinQueue.then(() => { if (i !== curSheet) { saveSheet(); loadSheet(i); } });
}
function addSheet() {
  if (sheets.length >= MAX_SHEETS) return;
  spinQueue = spinQueue.then(() => {
    saveSheet();
    // nuovo tensore con dati diversi: stessa shape iniziale, valori casuali interi tra −9 e 9
    const shape = [...START.shape];
    const data = range(size(shape)).map(() => Math.floor(Math.random() * 19) - 9);
    sheets.push(newSheetState(shape, data));
    loadSheet(sheets.length - 1);
  });
}
// finestra modale generica: mostra dlg, mette il focus su focusEl, tiene il focus dentro (Tab),
// si chiude con Esc o con un clic fuori. Restituisce close(v); alla chiusura chiama onClose(v).
function openModal(dlg, focusEl, onClose) {
  const prevFocus = document.activeElement;
  dlg.hidden = false;
  requestAnimationFrame(() => dlg.classList.add('open'));
  if (focusEl) focusEl.focus();
  const focusables = () => [...dlg.querySelectorAll('button, input, select')].filter(e => !e.disabled && !e.closest('[hidden]'));
  let closed = false;
  const close = v => {
    if (closed) return; closed = true;
    dlg.classList.remove('open'); dlg.hidden = true;
    document.removeEventListener('keydown', onKey, true);
    dlg.removeEventListener('mousedown', onBackdrop);
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    if (onClose) onClose(v);
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
    else if (e.key === 'Tab') {
      const f = focusables(); if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      const j = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i < 0 || i === f.length - 1 ? 0 : i + 1);
      e.preventDefault(); f[j].focus();
    }
  };
  const onBackdrop = e => { if (e.target === dlg) close(false); };
  document.addEventListener('keydown', onKey, true);
  dlg.addEventListener('mousedown', onBackdrop);
  return close;
}
// finestra di conferma: restituisce una Promise<boolean>; il focus parte da "Annulla" (scelta sicura)
function confirmDialog({ title, body, info, note, warn, ok, cancel }) {
  $('cdTitle').textContent = title;
  $('cdText').textContent = body;
  $('cdInfo').textContent = info || ''; $('cdInfo').hidden = !info;
  $('cdNote').textContent = note || ''; $('cdNote').hidden = !note;
  $('cdWarn').textContent = warn || ''; $('cdWarn').hidden = !warn;
  $('cdOk').textContent = ok; $('cdCancel').textContent = cancel;
  return new Promise(resolve => {
    const close = openModal($('confirmDlg'), $('cdCancel'), resolve);
    $('cdOk').onclick = () => close(true);
    $('cdCancel').onclick = () => close(false);
  });
}
// elimina il foglio corrente (non l'ultimo rimasto); i fogli successivi vengono rinumerati
async function deleteSheet() {
  if (sheets.length <= 1) return;
  const name = 'T' + (curSheet + 1);
  const sh = S.shape;
  const info = name + '  ·  ' + (sh.length ? t('delShape') + ' ' + sh.join('×') : t('delScalar'))
    + '  ·  ' + t('delVals', S.data.length);
  // rinumerazione: "T4 → T3" oppure, se sono più fogli, "T4…T9 → T3…T8"
  const a = curSheet + 2, b = sheets.length;
  const renum = a > b ? '' : a === b ? `T${a} → T${a - 1}` : `T${a}…T${b} → T${a - 1}…T${b - 1}`;
  const ok = await confirmDialog({
    title: t('delTitle', name), body: t('delBody'), info,
    note: renum ? t('delRenum', renum) : '',
    warn: t('delWarn'), ok: t('delOk'), cancel: t('cancel'),
  });
  if (!ok) return;
  spinQueue = spinQueue.then(() => {
    if (sheets.length <= 1) return;
    sheets.splice(curSheet, 1);
    loadSheet(Math.min(curSheet, sheets.length - 1));
  });
}
$('delSheet').addEventListener('click', deleteSheet);
function renderSheets() {
  const del = $('delSheet');
  del.disabled = sheets.length <= 1;
  del.title = t('delTensor'); del.setAttribute('aria-label', t('delTensor'));
  const box = $('sheets'); box.innerHTML = '';
  sheets.forEach((_, i) => {
    const b = document.createElement('button');
    b.textContent = 'T' + (i + 1);
    b.classList.toggle('active', i === curSheet);
    b.addEventListener('click', () => switchSheet(i));
    box.appendChild(b);
  });
  if (sheets.length < MAX_SHEETS) {
    const add = document.createElement('button');
    add.className = 'add'; add.textContent = '+';
    add.title = t('addTensor'); add.setAttribute('aria-label', t('addTensor'));
    add.addEventListener('click', addSheet);
    box.appendChild(add);
  }
}

// ---------------------------------------------------------------- operazioni tra due tensori (→ nuovo foglio)
// tensore di un foglio: per il foglio corrente lo stato vivo S, per gli altri quello salvato
const sheetT = i => i === curSheet ? { shape: S.shape, data: S.data } : { shape: sheets[i].shape, data: sheets[i].data };
// broadcasting NumPy: assi allineati a destra, ciascuno uguale oppure 1
function broadcastShape(s1, s2) {
  const n = Math.max(s1.length, s2.length), out = [];
  for (let k = 0; k < n; k++) {
    const a = s1[s1.length - n + k] ?? 1, b = s2[s2.length - n + k] ?? 1;
    if (a !== b && a !== 1 && b !== 1) fail('errBroadcast', shapeStr(s1), shapeStr(s2));
    out.push(Math.max(a, b));
  }
  return out;
}
// indice in un tensore di shape sh a partire dall'indice (già broadcast) io di un tensore di ordine maggiore
function bIdx(io, sh) { const off = io.length - sh.length; return sh.map((d, k) => d === 1 ? 0 : io[off + k]); }
function checkResult(sh) {
  if (sh.length > MAXO) fail('errResOrder', sh.length);
  if (sh.some(d => d > MAXD)) fail('errResDim', MAXD);
  if (size(sh) > MAXN) fail('errMaxElems', MAXN);
}
// calcola l'operazione; con dry = true verifica soltanto e restituisce la shape del risultato
function binCompute(op, A, B, axA, axB, dry) {
  const sa = A.shape, sb = B.shape;
  if (op === 'add' || op === 'sub' || op === 'mul') {
    const sh = broadcastShape(sa, sb); checkResult(sh);
    if (dry) return { shape: sh };
    const f = op === 'add' ? (x, y) => x + y : op === 'sub' ? (x, y) => x - y : (x, y) => x * y;
    const data = range(size(sh)).map(g => { const io = unravel(g, sh);
      return f(A.data[ravel(bIdx(io, sa), sa)], B.data[ravel(bIdx(io, sb), sb)]); });
    return { shape: sh, data };
  }
  if (op === 'outer') {
    const sh = [...sa, ...sb]; checkResult(sh);
    if (dry) return { shape: sh };
    const NB = B.data.length;
    return { shape: sh, data: range(A.data.length * NB).map(g => A.data[Math.floor(g / NB)] * B.data[g % NB]) };
  }
  if (op === 'matmul') {
    if (!sa.length || !sb.length) fail('errMatScalar');
    // vettori promossi a matrici (1, k) e (k, 1), poi l'asse aggiunto viene tolto (come NumPy)
    const pa = sa.length === 1 ? [1, sa[0]] : sa, pb = sb.length === 1 ? [sb[0], 1] : sb;
    const k1 = pa[pa.length - 1], k2 = pb[pb.length - 2];
    if (k1 !== k2) fail('errMatInner', k1, k2);
    const batch = broadcastShape(pa.slice(0, -2), pb.slice(0, -2));
    const m = pa[pa.length - 2], n = pb[pb.length - 1];
    const full = [...batch, m, n];
    const sh = [...batch, ...(sa.length === 1 ? [] : [m]), ...(sb.length === 1 ? [] : [n])];
    checkResult(sh);
    if (dry) return { shape: sh };
    const data = range(size(full)).map(g => {
      const io = unravel(g, full), bi = io.slice(0, -2), i = io[io.length - 2], j = io[io.length - 1];
      const ia = bIdx(bi, pa.slice(0, -2)), ib = bIdx(bi, pb.slice(0, -2));
      let acc = 0;
      for (let k = 0; k < k1; k++) acc += A.data[ravel([...ia, i, k], pa)] * B.data[ravel([...ib, k, j], pb)];
      return acc;
    });
    return { shape: sh, data };
  }
  // dot: contrazione di un asse di A con un asse di B (np.tensordot(A, B, axes=([axA], [axB])))
  if (!sa.length || !sb.length) fail('errDotScalar');
  if (sa[axA] !== sb[axB]) fail('errDotLen', sa[axA], sb[axB]);
  const ra = sa.filter((_, k) => k !== axA), rb = sb.filter((_, k) => k !== axB), sh = [...ra, ...rb];
  checkResult(sh);
  if (dry) return { shape: sh };
  const data = range(size(sh)).map(g => {
    const io = unravel(g, sh), ia = io.slice(0, ra.length), ib = io.slice(ra.length);
    let acc = 0;
    for (let k = 0; k < sa[axA]; k++) {
      const fa = [...ia.slice(0, axA), k, ...ia.slice(axA)], fb = [...ib.slice(0, axB), k, ...ib.slice(axB)];
      acc += A.data[ravel(fa, sa)] * B.data[ravel(fb, sb)];
    }
    return acc;
  });
  return { shape: sh, data };
}
// formula in notazione con indici, per l'anteprima e il messaggio
function binFormula(op, sa, sb, axA, axB, res) {
  const L = letters(res.length);
  const Y = res.length ? `Y[${L.join(', ')}]` : 'Y';
  const sym = { add: '+', sub: '−', mul: '·' }[op];
  if (sym) {
    const ref = (sh) => sh.length ? `[${sh.map((d, k) => L[res.length - sh.length + k]).join(', ')}]` : '';
    return `${Y} = A${ref(sa)} ${sym} B${ref(sb)}`;
  }
  if (op === 'outer') return `${Y} = A[${L.slice(0, sa.length).join(', ')}] · B[${L.slice(sa.length).join(', ')}]`;
  if (op === 'matmul') {
    const pa = sa.length === 1, pb = sb.length === 1;
    const bl = L.slice(0, res.length - (pa ? 0 : 1) - (pb ? 0 : 1));
    const i = pa ? null : L[bl.length], j = pb ? null : L[bl.length + (pa ? 0 : 1)];
    const ab = sa.length > 2 ? bl.slice(bl.length - (sa.length - 2)) : [], bb = sb.length > 2 ? bl.slice(bl.length - (sb.length - 2)) : [];
    const ai = [...ab, ...(i ? [i] : []), 'k'], bi = [...bb, 'k', ...(j ? [j] : [])];
    return `${Y} = Σ_k A[${ai.join(', ')}] · B[${bi.join(', ')}]`;
  }
  const ra = sa.length - 1, la = L.slice(0, ra), lb = L.slice(ra);
  const ai = [...la.slice(0, axA), 'k', ...la.slice(axA)], bi = [...lb.slice(0, axB), 'k', ...lb.slice(axB)];
  return `${Y} = Σ_k A[${ai.join(', ')}] · B[${bi.join(', ')}]`;
}
function fillSelect(sel, opts, val) {
  sel.innerHTML = '';
  opts.forEach(([v, txt]) => { const o = document.createElement('option'); o.value = v; o.textContent = txt; sel.appendChild(o); });
  sel.value = String(val);
}
// operazione tra due fogli: verifica + calcolo (il risultato andrà in un nuovo foglio)
function planBin(op, st) {
  if (sheets.length >= MAX_SHEETS) fail('errSheetsFull', MAX_SHEETS);
  const A = sheetT(st.a), B = sheetT(st.b);
  const r = binCompute(op, A, B, st.axA, st.axB, false);
  const na = 'T' + (st.a + 1), nb = 'T' + (st.b + 1);
  return { op, r, na, nb,
    head: `A = ${na}, B = ${nb}\nshape ${shapeStr(A.shape)} , ${shapeStr(B.shape)} → ${shapeStr(r.shape)}\n` +
      binFormula(op, A.shape, B.shape, st.axA, st.axB, r.shape) };
}
function applyBin(p) {
  spinQueue = spinQueue.then(() => {
    if (sheets.length >= MAX_SHEETS) { setMsg(() => t('errSheetsFull', MAX_SHEETS), true); return; }
    saveSheet();
    sheets.push(newSheetState(p.r.shape, p.r.data));
    loadSheet(sheets.length - 1);
    const nc = 'T' + sheets.length;
    setMsg(() => t('binResult', p.na, p.nb, nc) + '\n' + p.head.split('\n').slice(1).join('\n') + '\n' + t('binMsg')[p.op]);
  });
}

// ---- controlli dei popup: ciascuno legge e scrive st[k] e aggiorna l'anteprima
function fRow(label, ...ctls) {
  const r = document.createElement('div'); r.className = 'odrow';
  const l = document.createElement('label'); l.textContent = label; r.appendChild(l);
  const c = document.createElement('div'); c.className = 'odctl'; ctls.forEach(x => c.appendChild(x)); r.appendChild(c);
  return r;
}
function fInput(st, k, ph) {
  const i = document.createElement('input'); i.value = st[k]; i.placeholder = ph || ''; i.dataset.k = k; i.spellcheck = false;
  i.addEventListener('input', () => { st[k] = i.value; opPreview(); });
  i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('odOk').click(); } });
  return i;
}
function fSelect(st, k, opts, onChange) {
  const s = document.createElement('select'); s.dataset.k = k;
  fillSelect(s, opts, st[k]);
  s.addEventListener('change', () => { st[k] = +s.value; if (onChange) onChange(); else opPreview(); });
  return s;
}
function fSeg(st, k, opts) {
  const seg = document.createElement('div'); seg.className = 'seg';
  opts.forEach(([v, txt], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.classList.toggle('on', st[k] === v);
    if (i === 0) b.dataset.k = k;
    b.addEventListener('click', () => { st[k] = v; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); opPreview(); });
    seg.appendChild(b);
  });
  return seg;
}
// campi comuni alle operazioni tra due tensori: A, B e (per la contrazione) gli assi
function binBody(op, st) {
  const shOpts = range(sheets.length).map(i => [i, `T${i + 1}   ${shapeStr(sheetT(i).shape)}`]);
  const rows = [
    fRow(t('fA'), fSelect(st, 'a', shOpts, () => { st.axA = null; renderOpBody(); opPreview(); })),
    fRow(t('fB'), fSelect(st, 'b', shOpts, () => { st.axB = null; renderOpBody(); opPreview(); })),
  ];
  if (op === 'dot') {
    const A = sheetT(st.a).shape, B = sheetT(st.b).shape;
    // assi predefiniti: l'ultimo di A e il primo di B (come nel prodotto matriciale)
    if (st.axA === null || st.axA >= A.length) st.axA = Math.max(0, A.length - 1);
    if (st.axB === null || st.axB >= B.length) st.axB = 0;
    const axOpts = (w, sh) => range(sh.length).map(a => [a, `${a} (${axL(a, sh.length)}) · ${sh[a]}`]);
    rows.push(fRow(t('fAxA'), fSelect(st, 'axA', axOpts('A', A))));
    rows.push(fRow(t('fAxB'), fSelect(st, 'axB', axOpts('B', B))));
  }
  return rows;
}
// scelte ricordate tra un'apertura e l'altra dei popup delle operazioni tra tensori
const binMem = { a: 0, b: 0 };
const binInit = () => {
  const ok = i => i < sheets.length;
  return { a: ok(binMem.a) ? binMem.a : curSheet, b: ok(binMem.b) ? binMem.b : curSheet, axA: null, axB: null };
};
const binDef = (sym, np) => ({ g: 'b', sym, np, init: binInit });
// tutte le operazioni: g = 'u' (tensore corrente) o 'b' (tra due tensori → nuovo foglio)
const OPDEFS = {
  perm: { g: 'u', sym: '⇄', np: 'X.transpose(…)',
    init: () => ({ s: range(S.shape.length).reverse().join(', ') }),
    body: st => [fRow(t('fPerm'), fInput(st, 's', t('permPh')))], plan: st => planPerm(st.s) },
  reshape: { g: 'u', sym: '▦', np: 'X.reshape(…)',
    init: () => ({ s: S.shape.join(', ') }),
    body: st => [fRow(t('fShape'), fInput(st, 's', t('reshPh')))], plan: st => planReshape(st.s) },
  expand: { g: 'u', sym: '+1', np: 'np.expand_dims(X, a)',
    init: () => ({ a: 0 }),
    body: st => [fRow(t('fPos'), fSelect(st, 'a', range(S.shape.length + 1).map(a => [a, t('axis', a)])))],
    plan: st => planExpand(st.a) },
  squeeze: { g: 'u', sym: '−1', np: 'X.squeeze()',
    init: () => ({}), body: () => [], plan: () => planSqueeze() },
  bcast: { g: 'u', sym: '⇶', np: 'np.broadcast_to(X, …)',
    init: () => ({ s: [2, ...S.shape].slice(0, MAXO).join(', ') }),
    body: st => [fRow(t('fTarget'), fInput(st, 's', t('bcastPh')))], plan: st => planBcast(st.s) },
  reduce: { g: 'u', sym: 'Σ', np: 'X.sum / mean / max…(axis=a)',
    init: () => ({ a: Math.max(0, S.shape.length - 1), fn: 'sum', keep: false }),
    body: st => S.shape.length ? [
      fRow(t('fAxis'), fSelect(st, 'a', range(S.shape.length).map(a => [a, t('axis', a)]))),
      fRow(t('fRed'), fSeg(st, 'fn', ['sum', 'mean', 'max', 'min', 'prod'].map(f => [f, f]))),
      fRow(t('fKeep'), fSeg(st, 'keep', [[false, t('no')], [true, t('yes')]])),
    ] : [],
    plan: st => planReduce(st.a, st.fn, st.keep) },
  outerV: { g: 'u', sym: '⊗v', np: 'np.multiply.outer',
    init: () => ({ s: '2, 3', left: false }),
    body: st => [fRow(t('fV'), fInput(st, 's', t('outPh'))), fRow(t('fSide'), fSeg(st, 'left', [[true, 'v ⊗ X'], [false, 'X ⊗ v']]))],
    plan: st => planOuterV(st.s, st.left) },
  matmul: binDef('@', 'A @ B'),
  add: binDef('+', 'A + B'),
  sub: binDef('−', 'A - B'),
  mul: binDef('⊙', 'A * B'),
  outer: binDef('⊗', 'np.multiply.outer(A, B)'),
  dot: binDef('Σₖ', 'np.tensordot(A, B, axes=…)'),
};
Object.entries(OPDEFS).forEach(([k, d]) => {
  if (d.g === 'b') { d.body = st => binBody(k, st); d.plan = st => planBin(k, st); }
});
// elenco delle voci nella barra laterale
function renderOpList() {
  document.querySelectorAll('.oplist').forEach(box => {
    box.innerHTML = '';
    Object.entries(OPDEFS).filter(([, d]) => d.g === box.dataset.group).forEach(([k, d]) => {
      const b = document.createElement('button'); b.className = 'opitem'; b.dataset.op = k;
      b.innerHTML = '<span class="osym"></span><span class="otxt"><span class="oname"></span><span class="onp"></span></span><span class="ochev">›</span>';
      b.querySelector('.osym').textContent = d.sym;
      b.querySelector('.oname').textContent = t('opNames')[k];
      b.querySelector('.onp').textContent = d.np;
      b.addEventListener('click', () => openOp(k));
      box.appendChild(b);
    });
  });
}
// popup dei dettagli
let opDlg = null;   // { key, def, st, close }
function openOp(key) {
  const def = OPDEFS[key], st = def.init();
  opDlg = { key, def, st };
  $('odSym').textContent = def.sym;
  $('odTitle').textContent = t('opNames')[key];
  $('odNp').textContent = def.np;
  $('odDesc').textContent = t('opDescs')[key];
  $('odCtx').textContent = def.g === 'u' ? t('opOn', 'T' + (curSheet + 1), shapeStr(S.shape)) : t('opsBinaryHint');
  $('odOk').textContent = t(def.g === 'u' ? 'opApply' : 'opCompute');
  $('odCancel').textContent = t('cancel');
  renderOpBody(); opPreview();
  const first = $('odBody').querySelector('input, select, button') || $('odOk');
  opDlg.close = openModal($('opDlg'), first, () => { opDlg = null; });
  if (first.select) first.select();
}
function renderOpBody() {
  const k = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
  const body = $('odBody'); body.innerHTML = '';
  opDlg.def.body(opDlg.st).forEach(e => body.appendChild(e));
  if (k) { const e = body.querySelector(`[data-k="${k}"]`); if (e) e.focus(); }
}
function opPreview() {
  const prev = $('odPrev');
  try {
    const p = opDlg.def.plan(opDlg.st);
    prev.textContent = p.head; prev.classList.remove('bad'); $('odOk').disabled = false;
    return p;
  } catch (err) {
    prev.textContent = errText(err); prev.classList.add('bad'); $('odOk').disabled = true;
    return null;
  }
}
$('odOk').addEventListener('click', () => {
  if (!opDlg) return;
  const p = opPreview(); if (!p) return;
  const { def, st, close } = opDlg;
  if (def.g === 'b') { binMem.a = st.a; binMem.b = st.b; }
  close(true);
  if (def.g === 'u') applyPlan(p); else applyBin(p);
});
$('odCancel').addEventListener('click', () => { if (opDlg) opDlg.close(false); });

// ---------------------------------------------------------------- avvio
S.shape = [...START.shape]; S.data = [...START.data]; S.ids = freshIds(S.data.length);
sheets.push(newSheetState(S.shape, S.data));
sheets[0].ids = S.ids;
SHEET_KEYS.forEach(k => { S[k] = sheets[0][k]; });
new ResizeObserver(resize).observe($('stage'));
renderAll(); renderSheets();
applyTexts();
