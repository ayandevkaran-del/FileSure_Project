// Step 3 of 3: draw the page. Text from the file is always added as plain text,
// never as page code, so a harmful file cannot run anything.
import { money } from './story.js';

const RECENT_YEARS = 10;
const RECENT_FILINGS = 30;
const main = () => document.getElementById('main');

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style') node.style.cssText = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false && c !== '').map((c) => typeof c === 'string' ? keepTogether(c) : c));
  return node;
}
// Stops a line from breaking inside “2021-22” or “₹4.1 lakh”.
const keepTogether = (t) => t.replace(/(\d{4}-)(\d{2})(?![\d-])/g, '$1\u2060$2').replace(/(₹[\d.,]+) (lakh|crore)/g, '$1\u00a0$2');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pageTitle = (t) => { document.title = t; };

function place(nodes, focus) {
  main().replaceChildren(...nodes.filter(Boolean));
  if (focus) { scrollTo({ top: 0, behavior: 'instant' }); const h = main().querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
}

/* ---------- Loading and messages ---------- */

export function showLoading() { stopFollowing(); place([el('p', { class: 'loading wrap', role: 'status' }, 'Reading the filings…')]); }

export function showMessage({ title, help, retry }, actions, { focus } = {}) {
  stopFollowing();
  pageTitle(title);
  place([el('div', { class: 'wrap' }, el('div', { class: 'card message' },
    el('h1', {}, title), el('p', { class: 'lead' }, help),
    el('div', { class: 'row' },
      el('button', { class: 'button', type: 'button', onclick: actions.goHome }, retry ? 'Try again' : 'Go back to the example company'),
      !retry && picker(actions, 'Choose another file'))))], focus);
}

function picker(actions, label) {
  const input = el('input', { type: 'file', accept: '.json,application/json', class: 'hidden-input', onchange: (e) => { actions.openFile(e.target.files[0]); e.target.value = ''; } });
  return el('label', { class: 'button quiet' }, input, label);
}

/* ---------- The story ---------- */

export function showStory(s, actions, { own, focus } = {}) {
  pageTitle(`${s.company}: the story in its filings`);
  const hasAccounts = s.chapters.some((c) => c.state === 'known'), hasYears = s.chapters.length + s.undated.length > 0;
  const menu = [['overview', 'Overview'], hasAccounts && ['money', 'Revenue and profit'], hasYears && ['years', 'Year by year'], ['notes', 'Problems found'], ['filings', 'Original filings'], ['another', 'Open another file']].filter(Boolean);
  place([el('div', { class: 'wrap layout' },
    own && el('p', { class: 'own' }, 'You are viewing another set of filings. ', el('button', { class: 'link', type: 'button', onclick: actions.goHome }, 'Go back to the example company')),
    sideMenu(menu),
    el('div', { class: 'content' },
      companyCard(s), overview(s), hasAccounts && charts(s), hasYears && timeline(s), notes(s), filings(s), another(actions)))], focus);
  followMenu(menu);
}

function companyCard(s) {
  const initials = s.company.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => [...w][0].toUpperCase()).join('');
  return el('header', { class: 'card company' },
    el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials || '?'),
    el('div', {},
      el('div', { class: 'name' }, el('h1', {}, s.company), s.facts.badge && el('span', { class: `badge ${s.facts.badge.good ? 'good' : 'bad'}` }, s.facts.badge.text)),
      s.note && el('p', { class: 'made-up' }, s.note)));
}

function overview(s) {
  const big = s.issues.filter((i) => i.level === 'main').length, small = s.issues.length - big;
  const row = (f) => el('div', {}, el('dt', {}, f.label), el('dd', {}, f.filing ? filingLink(f.filing, f.value, `${f.value}, see filing ${f.filing}`) : el('a', { href: `#${f.section}` }, f.value), f.extra && el('span', {}, ' ', f.extra)));
  return el('section', { 'aria-labelledby': 'overview' },
    el('h2', { id: 'overview' }, 'Overview'),
    el('p', { class: 'intro' }, 'The story in a minute. Every value links to the filing it comes from.'),
    el('div', { class: 'card story' },
      el('p', { class: 'headline' }, s.headline),
      s.summary.length > 0 && el('p', { class: 'lead' }, s.summary.join(' ')),
      s.check.length > 0 && el('p', { class: 'mark strong' }, `Check ${s.check.length > 3 ? `${s.check.length} years` : s.check.join(' and ')} before relying on this summary. The unit may be wrong.`),
      s.issues.length > 0 && el('p', { class: 'mark' }, `We found ${[big && plural(big, 'problem'), small && plural(small, 'smaller point')].filter(Boolean).join(' and ')} in these filings. `, el('a', { href: '#notes' }, 'See what we did about them'))),
    el('div', { class: 'pair' }, [s.facts.money, s.facts.company].filter((g) => g.length).map((g) => el('dl', { class: 'card facts' }, g.map(row)))));
}

