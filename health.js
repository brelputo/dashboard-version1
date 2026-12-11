window.__build = window.__build || {}; window.__build['health.js'] = '2026-12-11-gemini-cats';
/* HEALTH CHECK: 25 checks on your data (14 that look for real problems, 11 that point out things worth a look).
   It only READS. It works on the data as it is, on private copies, and never changes, saves or deletes anything.
   Part of the Financial Movement Dashboard. Plain script (not a module). */

const HC_FILES = ['state.js', 'helpers.js', 'accounts.js', 'vault.js', 'ledger.js', 'budgets.js', 'planning.js', 'views.js', 'health.js', 'startup.js'];

/* ---------- small helpers ---------- */
function hcCents(v) { return Math.round((Number(v) || 0) * 100); }
// amount as a number; NaN when it cannot be read as one
function hcNum(v) { if (v === '' || v == null) return 0; if (typeof v === 'number') return v; return Number(String(v).replace(/[$,\s]/g, '')); }
// strict day/month/year; null when it is not a real calendar day
function hcDate(s) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    const d = +m[1], mo = +m[2] - 1, y = +m[3], dt = new Date(y, mo, d);
    return (dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d) ? dt : null;
}
function hcIso(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2] - 1, d = +m[3], dt = new Date(y, mo, d);
    return (dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d) ? dt : null;
}
function hcKey(key) {
    const m = rawMonthNames.find(n => String(key).startsWith(n));
    if (!m) return null;
    const y = parseInt(String(key).slice(m.length), 10);
    if (isNaN(y)) return null;
    const i = rawMonthNames.indexOf(m);
    return { y, i, abs: y * 12 + i };
}
function hcKeyOf(abs) { return rawMonthNames[((abs % 12) + 12) % 12] + Math.floor(abs / 12); }
function hcMonthName(abs) { return SHORT_MONTHS[((abs % 12) + 12) % 12] + ' ' + Math.floor(abs / 12); }
function hcNorm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
function hcMedian(a) { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
function hcIsManualOpening(t) { return String(t.method || '').trim() === 'Previous Balance' && !!t.manual; }
function hcAmt(t) { const c = hcNum(t.credit), d = hcNum(t.debit); return (isFinite(c) ? c : 0) - (isFinite(d) ? d : 0); }
function hcLineText(L) {
    const a = hcAmt(L.t);
    return `${L.A.name} · ${L.t.date || 'no date'} · ${String(L.t.desc || '').trim() || '(no description)'} · ${a < 0 ? '−' : '+'}${fmt(Math.abs(a))}`;
}
// a finding that points at one line carries the line itself, so Open can scroll to that exact row
function hcFp(t) { return { date: t.date, desc: t.desc, debit: t.debit, credit: t.credit, method: t.method, paid: t.paid, cost: t.cost, creditCat: t.creditCat }; }
function hcSameLine(t, f) { return ['date', 'desc', 'debit', 'credit', 'method', 'paid', 'cost', 'creditCat'].every(k => String(t[k] == null ? '' : t[k]) === String(f[k] == null ? '' : f[k])); }
function hcAt(L, text) { return { text: text || hcLineText(L), acct: L.A.id, key: L.key, t: L.t, fp: hcFp(L.t) }; }
let hcJump = [];   // what each Open button on the page points at

/* everything the checks need, read without changing anything */
function hcContext() {
    const today = startOfToday();
    const accts = accounts.map(a => {
        // the account on screen is read where it lives; nothing is copied back or repaired by this check
        const raw = (a.id === activeAccountId) ? getAcctState() : a.data;
        const d = (raw && typeof raw === 'object') ? raw : {};
        return { a, id: a.id, name: a.name, type: a.type === 'savings' ? 'savings' : 'everyday', d, ds: (d.datasets && typeof d.datasets === 'object') ? d.datasets : {} };
    });
    const lines = [];
    accts.forEach(A => Object.keys(A.ds).forEach(key => {
        const p = hcKey(key), arr = A.ds[key] && A.ds[key].data;
        if (!p || !Array.isArray(arr)) return;
        arr.forEach((t, i) => { if (t && typeof t === 'object') lines.push({ A, key, p, i, t, rollover: isRolloverTx(t) }); });
    }));
    const thisAbs = today.getFullYear() * 12 + today.getMonth();
    return { today, accts, lines, thisAbs, thisKey: hcKeyOf(thisAbs), cash: {} };
}
/* Run a calculation "as if" another account were open, on a PRIVATE COPY of it, so the real data is never touched
   (the dashboard's own account switcher tidies things up as it goes, which would hide problems and change data). */
function hcWith(A, fn) {
    if (A.id === activeAccountId) return fn();
    let copy;
    try { copy = cleanAcctData(JSON.parse(JSON.stringify(A.a.data || {}))); } catch (e) { return null; }
    const home = getAcctState(), flag = saveAfterSwap;
    acctSwapDepth++;   // while this is above 0 the dashboard will not save, repair or reconcile anything
    try { setAcctState(copy); normalizeVault(); return fn(); }
    finally { setAcctState(home); acctSwapDepth--; saveAfterSwap = flag; }
}
// the dashboard's own closing balance for each month up to this one, per account
function hcCashMap(c, A) {
    if (c.cash[A.id]) return c.cash[A.id];
    const out = hcWith(A, () => {
        const o = {};
        Object.keys(A.ds).forEach(k => { const p = hcKey(k); if (p && p.abs <= c.thisAbs) o[k] = cashBalanceFor(k); });
        return o;
    }) || {};
    return (c.cash[A.id] = out);
}

/* ---------- the 22 checks ---------- */
const HC_CHECKS = [
    /* ===== problems ===== */
    {
        id: 'balances', kind: 'problem', title: 'Balances add up',
        what: 'The balance the dashboard shows for each account matches a fresh recount of every Paid line.',
        run(c) {
            const out = [];
            c.accts.forEach(A => {
                const app = hcCashMap(c, A)[c.thisKey];
                if (app == null) return;
                let sum = 0;
                c.lines.forEach(L => {
                    if (L.A !== A || L.p.abs > c.thisAbs || !txIsPaid(L.t)) return;
                    if (String(L.t.method || '').trim() === 'Previous Balance' && !L.t.manual) return;   // automatic carry-over rows are not new money
                    const cr = hcNum(L.t.credit), db = hcNum(L.t.debit);
                    if (isFinite(cr) && isFinite(db)) sum += hcCents(cr) - hcCents(db);
                });
                if (Math.abs(hcCents(app) - sum) > 0) out.push({ text: `${A.name}: the dashboard shows ${fmt(app)}, but adding up your lines gives ${fmt(sum / 100)}.`, acct: A.id, view: 'dashboard' });
            });
            return out;
        }
    },
    {
        id: 'carry', kind: 'problem', title: 'Each month starts where the last one ended',
        what: 'Every month\'s opening balance equals the previous month\'s closing balance, in every account.',
        run(c) {
            const out = [];
            c.lines.forEach(L => {
                if (L.p.abs > c.thisAbs || String(L.t.method || '').trim() !== 'Previous Balance' || L.t.manual || !/previous period/i.test(L.t.desc || '')) return;
                const prevKey = hcKeyOf(L.p.abs - 1);
                if (!L.A.ds[prevKey]) return;
                const prev = hcCashMap(c, L.A)[prevKey];
                if (prev == null) return;
                const opening = hcAmt(L.t);
                if (hcCents(opening) !== hcCents(prev)) out.push(hcAt(L, `${L.A.name}, ${hcMonthName(L.p.abs)}: opens at ${fmt(opening)}, but ${hcMonthName(L.p.abs - 1)} closed at ${fmt(prev)}.`));
            });
            return out;
        }
    },
    {
        id: 'transfers', kind: 'problem', title: 'Transfers have both halves',
        what: 'Right now, every transfer out has exactly one matching receiving line in the other account (same amount and date) and no receiving line is on its own. The dashboard also mends most transfer mismatches by itself whenever a page opens, so this is a second safety net.',
        run(c) {
            const out = [], mirrors = new Map(), senders = new Set();
            c.lines.forEach(L => { if (L.t.xferFrom && L.t.xferFrom.id) { const k = L.t.xferFrom.id; (mirrors.get(k) || mirrors.set(k, []).get(k)).push(L); } });
            c.lines.forEach(L => {
                const x = L.t.xfer; if (!x || !x.id) return;
                senders.add(x.id);
                const target = c.accts.find(A => A.id === x.to);
                if (!target) { out.push(hcAt(L, `${hcLineText(L)}: it goes to an account that no longer exists.`)); return; }
                const got = (mirrors.get(x.id) || []).filter(M => M.A === target);
                if (!got.length) out.push(hcAt(L, `${hcLineText(L)}: nothing arrived in ${target.name}.`));
                else if (got.length > 1) out.push(hcAt(L, `${hcLineText(L)}: it arrived ${got.length} times in ${target.name}.`));
                else {
                    const m = got[0];
                    if (hcCents(hcNum(m.t.credit)) !== hcCents(hcNum(L.t.debit))) out.push(hcAt(L, `${hcLineText(L)}: ${target.name} received ${fmt(hcNum(m.t.credit))} instead.`));
                    else if (String(m.t.date) !== String(L.t.date)) out.push(hcAt(L, `${hcLineText(L)}: ${target.name} shows it on ${m.t.date}.`));
                    else if (txIsPaid(m.t) !== txIsPaid(L.t)) out.push(hcAt(L, `${hcLineText(L)}: marked ${txIsPaid(L.t) ? 'Paid' : 'Pending'} here, but ${txIsPaid(m.t) ? 'Paid' : 'Pending'} in ${target.name}.`));
                }
            });
            c.lines.forEach(L => {
                if (!L.rollover && !L.t.xfer && !L.t.xferFrom && hcNum(L.t.debit) > 0 && hcNorm(L.t.cost) === 'transfer out') {
                    out.push(hcAt(L, `${hcLineText(L)}: marked as Transfer Out, but not linked to any receiving account.`));
                }
            });
            mirrors.forEach((arr, id) => { if (!senders.has(id)) arr.forEach(M => out.push(hcAt(M, `${hcLineText(M)}: the sending line is missing.`))); });
            return out;
        }
    },
    {
        id: 'amounts', kind: 'problem', title: 'Every amount can be read',
        what: 'No line has an amount that is negative or is not a number.',
        run(c) {
            const out = [];
            c.lines.forEach(L => ['credit', 'debit'].forEach(f => {
                const raw = L.t[f];
                if (raw === '' || raw == null) return;
                const n = hcNum(raw);
                if (!isFinite(n)) out.push(hcAt(L, `${L.A.name} · ${L.t.date || 'no date'} · ${String(L.t.desc || '').trim() || '(no description)'}: the ${f} amount "${String(raw).slice(0, 20)}" is not a number.`));
                else if (n < 0) out.push(hcAt(L, `${L.A.name} · ${L.t.date || 'no date'} · ${String(L.t.desc || '').trim() || '(no description)'}: the ${f} amount is negative (${n}).`));
            }));
            return out;
        }
    },
    {
        id: 'dates', kind: 'problem', title: 'Every date is real and in the right month',
        what: 'No line has an impossible date (like 31/02) or sits under a different month than its date.',
        run(c) {
            const out = [];
            c.lines.forEach(L => {
                const dt = hcDate(L.t.date);
                if (!dt) { out.push(hcAt(L, `${L.A.name} · ${L.t.date ? '"' + L.t.date + '"' : 'no date'} · ${String(L.t.desc || '').trim() || '(no description)'}: not a real date.`)); return; }
                if (L.rollover) return;
                if (dt.getFullYear() !== L.p.y || dt.getMonth() !== L.p.i) out.push(hcAt(L, `${hcLineText(L)}: dated ${L.t.date} but filed under ${hcMonthName(L.p.abs)}.`));
            });
            return out;
        }
    },
    {
        id: 'bothcols', kind: 'problem', title: 'No line is both money in and money out',
        what: 'Each line has an amount in one column only (credit or debit), never both.',
        run(c) { return c.lines.filter(L => hcNum(L.t.credit) > 0 && hcNum(L.t.debit) > 0).map(L => hcAt(L, `${L.A.name} · ${L.t.date} · ${String(L.t.desc || '').trim()}: has both a credit (${fmt(hcNum(L.t.credit))}) and a debit (${fmt(hcNum(L.t.debit))}).`)); }
    },
    {
        id: 'cats', kind: 'problem', title: 'Every category still exists',
        what: 'No line uses a category that has been deleted from its account.',
        run(c) {
            const out = [], sets = new Map();
            c.accts.forEach(A => sets.set(A, { e: new Set((A.d.categories || []).map(hcNorm)), c: new Set((A.d.creditCategories || []).map(hcNorm)) }));
            c.lines.forEach(L => {
                if (L.rollover) return;
                const s = sets.get(L.A);
                if (hcNum(L.t.debit) > 0 && hcNorm(L.t.cost) && !s.e.has(hcNorm(L.t.cost))) out.push(hcAt(L, `${hcLineText(L)}: the category "${L.t.cost}" no longer exists.`));
                if (hcNum(L.t.credit) > 0 && hcNorm(L.t.creditCat) && !s.c.has(hcNorm(L.t.creditCat))) out.push(hcAt(L, `${hcLineText(L)}: the income category "${L.t.creditCat}" no longer exists.`));
            });
            return out;
        }
    },
    {
        id: 'files', kind: 'problem', title: 'All dashboard files match',
        what: 'Every file is the same version and none is missing, so a half-updated install gets caught.',
        run() {
            const out = [], want = document.documentElement.getAttribute('data-build'), have = window.__build || {};
            (window.__missingFiles || []).forEach(f => out.push({ text: `${f} did not load.` }));
            HC_FILES.forEach(f => { if (!have[f]) out.push({ text: `${f} is not loaded.` }); else if (have[f] !== want) out.push({ text: `${f} is version ${have[f]}, but the page is ${want}. Replace it with the one from the latest zip.` }); });
            return out;
        }
    },
    {
        id: 'cloud', kind: 'problem', title: 'Saved to the cloud',
        what: 'The last save worked and nothing is waiting to be saved.',
        run() {
            const out = [], dot = document.getElementById('sync-status'), cls = dot ? dot.className : '';
            let note = lastSaveOkMs ? 'Last saved to the cloud at ' + new Date(lastSaveOkMs).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' }) + '.' : 'No changes have needed saving since you opened the dashboard.';
            if (typeof supabaseClient === 'undefined' || !supabaseClient) out.push({ sev: 'look', text: 'Not connected to the cloud right now, so nothing can be saved.' });
            if (/\berror\b/.test(cls)) out.push({ sev: 'problem', text: 'The last save failed. Click the sync button at the top to retry.' });
            else if (saveTimer || saving || /\bsaving\b/.test(cls)) out.push({ sev: 'look', text: 'Changes are still being saved. Run the check again in a moment.' });
            return { items: out, note };
        }
    },
    {
        id: 'backup', kind: 'problem', title: 'Backup is recent',
        what: 'Your last backup is less than ' + 7 + ' days old.',
        run() {
            const l = backupLastMs();
            if (!l) return [{ text: 'No backup has been made yet.' }];
            const days = Math.floor((Date.now() - l) / 86400000);
            return { items: days >= BACKUP_EVERY_DAYS ? [{ text: `Your last backup was ${days} days ago.` }] : [], note: days <= 0 ? 'Last backup: today.' : `Last backup: ${days} day${days === 1 ? '' : 's'} ago.` };
        }
    },
    {
        id: 'futurepaid', kind: 'problem', fineOk: true, title: 'Nothing is marked Paid before its date',
        what: 'No line is marked Paid when its date has not arrived yet. If you paid in advance on purpose, press "This is fine".',
        run(c) { return c.lines.filter(L => !L.rollover && txIsPaid(L.t) && hcDate(L.t.date) && hcDate(L.t.date) > c.today && (hcNum(L.t.credit) || hcNum(L.t.debit))).map(L => hcAt(L, `${hcLineText(L)}: marked Paid, but that day has not come yet.`)); }
    },
    {
        id: 'rollover', kind: 'problem', title: 'Carry-over lines are untouched',
        what: 'Each month has only one "Previous Period Balance" line and nobody has edited it by hand.',
        run(c) {
            const out = [], per = new Map();
            c.lines.forEach(L => {
                if (String(L.t.method || '').trim() !== 'Previous Balance') return;
                const k = L.A.id + '|' + L.key; (per.get(k) || per.set(k, []).get(k)).push(L);
                if (!L.t.manual && /previous period/i.test(L.t.desc || '') && (hcNum(L.t.debit) > 0 || hcNorm(L.t.cost))) out.push(hcAt(L, `${L.A.name}, ${hcMonthName(L.p.abs)}: the carry-over line has been edited (it should only hold the opening balance).`));
            });
            per.forEach(arr => { if (arr.length > 1) out.push(hcAt(arr[0], `${arr[0].A.name}, ${hcMonthName(arr[0].p.abs)}: has ${arr.length} carry-over lines (it should have one).`)); });
            return out;
        }
    },
    {
        id: 'schedvalid', kind: 'problem', title: 'Schedules are valid',
        what: 'Every schedule has a real amount and date, and no transfer schedule points to an account that is gone.',
        run(c) {
            const out = [];
            c.accts.forEach(A => (Array.isArray(A.d.schedules) ? A.d.schedules : []).forEach(s => {
                const nm = `${A.name}, schedule "${String(s.name || '').trim() || '(no name)'}"`, go = { acct: A.id, view: 'schedules', sid: s.id };
                if (!(Number(s.amount) > 0)) out.push({ ...go, text: `${nm}: the amount is missing or not above $0.` });
                if (!hcIso(s.nextDate)) out.push({ ...go, text: `${nm}: the next date is not a real date.` });
                if (!['out', 'in', 'transfer'].includes(s.kind)) out.push({ ...go, text: `${nm}: unknown type "${s.kind}".` });
                if (s.kind === 'transfer' && (!s.toAccount || !c.accts.some(x => x.id === s.toAccount) || s.toAccount === A.id)) out.push({ ...go, text: `${nm}: the account it moves money to is missing or gone.` });
            }));
            return out;
        }
    },

    {
        id: 'subsvalid', kind: 'problem', title: 'Subscriptions and templates are valid',
        what: 'Every subscription and recurring template has a valid amount, date, cycle and category.',
        run(c) {
            const out = [];
            c.accts.forEach(A => {
                const cats = new Set((A.d.categories || []).map(hcNorm));
                (Array.isArray(A.d.subscriptions) ? A.d.subscriptions : []).forEach(s => {
                    const nm = `${A.name}, subscription "${String(s.name || '').trim() || '(no name)'}"`, go = { acct: A.id, view: 'subscriptions' };
                    if (!(Number(s.amount) > 0)) out.push({ ...go, text: `${nm}: the amount is missing or not above $0.` });
                    if (!hcIso(s.nextDue)) out.push({ ...go, text: `${nm}: the next due date is not a real date.` });
                    if (typeof SUB_CYCLES === 'object' && !SUB_CYCLES[s.cycle]) out.push({ ...go, text: `${nm}: unknown billing cycle "${s.cycle}".` });
                    if (hcNorm(s.category) && !cats.has(hcNorm(s.category))) out.push({ ...go, text: `${nm}: the category "${s.category}" no longer exists.` });
                });
                (Array.isArray(A.d.recurringTemplates) ? A.d.recurringTemplates : []).forEach(t => {
                    const nm = `${A.name}, recurring template "${String(t.desc || '').trim() || '(no name)'}"`, go = { acct: A.id, view: 'dashboard', fn: 'recurring' };
                    if (!(Number(t.amount) > 0)) out.push({ ...go, text: `${nm}: the amount is missing or not above $0.` });
                    if (hcNorm(t.category) && !cats.has(hcNorm(t.category))) out.push({ ...go, text: `${nm}: the category "${t.category}" no longer exists.` });
                });
            });
            return out;
        }
    },

    /* ===== worth a look ===== */
    {
        id: 'dupes', kind: 'look', title: 'Possible duplicates',
        what: 'Lines in the same account with the same day, description and amount. Often real (two beers), sometimes entered twice.',
        run(c) {
            const g = new Map();
            c.lines.forEach(L => { if (L.rollover || !hcNorm(L.t.desc) || !hcAmt(L.t)) return; const k = [L.A.id, L.t.date, hcNorm(L.t.desc), hcCents(hcAmt(L.t))].join('|'); (g.get(k) || g.set(k, []).get(k)).push(L); });
            const out = [];
            g.forEach(arr => { if (arr.length > 1) out.push(hcAt(arr[0], `${hcLineText(arr[0])} appears ${arr.length} times.`)); });
            return out;
        }
    },
    {
        id: 'unpaidpast', kind: 'look', title: 'Unpaid bills in the past',
        what: 'Pending expense lines dated before today. They may be forgotten bills, or already paid and not ticked.',
        run(c) { return c.lines.filter(L => !L.rollover && !txIsPaid(L.t) && hcNum(L.t.debit) > 0 && hcDate(L.t.date) && hcDate(L.t.date) < c.today).map(L => hcAt(L, `${hcLineText(L)}: still Pending.`)); }
    },
    {
        id: 'nocat', kind: 'look', title: 'Income with no category',
        what: 'Money coming in that has no income category, so it will not show under Wages or Interest.',
        run(c) { return c.lines.filter(L => !L.rollover && !L.t.xferFrom && hcNum(L.t.credit) > 0 && !hcNorm(L.t.creditCat)).map(L => hcAt(L, `${hcLineText(L)}: no income category.`)); }
    },
    {
        id: 'nocatspend', kind: 'look', title: 'Expenses with no category',
        what: 'Money going out that has no expense category, so it falls into Uncategorised and misses budgets.',
        run(c) { return c.lines.filter(L => !L.rollover && !L.t.xfer && !L.t.xferFrom && hcNum(L.t.debit) > 0 && !hcNorm(L.t.cost)).map(L => hcAt(L, `${hcLineText(L)}: no expense category.`)); }
    },
    {
        id: 'orphanbudgets', kind: 'look', title: 'Budgets for deleted categories',
        what: 'Budget limits that still exist for a category that was removed from the account.',
        run(c) {
            const out = [], mRe = /_(january|february|march|april|may|june|july|august|september|october|november|december)\d{4}$/;
            c.accts.forEach(A => {
                const cats = new Set((A.d.categories || []).map(hcNorm));
                const seen = new Set();
                Object.entries(A.d.categoryBudgets || {}).forEach(([k, v]) => {
                    if (!(Number(v) > 0)) return;
                    const cat = k.replace(mRe, '');
                    if (!cats.has(hcNorm(cat)) && !seen.has(hcNorm(cat))) {
                        seen.add(hcNorm(cat));
                        out.push({ acct: A.id, view: 'budgets', text: `${A.name}: a budget of ${fmt(Number(v))} is still set for deleted category "${cat}".` });
                    }
                });
            });
            return out;
        }
    },
    {
        id: 'nointerest', kind: 'look', title: 'Savings accounts that stopped earning interest',
        what: 'A savings account that earned interest last month but none yet this month (checked from the 8th).',
        run(c) {
            const out = [], re = /^\s*interest/i;
            if (c.today.getDate() < 8) return out;
            const got = (A, k) => ((A.ds[k] && A.ds[k].data) || []).some(t => t && !isRolloverTx(t) && txIsPaid(t) && hcNum(t.credit) > 0 && re.test(t.creditCat || ''));
            c.accts.forEach(A => { if (A.type === 'savings' && got(A, hcKeyOf(c.thisAbs - 1)) && !got(A, c.thisKey)) out.push({ text: `${A.name}: earned interest in ${hcMonthName(c.thisAbs - 1)}, but none yet in ${hcMonthName(c.thisAbs)}.`, acct: A.id, view: 'interest' }); });
            return out;
        }
    },
    {
        id: 'schedstale', kind: 'look', title: 'Schedules and templates that look out of date',
        what: 'A schedule or recurring template whose amount differs from what you last really paid.',
        run(c) {
            const out = [];
            c.accts.forEach(A => {
                const items = [];
                (Array.isArray(A.d.schedules) ? A.d.schedules : []).forEach(s => { if (s.active !== false && (s.kind === 'out' || s.kind === 'in')) items.push({ label: 'schedule', name: s.name, payee: s.payee, cat: '', byCat: false, amount: Number(s.amount), dir: s.kind, go: 'schedules', sid: s.id }); });
                (Array.isArray(A.d.recurringTemplates) ? A.d.recurringTemplates : []).forEach(t => items.push({ label: 'recurring template', name: t.desc, payee: '', cat: t.category, byCat: hcNorm(t.desc) === hcNorm(t.category), amount: Number(t.amount), dir: 'out', go: 'dashboard', fn: 'recurring' }));
                items.forEach(it => {
                    if (!(it.amount > 0) || !hcNorm(it.name)) return;
                    let best = null;
                    c.lines.forEach(L => {
                        if (L.A !== A || L.rollover || !txIsPaid(L.t)) return;
                        const dt = hcDate(L.t.date); if (!dt || dt > c.today) return;
                        const amt = it.dir === 'out' ? hcNum(L.t.debit) : hcNum(L.t.credit);
                        if (!(amt > 0)) return;
                        const same = hcNorm(L.t.desc) === hcNorm(it.name) || (it.payee && hcNorm(L.t.desc) === hcNorm(it.payee)) || (it.byCat && hcNorm(L.t.cost) === hcNorm(it.cat));
                        if (same && (!best || dt > best.dt)) best = { dt, amt, L };
                    });
                    if (best && Math.abs(best.amt - it.amount) > Math.max(0.5, it.amount * 0.02)) out.push({ text: `${A.name}: the ${it.label} "${it.name}" says ${fmt(it.amount)}, but your last one was ${fmt(best.amt)} on ${best.L.t.date}.`, acct: A.id, view: it.go, sid: it.sid, fn: it.fn });
                });
            });
            return out;
        }
    },
    {
        id: 'odd', kind: 'look', title: 'Unusually large amounts',
        what: 'A line much bigger than usual for its category, such as $1000 where you normally spend $100. This catches typos.',
        run(c) {
            const by = new Map();
            c.lines.forEach(L => { const d = hcNum(L.t.debit); if (L.rollover || L.t.xfer || !(d > 0) || !hcNorm(L.t.cost) || /invest/i.test(L.t.cost)) return; const k = L.A.id + '|' + hcNorm(L.t.cost); (by.get(k) || by.set(k, []).get(k)).push(L); });
            const hits = [];
            by.forEach(arr => {
                if (arr.length < 8) return;
                const med = hcMedian(arr.map(L => hcNum(L.t.debit)));
                arr.forEach(L => { const d = hcNum(L.t.debit); if (med > 0 && d > med * 5 && d >= med + 100) hits.push({ L, med, ratio: d / med }); });
            });
            return hits.sort((a, b) => b.ratio - a.ratio).map(h => hcAt(h.L, `${hcLineText(h.L)}: usually about ${fmt(h.med)} for "${h.L.t.cost}".`));
        }
    },
    {
        id: 'runout', kind: 'look', title: 'Money running out',
        what: 'An account below zero now, or one the dashboard expects to go below zero by the end of this month or the next two.',
        run(c) {
            const out = [];
            c.accts.forEach(A => {
                const now = hcCashMap(c, A)[c.thisKey];
                if (now != null && now < -0.004) { out.push({ text: `${A.name} is below zero now: ${fmt(now)}.`, acct: A.id, view: 'dashboard' }); return; }
                const worst = hcWith(A, () => {
                    let w = null;
                    for (let k = 0; k <= 2; k++) { const key = hcKeyOf(c.thisAbs + k); if (!A.ds[key]) continue; const v = calculateProjectedBalanceForMonth(key); if (v < -0.004 && (!w || v < w.v)) w = { v, key }; }
                    return w;
                });
                if (worst) out.push({ text: `${A.name} is expected to be at ${fmt(worst.v)} at the end of ${hcMonthName(hcKey(worst.key).abs)} after pending bills.`, acct: A.id, view: 'forecast' });
            });
            return out;
        }
    },
    {
        id: 'incomelate', kind: 'look', title: 'Income that has not arrived',
        what: 'Pending income dated before today. Either it is late, or it arrived and was not ticked as Paid.',
        run(c) { return c.lines.filter(L => !L.rollover && !L.t.xferFrom && !txIsPaid(L.t) && hcNum(L.t.credit) > 0 && hcDate(L.t.date) && hcDate(L.t.date) < c.today).map(L => hcAt(L, `${hcLineText(L)}: still Pending.`)); }
    },
    {
        id: 'interestodd', kind: 'look', title: 'Interest that looks off',
        what: 'Interest that works out to more than 10% a year on the balance, which usually means a typo ($8450 instead of $84.50).',
        run(c) {
            const out = [];
            c.accts.forEach(A => {
                if (A.type !== 'savings') return;
                [c.thisAbs - 1, c.thisAbs].forEach(abs => {
                    const key = hcKeyOf(abs); if (!A.ds[key]) return;
                    const im = hcWith(A, () => interestMonth(key));
                    if (!im || !(im.interest > 0) || !(im.avg > 0) || im.elapsed < 7) return;
                    const rate = im.interest / im.avg * (365 / im.days) * 100;
                    if (rate > 10) out.push({ text: `${A.name}, ${hcMonthName(abs)}: ${fmt(im.interest)} interest on an average balance of ${fmt(im.avg)} is about ${rate.toFixed(1)}% a year.`, acct: A.id, key, view: 'interest' });
                });
            });
            return out;
        }
    }
];

/* ---------- run everything ---------- */
/* "This is fine": remembered on this device only (browser storage), never touches your finance data */
function hcFineGet() { try { const a = JSON.parse(localStorage.getItem('hc_fine') || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
function hcFineSet(a) { try { localStorage.setItem('hc_fine', JSON.stringify(a.slice(-500))); } catch (_) { showToast('Could not remember that on this browser', true); } }
let hcIgn = [], hcFineShown = [];
function hcMark(n) { const k = hcIgn[n]; if (!k) return; const a = hcFineGet(); if (!a.some(x => x.k === k.k)) a.push(k); hcFineSet(a); renderHealthCheck(); }
function hcUnmark(n) { const k = hcFineShown[n]; if (!k) return; hcFineSet(hcFineGet().filter(x => x.k !== k.k)); renderHealthCheck(); }
function runHealthChecks() {
    const c = hcContext();
    const fine = hcFineGet(), fineKeys = new Set(fine.map(x => x.k));
    hcFineShown = [];
    return HC_CHECKS.map(ch => {
        let items = [], note = '', failed = null;
        try { const r = ch.run(c); if (Array.isArray(r)) items = r; else if (r) { items = r.items || []; note = r.note || ''; } }
        catch (e) { failed = (e && e.message) ? e.message : String(e); }
        if ((ch.kind === 'look' || ch.fineOk) && !failed) {
            items = items.filter(it => {
                if (!ch.fineOk && (it.sev || ch.kind) !== 'look') return true;
                it.ik = { k: ch.id + '|' + (it.acct || '') + '|' + it.text, text: it.text, title: ch.title };
                if (fineKeys.has(it.ik.k)) { hcFineShown.push(it.ik); return false; }
                return true;
            });
        }
        let status = 'ok';
        if (failed) status = 'error';
        else if (items.length) status = items.some(i => (i.sev || ch.kind) === 'problem') ? 'problem' : 'look';
        return { ch, items, note, failed, status };
    });
}

function healthGo(n) {
    const j = hcJump[n];
    if (!j) return;
    try {
        if (j.acct && j.acct !== activeAccountId) switchAccount(j.acct);
        if (j.key && !goToMonth(j.key)) { showToast('That month is not available', true); return; }
        if (j.t) {
            // open that month with no filter that could hide the line, then scroll to it and flash it
            ledgerCat = ''; ledgerMethod = ''; currentFilter = 'all';
            const si = document.getElementById('search-input'); if (si) si.value = '';
            const sa = document.getElementById('search-all'); if (sa) sa.checked = false;
            document.querySelectorAll('.filter-pills .pill').forEach((p, i) => p.classList.toggle('active', i === 0));
            showView('transactions');
            const arr = (datasets[j.key] && datasets[j.key].data) || [];
            let idx = arr.indexOf(j.t);
            if (idx < 0 && j.fp) idx = arr.findIndex(t => hcSameLine(t, j.fp));
            if (idx >= 0) flashLedgerRow(idx); else showToast('Opened the month, but could not find that exact line', true);
            return;
        }
        let v = j.view || 'dashboard';
        if (activeAcctType() === 'savings' && SAVINGS_HIDDEN_VIEWS.includes(v)) v = 'investments';
        showView(v);
        if (j.fn === 'recurring') { openRecurringModal(); return; }
        if (j.sid) requestAnimationFrame(() => {
            const row = document.querySelector('#sched-tbody tr[data-sid="' + String(j.sid).replace(/"/g, '') + '"]');
            if (!row) { showToast('Opened Schedules, but that schedule is hidden by a filter', true); return; }
            row.scrollIntoView({ block: 'center', behavior: 'smooth' });
            row.classList.add('row-flash');
            setTimeout(() => row.classList.remove('row-flash'), 2600);
        });
    } catch (e) { showToast('Could not open that one', true); }
}

function renderHealthCheck(manual) {
    const box = document.getElementById('hc-body');
    if (!box) return;
    const res = runHealthChecks();
    const n = s => res.filter(r => r.status === s).length;
    const probs = n('problem'), looks = n('look'), errs = n('error'), fine = n('ok'), total = res.length;
    const tone = probs ? 'bad' : (looks || errs) ? 'look' : 'ok';
    const parts = [`<strong>${fine} of ${total}</strong> checks are fine`];
    if (looks) parts.push(`<strong>${looks}</strong> worth a look`);
    if (probs) parts.push(`<strong>${probs}</strong> ${probs === 1 ? 'problem' : 'problems'}`);
    if (errs) parts.push(`<strong>${errs}</strong> could not run`);
    const headline = probs ? 'Something needs fixing.' : (looks || errs) ? 'Nothing is broken, but a few things are worth a look.' : 'Everything looks healthy.';
    document.getElementById('hc-sub').textContent = 'Read-only: nothing here changes your data · checked ' + new Date().toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    hcJump = []; hcIgn = [];
    const fineBtn = it => it.ik ? ` <button type="button" class="hc-go hc-fine" onclick="hcMark(${hcIgn.push(it.ik) - 1})">This is fine</button>` : '';
    const goBtn = it => (it.acct || it.view) ? ` <button type="button" class="hc-go" onclick="healthGo(${hcJump.push(it) - 1})">Open</button>` : '';
    const card = r => {
        const cls = { problem: 'bad', look: 'look', error: 'look', ok: 'ok' }[r.status], ic = { problem: '✕', look: '⚠', error: '?', ok: '✓' }[r.status];
        const tag = { problem: 'Problem', look: 'Worth a look', error: 'Could not run', ok: 'Fine' }[r.status];
        const shown = r.items.slice(0, 8), rest = r.items.slice(8);
        const li = it => `<li>${esc(it.text)}${goBtn(it)}${fineBtn(it)}</li>`;
        let body = '';
        if (r.failed) body = `<ul class="hc-items"><li>This check could not run (${esc(r.failed)}). Tell me this message.</li></ul>`;
        else if (r.items.length) body = `<ul class="hc-items">${shown.map(li).join('')}</ul>` + (rest.length ? `<details class="hc-more"><summary>…and ${rest.length} more</summary><ul class="hc-items">${rest.map(li).join('')}</ul></details>` : '');
        else if (r.note) body = `<div class="hc-note">${esc(r.note)}</div>`;
        return `<div class="card hc-card hc-${cls}"><div class="hc-row"><span class="hc-ic" aria-hidden="true">${ic}</span><div class="hc-main"><b>${esc(r.ch.title)}</b><div class="hc-what">${esc(r.ch.what)}</div></div><span class="hc-tag">${tag}</span></div>${body}</div>`;
    };
    const order = ['problem', 'error', 'look', 'ok'];
    box.innerHTML = `
        <div class="card hc-hero hc-${tone}"><span class="hc-hero-ic" aria-hidden="true">${tone === 'ok' ? '✓' : tone === 'bad' ? '✕' : '⚠'}</span><div><div class="hc-hero-title">${headline}</div><div class="hc-hero-sub">${parts.join(' · ')}</div></div></div>
        ${order.map(s => res.filter(r => r.status === s).map(card).join('')).join('')}
        ${hcFineShown.length ? `<details class="card hc-card hc-ok hc-fined"><summary><b>Marked as fine (${hcFineShown.length})</b> · hidden from the list above</summary><ul class="hc-items">${hcFineShown.map((k, i) => `<li>${esc(k.text)} <button type="button" class="hc-go" onclick="hcUnmark(${i})">Undo</button></li>`).join('')}</ul></details>` : ''}
        <div class="mv-note">These checks only read your data. A "problem" means something does not add up and is worth fixing. "Worth a look" means it may be perfectly fine (two beers really can cost the same), so only you can say. Checks that depend on your cloud and backups tell you about this device only.</div>`;
    if (manual && typeof showToast === 'function') {
        if (errs) showToast(`Health check ran: ${errs} check${errs === 1 ? '' : 's'} could not run`, true);
        else if (probs) showToast(`Health check complete: ${probs} ${probs === 1 ? 'problem' : 'problems'}${looks ? `, ${looks} worth a look` : ''}`, true);
        else if (looks) showToast(`Health check complete: ${fine} of ${total} fine, ${looks} worth a look`);
        else showToast(`Health check complete: all ${total} checks passed`);
    }
}
