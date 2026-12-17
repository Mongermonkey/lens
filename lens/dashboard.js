'use strict';
/* LENS — dashboard: la pagina iniziale, con tutte le parti dell'app.
   Un blocco per ogni parte del corso e uno per ogni strumento di sperimentazione libera, uno di fianco all'altro.
   Una parte con un solo capitolo è un blocco che apre direttamente quel capitolo.
   Parti e capitoli vengono da lessons/course.json: un capitolo nuovo compare qui da solo ("desc" è la sua descrizione, facoltativa).
   "group" è il percorso a cui appartiene il capitolo: dentro il blocco è una sottosezione che si apre e si chiude (facoltativo).
   Gli strumenti di sperimentazione libera sono elencati in FREE_TOOLS.
   Ogni blocco porta a una pagina con il suo indirizzo (#/teoria/…, #/pratica/…, #/sperimenta-tensori, #/sperimenta-reti-neurali; la dashboard è #/):
   la freccia indietro del browser torna alla pagina precedente. Passando da una card all'altra l'indirizzo cambia
   senza aggiungere voci alla cronologia: "indietro" esce dalle lezioni, non le ripercorre una per una.
   La dashboard copre la modalità aperta senza chiuderla (classe "home" di <body>, vedi dashboard.css).
   Usa da app.js: $; da lessons.js: L, CARDS, LESSON_CHAPTERS, store, setMode, goCard, stopPlay, lt; da network.js: setFree. */
const FREE_TOOLS = [
  { free: 'tensor', route: 'sperimenta-tensori', icon: 'tensori', title: 'Sperimenta con i tensori', desc: 'Crea tensori fino all\'ordine 5, modificane i valori e guarda in 3D l\'effetto di ogni operazione.' },
  { free: 'net', route: 'sperimenta-reti-neurali', icon: 'reti-neurali', title: 'Sperimenta con le reti neurali', desc: 'Costruisci una rete, cambia pesi, bias e ingressi e segui i calcoli.' },
];
// icone, per id di capitolo; un capitolo senza icona usa quella di "default"
const DASH_ICONS = (() => {
  const sq = (x, y, o = 1, s = 9) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="currentColor" opacity="${o}"/>`;
  const grid = (x0, y0, n, o) => Array.from({ length: n * n }, (_, i) => sq(x0 + i % n * 11, y0 + Math.floor(i / n) * 11, o)).join('');
  const line = d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="4.5" fill="currentColor"/>`;
  const inp = [10, 30], hid = [6, 20, 34];
  return {
    intro: sq(2, 24) + sq(15, 13) + sq(15, 24) + sq(28, 2) + sq(28, 13) + sq(28, 24),
    vettori: sq(15, 4) + sq(15, 15) + sq(15, 26),
    matrici: grid(4, 4, 3, 1),
    tensori: grid(15, 2, 2, .3) + grid(9, 8, 2, .55) + grid(3, 14, 2, 1),
    'reti-neurali': `<g opacity=".4" stroke="currentColor" stroke-width="1.5">${inp.flatMap(a => hid.map(b => `<line x1="6" y1="${a}" x2="20" y2="${b}"/>`)).join('')}${hid.map(b => `<line x1="20" y1="${b}" x2="34" y2="20"/>`).join('')}</g>`
      + inp.map(y => dot(6, y)).join('') + hid.map(y => dot(20, y)).join('') + dot(34, 20),
    pytorch: line('M12 10 L3 20 L12 30 M28 10 L37 20 L28 30 M23 7 L17 33'),
    default: line('M8 6 H32 V34 H8 Z M14 14 H26 M14 20 H26 M14 26 H21'),
  };
})();

const dashEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function dashCard(icon, title, desc, href) {
  const b = dashEl('a', 'dcard'); b.href = href;
  const ic = dashEl('span', 'dicon'); ic.setAttribute('aria-hidden', 'true');
  ic.innerHTML = `<svg viewBox="0 0 40 40">${Object.hasOwn(DASH_ICONS, icon) ? DASH_ICONS[icon] : DASH_ICONS.default}</svg>`;
  const tx = dashEl('span', 'dtext'); tx.append(dashEl('b', '', title));
  if (desc) tx.append(dashEl('span', 'ddesc', desc));
  b.append(ic, tx);
  return b;
}
// capitolo: apre la prima card non ancora vista (la prima di tutte se sono tutte viste)
function dashChapter(ch, ci) {
  const cards = CARDS.map((c, i) => ({ c, i })).filter(o => o.c.ch === ci), n = cards.length;
  if (!n) return null;
  const seen = cards.filter(o => L.seen.has(o.c.id)).length, next = cards.find(o => !L.seen.has(o.c.id)) || cards[0];
  const b = dashCard(ch.id, ch.title, ch.desc, cardRoute(next.c));
  const p = dashEl('span', 'dprog'), bar = dashEl('span', 'dbar'), fill = dashEl('i'); fill.style.width = seen / n * 100 + '%'; bar.append(fill);
  p.append(bar, dashEl('span', 'dcount', seen === n ? (n === 1 ? 'vista ✓' : 'tutte viste ✓') : `${seen} di ${n} ${n === 1 ? 'vista' : 'viste'}`));
  b.append(p);
  return b;
}
// sottosezione di un blocco: si apre e si chiude; quelle chiuse restano chiuse anche riaprendo l'app
const CLOSED_KEY = 'tml.dashClosed';
function dashGroup(part, name, cards) {
  const key = part + '/' + name, d = dashEl('details', 'dsub'); d.open = !store.get(CLOSED_KEY, []).includes(key);
  d.append(dashEl('summary', '', name), ...cards);
  d.addEventListener('toggle', () => { const rest = store.get(CLOSED_KEY, []).filter(k => k !== key); store.set(CLOSED_KEY, d.open ? rest : [...rest, key]); });
  return d;
}
function renderDash() {
  const box = $('dash'), wrap = dashEl('div', 'dashwrap'); box.innerHTML = '';
  if (CARDS.length) {
    const c = CARDS[L.cur], started = L.seen.size > 0;
    const r = dashEl('div', 'dresume'), tx = dashEl('div');
    tx.append(dashEl('span', 'dwhere', started ? `Ultima lezione aperta · ${LESSON_CHAPTERS[c.ch].title}` : 'Si comincia da qui'), dashEl('b', '', c.title));
    const go = dashEl('a', 'dgo', started ? 'Riprendi' : 'Inizia'); go.href = cardRoute(c);
    r.append(tx, go); wrap.append(r);
  }
  const blocks = [];
  if (!CARDS.length) blocks.push(dashEl('p', 'err', lt('loadErr')));
  for (const part of new Set(LESSON_CHAPTERS.map(ch => ch.part))) {
    const items = LESSON_CHAPTERS.map((ch, i) => ({ group: ch.group, card: ch.part === part ? dashChapter(ch, i) : null })).filter(o => o.card);
    if (items.length < 2) { blocks.push(...items.map(o => o.card)); continue; }
    const body = [...new Set(items.map(o => o.group))].flatMap(g => { const cards = items.filter(o => o.group === g).map(o => o.card); return g ? [dashGroup(part, g, cards)] : cards; });
    const p = dashEl('section', 'dpanel'); p.append(dashEl('h2', '', part), ...body); blocks.push(p);
  }
  const grid = dashEl('div', 'dblocks');
  grid.append(...blocks, ...FREE_TOOLS.map(f => dashCard(f.icon, f.title, f.desc, '#/' + f.route)));
  wrap.append(grid); box.append(wrap);
}

// ---------------------------------------------------------------- pagine e indirizzi
const routeSlug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const cardRoute = c => `#/${routeSlug(c.part)}/${c.id}`;   // blocco della dashboard + card
const pageTitle = s => { document.title = s ? s + ' · LENS' : 'LENS'; };
// chiamata da goCard: l'indirizzo segue la card aperta, senza nuove voci nella cronologia
function cardOpened(card) {
  if (location.hash !== cardRoute(card)) history.replaceState(null, '', cardRoute(card));
  pageTitle(card.title);
}
function showDash() {
  stopPlay(); tocOpen(false); pageTitle('');
  renderDash(); document.body.classList.add('home'); $('dash').scrollTop = 0;
}
const hideDash = () => document.body.classList.remove('home');
function openLearn(i) {
  hideDash();
  if (L.mode !== 'learn') { L.cur = i; setMode('learn'); }
  else if (i !== L.cur) goCard(i);
  else cardOpened(CARDS[i]);
}
function openFree(f) {
  hideDash(); pageTitle(f.title); setFree(f.free); setMode('free');
}
// mostra la pagina dell'indirizzo corrente; un indirizzo che non esiste porta alla dashboard
function openRoute() {
  if (document.querySelector('.dlg:not([hidden])')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));   // una finestra aperta si annulla
  let p = location.hash.replace(/^#\/?/, ''); try { p = decodeURIComponent(p); } catch (e) { /* ignora */ }
  const tool = FREE_TOOLS.find(f => f.route === p); if (tool) return openFree(tool);
  const id = p.slice(p.indexOf('/') + 1), i = id && L.resolve ? CARDS.findIndex(c => c.id === L.resolve(id)) : -1;
  if (i >= 0) return openLearn(i);
  if (p) history.replaceState(null, '', '#/');
  showDash();
}
// avvio: l'indirizzo dice quale pagina aprire, quindi ricaricando si resta dov'eri
function startPage() { addEventListener('hashchange', openRoute); openRoute(); }
$('homeBtn').addEventListener('click', () => { location.hash = '#/'; });