/* ----- Menu ----- */

const ICONS = { overview: 'M3 8l6-5 6 5v7H3zM7 15v-4h4v4', money: 'M3 3v12h12M6.5 12V9M9.5 12V6M12.5 12V7.5', years: 'M3 4.5h12V15H3zM3 8h12M6 2.5v3M12 2.5v3', notes: 'M9 2.5l7 12.5H2zM9 7v4M9 13v.2', filings: 'M4.5 2.5h6l3 3v10h-9zM7 9h4M7 12h4', another: 'M9 12V3M5.5 6.5L9 3l3.5 3.5M3 12v3h12v-3' };
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 18 18'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[name]); svg.append(path); return svg;
}
function sideMenu(items) {
  return el('nav', { class: 'menu', 'aria-labelledby': 'menu-title' }, el('p', { id: 'menu-title' }, 'On this page'),
    el('ul', {}, items.map(([id, text]) => el('li', {}, el('a', { href: `#${id}`, 'data-for': id }, icon(id), text)))));
}

// Marks the menu item for the part of the page being read.
let stopFollowing = () => {};
function followMenu(items) {
  stopFollowing();
  const links = new Map(items.map(([id]) => [id, document.querySelector(`.menu [data-for="${id}"]`)]));
  let now = null, waiting = false;
  const update = () => {
    waiting = false;
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    const passed = items.filter(([id]) => document.getElementById(id)?.getBoundingClientRect().top < innerHeight * 0.35);
    const next = atEnd && scrollY > 0 ? items.at(-1)[0] : (passed.at(-1) ?? items[0])[0];
    if (next === now) return;
    links.get(now)?.removeAttribute('aria-current'); now = next;
    const link = links.get(now); link.setAttribute('aria-current', 'true');
    const strip = link.closest('ul'); if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: link.offsetLeft - 16, behavior: calm() ? 'auto' : 'smooth' });
  };
  const ask = () => { if (!waiting) { waiting = true; requestAnimationFrame(update); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); update();
  stopFollowing = () => { removeEventListener('scroll', ask); removeEventListener('resize', ask); };
}

const noteLink = (i) => el('a', { class: 'note-link', href: `#note-${i.number}` }, `Note ${i.number}`);

/* ----- Charts ----- */

function charts(s) {
  const all = s.chapters.filter((c) => c.state !== 'none');
  const known = all.filter((c) => c.state === 'known');
  let shown = all.length > RECENT_YEARS ? all.slice(-RECENT_YEARS) : all;
  let chosen = known.at(-1).year;
  const box = el('div', { class: 'plots' }), side = el('div', { class: 'reading', 'aria-live': 'polite' });
  const more = el('div', {});
  const section = el('section', { 'aria-labelledby': 'money' },
    el('h2', { id: 'money' }, 'Revenue and profit'),
    s.chartSentence && el('p', { class: 'intro' }, s.chartSentence, ' Choose a year to read its figures.'),
    el('div', { class: 'card' }, el('div', { class: 'chart-grid' }, box, side), more));

  const choose = (year) => {
    chosen = year;
    box.querySelectorAll('.bar').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.year) === year)));
    const c = all.find((x) => x.year === year);
    side.replaceChildren(
      el('h3', {}, c.name), 
      c.state === 'known'
        ? el('dl', {}, el('div', {}, el('dt', {}, 'Revenue'), el('dd', {}, money(c.revenue))), el('div', {}, el('dt', {}, c.profit < 0 ? 'Loss' : 'Profit'), el('dd', { class: c.profit < 0 ? 'loss' : null }, c.profit == null ? 'Not given' : money(Math.abs(c.profit)))))
        : el('p', {}, 'There are no accounts for this year in the file. The gap does not mean zero.'),
      ...c.issues.filter((i) => i.onFigure).map((i) => el('p', { class: 'mark' }, i.short, ' ', noteLink(i))),
      el('a', { href: `#year-${year}` }, `Read what happened in ${c.name}`));
  };
  const draw = () => {
    box.replaceChildren(plot('Revenue', shown, 'revenue', choose), plot('Profit or loss', shown, 'profit', choose));
    box.querySelectorAll('.scroll').forEach((x) => { x.scrollLeft = x.scrollWidth; });
    choose(chosen);
  };
  draw();
  if (all.length > shown.length) {
    const b = el('button', { class: 'button quiet', type: 'button', onclick: () => { shown = all; draw(); b.remove(); } }, `Show ${plural(all.length - shown.length, 'earlier year')}`);
    more.append(b);
  }
  return section;
}

