const SITES = {
  jdn: ['JDN', '#c0392b'], emess: ['אמס', '#2471a3'], hm: ['המחדש', '#d68910'], kore: ['כל רגע', '#7d3c98'], babli: ['בבלי', '#1e8449'],
};
const CATS = ['פוליטי', 'ביטחון', 'בארץ', 'בעולם', 'עולם התורה', 'כלכלה וצרכנות', 'כללי'];
const $ = id => document.getElementById(id);
const state = { cat: '', site: '', q: '', shown: 24 };
let all = [], updated = 0;

// כל הטקסטים נכנסים כטקסט בלבד, לא כקוד
function el(name, props = {}, ...kids) {
  const n = document.createElement(name);
  for (const [k, v] of Object.entries(props)) k in n && k !== 'style' ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter(k => k != null && k !== ''));
  return n;
}
const tz = { timeZone: 'Asia/Jerusalem' };
const day = t => new Intl.DateTimeFormat('en-CA', tz).format(t);
const clock = t => new Intl.DateTimeFormat('he-IL', { ...tz, hour: '2-digit', minute: '2-digit' }).format(t);
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 6e4));
  if (m < 1) return 'עכשיו';
  if (m === 1) return 'לפני דקה';
  if (m < 60) return `לפני ${m} דקות`;
  if (day(t) === day(Date.now())) return `היום, ${clock(t)}`;
  if (day(t) === day(Date.now() - 864e5)) return `אתמול, ${clock(t)}`;
  return `${new Intl.DateTimeFormat('he-IL', { ...tz, day: 'numeric', month: 'long' }).format(t)}, ${clock(t)}`;
}

