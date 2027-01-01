// Step 2 of 3: turn clean records into plain sentences.
// No page code here, so the words can be tested on their own.
import { yearName, yearOfDate, showDate } from './clean.js';

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (n) => WORDS[n] ?? String(n);
const join = (a) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;

/** Takes an amount in lakhs and writes it the way people say it. */
export function money(lakhs) {
  if (lakhs == null) return 'not given';
  const n = Math.abs(lakhs);
  const f = (v, d) => v.toLocaleString('en-IN', { maximumFractionDigits: d });
  const sign = lakhs < 0 ? '−' : '';
  if (n >= 100) return `${sign}₹${f(n / 100, 2)} crore`;
  if (n >= 1) return `${sign}₹${f(n, 1)} lakh`;
  return `${sign}₹${f(n * 100000, 0)}`;
}
const rupees = (v) => Number.isFinite(Number(v)) && v != null ? money(Number(v) / 100000) : 'an amount not given';
const result = (p) => p == null ? null : p < 0 ? `a loss of ${money(-p)}` : p === 0 ? 'neither a profit nor a loss' : `a profit of ${money(p)}`;
const percent = (now, before) => before > 0 && now != null ? (now / before - 1) * 100 : null;

export function change(now, before) {
  const p = percent(now, before);
  if (p == null) return null;
  if (Math.abs(p) < 0.5) return 'about the same as';
  if (p >= 200) return `${(now / before).toLocaleString('en-IN', { maximumFractionDigits: 1 })} times`;
  if (p < -99 && now > 0) return 'down more than 99%'; // it is not 100% unless nothing is left
  return `${p > 0 ? 'up' : 'down'} ${Math.round(Math.abs(p))}%`;
}

export function buildStory(c) {
  const events = collectEvents(c);
  const accountYears = [...c.accounts.keys()].sort((a, b) => a - b);
  const all = [...accountYears, ...c.missing, ...events.keys()].filter((y) => y != null);
  const years = [];
  if (all.length) for (const y of [...new Set(all)].sort((a, b) => a - b)) years.push(y);

  const started = c.incorporation ? yearOfDate(c.incorporation.date) : null;
  const best = Math.max(...accountYears.map((y) => c.accounts.get(y).revenue ?? -Infinity));
  const worst = Math.min(0, ...accountYears.map((y) => c.accounts.get(y).profit ?? 0));
  const lastYear = accountYears.at(-1);

  const place = (id) => c.records.findIndex((r) => r.id === id);
  const chapters = years.map((y) => {
    const a = c.accounts.get(y);
    const prevYear = accountYears.filter((x) => x < y).at(-1);
    const prev = prevYear == null ? null : c.accounts.get(prevYear);
    const next = prevYear === y - 1;
    const list = events.get(y) ?? [];
    return {
      year: y, name: yearName(y), revenue: a?.revenue ?? null, profit: a?.profit ?? null,
      state: a ? 'known' : c.missing.includes(y) ? 'missing' : 'none',
      title: title(), figures: figures(), events: list.map((e) => e.text),
      filings: [...new Set([...(a ? [a.record.id] : []), ...list.map((e) => e.id)])].sort((p, q) => place(p) - place(q)),
      issues: c.issues.filter((i) => i.level === 'main' && i.years.includes(y)),
    };

    function title() {
      if (!a) return c.missing.includes(y) ? 'No accounts for this year' : y === started ? 'The company begins' : 'No accounts yet';
      const p = prev ? percent(a.revenue, prev.revenue) : null;
      if (y === started) return 'A small start'.replace('small ', a.revenue < 100 ? 'small ' : '');
      if (a.profit < 0) return a.profit === worst ? 'The hardest year' : 'A loss-making year';
      if (prev?.profit < 0) return accountYears.filter((x) => x < y).every((x) => !(c.accounts.get(x).profit > 0)) ? 'The first profit' : 'Back in profit';
      if (y === lastYear && a.revenue === best && prev) return 'The best year so far';
      if (p == null) return 'The accounts for this year';
      if (!next) return p >= 0 ? 'Revenue is higher' : 'Revenue is lower';
      if (p >= 100) return 'Revenue more than doubles';
      if (p >= 50) return 'Strong growth';
      if (p >= 5) return 'Growth continues';
      if (p > -5) return 'A steady year';
      return 'Revenue slips';
    }
    function figures() {
      if (!a) return c.missing.includes(y) ? 'The file has no accounts for this year, so we do not know its revenue or profit.' : '';
      let s = a.revenue == null ? 'Revenue is not given' : `Revenue was ${money(a.revenue)}`;
      const ch = prev ? change(a.revenue, prev.revenue) : null;
      if (ch) {
        const to = next ? 'the year before' : yearName(prevYear);
        s += ch.endsWith('times') ? `, ${ch} ${to === 'the year before' ? 'the year before' : `the ${to} figure`}` : ch.startsWith('about') ? `, ${ch} ${to}` : `, ${ch} on ${to}`;
        if (!next) s += ', the last accounts before it';
      }
      const r = result(a.profit);
      s += r ? `, with ${r}.` : '. Profit is not given.';
      if (y === started && c.incorporation.date > Date.UTC(y, 4, 1)) s += ' This was not a full year.';
      return s;
    }
  });

  return { company: c.company, note: c.note, check: c.issues.filter((i) => i.key === 'unit-doubt').map((i) => yearName(i.years[0])), headline: headline(c, accountYears), summary: summary(c, accountYears, chapters), chapters, undated: events.get(null) ?? [], issues: c.issues, facts: facts(c, accountYears), records: c.records, chartSentence: chartSentence(c, accountYears) };
}

