# Financial Movement Dashboard — audit and test notes

Build: `2026-12-10-insights-help`

## Fixes included

- Initial account opening balances are treated as manual opening capital, not income.
- Existing transaction categories missing from the saved category lists are restored to those lists so they remain selectable.
- Date parsers reject impossible calendar dates rather than silently rolling them into another month.
- Weekly/fortnightly schedule posting checks the actual occurrence date, so an earlier payment in the same month does not suppress later occurrences.
- Schedule matching distinguishes income, expense and transfer schedules.
- Manual and automatic schedule posting avoid adding an occurrence already present in the ledger.
- Scheduled transactions are sorted in their own month.
- Rollover balances refresh when the vault opens, when the selected month changes, and after adding, deleting, moving, resetting or undoing transactions that can affect a cleared balance.
- Automatic schedule posting is on by default; it can be switched off on the Schedules page.
- Dashboard spending comparison is against the immediately previous month; current-month comparisons use matching elapsed dates, with shorter prior months capped at their final day.

## Run the regression tests

From this folder, with Node.js installed:

```bash
node --check state.js
node --check helpers.js
node --check accounts.js
node --check vault.js
node --check ledger.js
node --check budgets.js
node --check planning.js
node --check views.js
node --check startup.js
node test_finance.js
node test_comparison.js
```

## Scope and limitations

The regression suite covers financial calculations, paid/pending handling, rollover propagation, opening-balance classification, strict date parsing, schedule recurrence and deduplication, schedule direction matching, linked transfer mirrors, rollover refresh after delete/move/reset/undo, and previous-month spending comparisons (including partial months, month-end clamping, missing history, and exclusion of internal transfers).

The supplied JSON backup was also loaded into the dashboard logic and audited in memory. No cloud account was connected, no Supabase data was changed, and the backup file is not included in this ZIP.

The browser end-to-end tests run in the separate test kit against a stand-in for Supabase. A live Supabase authentication/sync test and verification against live bank balances are done by hand by the owner, not by the scripts. Therefore this build has passed the checks listed above, but cannot honestly be described as guaranteed bug-free in every browser or live environment.

## Browser tests

The browser end-to-end tests (Playwright with a stand-in for Supabase, run on real-shaped backups) are kept in the separate test kit (`dashboard-test-kit.zip`, run with `python3 run_all.py <app folder>`), not in this folder. The old optional `test_ui.py` Selenium script has been removed.
