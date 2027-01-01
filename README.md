# A company’s story

A page that turns a company’s filings into a story a business owner can read in a minute. Made for the FileSure take-home task. The company, Tarangini Packaging Private Limited, and all its figures are made up.

## What the page shows

1. A one-minute summary
2. Revenue and profit for each year
3. What happened, year by year
4. Each problem found in the filings, and how it was handled
5. The original filings, exactly as written

Visitors can also open another filings file in the same format.

## How the parts connect

`data/filings.json` → `js/clean.js` → `js/story.js` → `js/view.js`

| File | Job |
|---|---|
| `data/filings.json` | The original filings. Never changed. |
| `js/clean.js` | Checks the file, fixes what is safe to fix, and records every problem |
| `js/story.js` | Turns the clean records into plain sentences |
| `js/view.js` | Draws the page |
| `js/app.js` | Loads files and shows messages when something goes wrong |
| `js/examples.js` | Empty, wrong, doubtful and very long files for testing |
| `tests/story.test.js` | Checks the figures, the problems and bad input |

There is no framework and no build step.

## Problems found in the data

| Problem | What the page does |
|---|---|
| 2023-24 accounts (S1239) say lakhs, but only crores fits the years around them | Reads them as crores and says so |
| No accounts for 2020-21 | Leaves a marked gap. No zero, no estimate |
| Loan marked repaid (S1190) before it was registered (S1102) | Shows it as “marked repaid, date unclear” |
| Two sets of accounts for 2021-22 (S1166, S1171) | Uses the revised set |
| S1081 is listed twice | Counts it once |
| Money in rupees, lakhs and crores | Converts everything before comparing |
| One date written day first | Reads both styles |

Three smaller points are also noted on the page: missing annual returns, accounts filed later than usual, and filings out of date order.

The checks are general rules, not fixes written for this one company. For example, a unit is corrected only when a year is at least 30 times out of line with the years on both sides, and another unit makes it fit.

## Known limits

- When a year is at least 30 times out of line but we cannot be sure why, such as in the first or last year, the page keeps the figure as filed and shows a warning. It does not correct it, because a very good or very bad year may be real.
- Filing dates are used to place events. The event itself may have happened earlier.

## Run it on your computer

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` by double-clicking will not work, because browsers block pages from loading data that way.

## Run the tests

Needs Node.js 20 or later.

```
node --test
```

## AI chats

The full, unedited chats are in `ai-chats/`.

## Fonts

Libre Franklin, under the SIL Open Font License. The licence is in `fonts/`.

## Design

The colours, outlined cards, label-and-value rows and “On this page” menu follow the company pages on filesure.in, so the page would fit there. FileSure’s logo is not used.
