// Test files a visitor can open from the page, to see how it copes with bad input.
export const EXAMPLES = {
  empty: () => '',
  wrong: () => 'Dear sir, please find attached the invoice for March.',
  doubt: () => JSON.stringify({
    note: 'This company and every figure are made up.', company: 'Sample Tools Private Limited',
    filings: [['2021-22', 'lakhs', 320, 24], ['2022-23', 'lakhs', 410, 31], ['2023-24', 'lakhs', 520, 44], ['2024-25', 'rupees', 640, 58]]
      .map(([financial_year, unit, revenue, profit], i) => ({ id: `D${i + 1}`, form: 'Accounts', filed: `${2022 + i}-10-28`, financial_year, unit, revenue, profit })),
  }),
  long: () => {
    const filings = [{ id: 'L1', form: 'Incorporation', filed: '1984-05-02', financial_year: null, directors: ['Lakshmi Venkataraghavan Subramaniam', 'Bartholomew Fernandes', 'Ira Sen', 'Om Rao', 'Zoya Ali', 'Dev Nair'], capital_inr: 500000 }];
    let revenue = 12;
    for (let y = 1984; y <= 2024; y++) {
      revenue = Math.round(revenue * (1 + 0.16 * Math.sin(y) + 0.11) * 10) / 10;
      filings.push({ id: `L${y}A`, form: 'Accounts', filed: `${y + 1}-10-2${y % 10}`, financial_year: `${y}-${String((y + 1) % 100).padStart(2, '0')}`, unit: 'lakhs', revenue, profit: Math.round(revenue * 0.09 * Math.cos(y * 1.3) * 10) / 10 });
      filings.push({ id: `L${y}R`, form: 'Annual return', filed: `${y + 1}-11-25`, financial_year: `${y}-${String((y + 1) % 100).padStart(2, '0')}`, shareholders: 6 + (y % 7) });
    }
    return JSON.stringify({ note: 'This company and every figure are made up.', company: 'The Great Southern Peninsular Handloom, Packaging, Cold Storage and Agricultural Implements Manufacturing and Trading Company (Coimbatore) Private Limited', filings });
  },
};