function plot(title, years, key, choose) {
  const values = years.map((c) => c[key]).filter((v) => v != null);
  const inCrores = Math.max(0, ...values.map(Math.abs)) >= 500;
  const show = (v) => { const n = inCrores ? v / 100 : v; const least = inCrores ? 0.01 : 0.1; if (n !== 0 && Math.abs(n) < least) return `under ${least}`; return Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 100 ? 1 : inCrores ? 2 : 1 }); };
  const max = Math.max(0, ...values), min = Math.min(0, ...values), span = (max - min) || 1;
  const up = max / span, down = -min / span; // share of the height above and below the zero line
  const bars = years.map((c) => {
    const v = c[key]; const mark = c.issues.find((i) => i.onFigure);
    const say = c.state === 'missing' ? `${c.name}: no accounts` : `${c.name}: ${key === 'revenue' ? 'revenue' : v < 0 ? 'loss' : 'profit'} ${v == null ? 'not given' : money(Math.abs(v))}`;
    const inside = v == null
      ? el('span', { class: 'gap' }, el('span', {}, c.state === 'missing' ? 'No accounts' : 'Not given'))
      : el('span', { class: `fill ${v < 0 ? 'neg' : 'pos'}`, style: `height:${Math.max(0.8, Math.abs(v) / span * 100)}%;${v < 0 ? `top:${up * 100}%` : `bottom:${down * 100}%`}` },
        el('span', { class: 'value' }, v < 0 ? `−${show(v)}` : show(v)));
    return el('button', { class: 'bar', type: 'button', 'data-year': c.year, 'aria-pressed': 'false', 'aria-label': say + (mark ? `. ${mark.short}` : ''), onclick: () => choose(c.year) },
      el('span', { class: 'area' }, el('span', { class: 'zero', style: `bottom:${down * 100}%` }), inside),
      el('span', { class: 'year' }, el('span', {}, c.name.slice(0, 4)), el('span', {}, c.name.slice(4))),
      el('span', { class: 'flag' }, mark ? [el('span', {}, 'Note '), el('span', {}, String(mark.number))] : ''));
  });
  return el('figure', { class: `plot ${key}` },
    el('figcaption', {}, el('h3', {}, title), el('span', {}, inCrores ? 'in ₹ crore' : 'in ₹ lakh')),
    el('div', { class: 'scroll' }, el('div', { class: `bars${min < 0 ? ' has-loss' : ''}`, role: 'group', 'aria-label': `${title} by year`, style: `--n:${years.length}` }, bars)));
}

/* ----- Year by year ----- */

function timeline(s) {
  const card = (c) => el('li', { id: `year-${c.year}`, class: `chapter ${c.state}` },
    el('div', { class: 'when' }, c.name),
    el('div', { class: 'what' },
      el('h3', {}, c.title), c.figures && el('p', {}, c.figures),
      c.events.length > 0 && el('ul', {}, c.events.map((t) => el('li', {}, t))),
      c.filings.length > 0 && el('p', { class: 'source' }, `From ${c.filings.length === 1 ? 'filing' : 'filings'} `, c.filings.flatMap((id, i) => [i ? ', ' : '', filingLink(id)]))),
    el('div', { class: 'margin' }, c.issues.filter((i) => i.short).map((i) => el('p', { class: 'mark' }, i.short, ' ', noteLink(i)))));
  const long = s.chapters.length > RECENT_YEARS;
  const older = long ? s.chapters.slice(0, -RECENT_YEARS) : [], recent = long ? s.chapters.slice(-RECENT_YEARS) : s.chapters;
  return el('section', { 'aria-labelledby': 'years' },
    el('h2', { id: 'years' }, 'Year by year'),
    el('p', { class: 'intro' }, 'Each year runs from April to March. Events are placed by the date on the filing.'),
    el('div', { class: 'card rows' }, older.length > 0 && el('details', { class: 'older' }, el('summary', {}, `Show ${older[0].name} to ${older.at(-1).name}`), el('ol', { class: 'chapters' }, older.map(card))),
    el('ol', { class: 'chapters' }, recent.map(card),
      s.undated.length > 0 && el('li', { class: 'chapter missing' }, el('div', { class: 'when' }, 'Date unclear'), el('div', { class: 'what' }, el('h3', {}, 'Events without a clear date'), el('ul', {}, s.undated.map((e) => el('li', {}, e.text))))))));
}

/* ----- Notes ----- */

