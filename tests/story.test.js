import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile, clean, parseDate, parseYear } from '../js/clean.js';
import { buildStory, money } from '../js/story.js';
import { EXAMPLES } from '../js/examples.js';

const text = readFileSync(new URL('../data/filings.json', import.meta.url), 'utf8');
const data = JSON.parse(text);
const c = clean(data);
const story = buildStory(c);
const year = (name) => story.chapters.find((x) => x.name === name);
const issue = (key) => c.issues.find((i) => i.key === key);
const accounts = (financial_year, revenue, unit = 'lakhs', more = {}) => ({ id: `T${financial_year}${more.id ?? ''}`, form: 'Accounts', filed: `${Number(financial_year.slice(0, 4)) + 1}-10-30`, financial_year, unit, revenue, profit: revenue / 10, ...more });

test('every year has the right figures, in lakhs', () => {
  const expected = { '2016-17': [18.4, -3.1], '2017-18': [96.4, 4.1], '2018-19': [214.7, 18.2], '2019-20': [198.3, -22.6], '2020-21': [null, null], '2021-22': [412.9, 29.8], '2022-23': [638, 54], '2023-24': [891, 77], '2024-25': [1124.6, 102.3] };
  assert.deepEqual(Object.fromEntries(story.chapters.map((x) => [x.name, [x.revenue, x.profit]])), expected);
});

test('all seven main problems and three smaller points are found', () => {
  assert.deepEqual(c.issues.filter((i) => i.level === 'main').map((i) => i.key), ['unit-label', 'missing-accounts', 'loan-dates', 'replaced-accounts', 'duplicates', 'mixed-units', 'date-style']);
  assert.deepEqual(c.issues.filter((i) => i.level === 'minor').map((i) => i.key), ['missing-returns', 'late', 'order']);
});

test('the original data is not changed', () => assert.deepEqual(data, JSON.parse(text)));
test('the repeated filing is counted once', () => assert.equal(c.records.filter((r) => r.id === 'S1081' && r.used).length, 1));
test('the revised accounts replace the first version', () => assert.deepEqual(issue('replaced-accounts').filings, ['S1166', 'S1171']));
test('the loan is shown as repaid with an unclear date, after it was registered', () => {
  const e = year('2019-20').events;
  assert.match(e[0], /loan of ₹1.2 crore from Sample Bank was registered/);
  assert.match(e[1], /marked repaid, date unclear/);
});
test('the key facts are right and name their filing', () => {
  const fact = (label) => [...story.facts.money, ...story.facts.company].find((f) => f.label === label);
  assert.equal(fact('Directors').value, 'Meera Joshi and Farah Khan'); assert.equal(fact('Directors').filing, 'S1131');
  assert.equal(fact('Revenue').value, '₹11.25 crore'); assert.equal(fact('Revenue').filing, 'S1266');
  assert.equal(fact('Filings read').value, '19'); assert.equal(fact('Problems found').value, '7');
  assert.match(fact('Loan').extra, /date unclear/);
});
test('growth is not claimed across a missing year as if it were one year', () => assert.match(year('2021-22').figures, /on 2019-20, the last accounts before it/));

test('fast but real growth is not “corrected”', () => {
  const r = clean({ filings: [accounts('2018-19', 5), accounts('2019-20', 60), accounts('2020-21', 400)] });
  assert.equal(r.issues.length, 0);
});
test('a wrong unit is found in other files too', () => {
  const r = clean({ filings: [accounts('2018-19', 300), accounts('2019-20', 35000000), accounts('2020-21', 420)] });
  assert.equal(r.accounts.get(2019).unitUsed, 'rupees');
  assert.equal(r.accounts.get(2019).revenue, 350);
});

test('a doubtful unit in the last year is warned about, never changed', () => {
  for (const [unit, asFiled] of [['rupees', 0.011246], ['crores', 112460]]) {
    const copy = JSON.parse(text); copy.filings.find((f) => f.id === 'S1266').unit = unit;
    const r = clean(copy);
    assert.equal(r.accounts.get(2024).revenue, asFiled);
    // 2023-24 can no longer be corrected safely, so it gets a warning too.
    assert.deepEqual(r.issues.filter((i) => i.key === 'unit-doubt').map((i) => i.years[0]), [2023, 2024]);
  }
});
test('a doubtful unit in the first year is warned about', () => {
  const r = clean({ filings: [accounts('2018-19', 300, 'rupees'), accounts('2019-20', 350), accounts('2020-21', 420)] });
  assert.deepEqual(r.issues.filter((i) => i.key === 'unit-doubt').map((i) => i.years[0]), [2018]);
});
test('a tiny figure is not described as a 100% fall', () => assert.match(buildStory(clean(JSON.parse(EXAMPLES.doubt()))).chapters.at(-1).figures, /down more than 99%/));
test('the real file has no doubtful units', () => assert.equal(issue('unit-doubt'), undefined));

test('dates and years', () => {
  assert.equal(parseDate('29/10/2019').date.getTime(), parseDate('2019-10-29').date.getTime());
  for (const bad of ['31/02/2020', '2020-13-01', 'soon', '', null]) assert.equal(parseDate(bad), null);
  assert.equal(parseYear('2019-20'), 2019); assert.equal(parseYear('1999-2000'), 1999); assert.equal(parseYear('2019-25'), null);
});
test('money is written the way people say it', () => {
  assert.equal(money(1124.6), '₹11.25 crore'); assert.equal(money(96.4), '₹96.4 lakh'); assert.equal(money(1), '₹1 lakh'); assert.equal(money(-3.1), '−₹3.1 lakh');
});

test('empty and wrong files get a clear message', () => {
  for (const [input, kind] of [['', 'empty'], ['  \n', 'empty'], [EXAMPLES.wrong(), 'not-json'], ['{"filings":[', 'not-json'], ['null', 'wrong-shape'], ['[]', 'wrong-shape'], ['{"filings":{}}', 'wrong-shape'], ['{"filings":[]}', 'empty'], ['{"filings":[1,null,{}]}', 'wrong-shape']]) {
    const r = readFile(input); assert.equal(r.ok, false); assert.equal(r.kind, kind, input); assert.ok(r.title && r.help);
  }
});
test('odd but readable files still make a story', () => {
  const files = [
    { filings: [{ form: 'Accounts' }] },
    { filings: [{ id: 1, form: 'Director left' }] },
    { filings: [{ id: 'a', form: 'Something new', filed: '2020-01-01' }] },
    { filings: [accounts('2019-20', 10)] },
    { filings: [accounts('2019-20', 'n/a'), accounts('2020-21', '1,20,000', 'Rupees')] },
    { filings: [{ id: 'x', form: 'Loan repaid', filed: 'unknown', amount_inr: 5, lender: 'B' }] },
    { filings: [{ id: 'x', form: 'Incorporation', filed: '2020-05-01', directors: 'not a list' }] },
    { filings: [accounts('2019-20', 0), accounts('2020-21', 0)] },
  ];
  for (const f of files) { const s = buildStory(clean(f)); assert.ok(s.headline); assert.doesNotMatch(JSON.stringify(s), /NaN|undefined|Infinity/); }
});
test('a very long file works', () => assert.equal(buildStory(clean(JSON.parse(EXAMPLES.long()))).chapters.filter((x) => x.state === 'known').length, 41));
