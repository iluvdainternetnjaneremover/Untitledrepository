// Marxists Internet Archive plugin for Pravda (LNReader plugin format).
// SITEMAP is added by build.js from sitemap.json.
const { load } = require('cheerio');
const { fetchApi, fetchText } = require('@libs/fetch');
const { FilterTypes } = require('@libs/filterInputs');
const { NovelStatus } = require('@libs/novelStatus');

const VERSION = '1.0.0';
const SITE = 'https://www.marxists.org';
const PER_PAGE = 60;
const GOOGLE = 'google-search/';
// FAQ, About the Archive, What's New and the Cross-Language Index are left out on purpose.
const SKIP = /^\/(admin|xlang|images|css)\//i;
const PAGE = /(\.html?|\/)$/i;
const FILE = /\.(pdf|epub|mobi|zip|mp3)$/i;

const SECTIONS = {
  selected: { label: 'Selected Marxists', path: 'archive/selected-marxists.htm', match: /^\/(reference\/)?archive\/[^/]+\/(index\.html?)?$/ },
  library: { label: 'Library', path: 'archive/index.htm', match: /^\/(reference\/)?archive\/[^/]+\/(index\.html?)?$/ },
  history: { label: 'History', path: 'history/index.htm', match: /^\/history\/.+/ },
  subjects: { label: 'Subjects', path: 'subject/index.htm', match: /^\/subject\/.+/ },
  encyclopedia: { label: 'Encyclopedia', path: 'glossary/index.htm', match: /^\/glossary\/.+/ },
};
const PERIODICALS = 'glossary/periodicals/archive/index.htm';

const clean = s => (s || '').replace(/\s+/g, ' ').trim();
const title = s => s.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const isMia = u => u.hostname.replace(/^www\./, '') === 'marxists.org';
const toPath = u => u.pathname.replace(/^\/+/, '') + u.search;
const toUrl = path => new URL(/^https?:/.test(path) ? path : SITE + '/' + path.replace(/^\/+/, '')).href;
const googleUrl = term => 'https://www.google.com/search?q=' + encodeURIComponent(term + ' site:marxists.org');