const STOP = new Set('של על את עם לא זה זו היא הוא הם כי גם או אך רק כל אחרי לפני בין היום אתמול הלילה בלי יותר חדש חדשה צפו תיעוד וידאו נגד ישראל ראש הממשלה שר הרב מול מה מי איך כך עוד'.split(' '));
const stem = w => w.length > 4 ? w.replace(/^[והבלמשכ]/, '') : w;
const words = a => a.words ??= new Set(a.title.replace(/["״'׳]/g, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !STOP.has(w)).map(stem));
function related(a) {
  const best = new Map();
  for (const b of all) {
    if (b.source === a.source || Math.abs(b.time - a.time) > 1296e5) continue;
    let n = 0; for (const w of words(b)) if (words(a).has(w)) n++;
    if (n >= 2 && n > (best.get(b.source)?.n ?? 0)) best.set(b.source, { n, b });
  }
  return [...best.values()].sort((x, y) => y.n - x.n).map(x => x.b);
}

function pic(a, eager) {
  const box = el('span', { className: 'pic' }), name = SITES[a.source][0];
  if (!a.image) { box.append(name); return box; }
  const img = el('img', { alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' });
  img.onerror = () => box.replaceChildren(name);
  img.src = a.image; box.append(img);
  return box;
}
const source = a => [el('span', { className: 'dot', style: `--c:${SITES[a.source][1]}` }), el('strong', {}, SITES[a.source][0])];
const meta = (a, ...more) => el('span', { className: 'meta' }, ...source(a), el('span', {}, ago(a.time)), ...more);
const card = (a, cls = '') => el('button', { className: `card ${cls}`, onclick: () => open(a) }, pic(a, cls === 'lead'),
  el('span', { className: 'body' }, el('h3', {}, a.title), a.text && el('p', {}, a.text), meta(a)));

function open(a) {
  const box = $('story'), more = related(a);
  box.replaceChildren(
    el('button', { className: 'close', ariaLabel: 'סגירה', onclick: () => box.close() }, '×'), pic(a, true),
    el('div', { className: 'story' },
      meta(a, a.author && el('span', {}, `מאת ${a.author}`), el('span', {}, a.cat)),
      el('h2', { id: 'story-title' }, a.title), a.text && el('p', {}, a.text),
      el('a', { className: 'go', href: a.url, target: '_blank', rel: 'noopener' }, `לכתבה המלאה ב${SITES[a.source][0] === 'JDN' ? '-JDN' : `אתר ${SITES[a.source][0]}`}`),
      a.tags.length ? el('div', { className: 'tags' }, ...a.tags.map(t => el('button', { onclick: () => { box.close(); $('q').value = t; set({ q: t, cat: '', site: '' }); } }, t))) : null,
      more.length ? el('div', { className: 'also' }, el('h3', {}, 'באתרים האחרים'), ...more.map(b => el('button', { onclick: () => open(b) }, el('b', {}, b.title), meta(b)))) : null));
  if (!box.open) box.showModal();
  box.scrollTop = 0;
}
$('story').onclick = e => { if (e.target === $('story')) $('story').close(); };

function set(change) { Object.assign(state, { shown: 24 }, change); render(); if (!('q' in change) || change.cat === '') scrollTo(0, 0); }
const grid = list => el('div', { className: 'grid' }, ...list.map(a => card(a)));

function front(list) {
  const fresh = list.slice(0, 40).filter(a => a.image);
  const lead = fresh.map(a => [a, related(a).length]).sort((x, y) => y[1] - x[1] || y[0].time - x[0].time)[0]?.[0] ?? list[0];
  const taken = new Set([lead, ...related(lead)]), side = [], sites = new Set([lead.source]);
  for (const a of fresh) if (side.length < 2 && !taken.has(a) && !sites.has(a.source)) { side.push(a); sites.add(a.source); related(a).forEach(b => taken.add(b)); }
  const used = new Set([lead, ...side]);
  const out = [el('div', { className: 'front' }, card(lead, 'lead'), el('div', { className: 'side' }, ...side.map(a => card(a))),
    el('aside', { className: 'flash' }, el('h2', {}, 'עכשיו בחדשות'), el('ol', {}, ...list.slice(0, 30).map(a => el('li', {},
      el('button', { onclick: () => open(a) }, el('time', {}, clock(a.time)), el('span', {}, el('b', {}, a.title), el('small', {}, SITES[a.source][0]))))))))];
  for (const c of CATS) {
    const part = list.filter(a => a.cat === c && !used.has(a)).slice(0, 4);
    if (part.length) out.push(el('section', {}, el('div', { className: 'head' }, el('h2', {}, c), el('button', { onclick: () => set({ cat: c }) }, 'לכל הכתבות')), grid(part)));
  }
  return out;
}

function render() {
  const pill = (key, value, ...label) => el('button', { ariaPressed: String(state[key] === value), onclick: () => set({ [key]: value }) }, ...label);
  $('cats').replaceChildren(pill('cat', '', 'ראשי'), ...CATS.map(c => pill('cat', c, c)));
  $('sources').replaceChildren(pill('site', '', 'כל האתרים'), ...Object.entries(SITES).map(([id, [n, c]]) => pill('site', id, el('span', { className: 'dot', style: `--c:${c}` }), n)));
  $('updated').textContent = updated ? `עודכן ${ago(updated)}` : '';
  const q = state.q.trim();
  const list = all.filter(a => (!state.site || a.source === state.site) && (!state.cat || a.cat === state.cat) && (!q || [a.title, a.text, a.author, ...a.tags].join(' ').includes(q)));
  if (!list.length) return $('view').replaceChildren(el('p', { className: 'empty' }, 'לא נמצאו כתבות. אפשר לנסות מילה אחרת או לבחור "כל האתרים".'));
  if (!state.cat && !q) return $('view').replaceChildren(...front(list));
  $('view').replaceChildren(el('div', { className: 'head' }, el('h2', {}, q ? `תוצאות עבור "${q}"` : state.cat)), grid(list.slice(0, state.shown)),
    list.length > state.shown ? el('button', { className: 'more', onclick: () => { state.shown += 24; render(); } }, 'עוד כתבות') : '');
}

async function load() {
  try {
    const r = await fetch(`data.json?t=${Math.floor(Date.now() / 6e4)}`);
    if (!r.ok) throw 0;
    const d = await r.json();
    if (d.updated === updated) return;
    updated = d.updated; all = d.articles.filter(a => SITES[a.source]); render();
  } catch { if (!all.length) $('view').replaceChildren(el('p', { className: 'empty' }, 'לא הצלחנו לטעון את הכתבות. כדאי לרענן את העמוד בעוד רגע.')); }
}
$('q').oninput = e => set({ q: e.target.value });
document.querySelector('.brand').onclick = e => { e.preventDefault(); $('q').value = ''; set({ q: '', cat: '', site: '' }); };
$('date').textContent = new Intl.DateTimeFormat('he-IL', { ...tz, weekday: 'long', day: 'numeric', month: 'long' }).format(Date.now());
load(); setInterval(load, 3e5);