function notes(s) {
  const one = (i) => el('li', { id: `note-${i.number}`, class: 'note' },
    el('div', { class: 'note-head' }, el('span', { class: 'note-no' }, `Note ${i.number}`), el('h3', {}, i.title), el('span', { class: 'status' }, i.status)),
    el('dl', {}, [['What the file says', i.said], ['What we did', i.did], ['Why', i.why]].map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b)))),
    i.filings.length > 0 && el('p', { class: 'source' }, 'See ', i.filings.slice(0, 6).flatMap((id, n) => [n ? ', ' : '', filingLink(id)]), i.filings.length > 6 && ` and ${i.filings.length - 6} more`));
  const big = s.issues.filter((i) => i.level === 'main'), small = s.issues.filter((i) => i.level === 'minor');
  return el('section', { 'aria-labelledby': 'notes' },
    el('h2', { id: 'notes' }, 'Problems found'),
    el('p', { class: 'intro' }, s.issues.length ? 'Some filings cannot be used exactly as written. Here is each problem and how we handled it. The original filings are never changed.' : 'We checked the filings for repeats, gaps, wrong units and dates that do not fit, and found none.'),
    big.length > 0 && el('ol', { class: 'card rows notes' }, big.map(one)),
    small.length > 0 && el('h3', { class: 'sub' }, 'Smaller points'), small.length > 0 && el('ol', { class: 'card rows notes', start: big.length + 1 }, small.map(one)));
}

/* ----- Original filings ----- */

const safeId = (id) => `filing-${encodeURIComponent(id)}`;
function filingLink(id, text = id, label = null) {
  return el('a', { href: `#${safeId(id)}`, 'aria-label': label, onclick: (e) => {
    e.preventDefault(); const d = document.getElementById('filings-box'); d.open = true;
    d.querySelector('.show-all')?.click();
    const row = document.getElementById(safeId(id)); row?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    d.querySelectorAll('.here').forEach((x) => x.classList.remove('here')); row?.classList.add('here'); row?.focus({ preventScroll: true });
  } }, text);
}

function filings(s) {
  const seen = new Set();
  const label = { financial_year: 'financial year', capital_inr: 'capital (₹)', raised_inr: 'raised (₹)', amount_inr: 'amount (₹)' };
  const row = (r) => {
    const details = Object.entries(r.raw).filter(([k, v]) => !['id', 'form', 'filed', 'financial_year'].includes(k) && v != null).map(([k, v]) => `${label[k] ?? k.replaceAll('_', ' ')}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`).join('; ');
    const id = seen.has(r.id) ? null : safeId(r.id); seen.add(r.id);
    const td = (name, ...x) => el('td', { 'data-name': name }, ...x);
    return el('tr', { id, tabindex: '-1', class: r.used ? null : 'unused' },
      el('th', { scope: 'row' }, r.id), td('Type', r.form), td('Filed', String(r.raw.filed ?? 'Not given')), td('Year', String(r.raw.financial_year ?? 'Not given')), td('Details', details || 'None'), td('Used in the story', r.used ? 'Yes' : `No. ${r.reason}.`));
  };
  const body = el('tbody', {}, s.records.slice(0, RECENT_FILINGS).map(row));
  const rest = s.records.slice(RECENT_FILINGS);
  const more = rest.length > 0 && el('button', { class: 'button quiet show-all', type: 'button', onclick: (e) => { body.append(...rest.map(row)); e.currentTarget.remove(); } }, `Show ${rest.length} more`);
  return el('section', { 'aria-labelledby': 'filings' },
    el('h2', { id: 'filings' }, 'The original filings'),
    el('p', { class: 'intro' }, 'For accountants, lawyers and anyone who wants to check a figure. Dates and amounts appear exactly as they are written in the file.'),
    el('details', { id: 'filings-box', class: 'card' }, el('summary', {}, `Show ${plural(s.records.length, 'filing')}`),
      el('div', { class: 'table-box' }, el('table', { class: 'filings' }, el('thead', {}, el('tr', {}, ['Filing', 'Type', 'Filed', 'Year', 'Details', 'Used in the story'].map((h) => el('th', { scope: 'col' }, h)))), body)), more));
}

/* ----- Another file ----- */

function another(actions) {
  const sample = (name, text) => el('button', { class: 'link', type: 'button', onclick: () => actions.openExample(name) }, text);
  return el('section', { 'aria-labelledby': 'another' },
    el('h2', { id: 'another' }, 'Open another file'),
    el('div', { class: 'card another' }, el('p', {}, 'Open a filings file in the same format and this page will tell its story, with the same checks. The file stays on your device.'),
    picker(actions, 'Choose a filings file'),
    el('p', { class: 'samples' }, 'Or see how the page copes with ', sample('empty', 'an empty file'), ', ', sample('wrong', 'the wrong file'), ', ', sample('doubt', 'a doubtful unit'), ' or ', sample('long', 'a very long file'), '.')));
}
