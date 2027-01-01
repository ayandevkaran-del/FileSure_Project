// Step 1 of 3: read the filings file, check it, and fix what can safely be fixed.
// Nothing here changes the original records. Every fix is recorded as an issue.

export const LAKHS_PER_UNIT = { rupees: 0.00001, lakhs: 1, crores: 100 };
const UNIT_NAMES = {
  rupee: 'rupees', rupees: 'rupees', inr: 'rupees',
  lakh: 'lakhs', lakhs: 'lakhs', lac: 'lakhs', lacs: 'lakhs',
  crore: 'crores', crores: 'crores', cr: 'crores',
};
const DAY = 86400000;

/* ---------- Reading the file ---------- */

export function readFile(text) {
  const body = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!body) return fail('empty', 'This file is empty', 'There is nothing in it to read. Choose a filings file that contains at least one filing.');
  let data;
  try { data = JSON.parse(body); } catch {
    return fail('not-json', 'This is not a filings file', 'We could not read it as JSON, the format filings are saved in. Check that you picked the right file and that it was downloaded completely.');
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.filings)) {
    return fail('wrong-shape', 'This file has no list of filings', 'It opened correctly, but the part named “filings” is missing. Check that you picked the right file.');
  }
  if (data.filings.length === 0) return fail('empty', 'No filings to show yet', 'The file opened correctly, but its list of filings is empty.');
  const usable = data.filings.filter((f) => f && typeof f === 'object' && typeof f.form === 'string');
  if (usable.length === 0) return fail('wrong-shape', 'We could not recognise any filings', 'The list has entries, but none of them says what type of filing it is.');
  return { ok: true, data };
}
const fail = (kind, title, help) => ({ ok: false, kind, title, help });

/* ---------- Small readers ---------- */

export function parseDate(value) {
  const s = String(value ?? '').trim();
  let y, m, d, style;
  let hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (hit) { [, y, m, d] = hit.map(Number); style = 'iso'; }
  else {
    hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); // Indian order: day first
    if (!hit) return null;
    [, d, m, y] = hit.map(Number); style = 'day-first';
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y < 1850 || y > 2100) return null;
  return { date, style };
}

export function parseYear(value) {
  const hit = /^(\d{4})-(\d{2}|\d{4})$/.exec(String(value ?? '').trim());
  if (!hit) return null;
  const start = Number(hit[1]);
  if (start < 1850 || start > 2100 || Number(hit[2]) % 100 !== (start + 1) % 100) return null;
  return start;
}
export const yearName = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
export const yearOfDate = (date) => date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;

function number(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const n = Number(value.replace(/[,\s₹]/g, ''));
  return Number.isFinite(n) ? n : null;
}
const tidy = (n) => Math.round(n * 1e6) / 1e6; // removes 0.1 + 0.2 style noise
const list = (items) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const shortList = (items, max = 4) => items.length <= max ? list(items) : `${items.slice(0, max - 1).join(', ')} and ${items.length - max + 1} more`;
export const showDate = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('Sept', 'Sep');
const showNumber = (n) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

/* ---------- Cleaning ---------- */