/* ---------- Events ---------- */

function collectEvents(c) {
  const map = new Map();
  const put = (y, e) => map.set(y, [...(map.get(y) ?? []), e]);
  const when = (r) => r.doubtful ? r.loanDate.getTime() + 1 : r.date?.getTime() ?? 0; // a doubtful repayment follows its loan
  const used = c.records.filter((r) => r.used && r.form !== 'Accounts').sort((a, b) => when(a) - when(b));
  for (const r of used) {
    const x = r.raw; const on = r.date ? `On ${showDate(r.date)}, ` : ''; const who = x.name ?? 'a director';
    let text;
    switch (r.form) {
      case 'Incorporation': {
        const d = Array.isArray(x.directors) ? x.directors.map(String) : [];
        const names = d.length > 4 ? `${d.slice(0, 3).join(', ')} and ${d.length - 3} others` : join(d);
        text = `${on}the company was set up${names ? ` by ${names}` : ''}${x.capital_inr != null ? ` with ${rupees(x.capital_inr)}` : ''}.`; break;
      }
      case 'Annual return': text = x.shareholders != null ? `It had ${x.shareholders} shareholder${Number(x.shareholders) === 1 ? '' : 's'}.` : 'An annual return was filed.'; break;
      case 'Share allotment': text = `${on}it raised ${rupees(x.raised_inr)} by issuing ${x.shares != null ? Number(x.shares).toLocaleString('en-IN') + ' ' : ''}new shares.`; break;
      case 'Loan registered': text = `${on}a loan of ${rupees(x.amount_inr)} from ${x.lender ?? 'a lender'} was registered.`; break;
      case 'Loan repaid': text = r.doubtful ? `The ${rupees(x.amount_inr)} loan is marked repaid, date unclear.` : `${on}the ${rupees(x.amount_inr)} loan from ${x.lender ?? 'a lender'} was repaid.`; break;
      case 'Director left': text = `${on}${who} left as a director.`; break;
      case 'Director joined': text = `${on}${who} joined as a director.`; break;
      default: text = `${on}a filing of type “${r.form}” was made.`;
    }
    text = text[0].toUpperCase() + text.slice(1);
    const y = r.doubtful ? r.placeInYear : r.form === 'Annual return' && r.year != null ? r.year : r.date ? yearOfDate(r.date) : r.year;
    put(y ?? null, { id: r.id, text });
  }
  return map;
}

/* ---------- Summary ---------- */

function headline(c, ys) {
  const have = ys.filter((y) => c.accounts.get(y).revenue != null);
  if (have.length < 2) return have.length ? `Revenue was ${money(c.accounts.get(have[0]).revenue)} in ${yearName(have[0])}` : 'What this company has filed';
  const [a, b] = [have[0], have.at(-1)]; const n = b - a + 1;
  const [x, y] = [c.accounts.get(a).revenue, c.accounts.get(b).revenue];
  const verb = y > x * 1.02 ? 'grew' : y < x * 0.98 ? 'fell' : 'stayed close';
  return verb === 'stayed close' ? `Revenue stayed close to ${money(y)} over ${words(n)} financial years` : `Revenue ${verb} from ${money(x)} to ${money(y)} over ${words(n)} financial years`;
}

function summary(c, ys, chapters) {
  const out = [];
  const start = chapters.find((k) => k.events.some((e) => e.includes('the company was set up')));
  if (start) {
    const inc = c.incorporation; const when = inc.date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const a = c.accounts.get(start.year);
    out.push(`The company began in ${when}${a?.profit < 0 ? ' and made a small loss in its first, shorter year'.replace(inc.date > Date.UTC(start.year, 4, 1) ? '' : ', shorter', '').replace('small ', a.profit > -10 ? 'small ' : '') : ''}.`);
  }
  const losses = ys.filter((y) => c.accounts.get(y).profit < 0);
  if (losses.length) {
    const w = losses.reduce((m, y) => c.accounts.get(y).profit < c.accounts.get(m).profit ? y : m);
    const k = chapters.find((x) => x.year === w); const loan = k.events.some((e) => /a loan of/.test(e));
    out.push(`Its hardest year was ${yearName(w)}, when it lost ${money(-c.accounts.get(w).profit)}${loan ? ' and registered a bank loan' : ''}.`);
  } else if (ys.length > 1 && ys.every((y) => c.accounts.get(y).profit > 0)) out.push('It made a profit in every year we have accounts for.');
  let run = null; for (const y of [...ys].reverse()) { if (c.accounts.get(y).profit > 0 && (run == null || y === run - 1)) run = y; else break; }
  if (run != null && losses.length && run < ys.at(-1)) out.push(`It has made a profit every year since ${yearName(run)}, and the latest was its ${ys.every((y) => (c.accounts.get(y).profit ?? 0) <= c.accounts.get(ys.at(-1)).profit) ? 'highest yet' : 'most recent'}.`.replace(', and the latest was its most recent', ''));
  return out;
}

