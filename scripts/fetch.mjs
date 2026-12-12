// אוסף כותרות, תקצירים קצרים וקישורים מערוצי העדכונים הרשמיים. הטקסט המלא של הכתבות לא נשמר.
import { readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../site/data.json', import.meta.url);
const LIVE = process.env.LIVE_URL;
const KEEP_DAYS = 4, MAX = 700, EXCERPT = 140;

const NAMED = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•' };
const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
const clean = s => decode(decode(String(s ?? '').replace(/<!\[CDATA\[|\]\]>/g, '')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const shorten = s => {
  s = clean(s).replace(/\s*(The post|הפוסט) .*$/, '');
  return s.length <= EXCERPT ? s : s.slice(0, EXCERPT).replace(/\s+\S*$/, '').replace(/[\s,;:•–-]+$/, '') + '…';
};
const safeUrl = u => { try { const x = new URL(clean(u)); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };

// שעון ישראל -> זמן אוניברסלי, כולל שעון קיץ
const fromIsrael = (y, mo, d, h, mi, s) => {
  const guess = Date.UTC(y, mo, d, h, mi, s);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(guess).map(x => [x.type, +x.value]));
  return guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess);
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CATS = [
  ['ביטחון', /ביטחו|בטחו|צבא/],
  ['פוליטי', /פוליטי|מדיני|political/],
  ['עולם התורה', /חרדי|מגזר|מדרש|יהדות|היהודי|פרשת|הלכה|מוסר|ישיבות|חצרות|קהילות|דיין האמת|שיעורי|ultra-orthodox|chassidim|beit-hamidrash/],
  ['בעולם', /בעולם|in-the-world/],
  ['כלכלה וצרכנות', /כלכל|צרכנות|נדל|היי-טק|רכב|תחבורה|consumption/],
  ['בארץ', /בארץ|משפט|משטרה|מקומי|בריאות|מזג|בני ברק|ירושלים|בית שמש/],
];
const category = names => (CATS.find(([, re]) => names.some(n => re.test(n))) ?? ['כללי'])[0];
const isAd = names => names.some(n => /תוכן שיווקי|תוכן מקודם/.test(n));

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; HeadlinesReader/1.0)' }, signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
}
const items = xml => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
const tag = (x, n) => x.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`))?.[1] ?? '';

// אתרים על וורדפרס: ממשק הקריאה הציבורי
async function wordpress(source, base) {
  const fields = 'id,link,date_gmt,title,excerpt,_links,_embedded';
  const posts = await (await get(`${base}/wp-json/wp/v2/posts?per_page=40&_embed=wp:featuredmedia,author,wp:term&_fields=${fields}`)).json();
  return posts.map(p => {
    const e = p._embedded ?? {}, m = e['wp:featuredmedia']?.[0], z = m?.media_details?.sizes ?? {};
    const terms = (e['wp:term'] ?? []).flat();
    return {
      source, url: p.link, time: Date.parse(p.date_gmt + 'Z'), title: p.title?.rendered, text: p.excerpt?.rendered,
      image: (z['hm-card-lg'] ?? z.medium_large ?? z.large ?? z.full)?.source_url ?? m?.source_url, author: e.author?.[0]?.name,
      cats: terms.filter(t => t.taxonomy === 'category').map(t => clean(t.name)), tags: terms.filter(t => t.taxonomy === 'post_tag').map(t => t.name),
    };
  });
}
async function emess() {
  const posts = await (await get('https://www.emess.co.il/wp-json/wp/v2/posts?per_page=50')).json();
  return posts.map(p => {
    const d = p.date.match(/\d+/g).map(Number);
    return {
      source: 'emess', url: 'https://www.emess.co.il' + p.final_slug, time: fromIsrael(d[0], d[1] - 1, d[2], d[3], d[4], d[5] || 0),
      title: p.title?.rendered, text: p.excerpt?.rendered, author: p.author,
      image: String(p.featured_image || '').replace('/wp-content/uploads/', '/resize/800x450/uploads/'),
      cats: (p.cat_info ?? []).map(c => c.name), tags: (p.tags ?? []).map(t => t.name),
    };
  });
}
async function kore() {
  return items(await (await get('https://www.kore.co.il/rss')).text()).map(x => {
    const d = tag(x, 'pubDate').match(/(\d+) (\w{3}) (\d{4}) (\d+):(\d+):(\d+)/);
    return {
      source: 'kore', url: clean(tag(x, 'link')).split('?')[0], time: d ? fromIsrael(+d[3], MONTHS.indexOf(d[2]), +d[1], +d[4], +d[5], +d[6]) : NaN,
      title: tag(x, 'title'), text: tag(x, 'description'), image: tag(x, 'picture'), author: tag(x, 'author'), cats: [clean(tag(x, 'category'))], tags: [],
    };
  });
}
async function babli() {
  return items(await (await get('https://www.babli.co.il/feed')).text()).map(x => {
    const url = clean(tag(x, 'link'));
    const img = x.match(/<enclosure[^>]*url="([^"]+)"/)?.[1] ?? '';
    return {
      source: 'babli', url, time: Date.parse(tag(x, 'pubDate')), title: tag(x, 'title'), text: tag(x, 'description'), author: tag(x, 'dc:creator'),
      image: img.replace('images.babli.co.il/', 'images.babli.co.il/cdn-cgi/image/format=webp,fit=contain,width=900/'), cats: [url.split('/')[3] ?? ''], tags: [],
    };
  });
}

const SOURCES = {
  jdn: () => wordpress('jdn', 'https://www.jdn.co.il'),
  emess,
  hm: () => wordpress('hm', 'https://hm-news.co.il'),
  kore, babli,
};

async function previous() {
  if (!LIVE) return readFile(OUT, 'utf8').then(JSON.parse).catch(() => ({ articles: [] }));
  const r = await fetch(`${LIVE}?t=${Date.now()}`, { signal: AbortSignal.timeout(30000) });
  if (r.status === 404) return { articles: [] };
  if (!r.ok) throw new Error(`הנתונים הקודמים לא נקראו: ${r.status}`);
  return r.json();
}

const now = Date.now(), old = await previous(), map = new Map(old.articles.map(a => [a.url, a])), status = {};
const results = await Promise.allSettled(Object.values(SOURCES).map(f => f()));
Object.keys(SOURCES).forEach((id, i) => {
  const r = results[i];
  if (r.status === 'rejected') { status[id] = 0; console.error(`✗ ${id}: ${r.reason}`); return; }
  let n = 0;
  for (const a of r.value) {
    const url = safeUrl(a.url), title = clean(a.title);
    if (!url || !title || !Number.isFinite(a.time) || isAd(a.cats)) continue;
    n++;
    map.set(url, { source: id, url, title, text: shorten(a.text), image: safeUrl(a.image), author: clean(a.author), time: Math.min(a.time, now), cat: category(a.cats), tags: a.tags.map(clean).filter(Boolean).slice(0, 6) });
  }
  status[id] = n; console.log(`✓ ${id}: ${n}`);
});
if (!Object.values(status).some(Boolean)) throw new Error('אף מקור לא נקרא');
const articles = [...map.values()].filter(a => now - a.time < KEEP_DAYS * 864e5).sort((a, b) => b.time - a.time).slice(0, MAX);
await writeFile(OUT, JSON.stringify({ updated: now, status, articles }));
console.log(`סה"כ ${articles.length}`);