export function clean(data) {
  const issues = [];
  const add = (issue) => issues.push({ level: 'main', years: [], filings: [], ...issue });

  const records = data.filings.filter((f) => f && typeof f === 'object' && typeof f.form === 'string').map((raw, i) => {
    const d = parseDate(raw.filed);
    return { raw, position: i, id: String(raw.id ?? 'No number'), form: raw.form.trim(), date: d?.date ?? null, dateStyle: d?.style ?? null, year: parseYear(raw.financial_year), used: true, reason: '' };
  });
  const skipped = data.filings.length - records.length;

  // The same filing listed twice
  const seen = new Map(); const copies = [];
  for (const r of records) {
    const same = JSON.stringify({ ...r.raw, filed: r.date ? r.date.getTime() : r.raw.filed }, Object.keys(r.raw).sort());
    if (seen.has(same) && r.raw.id != null) { r.used = false; r.reason = 'Repeat of the same filing'; copies.push(r); } else seen.set(same, r);
  }
  const live = () => records.filter((r) => r.used);

  // Accounts: read figures and units
  const accounts = [];
  const unreadable = [];
  for (const r of live().filter((x) => x.form === 'Accounts')) {
    const unit = UNIT_NAMES[String(r.raw.unit ?? '').trim().toLowerCase()];
    const revenue = number(r.raw.revenue), profit = number(r.raw.profit);
    if (r.year == null || !unit || (revenue == null && profit == null)) { r.used = false; r.reason = 'Year, unit or figures could not be read'; unreadable.push(r); continue; }
    accounts.push({ record: r, year: r.year, unit, unitUsed: unit, rawRevenue: revenue, rawProfit: profit });
  }

  // More than one set of accounts for a year: the revised or latest one wins
  const byYear = new Map(); const replaced = [];
  for (const a of accounts) {
    const old = byYear.get(a.year);
    if (!old) { byYear.set(a.year, a); continue; }
    const rank = (x) => [/revis/i.test(String(x.record.raw.note ?? '')) ? 1 : 0, x.record.date?.getTime() ?? 0, x.record.position];
    const [ra, ro] = [rank(a), rank(old)];
    const diff = ra.map((v, i) => v - ro[i]).find((v) => v !== 0) ?? 1;
    const [win, lose] = diff > 0 ? [a, old] : [old, a];
    byYear.set(a.year, win); lose.record.used = false; lose.record.reason = `Replaced by ${win.record.id}`;
    replaced.push({ win, lose });
  }

  const convert = (a) => {
    const k = LAKHS_PER_UNIT[a.unitUsed];
    a.revenue = a.rawRevenue == null ? null : tidy(a.rawRevenue * k);
    a.profit = a.rawProfit == null ? null : tidy(a.rawProfit * k);
  };
  const sorted = [...byYear.values()].sort((a, b) => a.year - b.year);
  sorted.forEach(convert);

  // Wrong unit label. Compare each year with the year before and after it in the file.
  // If it is at least 30 times out, and another unit would make it fit, use that unit.
  const wrongUnit = [];
  for (let i = 1; i < sorted.length - 1; i++) {
    const [p, a, n] = [sorted[i - 1], sorted[i], sorted[i + 1]];
    if (!(p.revenue > 0 && a.revenue > 0 && n.revenue > 0)) continue;
    const expected = Math.sqrt(p.revenue * n.revenue);
    const out = a.revenue / expected;
    if (out > 1 / 30 && out < 30) continue;
    const better = Object.keys(LAKHS_PER_UNIT).find((u) => {
      const fit = (a.rawRevenue * LAKHS_PER_UNIT[u]) / expected;
      return u !== a.unit && fit > 0.25 && fit < 4;
    });
    if (better) { a.unitUsed = better; convert(a); wrongUnit.push({ a, p, n }); }
  }

  // A jump we cannot explain. With only one year to compare, or neighbours that also look wrong,
  // we cannot tell a wrong unit from a real change. So we warn, and keep the figure as filed.
  const doubtful = [];
  const jump = (a, b) => a?.revenue > 0 && b?.revenue > 0 && Math.max(a.revenue / b.revenue, b.revenue / a.revenue) >= 30;
  for (let i = 1; i < sorted.length; i++) {
    if (!jump(sorted[i - 1], sorted[i])) continue;
    const firstIsOdd = i === 1 && sorted.length > 2 && !jump(sorted[1], sorted[2]);
    doubtful.push(firstIsOdd ? { a: sorted[0], other: sorted[1] } : { a: sorted[i], other: sorted[i - 1] });
  }

  /* ----- Write down the problems, most important first ----- */

  for (const { a, p, n } of wrongUnit) {
    add({
      key: 'unit-label', years: [a.year], filings: [a.record.id], onFigure: true, status: 'Corrected',
      title: `Wrong unit in the ${yearName(a.year)} accounts`,
      short: `The file says ${a.unit}. We read it as ${a.unitUsed}.`,
      said: `Revenue of ${showNumber(a.rawRevenue)} ${a.unit}. The years on either side are ${showNumber(p.revenue)} lakh and ${showNumber(n.revenue)} lakh.`,
      did: `We read the figures as ${a.unitUsed}, which makes revenue ${showNumber(a.revenue)} lakh.`,
      why: `As written, revenue would be about ${Math.round(Math.max(p.revenue / (a.rawRevenue * LAKHS_PER_UNIT[a.unit]), (a.rawRevenue * LAKHS_PER_UNIT[a.unit]) / p.revenue))} times ${a.rawRevenue * LAKHS_PER_UNIT[a.unit] < p.revenue ? 'smaller' : 'larger'} than the year before. Only ${a.unitUsed} fits the years around it.`,
    });
  }

  for (const { a, other } of doubtful) {
    const times = Math.round(Math.max(a.revenue / other.revenue, other.revenue / a.revenue));
    add({
      key: 'unit-doubt', years: [a.year], filings: [a.record.id], onFigure: true, status: 'Please check',
      title: `The ${yearName(a.year)} accounts may use the wrong unit`,
      short: 'This may be the wrong unit. Please check.',
      said: `Revenue of ${showNumber(a.rawRevenue)} ${a.unit}. That is about ${showNumber(times)} times ${a.revenue < other.revenue ? 'smaller' : 'larger'} than in ${yearName(other.year)}.`,
      did: 'We kept the figure exactly as filed and added this warning.',
      why: 'The business may really have changed this much, and there is not enough in the file to be sure. Check the original accounts.',
    });
  }

  const incorporation = live().find((r) => r.form === 'Incorporation' && r.date);
  const first = sorted[0]?.year, last = sorted.at(-1)?.year;
  const from = first == null ? null : Math.min(first, incorporation ? yearOfDate(incorporation.date) : first);
  const missing = [];
  if (first != null) for (let y = from; y <= last; y++) if (!byYear.has(y)) missing.push(y);
  if (missing.length) {
    const names = shortList(missing.map(yearName)); const one = missing.length === 1;
    add({
      key: 'missing-accounts', years: missing, onFigure: true, status: 'Left blank',
      title: `No accounts for ${names}`,
      short: 'There are no accounts for this year in the file.',
      said: `Accounts run from ${yearName(first)} to ${yearName(last)}, but ${names} ${one ? 'is' : 'are'} not there.`,
      did: `We left ${one ? 'the year' : 'those years'} empty on the charts, and did not work out growth across the gap as if it were one year.`,
      why: 'A gap is not zero, and a guess could mislead you.',
    });
  }

  // Loans
  const registered = live().filter((r) => r.form === 'Loan registered');
  for (const r of live().filter((x) => x.form === 'Loan repaid')) {
    const loan = registered.find((l) => l.raw.lender === r.raw.lender && number(l.raw.amount_inr) === number(r.raw.amount_inr));
    if (loan?.date && r.date && r.date < loan.date) {
      r.doubtful = true; r.placeInYear = yearOfDate(loan.date); r.loanDate = loan.date;
      add({
        key: 'loan-dates', years: [r.placeInYear], filings: [loan.id, r.id], status: 'Shown with a warning',
        title: 'A loan repaid before it was registered',
        short: 'The repayment date cannot be right, so the real date is unknown.',
        said: `The loan was registered on ${showDate(loan.date)}, but marked repaid on ${showDate(r.date)}.`,
        did: 'We show the loan as “marked repaid, date unclear”.',
        why: 'A loan cannot normally be repaid before it exists, so at least one date is likely to be wrong. The file does not show which.',
      });
    }
  }

  for (const { win, lose } of replaced) {
    const revised = /revis/i.test(String(win.record.raw.note ?? ''));
    const fig = (a) => `revenue ${showNumber(tidy((a.rawRevenue ?? 0) * LAKHS_PER_UNIT[a.unit]))} lakh, profit ${showNumber(tidy((a.rawProfit ?? 0) * LAKHS_PER_UNIT[a.unit]))} lakh`;
    add({
      key: 'replaced-accounts', years: [win.year], filings: [lose.record.id, win.record.id], onFigure: true, status: revised ? 'Used the revised one' : 'Used the latest one',
      title: `Two sets of accounts for ${yearName(win.year)}`,
      short: `These are the ${revised ? 'revised' : 'latest'} accounts. An earlier version was replaced.`,
      said: `${lose.record.id}: ${fig(lose)}. ${win.record.id}: ${fig(win)}${revised ? ', marked “Revised”' : ''}.`,
      did: `We used ${win.record.id} and left ${lose.record.id} out of the charts.`,
      why: 'Using both would count the year twice. The later version is the company’s own correction.',
    });
  }

  if (copies.length) {
    const ids = [...new Set(copies.map((r) => r.id))];
    add({
      key: 'duplicates', years: [...new Set(copies.map((r) => r.year).filter((y) => y != null))], filings: ids, status: 'Counted once',
      title: ids.length === 1 ? `Filing ${ids[0]} is listed twice` : `${ids.length} filings are listed more than once`,
      short: 'This filing is in the file twice. We counted it once.',
      said: `${shortList(ids)} ${ids.length === 1 ? 'appears' : 'appear'} again with the same details.`,
      did: 'We counted each filing once.', why: 'Counting a repeat would show the same year twice.',
    });
  }

  const sameNumber = [...groupBy(live(), (r) => r.id)].filter(([id, rs]) => id !== 'No number' && rs.length > 1);
  if (sameNumber.length) {
    const ids = sameNumber.map(([id]) => id);
    add({ key: 'shared-number', filings: ids, status: 'Shown as filed', title: 'Different filings share a number', said: `${shortList(ids)} ${ids.length === 1 ? 'is' : 'are'} used for more than one filing, with different details.`, did: 'We kept them as separate filings.', why: 'The details differ, so they may not be repeats.' });
  }

  const units = [...new Set(sorted.map((a) => a.unit))];
  if (units.length > 1) {
    add({
      key: 'mixed-units', status: 'Converted', title: `Money is written in ${units.length === 2 ? 'two' : 'three'} different units`,
      said: `The accounts use ${list(units)}.`, did: 'We turned every figure into lakhs before comparing, and show larger amounts in crores.',
      why: 'Without this, a figure in rupees would look far bigger than the same amount in crores.',
    });
  }

  const styles = records.filter((r) => r.dateStyle === 'day-first');
  if (styles.length && records.some((r) => r.dateStyle === 'iso')) {
    const ids = [...new Set(styles.map((r) => r.id))];
    add({
      key: 'date-style', filings: ids, status: 'Converted', title: 'Dates are written in two ways',
      said: `${shortList(ids)} ${styles.length === 1 ? 'has a date' : 'have dates'} written like ${styles[0].raw.filed}. The rest are written year first.`,
      did: `We read ${styles.length === 1 ? 'it' : 'them'} as day first, as is usual in India, and show all dates in one style.`, why: 'Mixed styles can put events in the wrong order.',
    });
  }

  const badDates = live().filter((r) => !r.date);
  if (badDates.length) add({ key: 'bad-dates', filings: badDates.map((r) => r.id), status: 'Shown with a warning', title: 'Some dates are missing or cannot be read', said: `${badDates.length} ${badDates.length === 1 ? 'filing has' : 'filings have'} no date we can read.`, did: 'Where there is no year to go by, we list them under “Date unclear”.', why: 'Guessing a date could change the story.' });
  if (unreadable.length || skipped) add({ key: 'unreadable', filings: unreadable.map((r) => r.id), status: 'Left out', title: 'Some filings could not be used', said: `${unreadable.length + skipped} ${unreadable.length + skipped === 1 ? 'entry is' : 'entries are'} missing a type, year, unit or figures, or ${unreadable.length + skipped === 1 ? 'has one' : 'have ones'} we cannot read.`, did: 'We left them out of the charts.', why: 'A figure without a year or unit cannot be compared safely.' });

  // Smaller points
  const returns = live().filter((r) => r.form === 'Annual return' && r.year != null);
  if (first != null && returns.length) {
    const have = new Set(returns.map((r) => r.year)); const none = [];
    for (let y = first; y <= last; y++) if (!have.has(y)) none.push(y);
    const counts = returns.filter((r) => number(r.raw.shareholders) != null).sort((a, b) => a.year - b.year);
    if (none.length) {
      add({
        key: 'missing-returns', level: 'minor', filings: returns.map((r) => r.id), status: 'Not guessed',
        title: 'Most annual returns are not in the file'.replace('Most', none.length > have.size ? 'Most' : 'Some'),
        said: `Returns are there for ${shortList([...have].sort().map(yearName))} only.${counts.length > 1 && counts[0].raw.shareholders !== counts.at(-1).raw.shareholders ? ` Shareholders went from ${counts[0].raw.shareholders} to ${counts.at(-1).raw.shareholders} in that time.` : ''}`,
        did: 'We show the number of shareholders only for the years we have.',
        why: `The file does not show exactly when shareholders changed, or why.${none.includes(last) ? ` The ${yearName(last)} return may not have been due yet.` : ''}`,
      });
    }
  }

  const delays = sorted.filter((a) => a.record.date && !/revis/i.test(String(a.record.raw.note ?? ''))).map((a) => ({ a, days: (a.record.date - Date.UTC(a.year + 1, 2, 31)) / DAY }));
  if (delays.length >= 3) {
    const usual = delays.map((d) => d.days).sort((x, y) => x - y)[Math.floor(delays.length / 2)];
    for (const { a } of delays.filter((d) => d.days > usual + 45)) {
      add({
        key: 'late', level: 'minor', years: [a.year], filings: [a.record.id], status: 'Mentioned only', title: `The ${yearName(a.year)} accounts came later than usual`,
        said: `They were filed on ${showDate(a.record.date)}, later in the year than the others.`, did: 'We mention it here and draw no conclusion from it.',
        why: a.year === 2019 ? 'Filing deadlines were relaxed in 2020 because of Covid, so this does not mean a rule was broken.' : 'The file does not say why.',
      });
    }
  }

  const dated = records.filter((r) => r.date);
  const jumbled = dated.filter((r, i) => i && r.date < dated[i - 1].date);
  if (jumbled.length) add({ key: 'order', level: 'minor', filings: [...new Set(jumbled.map((r) => r.id))], status: 'Sorted', title: 'Filings are not in date order', said: `${jumbled.length} ${jumbled.length === 1 ? 'filing comes' : 'filings come'} after a later one in the file.`, did: 'We sorted them by date.', why: 'The story should run in the order things happened.' });

  issues.sort((a, b) => (a.level === 'minor') - (b.level === 'minor'));
  issues.forEach((x, i) => { x.number = i + 1; });

  return {
    company: String(data.company ?? '').trim() || 'Unnamed company',
    note: String(data.note ?? '').trim(),
    incorporation: incorporation ?? null, accounts: byYear, missing, records, issues,
  };
}

function groupBy(items, key) { const m = new Map(); for (const x of items) m.set(key(x), [...(m.get(key(x)) ?? []), x]); return m; }