function chartSentence(c, ys) {
  const pairs = ys.filter((y) => c.accounts.has(y - 1) && c.accounts.get(y).revenue != null && c.accounts.get(y - 1).revenue != null);
  if (!pairs.length) return '';
  const down = pairs.filter((y) => c.accounts.get(y).revenue < c.accounts.get(y - 1).revenue);
  if (!down.length) return 'Revenue grew in every year we can compare.';
  if (down.length === 1) return `Revenue grew in every year we can compare, except ${yearName(down[0])}.`;
  return `Revenue fell in ${words(down.length)} of the ${words(pairs.length)} years we can compare.`;
}

/** The key facts, each with the filing it comes from. */
function facts(c, ys) {
  const used = c.records.filter((r) => r.used).sort((a, b) => (a.date ?? 0) - (b.date ?? 0));
  const of = (form) => used.filter((r) => r.form === form);
  const company = [], money_ = [];

  const inc = c.incorporation;
  if (inc) company.push({ label: 'Set up', value: showDate(inc.date), extra: inc.raw.capital_inr != null ? `with ${rupees(inc.raw.capital_inr)}` : '', filing: inc.id });

  let board = Array.isArray(inc?.raw.directors) ? inc.raw.directors.map(String) : [], from = inc?.id, since = null;
  for (const r of used) {
    if (r.raw.name == null) continue;
    if (r.form === 'Director left') { board = board.filter((n) => n !== r.raw.name); from = r.id; since = r.date; }
    if (r.form === 'Director joined' && !board.includes(r.raw.name)) { board = [...board, String(r.raw.name)]; from = r.id; since = r.date; }
  }
  if (board.length) company.push({ label: 'Directors', value: board.length > 4 ? `${board.slice(0, 3).join(', ')} and ${board.length - 3} more` : join(board), extra: since ? `(last change ${showDate(since)})` : '', filing: from });

  const holders = of('Annual return').filter((r) => r.year != null && r.raw.shareholders != null).sort((a, b) => a.year - b.year).at(-1);
  if (holders) company.push({ label: 'Shareholders', value: String(holders.raw.shareholders), extra: `in ${yearName(holders.year)}`, filing: holders.id });

  const shares = of('Share allotment'), loans = of('Loan registered');
  if (shares.length) { const r = shares.at(-1); company.push({ label: shares.length > 1 ? 'Latest share issue' : 'Share issue', value: `${rupees(r.raw.raised_inr)} raised`, extra: r.date ? `on ${showDate(r.date)}` : '', filing: r.id }); }
  if (loans.length) {
    const r = loans.at(-1);
    const back = of('Loan repaid').find((x) => x.raw.lender === r.raw.lender && x.raw.amount_inr === r.raw.amount_inr);
    company.push({ label: loans.length > 1 ? 'Latest loan' : 'Loan', value: rupees(r.raw.amount_inr), extra: [r.raw.lender && `from ${r.raw.lender}`, back && (back.doubtful ? 'marked repaid, date unclear' : 'repaid')].filter(Boolean).join(', '), filing: r.id });
  }

  const last = ys.at(-1);
  if (last != null) {
    const a = c.accounts.get(last), b = c.accounts.get(last - 1);
    const on = (now, was) => { const t = was > 0 && now > 0 ? change(now, was) : null; return `in ${yearName(last)}${t && /^(up|down)/.test(t) ? `, ${t}` : ''}`; };
    money_.push({ label: 'Revenue', value: money(a.revenue), extra: on(a.revenue, b?.revenue), filing: a.record.id });
    money_.push({ label: a.profit < 0 ? 'Loss' : 'Profit', value: a.profit == null ? 'not given' : money(Math.abs(a.profit)), extra: on(a.profit, b?.profit), filing: a.record.id });
    if (a.record.date) money_.push({ label: 'Latest accounts', value: `Filed ${showDate(a.record.date)}`, extra: '', filing: a.record.id });
  }
  const repeats = c.records.filter((r) => r.reason.startsWith('Repeat')).length;
  money_.push({ label: 'Filings read', value: String(c.records.length), extra: repeats ? `including ${repeats} repeat${repeats === 1 ? '' : 's'}` : '', section: 'filings' });
  const main = c.issues.filter((i) => i.level === 'main').length, minor = c.issues.length - main;
  money_.push({ label: 'Problems found', value: main ? String(main) : 'None', extra: minor ? `and ${minor} smaller point${minor === 1 ? '' : 's'}` : '', section: 'notes' });
  const p = last == null ? null : c.accounts.get(last).profit;
  return { company, money: money_, badge: p == null ? null : { good: p >= 0, text: p >= 0 ? `In profit, ${yearName(last)}` : `Loss in ${yearName(last)}` } };
}