// One request every 1.5 seconds; one retry if the site says to slow down.
let slot = 0;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const cache = {};
async function getPage(address) {
  const url = toUrl(address);
  if (!isMia(new URL(url))) throw new Error('That address is not on marxists.org.');
  if (cache[url] && Date.now() - cache[url].at < 600000) return cache[url];
  const now = Date.now(), at = Math.max(now, slot);
  slot = at + 1500;
  if (at > now) await sleep(at - now);
  let res = await fetchApi(url);
  if (res.status === 429) { await sleep(5000); res = await fetchApi(url); }
  if (!res.ok) throw new Error('marxists.org answered with error ' + res.status + '. Try opening it in WebView.');
  let html = await res.text();
  // Many older pages are not UTF-8.
  if (html.indexOf('�') !== -1) {
    const m = html.match(/charset\s*=\s*["']?([\w.-]+)/i);
    if (m && !/utf-?8/i.test(m[1])) html = (await fetchText(url, undefined, m[1])) || html;
  }
  return (cache[url] = { at: Date.now(), html, url: res.url || url });
}

function open(page) {
  const $ = load(page.html);
  let base = page.url;
  const href = $('base[href]').first().attr('href');
  try { if (href) base = new URL(href, page.url).href; } catch (e) {}
  return { $, base, url: page.url };
}
function resolve(href, base) {
  try {
    const u = new URL(href, base);
    u.hash = '';
    return isMia(u) && !SKIP.test(u.pathname) ? u : null;
  } catch (e) { return null; }
}
function linksIn(doc, test) {
  const out = [], seen = {};
  doc.$('a[href]').each((i, el) => {
    const a = doc.$(el), u = resolve(a.attr('href'), doc.base);
    if (!u || u.href === doc.url || !test(u)) return;
    const path = toPath(u);
    let name = clean(a.text());
    if (!name) { const m = u.pathname.match(/\/archive\/([^/]+)\//); name = m ? title(m[1]) : ''; }
    // "[Full Biography]"-style links stand in for the writer's name.
    if (/^\[.*\]$/.test(name)) { const m = u.pathname.match(/\/archive\/([^/]+)\//); if (m) name = title(m[1]); }
    if (name && !seen[path]) { seen[path] = true; out.push({ name, path }); }
  });
  return out;
}

// The home page's three dropdowns: Select Author, Select Section, Select Periodical.
async function dropdown(kind) {
  const doc = open(await getPage('index.htm'));
  const out = [], seen = {};
  doc.$('select').each((i, el) => {
    const select = doc.$(el);
    const label = clean(select.find('option').first().text() + ' ' + (select.attr('name') || ''));
    if (label.toLowerCase().indexOf(kind) === -1) return;
    select.find('option').each((j, option) => {
      const o = doc.$(option), value = clean(o.attr('value')), name = clean(o.text());
      if (!value || value === '#' || /^select\b/i.test(name) || /^-+$/.test(name)) return;
      const u = resolve(value, doc.base);
      if (u && name && !seen[u.href]) { seen[u.href] = true; out.push({ name, path: toPath(u) }); }
    });
  });
  return out;
}

const sitemapName = path => {
  const parts = path.replace(/(\/index)?\.html?$|\/$/g, '').split('/').filter(p => !/^(archive|reference|works|index)$/.test(p));
  return parts.map(title).join(' · ') || title(path);
};
const fromSitemap = test => SITEMAP.filter(p => test.test('/' + p)).map(p => ({ name: sitemapName(p), path: p }));

async function section(key) {
  const s = SECTIONS[key] || SECTIONS.selected;
  let list = [];
  try { list = linksIn(open(await getPage(s.path)), u => s.match.test(u.pathname) && PAGE.test(u.pathname) && toPath(u) !== s.path); }
  catch (e) { if (!fromSitemap(s.match).length) throw e; }
  return list.length ? list : fromSitemap(s.match);
}
async function browse(kind) {
  let list = [];
  try { list = await dropdown(kind); } catch (e) {}
  if (list.length) return list;
  // Fallbacks when the dropdown cannot be read.
  if (kind === 'author') return section('library');
  if (kind === 'periodical') return linksIn(open(await getPage(PERIODICALS)), u => PAGE.test(u.pathname) && u.pathname.indexOf('/glossary/periodicals/') !== 0);
  return ['history', 'subjects', 'encyclopedia'].map(k => ({ name: SECTIONS[k].label, path: SECTIONS[k].path }))
    .concat([{ name: 'eBooks', path: 'ebooks/index.htm' }, { name: 'Audio Books', path: 'audiobooks/index.htm' }]);
}
const slice = (list, page) => list.slice((page - 1) * PER_PAGE, page * PER_PAGE);

class Mia {
  constructor() {
    this.id = 'pravda.mia';
    this.name = 'Marxists Internet Archive';
    this.version = VERSION;
    this.site = SITE;
    this.icon = '';
    this.filters = {
      section: {
        type: FilterTypes.Picker, label: 'Section', value: 'selected',
        options: Object.keys(SECTIONS).map(k => ({ label: SECTIONS[k].label, value: k })).concat([{ label: 'Browse', value: 'browse' }]),
      },
      browse: {
        type: FilterTypes.Picker, label: 'Browse by (when Section is Browse)', value: 'author',
        options: [{ label: 'Author', value: 'author' }, { label: 'Section', value: 'section' }, { label: 'Periodical', value: 'periodical' }],
      },
    };
  }
  resolveUrl(path) {
    return path.indexOf(GOOGLE) === 0 ? googleUrl(decodeURIComponent(path.slice(GOOGLE.length))) : toUrl(path);
  }
  async popularNovels(page, options) {
    const filters = (options && options.filters) || this.filters;
    const key = filters.section.value;
    return slice(key === 'browse' ? await browse(filters.browse.value) : await section(key), page);
  }
  // Used by both the source search and Pravda's global search.
  async searchNovels(term, page) {
    const text = clean(term);
    if (/^https?:\/\//i.test(text)) {
      const u = resolve(text, SITE);
      return u && page === 1 ? [{ name: sitemapName(toPath(u)), path: toPath(u) }] : [];
    }
    const words = text.toLowerCase().split(' ').filter(Boolean);
    if (!words.length) return [];
    const found = [], seen = {};
    const add = list => list.forEach(item => {
      const hay = (item.name + ' ' + item.path.replace(/[-_/]/g, ' ')).toLowerCase();
      if (!seen[item.path] && words.every(w => hay.indexOf(w) !== -1)) { seen[item.path] = true; found.push(item); }
    });
    // Live names first (best titles), then the bundled sitemap, which works even if those fail.
    for (const load_ of [() => section('library'), () => browse('periodical')]) {
      try { add(await load_()); } catch (e) {}
    }
    add(fromSitemap(/./));
    const result = slice(found, page);
    // marxists.org has no search of its own that an app can read, so full text goes to Google.
    if (page === 1) result.push({ name: 'Full-text search on Google: ' + text, path: GOOGLE + encodeURIComponent(text) });
    return result;
  }
  async parseNovel(path) {
    if (path.indexOf(GOOGLE) === 0) {
      const term = decodeURIComponent(path.slice(GOOGLE.length));
      return { path, name: 'Google: ' + term, summary: 'Open the chapter for a full-text search of marxists.org.', chapters: [{ name: 'Open the search', path, chapterNumber: 1 }] };
    }
    if (FILE.test(path)) return { path, name: sitemapName(path), chapters: [{ name: 'File', path, chapterNumber: 1 }] };
    const doc = open(await getPage(path));
    const name = clean(doc.$('title').first().text()) || sitemapName(path);
    const here = new URL(doc.url).pathname;
    const folder = here.replace(/[^/]*$/, '');
    // Only a folder's front page is treated as a contents list for deeper pages.
    const isFront = /\/(index\.html?)?$/i.test(here);
    let parts = linksIn(doc, u => u.pathname !== here && u.pathname.indexOf(folder) === 0 && (PAGE.test(u.pathname) || FILE.test(u.pathname)));
    if (!isFront && parts.length < 3) parts = [];
    const chapters = (parts.length ? parts : [{ name, path }]).slice(0, 1500)
      .map((c, i) => ({ name: c.name, path: c.path, chapterNumber: i + 1 }));
    const writer = here.match(/\/archive\/([^/]+)\//);
    return { path, name, author: writer ? title(writer[1]) : '', genres: 'Marxists Internet Archive', status: NovelStatus.Unknown, chapters };
  }
  async parseChapter(path) {
    if (path.indexOf(GOOGLE) === 0) return '<p><a href="' + escapeHtml(this.resolveUrl(path)) + '">Search marxists.org on Google</a></p>';
    if (FILE.test(path)) return '<p><a href="' + escapeHtml(toUrl(path)) + '">Open this file</a></p>';
    const doc = open(await getPage(path));
    doc.$('script,style,noscript,form,iframe,select,.footer,.next,.toplink,.topbar,.navbar').remove();
    ['href', 'src'].forEach(attr => doc.$('[' + attr + ']').each((i, el) => {
      const node = doc.$(el);
      try { node.attr(attr, new URL(node.attr(attr), doc.base).href); } catch (e) {}
    }));
    const body = doc.$('body').first();
    if (!clean(body.text())) throw new Error('No readable text was found. Open this page in WebView.');
    return body.html();
  }
}
exports.default = new Mia();
