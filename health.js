window.__build = window.__build || {}; window.__build['health.js'] = '2026-12-15-password-lab2';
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
    try { localStorage.setItem('hc_last_run_ms', String(Date.now())); } catch (_) { }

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

/* ---------- Activity log screen (the data itself is kept by appLog in helpers.js) ---------- */
let alFilter = 'all';
function alStamp(t, full) {
    const d = new Date(t), p = n => String(n).padStart(2, '0');
    return full ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
        : `${p(d.getDate())} ${d.toLocaleString('en-AU', { month: 'short' })} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
function activityLogEnv() {
    const libs = (window.__libSrc && Object.entries(window.__libSrc).map(([k, v]) => k + ':' + v).join(', ')) || 'unknown';
    return [
        'Version: ' + ((window.__build && window.__build['startup.js']) || 'unknown'),
        'Created: ' + alStamp(Date.now(), true),
        'Opened as: ' + (location.protocol === 'file:' ? 'a file on this computer' : 'a web page (' + location.protocol.replace(':', '') + ')'),
        'Browser: ' + appLogClean(navigator.userAgent, 160),
        'Online now: ' + (navigator.onLine === false ? 'no' : 'yes'),
        'Time zone: ' + ((Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || 'unknown'),
        'Libraries loaded from: ' + libs,
        'Signed in now: ' + (masterKey ? 'yes' : 'no')
    ];
}
function activityLogText() {
    const list = appLogEntries();
    const lines = list.map(e => `${alStamp(e.t, true)}  ${(e.l || 'info').toUpperCase().padEnd(5)}  ${e.w || ''}${e.v ? ' (page: ' + e.v + ')' : ''}  ${e.m || ''}${e.n > 1 ? '  [x' + e.n + ']' : ''}`);
    return ['Financial Movement Dashboard - activity log', 'This file holds no passwords, passphrases, e-mail addresses, amounts or transaction text.', ''].concat(activityLogEnv(), ['Events kept: ' + list.length, '', '--- oldest first ---'], lines.length ? lines : ['(no events yet)']).join('\n') + '\n';
}
function downloadActivityLog() {
    try {
        const blob = new Blob([activityLogText()], { type: 'text/plain' }), url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = 'dashboard_activity_log_' + alStamp(Date.now(), true).replace(/[: ]/g, (c) => c === ' ' ? '_' : '-') + '.txt';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
        appLog('info', 'activity log', 'Log file downloaded');
        showToast('Activity log downloaded');
    } catch (e) { showToast('Could not download the log: ' + (e.message || e), true); }
}
async function copyActivityLog() {
    const text = activityLogText();
    try { await navigator.clipboard.writeText(text); showToast('Activity log copied'); }
    catch (_) {
        const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch (__) { /* ignore */ }
        ta.remove(); showToast(ok ? 'Activity log copied' : 'Copy was blocked: use Download instead', !ok);
    }
}
async function clearActivityLog() {
    if (!await uiConfirm('Delete all events from the activity log on this device? This does not touch your finance data.', { title: 'Clear activity log', okText: 'Clear', danger: true })) return;
    appLogBuf = []; appLogSave();
    appLog('info', 'activity log', 'Log cleared');
    renderActivityLog();
}
function setActivityLogFilter(f) { alFilter = f === 'problems' ? 'problems' : 'all'; renderActivityLog(); }
function activityLogRefresh() { if (typeof currentView !== 'undefined' && currentView === 'applog') renderActivityLog(); }
function renderActivityLog() {
    const box = document.getElementById('al-body');
    if (!box) return;
    const all = appLogEntries(), bad = all.filter(e => e.l === 'error' || e.l === 'warn');
    const list = (alFilter === 'problems' ? bad : all).slice().reverse();
    const errs = all.filter(e => e.l === 'error').length;
    document.getElementById('al-sub').textContent = all.length + ' event' + (all.length === 1 ? '' : 's') + ' kept on this device · ' + (errs ? errs + ' error' + (errs === 1 ? '' : 's') : 'no errors');
    document.querySelectorAll('#al-pills .pill').forEach(b => b.classList.toggle('active', b.dataset.f === alFilter));
    const last = all.filter(e => e.l === 'error').pop();
    const row = e => `<div class="al-row al-${esc(e.l)}"><span class="al-t">${esc(alStamp(e.t))}</span><span class="al-lv">${esc((e.l || 'info').toUpperCase())}</span><span class="al-w">${esc(e.w || '')}</span><span class="al-m">${esc(e.m || '')}${e.n > 1 ? ` <small>×${e.n}</small>` : ''}${e.v ? ` <small class="al-v">on ${esc(e.v)}</small>` : ''}</span></div>`;
    box.innerHTML = `
        <div class="card al-env"><div class="al-env-grid">${activityLogEnv().map(l => { const i = l.indexOf(': '); return `<div><span>${esc(l.slice(0, i))}</span><b>${esc(l.slice(i + 2))}</b></div>`; }).join('')}</div></div>
        ${last ? `<div class="card al-last"><b>Last error</b> · ${esc(alStamp(last.t))} · ${esc(last.w)}<div>${esc(last.m)}</div></div>` : ''}
        <div class="card al-list">${list.length ? list.map(row).join('') : `<div class="empty-note">${alFilter === 'problems' ? 'No errors or warnings. Good news.' : 'Nothing logged yet.'}</div>`}</div>
        <div class="mv-note">The log is kept in this browser only (the last ${APPLOG_MAX} events). It never holds passwords, passphrases, e-mail addresses, amounts or transaction text. If something goes wrong, press Download and send me the file.</div>`;
}

/* ---------- Data maintenance: test the data, clean the rubbish, safe tools ---------- */
let mtTest = null, mtBusy = false, mtUndo = null;
function mtLinesOf(d) { let n = 0; Object.values((d && d.datasets) || {}).forEach(m => { if (m && Array.isArray(m.data)) n += m.data.length; }); return n; }
function mtScan() {
    const c = hcContext(), mRe = /_(january|february|march|april|may|june|july|august|september|october|november|december)\d{4}$/;
    const r = { blank: [], spaces: [], budgets: [], junk: [], brokenXfer: [] };
    const xferSendIds = new Set(), xferRecvIds = new Set();
    c.accts.forEach(A => {
        Object.keys(A.ds).forEach(key => {
            const m = A.ds[key], arr = m && Array.isArray(m.data) ? m.data : null;
            if (!hcKey(key)) { if (!arr || arr.every(t => !t || typeof t !== 'object' || (!String(t.desc || '').trim() && !hcNum(t.credit) && !hcNum(t.debit)))) r.junk.push({ A, key, text: `${A.name}: unreadable month "${key}" with no money in it` }); return; }
            if (!arr) return;
            arr.forEach(t => {
                if (!t || typeof t !== 'object' || isRolloverTx(t)) return;
                if (t.xfer && t.xfer.id) xferSendIds.add(t.xfer.id);
                if (t.xferFrom && t.xferFrom.id) xferRecvIds.add(t.xferFrom.id);
                if (t.xfer || t.xferFrom) return;
                if (!String(t.desc == null ? '' : t.desc).trim() && !hcCents(hcNum(t.credit)) && !hcCents(hcNum(t.debit)) && !t.note) r.blank.push({ A, key, t, text: `${A.name}, ${hcMonthName(hcKey(key).abs)}: an empty line (${t.date || 'no date'})` });
                else if (typeof t.desc === 'string' && t.desc !== t.desc.replace(/\s+/g, ' ').trim()) r.spaces.push({ A, key, t, text: `${A.name}: "${t.desc.replace(/ /g, '·')}"` });
            });
        });
        const cats = new Set(((A.d && A.d.categories) || []).map(hcNorm));
        Object.keys((A.d && A.d.categoryBudgets) || {}).forEach(k => {
            const cat = k.replace(mRe, '');
            if (!cats.has(hcNorm(cat))) r.budgets.push({ A, k, text: `${A.name}: budget for removed category "${cat}"` });
        });
    });
    c.accts.forEach(A => {
        Object.keys(A.ds).forEach(key => {
            const arr = A.ds[key] && A.ds[key].data;
            if (!Array.isArray(arr) || !hcKey(key)) return;
            arr.forEach(t => {
                if (!t || typeof t !== 'object') return;
                if (t.xfer && t.xfer.id && !xferRecvIds.has(t.xfer.id)) {
                    r.brokenXfer.push({ A, key, t, side: 'xfer', text: `${A.name}: broken outgoing transfer link (${t.desc || t.date || 'no description'})` });
                }
                if (t.xferFrom && t.xferFrom.id && !xferSendIds.has(t.xferFrom.id)) {
                    r.brokenXfer.push({ A, key, t, side: 'xferFrom', text: `${A.name}: broken incoming transfer link (${t.desc || t.date || 'no description'})` });
                }
            });
        });
    });
    return r;
}
const MT_FIX = {
    blank: { title: 'Empty lines', what: 'Lines with no description and no money in or out. They only add clutter.', verb: 'Remove' },
    spaces: { title: 'Stray spaces in descriptions', what: 'Descriptions with spaces at the start or end, or doubled spaces. Cleaning them makes searching and matching reliable.', verb: 'Tidy' },
    budgets: { title: 'Budgets for removed categories', what: 'Budget limits left behind for a category that no longer exists.', verb: 'Remove' },
    junk: { title: 'Unreadable empty months', what: 'Leftover month entries with a name the dashboard cannot read and no money in them.', verb: 'Remove' },
    brokenXfer: { title: 'Broken transfer links', what: 'Transfer lines whose matching partner line in the other account is missing. Unlinking keeps the line itself and removes only the broken link.', verb: 'Unlink' }
};
function mtApply(kind, list) {
    list.forEach(it => {
        if (kind === 'blank') { const arr = it.A.ds[it.key] && it.A.ds[it.key].data; if (arr) { const i = arr.indexOf(it.t); if (i >= 0) arr.splice(i, 1); } }
        else if (kind === 'spaces') { it.t.desc = it.t.desc.replace(/\s+/g, ' ').trim(); }
        else if (kind === 'budgets') { if (it.A.d.categoryBudgets) delete it.A.d.categoryBudgets[it.k]; }
        else if (kind === 'junk') { delete it.A.ds[it.key]; }
        else if (kind === 'brokenXfer') { if (it.side === 'xfer') delete it.t.xfer; else if (it.side === 'xferFrom') delete it.t.xferFrom; }
    });
}
async function mtClean(kind) {
    const all = mtScan(), kinds = kind === 'all' ? Object.keys(MT_FIX).filter(k => all[k].length) : [kind];
    const n = kinds.reduce((s, k) => s + all[k].length, 0);
    if (!n) { showToast('Nothing to clean here'); return; }
    const desc = kinds.map(k => `${all[k].length} × ${MT_FIX[k].title.toLowerCase()}`).join(', ');
    if (!await uiConfirm(`This will change: ${desc}.\n\nNothing else is touched. You get an Undo button right after. For extra safety, press "Back up now" first.`, { title: 'Clean up', okText: 'Clean up' })) return;
    let snap; try { captureActiveAccount(); snap = JSON.stringify(buildVaultPayload()); } catch (e) { showToast('Could not prepare Undo, so nothing was changed', true); return; }
    if (typeof takeSafetySnapshot === 'function') takeSafetySnapshot('Before clean-up: ' + desc);
    kinds.forEach(k => mtApply(k, all[k]));
    mtAfterChange();
    appLog('info', 'maintenance', 'Cleaned: ' + desc);
    mtUndo = snap;
    showToast(`Cleaned ${n} item${n === 1 ? '' : 's'}`, false, { label: 'Undo', fn: mtUndoClean });
}
function mtAfterChange() {
    try { normalizeVault(); ensureYearDatasetsExist(selectedYear); syncRolloverBalances(selectedYear); sortTransactions(); } catch (e) { appLog('error', 'maintenance', 'Tidy-up after change failed: ' + ((e && e.message) || e)); }
    saveToSupabase();
    showView(currentView === 'maint' ? 'maint' : currentView);
}
function mtUndoClean() {
    if (!mtUndo) return;
    try { loadAccountsFromVault(JSON.parse(mtUndo)); mtUndo = null; mtAfterChange(); appLog('info', 'maintenance', 'Clean-up undone'); showToast('Undone: everything is back as it was'); }
    catch (e) { appLog('error', 'maintenance', 'Undo failed: ' + ((e && e.message) || e)); showToast('Undo failed: ' + ((e && e.message) || e), true); }
}
function mtStructure() {
    const bad = [];
    if (!Array.isArray(accounts) || !accounts.length) return ['There are no accounts.'];
    const ids = new Set();
    accounts.forEach(a => {
        if (!a || !a.id) { bad.push('An account has no id.'); return; }
        if (ids.has(a.id)) bad.push(`Two accounts share the same id (${a.name}).`);
        ids.add(a.id);
        const d = (a.id === activeAccountId) ? getAcctState() : a.data;
        if (!d || typeof d !== 'object') { bad.push(`${a.name}: its data is missing.`); return; }
        ['categories', 'creditCategories', 'schedules', 'subscriptions', 'recurringTemplates'].forEach(f => { if (!Array.isArray(d[f])) bad.push(`${a.name}: "${f}" is missing or damaged.`); });
        if (!d.datasets || typeof d.datasets !== 'object') { bad.push(`${a.name}: the months are missing.`); return; }
        Object.entries(d.datasets).forEach(([k, m]) => { if (!m || !Array.isArray(m.data)) bad.push(`${a.name}: month "${k}" is damaged.`); else if (m.data.some(t => !t || typeof t !== 'object')) bad.push(`${a.name}: month "${k}" has a damaged line.`); });
    });
    if (!ids.has(activeAccountId)) bad.push('The selected account does not exist.');
    return bad;
}
async function runMaintenanceTests() {
    if (mtBusy) return;
    mtBusy = true; renderMaintenance();
    const rows = [], add = (ok, title, text) => rows.push({ ok, title, text });
    try {
        captureActiveAccount();
        const s = mtStructure();
        add(s.length ? 'bad' : 'ok', 'Everything is stored in the right shape', s.length ? s.slice(0, 6).join(' ') : 'All accounts, months and lines are well-formed.');
        const hc = runHealthChecks(), prob = hc.filter(x => x.status === 'problem' || x.status === 'error').length, look = hc.filter(x => x.status === 'look').length;
        add(prob ? 'bad' : look ? 'warn' : 'ok', `Health check (${hc.length} tests)`, prob ? `${prob} test${prob === 1 ? '' : 's'} found a problem. Open the Health check to see them.` : look ? `No problems, but ${look} thing${look === 1 ? '' : 's'} to look at in the Health check.` : 'All tests are clear.');
        const sc = mtScan(), junk = Object.keys(MT_FIX).reduce((n, k) => n + sc[k].length, 0);
        add(junk ? 'warn' : 'ok', 'Rubbish', junk ? `${junk} item${junk === 1 ? '' : 's'} can be cleaned up (see Clean up below).` : 'Nothing to clean up.');
        try {
            const payload = buildVaultPayload(), cipher = await encryptVault(payload), back = await decryptVault(cipher);
            add(JSON.stringify(back) === JSON.stringify(payload) ? 'ok' : 'bad', 'Locks and unlocks perfectly', JSON.stringify(back) === JSON.stringify(payload) ? `Your data was locked and unlocked again with your passphrase and came back identical (${Math.max(1, Math.round(cipher.length / 1024))} KB).` : 'The unlocked copy is different from the original. Do not rely on a new backup until this is looked at.');
        } catch (e) { add('bad', 'Locks and unlocks perfectly', 'The test failed: ' + ((e && e.message) || e)); }
        if (!supabaseClient || !masterKey) add('warn', 'Cloud copy matches this device', 'Not signed in to the cloud.');
        else if (saveTimer || saving) add('warn', 'Cloud copy matches this device', 'A save is still in progress. Run the test again in a moment.');
        else {
            try {
                const { data, error } = await supabaseClient.from('user_finances').select('*').order('created_at', { ascending: false }).limit(1);
                if (error) throw error;
                if (!data || !data.length || !data[0].encrypted_data) add('bad', 'Cloud copy matches this device', 'There is no saved copy in the cloud yet. Press "Save to cloud now".');
                else {
                    const remote = await decryptVault(data[0].encrypted_data), loc = buildVaultPayload();
                    const cnt = p => ({ a: (p.accounts || []).length, l: (p.accounts || []).reduce((n, a) => n + mtLinesOf(a.data), 0) });
                    try { localStorage.setItem('mt_last_cloud_check_ms', String(Date.now())); } catch (_) { }
                    const R = cnt(remote), L = cnt(loc);
                    add(R.a === L.a && R.l === L.l ? 'ok' : 'bad', 'Cloud copy matches this device', R.a === L.a && R.l === L.l ? `The cloud has the same ${L.a} account${L.a === 1 ? '' : 's'} and ${L.l} lines as this device.` : `The cloud has ${R.a} account(s) and ${R.l} lines; this device has ${L.a} and ${L.l}. Use "Save to cloud now" if this device is right, or "Reload from cloud" if the cloud is right.`);
                }
            } catch (e) { add('warn', 'Cloud copy matches this device', "Could not check: " + friendlyNetMsg(e)); }
        }
    } catch (e) { add('bad', 'Test run', 'The test stopped: ' + ((e && e.message) || e)); }
    mtTest = { at: Date.now(), rows };
    try { localStorage.setItem('mt_last_test_ms', String(mtTest.at)); } catch (_) { }
    appLog(rows.some(r => r.ok === 'bad') ? 'warn' : 'info', 'maintenance', 'Data test: ' + rows.map(r => r.title.slice(0, 24) + '=' + r.ok).join(', '));
    mtBusy = false; renderMaintenance();
}
function mtGoCloudSave() { saveNow().then(() => { showToast('Saved to the cloud'); renderMaintenance(); }).catch(() => { }); }
let mtCheckResult = null, mtCompareResult = null, mtDupState = null, mtCatOpen = false;

function mtGetMs(key) {
    try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (_) { return 0; }
}

function mtAgo(ms) {
    if (!ms) return 'never';
    const d = Math.floor((Date.now() - ms) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
}

function mtPickBackupFile(mode) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,.zip,.enc,.txt';
    inp.onchange = async () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        const isZip = /\.zip$/i.test(file.name);
        const reader = new FileReader();
        reader.onload = async e => {
            const res = await parseBackupContent(e.target.result, file.name);
            if (mode === 'check') {
                const dryRun = res.ok ? mtDryRunBackup(res.payload) : null;
                mtCheckResult = { fileName: file.name, ...res, dryRun };
                if (typeof appLog === 'function') appLog(res.ok ? 'info' : 'warn', 'maintenance', `Checked backup "${file.name}": ${res.ok ? 'OK' : res.error}`);
            } else if (mode === 'compare') {
                if (!res.ok) {
                    mtCompareResult = { fileName: file.name, ok: false, error: res.error, diff: null };
                } else {
                    mtCompareResult = { fileName: file.name, ok: true, error: '', diff: compareVaultWithNow(res.payload) };
                    if (typeof appLog === 'function') appLog('info', 'maintenance', `Compared backup "${file.name}" with current data`);
                }
            }
            renderMaintenance();
        };
        if (isZip) reader.readAsArrayBuffer(file); else reader.readAsText(file);
    };
    inp.click();
}

function mtNormalizeTxForDiff(t) {
    return {
        date: String((t && t.date) || '').trim(),
        desc: String((t && t.desc) || '').trim(),
        debit: hcCents(hcNum(t && t.debit)),
        credit: hcCents(hcNum(t && t.credit)),
        cost: String((t && t.cost) || '').trim(),
        creditCat: String((t && t.creditCat) || '').trim(),
        status: String((t && t.status) || 'Paid').trim(),
        method: String((t && t.method) || '').trim(),
        note: String((t && t.note) || '').trim(),
        internal: !!(t && t.internal),
        rollover: !!(t && isRolloverTx(t))
    };
}

function mtTxExactKey(n) {
    return JSON.stringify([n.date, n.desc, n.debit, n.credit, n.cost, n.creditCat, n.status, n.method, n.note, n.internal ? 1 : 0, n.rollover ? 1 : 0]);
}

function mtDescribeTx(n) {
    const amt = n.debit > 0 ? '-' + fmt(n.debit / 100) : n.credit > 0 ? '+' + fmt(n.credit / 100) : fmt(0);
    return `${n.date || 'no date'} · ${n.desc || '(no description)'} · ${amt}${n.cost ? ' · ' + n.cost : ''}`;
}

function mtTxChanges(a, b) {
    const ch = [];
    if (a.desc !== b.desc) ch.push(`desc "${a.desc || '—'}" → "${b.desc || '—'}"`);
    if (a.debit !== b.debit || a.credit !== b.credit) {
        const amt = x => x.debit > 0 ? '-' + fmt(x.debit / 100) : '+' + fmt(x.credit / 100);
        ch.push(`amount ${amt(a)} → ${amt(b)}`);
    }
    if (a.cost !== b.cost) ch.push(`category "${a.cost || '—'}" → "${b.cost || '—'}"`);
    if (a.creditCat !== b.creditCat) ch.push(`credit cat "${a.creditCat || '—'}" → "${b.creditCat || '—'}"`);
    if (a.status !== b.status) ch.push(`status ${a.status} → ${b.status}`);
    if (a.method !== b.method) ch.push(`method "${a.method || '—'}" → "${b.method || '—'}"`);
    if (a.note !== b.note) ch.push(`note changed`);
    return ch.join(', ') || 'updated';
}

function compareVaultWithNow(backupPayload) {
    try { captureActiveAccount(); } catch (_) { }
    const nowPayload = buildVaultPayload();
    const normList = p => {
        if (Array.isArray(p && p.accounts) && p.accounts.length) {
            return p.accounts.map(a => ({ id: a.id || a.name, name: a.name || 'Account', ds: (a.data && a.data.datasets) || {} }));
        }
        const ds = (p && p.datasets) ? p.datasets : (p || {});
        const activeName = (typeof activeAccountName === 'function' ? activeAccountName() : '') || 'Account';
        return [{ id: (typeof activeAccountId !== 'undefined' ? activeAccountId : 'single'), name: activeName, ds }];
    };
    const oldAccts = normList(backupPayload);
    const curAccts = normList(nowPayload);
    const oldMap = new Map(oldAccts.map(a => [a.id, a]));
    const curMap = new Map(curAccts.map(a => [a.id, a]));
    const allIds = [...new Set([...oldMap.keys(), ...curMap.keys()])];

    let addedTotal = 0, removedTotal = 0, editedTotal = 0;
    const accountsOut = [];

    allIds.forEach(id => {
        const oa = oldMap.get(id), ca = curMap.get(id);
        const name = (ca && ca.name) || (oa && oa.name) || 'Account';
        const oldDs = (oa && oa.ds) || {}, curDs = (ca && ca.ds) || {};
        const months = [...new Set([...Object.keys(oldDs), ...Object.keys(curDs)])];
        const added = [], removed = [], edited = [];

        months.forEach(mk => {
            const oldArr = ((oldDs[mk] && oldDs[mk].data) || []).filter(t => t && typeof t === 'object' && !isRolloverTx(t)).map(mtNormalizeTxForDiff);
            const curArr = ((curDs[mk] && curDs[mk].data) || []).filter(t => t && typeof t === 'object' && !isRolloverTx(t)).map(mtNormalizeTxForDiff);

            // 1. Exact multiset match
            const oldCounts = new Map();
            oldArr.forEach((n, idx) => {
                const k = mtTxExactKey(n);
                if (!oldCounts.has(k)) oldCounts.set(k, []);
                oldCounts.get(k).push(idx);
            });
            const usedOld = new Set(), usedCur = new Set();
            curArr.forEach((n, ci) => {
                const k = mtTxExactKey(n);
                const bucket = oldCounts.get(k);
                if (bucket && bucket.length) {
                    usedOld.add(bucket.shift());
                    usedCur.add(ci);
                }
            });

            const remOld = oldArr.map((n, i) => ({ n, i })).filter(x => !usedOld.has(x.i));
            const remCur = curArr.map((n, i) => ({ n, i })).filter(x => !usedCur.has(x.i));

            // 2. Pair probable edits on same date with same description OR same amount
            const pairedOld = new Set(), pairedCur = new Set();
            remCur.forEach((cItem, ci) => {
                const matchIdx = remOld.findIndex((oItem, oi) => {
                    if (pairedOld.has(oi)) return false;
                    if (oItem.n.date !== cItem.n.date) return false;
                    const sameDesc = oItem.n.desc && cItem.n.desc && oItem.n.desc.toLowerCase() === cItem.n.desc.toLowerCase();
                    const sameAmt = (oItem.n.debit === cItem.n.debit && oItem.n.credit === cItem.n.credit) && (oItem.n.debit > 0 || oItem.n.credit > 0);
                    return sameDesc || sameAmt;
                });
                if (matchIdx >= 0) {
                    pairedOld.add(matchIdx);
                    pairedCur.add(ci);
                    edited.push({ month: mk, before: remOld[matchIdx].n, after: cItem.n, text: `${mtDescribeTx(cItem.n)} (${mtTxChanges(remOld[matchIdx].n, cItem.n)})` });
                }
            });

            remCur.forEach((cItem, ci) => { if (!pairedCur.has(ci)) added.push({ month: mk, item: cItem.n, text: mtDescribeTx(cItem.n) }); });
            remOld.forEach((oItem, oi) => { if (!pairedOld.has(oi)) removed.push({ month: mk, item: oItem.n, text: mtDescribeTx(oItem.n) }); });
        });

        addedTotal += added.length;
        removedTotal += removed.length;
        editedTotal += edited.length;
        const status = !oa ? 'added_account' : !ca ? 'removed_account' : 'matched';
        accountsOut.push({ id, name, status, added, removed, edited });
    });

    return { addedTotal, removedTotal, editedTotal, accounts: accountsOut };
}

/* ---------- Duplicate finder with review screen ---------- */
function mtDupSig(t) {
    const deb = hcCents(hcNum(t.debit)), cred = hcCents(hcNum(t.credit));
    return `${String(t.date || '').trim()}|${deb}|${cred}|${hcNorm(t.desc || '') || hcNorm(t.cost || t.creditCat || '')}`;
}
function mtFindDuplicates() {
    const c = hcContext();
    const groups = [];
    c.accts.forEach(A => {
        Object.keys(A.ds).forEach(key => {
            const m = A.ds[key], arr = m && Array.isArray(m.data) ? m.data : null;
            if (!arr || !hcKey(key)) return;
            const buckets = new Map();
            arr.forEach((t, idx) => {
                if (!t || typeof t !== 'object' || isRolloverTx(t)) return;
                const deb = hcCents(hcNum(t.debit)), cred = hcCents(hcNum(t.credit));
                if (deb <= 0 && cred <= 0) return;
                const dt = String(t.date || '').trim();
                const desc = hcNorm(t.desc || '');
                const cat = hcNorm(t.cost || t.creditCat || '');
                const sig = mtDupSig(t);
                if (!buckets.has(sig)) buckets.set(sig, []);
                buckets.get(sig).push({ idx, t });
            });
            buckets.forEach((items, sig) => {
                if (items.length < 2) return;
                const first = items[0].t;
                const deb = hcCents(hcNum(first.debit)), cred = hcCents(hcNum(first.credit));
                groups.push({
                    id: `${A.id}|${key}|${sig}`,
                    acctId: A.id,
                    acctName: A.name,
                    monthKey: key,
                    date: String(first.date || '').trim(),
                    desc: String(first.desc || '').trim() || '(no description)',
                    amount: (deb > 0 ? deb : cred) / 100,
                    isCredit: cred > 0 && deb === 0,
                    sig,
                    rows: items.map((it, rowPos) => ({
                        key: `${A.id}::${key}::${it.idx}`,
                        idx: it.idx,
                        rowPos,
                        category: it.t.cost || it.t.creditCat || '—',
                        method: it.t.method || '—',
                        status: it.t.status || 'Paid',
                        note: it.t.note || '',
                        checked: false
                    }))
                });
            });
        });
    });
    return groups;
}

function mtRunDuplicateScan() {
    mtDupState = { groups: mtFindDuplicates() };
    renderMaintenance();
}

function mtToggleDupTick(rowKey, checked) {
    if (!mtDupState) return;
    mtDupState.groups.forEach(g => g.rows.forEach(r => { if (r.key === rowKey) r.checked = !!checked; }));
    const btn = document.getElementById('mt-dup-del-btn');
    if (btn) {
        const n = mtCountTickedDups();
        btn.textContent = `Delete ticked (${n})`;
        btn.disabled = n === 0;
    }
}

function mtCountTickedDups() {
    if (!mtDupState) return 0;
    let n = 0;
    mtDupState.groups.forEach(g => g.rows.forEach(r => { if (r.checked) n++; }));
    return n;
}

async function mtDeleteTickedDuplicates() {
    if (!mtDupState) return;
    const toDelete = [];
    mtDupState.groups.forEach(g => g.rows.forEach(r => {
        if (r.checked) toDelete.push({ acctId: g.acctId, monthKey: g.monthKey, idx: r.idx, sig: g.sig });
    }));
    if (!toDelete.length) { showToast('Tick the duplicate lines you want to delete first', true); return; }
    if (!await uiConfirm(`Delete ${toDelete.length} ticked duplicate line${toDelete.length === 1 ? '' : 's'}?\n\nA safety copy will be saved in this browser before anything is removed.`, { title: 'Delete ticked duplicates', okText: 'Delete', danger: true })) return;
    if (typeof takeSafetySnapshot === 'function') takeSafetySnapshot(`Before removing ${toDelete.length} duplicate line${toDelete.length === 1 ? '' : 's'}`);
    let snap; try { captureActiveAccount(); snap = JSON.stringify(buildVaultPayload()); } catch (_) { snap = null; }

    // Group by account & monthKey, splice highest index first
    const byBucket = new Map(), sigByIdx = new Map();
    let skippedStale = 0;
    toDelete.forEach(d => {
        sigByIdx.set(d.acctId + '::' + d.monthKey + '::' + d.idx, d.sig);
        const bk = d.acctId + '::' + d.monthKey;
        if (!byBucket.has(bk)) byBucket.set(bk, []);
        byBucket.get(bk).push(d.idx);
    });
    const c = hcContext();
    let removedCount = 0;
    byBucket.forEach((indices, bk) => {
        const [acctId, mk] = bk.split('::');
        const A = c.accts.find(x => x.id === acctId);
        const arr = A && A.ds && A.ds[mk] && A.ds[mk].data;
        if (!arr) return;
        indices.sort((a, b) => b - a).forEach(idx => {
            const tx = arr[idx];
            if (!tx) return;
            const want = sigByIdx.get(bk + '::' + idx);
            if (want && mtDupSig(tx) !== want) { skippedStale++; return; }   // the list changed since the scan: never delete a different line by mistake
            arr.splice(idx, 1);
            removedCount++;
            if (tx.xferFrom && typeof unlinkTransferSource === 'function') unlinkTransferSource(tx.xferFrom.id);
        });
    });

    mtDupState = { groups: mtFindDuplicates() };
    mtAfterChange();
    if (typeof appLog === 'function') appLog('info', 'maintenance', `Removed ${removedCount} ticked duplicate line(s)`);
    if (skippedStale) showToast(`${skippedStale} line${skippedStale === 1 ? '' : 's'} had changed since the scan and ${skippedStale === 1 ? 'was' : 'were'} left alone. Scan again.`, true);
    else if (snap) {
        mtUndo = snap;
        showToast(`Removed ${removedCount} duplicate${removedCount === 1 ? '' : 's'}`, false, { label: 'Undo', fn: mtUndoClean });
    } else {
        showToast(`Removed ${removedCount} duplicate${removedCount === 1 ? '' : 's'}`);
    }
}

/* ---------- Category tidy-up ---------- */
function mtScanCategories() {
    const c = hcContext();
    const out = [];
    c.accts.forEach(A => {
        const d = A.d || {};
        const catList = Array.isArray(d.categories) ? d.categories : [];
        const txCounts = new Map();
        const inc = name => { if (name) txCounts.set(name, (txCounts.get(name) || 0) + 1); };
        Object.values(A.ds || {}).forEach(m => {
            if (m && Array.isArray(m.data)) m.data.forEach(t => { if (t && t.cost) inc(t.cost); });
        });

        const usedElsewhere = new Set();
        Object.keys(d.categoryBudgets || {}).forEach(k => {
            const base = k.replace(/_(january|february|march|april|may|june|july|august|september|october|november|december)\d{4}$/, '');
            usedElsewhere.add(base);
        });
        (d.recurringTemplates || []).forEach(r => { if (r && r.category) usedElsewhere.add(r.category); });
        (d.subscriptions || []).forEach(s => { if (s && s.category) usedElsewhere.add(s.category); });
        Object.values(d.autoCategorizationMap || {}).forEach(v => { if (v) usedElsewhere.add(v); });

        // Group all observed category names (both in categories[] and in tx.cost) by normalized key
        const allNames = [...new Set([...catList, ...txCounts.keys()])];
        const normGroups = new Map();
        allNames.forEach(name => {
            const nk = String(name).trim().replace(/\s+/g, ' ').toLowerCase();
            if (!nk) return;
            if (!normGroups.has(nk)) normGroups.set(nk, []);
            normGroups.get(nk).push(name);
        });

        const dups = [];
        normGroups.forEach(variants => {
            if (variants.length > 1) {
                // Prefer the variant that is in categories[] and has the most transactions
                const sorted = variants.slice().sort((a, b) => {
                    const inCatDiff = (catList.includes(b) ? 1 : 0) - (catList.includes(a) ? 1 : 0);
                    if (inCatDiff !== 0) return inCatDiff;
                    return (txCounts.get(b) || 0) - (txCounts.get(a) || 0);
                });
                dups.push({
                    target: sorted[0],
                    variants: sorted.map(v => ({ name: v, txCount: txCounts.get(v) || 0, inList: catList.includes(v) }))
                });
            }
        });

        const unused = catList.filter(name => !txCounts.get(name) && !usedElsewhere.has(name));
        if (dups.length || unused.length) out.push({ acctId: A.id, acctName: A.name, dups, unused });
    });
    return out;
}

async function mtMergeCategory(acctId, fromNames, defaultTarget) {
    const target = await uiPrompt(`Merge ${fromNames.map(x => `"${x}"`).join(', ')} into which category name?\n\nAll transactions, budgets, recurring templates, subscriptions and auto-rules will move to this name.`, { title: 'Merge categories', label: 'Keep category name', value: defaultTarget, okText: 'Merge' });
    if (target === null || target === undefined) return;
    const trimmed = String(target).trim();
    if (!trimmed) return;
    if (typeof takeSafetySnapshot === 'function') takeSafetySnapshot(`Before merging categories into "${trimmed}"`);
    let snap; try { captureActiveAccount(); snap = JSON.stringify(buildVaultPayload()); } catch (_) { snap = null; }

    const c = hcContext();
    const A = c.accts.find(x => x.id === acctId);
    if (!A || !A.d) return;
    const d = A.d;
    const fromSet = new Set(fromNames.filter(n => n !== trimmed));
    const mRe = /_(january|february|march|april|may|june|july|august|september|october|november|december)\d{4}$/;

    if (Array.isArray(d.categories)) {
        d.categories = d.categories.filter(x => !fromSet.has(x));
        if (!d.categories.includes(trimmed)) d.categories.push(trimmed);
    }
    if (d.autoCategorizationMap) {
        Object.keys(d.autoCategorizationMap).forEach(k => { if (fromSet.has(d.autoCategorizationMap[k])) d.autoCategorizationMap[k] = trimmed; });
    }
    (d.recurringTemplates || []).forEach(r => { if (r && fromSet.has(r.category)) r.category = trimmed; });
    (d.subscriptions || []).forEach(s => { if (s && fromSet.has(s.category)) s.category = trimmed; });
    if (d.categoryBudgets) {
        Object.keys(d.categoryBudgets).forEach(bKey => {
            const matchedFrom = [...fromSet].find(oldName => bKey === oldName || (bKey.startsWith(oldName + '_') && mRe.test(bKey)));
            if (!matchedFrom) return;
            const newKey = bKey === matchedFrom ? trimmed : trimmed + bKey.slice(matchedFrom.length);
            if (d.categoryBudgets[newKey] === undefined) d.categoryBudgets[newKey] = d.categoryBudgets[bKey];
            delete d.categoryBudgets[bKey];
        });
    }
    Object.values(A.ds || {}).forEach(m => {
        if (m && Array.isArray(m.data)) m.data.forEach(t => { if (t && fromSet.has(t.cost)) t.cost = trimmed; });
    });
    if (A.id === activeAccountId && Array.isArray(d.categories)) {
        categories = d.categories;
        captureActiveAccount();
    }

    mtAfterChange();
    if (typeof appLog === 'function') appLog('info', 'maintenance', `Merged categories into "${trimmed}" in ${A.name}`);
    if (snap) {
        mtUndo = snap;
        showToast(`Merged into "${trimmed}"`, false, { label: 'Undo', fn: mtUndoClean });
    } else {
        showToast(`Merged into "${trimmed}"`);
    }
}

async function mtRemoveUnusedCats(acctId, names) {
    if (!names || !names.length) return;
    if (!await uiConfirm(`Remove ${names.length} unused categor${names.length === 1 ? 'y' : 'ies'} (${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''})?\n\nThey have no transactions, budgets or rules.`, { title: 'Remove unused categories', okText: 'Remove', danger: true })) return;
    if (typeof takeSafetySnapshot === 'function') takeSafetySnapshot(`Before removing ${names.length} unused categor${names.length === 1 ? 'y' : 'ies'}`);
    let snap; try { captureActiveAccount(); snap = JSON.stringify(buildVaultPayload()); } catch (_) { snap = null; }
    const c = hcContext();
    const A = c.accts.find(x => x.id === acctId);
    if (!A || !A.d || !Array.isArray(A.d.categories)) return;
    const drop = new Set(names);
    A.d.categories = A.d.categories.filter(x => !drop.has(x));
    if (A.id === activeAccountId) {
        categories = A.d.categories;
        captureActiveAccount();
    }
    mtAfterChange();
    if (typeof appLog === 'function') appLog('info', 'maintenance', `Removed ${names.length} unused category(ies) in ${A.name}`);
    if (snap) {
        mtUndo = snap;
        showToast(`Removed ${names.length} unused categor${names.length === 1 ? 'y' : 'ies'}`, false, { label: 'Undo', fn: mtUndoClean });
    } else {
        showToast(`Removed ${names.length} unused categor${names.length === 1 ? 'y' : 'ies'}`);
    }
}

/* ---------- Old data archive ---------- */
function mtListArchiveYears() {
    const curYear = new Date().getFullYear();
    const c = hcContext();
    const byYear = new Map();
    c.accts.forEach(A => {
        Object.keys(A.ds || {}).forEach(k => {
            const p = hcKey(k);
            if (!p || p.y >= curYear) return;
            if (!byYear.has(p.y)) byYear.set(p.y, { year: p.y, accts: new Set(), months: 0, lines: 0 });
            const rec = byYear.get(p.y);
            rec.accts.add(A.id);
            rec.months++;
            const arr = A.ds[k] && A.ds[k].data;
            if (Array.isArray(arr)) rec.lines += arr.length;
        });
    });
    return [...byYear.values()].map(r => ({ year: r.year, accountsCount: r.accts.size, monthsCount: r.months, linesCount: r.lines })).sort((a, b) => a.year - b.year);
}

async function mtArchiveYear(year, removeAfter) {
    const yr = parseInt(year, 10);
    if (!yr) return;
    if (removeAfter) {
        if (!await uiConfirm(`Export ${yr} to an archive file AND remove ${yr} from the active dashboard?\n\nThe archive is a plain readable file (not encrypted): keep it somewhere private. A safety copy is saved first, the ${yr} file downloads right away, and the opening balance of the next month is fixed so your balances stay the same.`, { title: `Archive & remove ${yr}`, okText: 'Export & remove', danger: true })) return;
        if (typeof takeSafetySnapshot === 'function') takeSafetySnapshot(`Before archiving year ${yr}`);
    }
    captureActiveAccount();
    const c = hcContext();
    const archive = { archivedYear: yr, archivedAt: new Date().toISOString(), accounts: [] };
    c.accts.forEach(A => {
        const dsOut = {};
        Object.keys(A.ds || {}).forEach(k => {
            const p = hcKey(k);
            if (p && p.y === yr) dsOut[k] = A.ds[k];
        });
        if (Object.keys(dsOut).length) archive.accounts.push({ id: A.id, name: A.name, type: A.type, datasets: dsOut });
    });

    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `finance_archive_${yr}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    if (removeAfter) {
        let snap; try { snap = JSON.stringify(buildVaultPayload()); } catch (_) { snap = null; }
        /* The first month that stays gets its opening balance from the year being removed. Fix that number in place
           first, so every balance after it stays exactly the same. */
        c.accts.forEach(A => {
            const later = Object.keys(A.ds || {}).map(k => ({ k, p: hcKey(k) })).filter(x => x.p && x.p.y > yr && A.ds[x.k] && Array.isArray(A.ds[x.k].data)).sort((a, b) => a.p.abs - b.p.abs)[0];
            if (!later) return;
            const prevKey = hcKeyOf(later.p.abs - 1);
            const opening = hcWith(A, () => (datasets && datasets[prevKey]) ? getMonthFinancials(prevKey).currentBalance : null);
            if (opening == null || !isFinite(opening)) return;
            const roll = A.ds[later.k].data.find(isRolloverTx);
            if (roll && !roll.manual) { roll.manual = true; roll.credit = centsMoney(moneyCents(opening)); roll.debit = 0; }
        });
        c.accts.forEach(A => {
            Object.keys(A.ds || {}).forEach(k => {
                const p = hcKey(k);
                if (p && p.y === yr) delete A.ds[k];
            });
        });
        if (typeof selectedYear !== 'undefined' && selectedYear === yr) {
            selectedYear = new Date().getFullYear();
            activeMonthKey = rawMonthNames[new Date().getMonth()] + selectedYear;
        }
        mtAfterChange();
        if (typeof appLog === 'function') appLog('info', 'maintenance', `Archived and removed year ${yr}`);
        if (snap) {
            mtUndo = snap;
            showToast(`Archived ${yr} and removed from dashboard`, false, { label: 'Undo', fn: mtUndoClean });
        } else {
            showToast(`Archived ${yr} and removed from dashboard`);
        }
    } else {
        if (typeof appLog === 'function') appLog('info', 'maintenance', `Exported archive for year ${yr}`);
        showToast(`Archive for ${yr} downloaded`);
    }
}

/* ---------- Actionable reminders ---------- */
function mtReminders(sc) {
    const out = [];
    const now = Date.now();
    const lb = backupLastMs();
    const lt = mtGetMs('mt_last_test_ms');
    const lh = mtGetMs('hc_last_run_ms');
    const lc = mtGetMs('mt_last_cloud_check_ms');

    if (!lb) out.push({ level: 'warn', text: 'No backup downloaded yet.', btn: 'Back up now', fn: "exportEncryptedBackup().then(renderMaintenance)" });
    else if (now - lb >= 7 * 86400000) out.push({ level: 'warn', text: `No backup downloaded in ${Math.floor((now - lb) / 86400000)} days.`, btn: 'Back up now', fn: "exportEncryptedBackup().then(renderMaintenance)" });

    if (!lt) out.push({ level: 'info', text: 'Data test has not been run on this device yet.', btn: 'Run all tests', fn: "runMaintenanceTests()" });
    else if (now - lt >= 30 * 86400000) out.push({ level: 'warn', text: `No data test run in ${Math.floor((now - lt) / 86400000)} days.`, btn: 'Run all tests', fn: "runMaintenanceTests()" });

    if (!lh) out.push({ level: 'info', text: 'Health check has not been opened on this device yet.', btn: 'Open Health check', fn: "showView('health')" });
    else if (now - lh >= 30 * 86400000) out.push({ level: 'warn', text: `No health check run in ${Math.floor((now - lh) / 86400000)} days.`, btn: 'Open Health check', fn: "showView('health')" });

    if (typeof supabaseClient !== 'undefined' && supabaseClient && typeof masterKey !== 'undefined' && masterKey) {
        const lp = mtGetMs('mt_last_pass_check_ms');
        if (!lp) out.push({ level: 'info', text: 'You have not tested whether you remember your vault passphrase.', btn: 'Open Password lab', fn: "showView('pwlab')" });
        else if (now - lp >= 180 * 86400000) out.push({ level: 'warn', text: `You last checked your vault passphrase ${Math.floor((now - lp) / 86400000)} days ago.`, btn: 'Open Password lab', fn: "showView('pwlab')" });
        if (!lc) out.push({ level: 'info', text: 'Cloud copy has not been compared with this device yet.', btn: 'Check cloud', fn: "runMaintenanceTests()" });
        else if (now - lc >= 21 * 86400000) out.push({ level: 'warn', text: `Cloud copy last checked ${mtAgo(lc)}.`, btn: 'Check cloud', fn: "runMaintenanceTests()" });
    }

    const skb = mtStorageUsageKb();
    if (skb >= 3500) out.push({ level: 'warn', text: `Browser storage is getting full (${skb.toLocaleString('en-AU')} KB used of ~5,000 KB).`, btn: 'Clear Activity log', fn: "clearActivityLog(); renderMaintenance()" });
    const totalJunk = Object.keys(MT_FIX).reduce((n, k) => n + (sc[k] ? sc[k].length : 0), 0);
    if (totalJunk > 0) out.push({ level: 'info', text: `${totalJunk} tidy-up item${totalJunk === 1 ? '' : 's'} found in Clean up below.`, btn: 'Clean all', fn: "mtClean('all')" });

    return out;
}


/* ---------- What does this browser remember? (names and sizes only, never the contents) ---------- */
let mtDeviceOpen = false;
const MT_KEY_INFO = {
    dashboard_applog: ['Activity log', 'private'],
    dashboard_safety_snapshots: ['Safety copies (locked with your passphrase)', 'private'],
    dashboard_acct_email: ['Remembered sign-in e-mail', 'private'],
    dashboard_last_backup: ['Time of your last backup', 'private'],
    dashboard_backup_snooze: ['Backup reminder snooze', 'private'],
    dashboard_privacy: ['Privacy (hide amounts) setting', 'private'],
    hc_fine: ['Health check "This is fine" marks', 'private'],
    hc_last_run_ms: ['When the Health check last ran', 'private'],
    mt_last_cloud_check_ms: ['When the cloud copy was last compared', 'private'],
    mt_last_test_ms: ['When the data test last ran', 'private'],
    mt_last_pass_check_ms: ['When you last checked your passphrase (date only)', 'private'],
    nw_goals_in_cash: ['Net worth option', 'private'],
    nw_unlinked_invest: ['Net worth option', 'private'],
    dashboard_theme: ['Light or dark theme', 'look'],
    dashboard_fx: ['Effects on or off', 'look'],
    dashboard_fx_cfg: ['Effects settings', 'look'],
    dashboard_fx_last_on: ['Effects settings', 'look'],
    dashboard_due_days: ['Due-soon alert days', 'look'],
    dashboard_clean_on_lock: ['Your "clear on lock" switch', 'look']
};
function mtDeviceItems() {
    const items = []; let others = 0, session = 0;
    try {
        Object.keys(localStorage).forEach(k => {
            if (!/^(dashboard_|hc_|mt_|nw_|sb-)/.test(k)) { others++; return; }
            const info = MT_KEY_INFO[k] || [k.indexOf('sb-') === 0 ? 'Cloud sign-in token' : 'Unknown dashboard item', 'private'];
            items.push({ key: k, label: info[0], kind: info[1], bytes: k.length + (localStorage.getItem(k) || '').length });
        });
    } catch (_) { }
    try { session = sessionStorage.length; } catch (_) { }
    items.sort((a, b) => (a.kind === b.kind ? b.bytes - a.bytes : a.kind === 'private' ? -1 : 1));
    return { items, others, session };
}
function mtDeviceHtml() {
    if (!mtDeviceOpen) return '';
    const d = mtDeviceItems(), priv = d.items.filter(i => i.kind === 'private'), look = d.items.filter(i => i.kind === 'look');
    const row = i => `<div class="mt-test mt-${i.kind === 'private' ? 'warn' : 'ok'}"><span class="mt-ico">${i.kind === 'private' ? '!' : '✓'}</span><div><b>${esc(i.label)}</b><div>${esc(i.key)} · ${i.bytes < 1024 ? i.bytes + ' bytes' : (i.bytes / 1024).toFixed(1) + ' KB'}</div></div></div>`;
    const verdict = !priv.length && !d.session
        ? `<div class="mt-test mt-ok"><span class="mt-ico">✓</span><div><b>Clean. Nothing private is stored in this browser.</b><div>${look.length ? 'Only look-and-feel settings remain (theme, effects).' : 'Nothing at all is stored.'}</div></div></div>`
        : `<div class="mt-test mt-warn"><span class="mt-ico">!</span><div><b>${priv.length} item${priv.length === 1 ? '' : 's'} remembered${d.session ? ' and ' + d.session + ' in this tab\'s temporary storage' : ''}.</b><div>"Lock and clear this device" erases them.</div></div></div>`;
    return `<div style="margin-top:10px">${verdict}${priv.map(row).join('')}${look.map(row).join('')}<div class="mv-note">Only names and sizes are shown, never the contents.${d.others ? ` ${d.others} other item${d.others === 1 ? '' : 's'} belonging to other pages on this address are not counted.` : ''} Downloaded files are not browser storage: check your Downloads folder.</div></div>`;
}
function renderMaintenance() {
    const box = document.getElementById('mt-body');
    if (!box) return;
    let accts = [], lines = 0, months = 0, kb = 0;
    try { captureActiveAccount(); const p = buildVaultPayload(); accts = p.accounts; lines = accts.reduce((n, a) => n + mtLinesOf(a.data), 0); months = accts.reduce((n, a) => n + Object.keys((a.data && a.data.datasets) || {}).length, 0); kb = Math.max(1, Math.round(JSON.stringify(p).length / 1024)); } catch (_) { }
    const lb = backupLastMs(), sc = mtScan();
    const total = Object.keys(MT_FIX).reduce((n, k) => n + sc[k].length, 0);
    const stat = (v, l) => `<div class="mt-stat"><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`;
    const icon = o => o === 'ok' ? '✓' : o === 'warn' ? '!' : '✕';

    const reminders = mtReminders(sc);
    const remHtml = reminders.length
        ? reminders.map(r => `<div class="mt-nudge mt-nudge-${r.level}"><span>${esc(r.text)}</span><button type="button" class="btn btn-secondary" onclick="${r.fn}">${esc(r.btn)}</button></div>`).join('')
        : `<div class="empty-note" style="padding:8px 0">✓ Everything looks up to date — no reminders right now.</div>`;

    const snaps = typeof getSafetySnapshots === 'function' ? getSafetySnapshots() : [];
    const snapHtml = snaps.length
        ? snaps.map(s => `<div class="mt-fix"><div><b>${esc(s.reason)}</b> <span class="mt-count">${esc(alStamp(s.at))}</span><div class="mt-what">${s.accountsCount} account${s.accountsCount === 1 ? '' : 's'} · ${s.linesCount.toLocaleString('en-AU')} lines · ${s.kb} KB</div></div><div class="btn-action-row"><button type="button" class="btn btn-secondary" data-id="${esc(s.id)}" onclick="restoreSafetySnapshot(this.dataset.id)">Restore</button><button type="button" class="btn-danger" data-id="${esc(s.id)}" onclick="deleteSafetySnapshot(this.dataset.id)" title="Delete this safety copy">✕</button></div></div>`).join('')
        : `<div class="empty-note">No safety copies saved yet. One is created automatically before any restore, clean-up, bulk delete, merge or archive.</div>`;

    let checkHtml = '';
    if (mtCheckResult) {
        if (mtCheckResult.ok) {
            const s = mtCheckResult.summary;
            const acctRows = s.accounts.map(a => `<div class="mt-li">${esc(a.name)} (${esc(a.type)}): ${a.linesCount.toLocaleString('en-AU')} lines across ${a.monthsCount} month${a.monthsCount === 1 ? '' : 's'}</div>`).join('');
            const dr = mtCheckResult.dryRun;
            const drLine = dr ? (dr.ok ? `Dry-run restore passed (${dr.hcOk} of ${dr.hcTotal} health checks fine${dr.hcLook ? `, ${dr.hcLook} worth a look` : ''}${dr.hcProb ? `, ${dr.hcProb} problem(s)` : ''}).` : `Dry-run restore warning: ${dr.error}`) : '';
            checkHtml = `<div class="mt-test mt-ok"><span class="mt-ico">✓</span><div><b>${esc(mtCheckResult.fileName)} opens cleanly (${esc(mtCheckResult.format)}, ${s.kb} KB)</b><div>${s.accountsCount} account${s.accountsCount === 1 ? '' : 's'} · ${s.totalLines.toLocaleString('en-AU')} lines${s.minDate ? ` · ${esc(s.minDate)} to ${esc(s.maxDate)}` : ''} · ${s.budgetsCount} budgets · ${s.schedulesCount} schedules · ${s.subscriptionsCount} subscriptions · ${s.goalsCount} goals</div>${drLine ? `<div style="margin-top:4px;font-size:0.83rem;color:var(--text-muted)">${esc(drLine)}</div>` : ''}<details style="margin-top:6px"><summary>Show accounts</summary>${acctRows}</details></div></div>`;
        } else {
            checkHtml = `<div class="mt-test mt-bad"><span class="mt-ico">✕</span><div><b>${esc(mtCheckResult.fileName)} could not be opened</b><div>${esc(mtCheckResult.error)}</div></div></div>`;
        }
    }

    let cmpHtml = '';
    if (mtCompareResult) {
        if (!mtCompareResult.ok) {
            cmpHtml = `<div class="mt-test mt-bad"><span class="mt-ico">✕</span><div><b>Could not compare ${esc(mtCompareResult.fileName)}</b><div>${esc(mtCompareResult.error)}</div></div></div>`;
        } else {
            const d = mtCompareResult.diff;
            const totalCh = d.addedTotal + d.removedTotal + d.editedTotal;
            const acctBlocks = d.accounts.filter(a => a.added.length || a.removed.length || a.edited.length || a.status !== 'matched').map(a => {
                const tag = a.status === 'added_account' ? ' (new account)' : a.status === 'removed_account' ? ' (removed account)' : '';
                const sec = (label, list) => list.length ? `<details style="margin-top:4px"><summary>${label} (${list.length})</summary>${list.slice(0, 25).map(x => `<div class="mt-li">${esc(x.text)}</div>`).join('')}${list.length > 25 ? `<div class="mt-li">…and ${list.length - 25} more</div>` : ''}</details>` : '';
                return `<div class="mt-fix" style="display:block"><div><b>${esc(a.name)}${esc(tag)}</b> <span class="mt-count ${totalCh ? 'has' : ''}">+${a.added.length} added · −${a.removed.length} removed · ~${a.edited.length} edited</span></div>${sec('Added', a.added)}${sec('Removed', a.removed)}${sec('Edited', a.edited)}</div>`;
            }).join('');
            cmpHtml = `<div class="mt-test ${totalCh ? 'mt-warn' : 'mt-ok'}"><span class="mt-ico">${totalCh ? '!' : '✓'}</span><div><b>Compared with ${esc(mtCompareResult.fileName)}</b><div>${totalCh ? `+${d.addedTotal} added · −${d.removedTotal} removed · ~${d.editedTotal} edited since this backup.` : 'Your current data matches this backup.'}</div></div></div>${acctBlocks}`;
        }
    }

    let dupHtml = '';
    if (mtDupState) {
        if (!mtDupState.groups.length) {
            dupHtml = `<div class="mt-test mt-ok"><span class="mt-ico">✓</span><div><b>No suspected duplicates found</b><div>No same-day, same-amount matching lines were detected.</div></div></div>`;
        } else {
            const nTicked = mtCountTickedDups();
            const gHtml = mtDupState.groups.map(g => {
                const rowsHtml = g.rows.map(r => `<label class="mt-dup-row"><input type="checkbox" data-key="${esc(r.key)}" ${r.checked ? 'checked' : ''} onchange="mtToggleDupTick(this.dataset.key, this.checked)"><span><b>Line ${r.rowPos + 1}</b> · ${esc(r.category)} · ${esc(r.method)} · <span class="${r.status === 'Paid' ? 'text-success' : 'text-danger'}">${esc(r.status)}</span>${r.note ? ` · ${esc(r.note)}` : ''}</span></label>`).join('');
                return `<div class="mt-dup-grp"><div class="mt-dup-head"><b>${esc(g.date)} · ${esc(g.desc)}</b><span class="${g.isCredit ? 'text-success' : 'text-danger'}">${g.isCredit ? '+' : '−'}${esc(fmt(g.amount))}</span><span class="mt-count">${esc(g.acctName)}</span></div><div class="mt-dup-grid">${rowsHtml}</div></div>`;
            }).join('');
            dupHtml = `<div class="mt-dup-bar"><span>${mtDupState.groups.length} suspected duplicate group${mtDupState.groups.length === 1 ? '' : 's'}. Tick only the copies you want to remove:</span><button type="button" class="btn btn-danger" id="mt-dup-del-btn" onclick="mtDeleteTickedDuplicates()" ${nTicked ? '' : 'disabled'}>Delete ticked (${nTicked})</button></div>${gHtml}`;
        }
    }

    const catFindings = mtCatOpen ? mtScanCategories() : [];
    let catHtml = '';
    if (mtCatOpen) {
        if (!catFindings.length) {
            catHtml = `<div class="mt-test mt-ok"><span class="mt-ico">✓</span><div><b>Categories look tidy</b><div>No duplicate-looking or unused categories found.</div></div></div>`;
        } else {
            catHtml = catFindings.map(cf => {
                const dupRows = cf.dups.map(d => {
                    const labels = d.variants.map(v => `"${v.name}" (${v.txCount})`).join(', ');
                    const fromJson = esc(JSON.stringify(d.variants.map(v => v.name)));
                    return `<div class="mt-fix"><div><b>Similar categories in ${esc(cf.acctName)}</b><div class="mt-what">${esc(labels)}</div></div><button type="button" class="btn btn-secondary" data-acct="${esc(cf.acctId)}" data-from="${fromJson}" data-target="${esc(d.target)}" onclick="mtMergeCategory(this.dataset.acct, JSON.parse(this.dataset.from), this.dataset.target)">Merge</button></div>`;
                }).join('');
                const unusedJson = esc(JSON.stringify(cf.unused));
                const unusedRow = cf.unused.length ? `<div class="mt-fix"><div><b>Unused categories in ${esc(cf.acctName)}</b> <span class="mt-count">${cf.unused.length}</span><div class="mt-what">${esc(cf.unused.join(', '))}</div></div><button type="button" class="btn btn-secondary" data-acct="${esc(cf.acctId)}" data-names="${unusedJson}" onclick="mtRemoveUnusedCats(this.dataset.acct, JSON.parse(this.dataset.names))">Remove ${cf.unused.length}</button></div>` : '';
                return dupRows + unusedRow;
            }).join('');
        }
    }

    const archYears = mtListArchiveYears();
    const archHtml = archYears.length
        ? archYears.map(y => `<div class="mt-fix"><div><b>Year ${y.year}</b> <span class="mt-count">${y.linesCount.toLocaleString('en-AU')} lines</span><div class="mt-what">${y.accountsCount} account${y.accountsCount === 1 ? '' : 's'} · ${y.monthsCount} month${y.monthsCount === 1 ? '' : 's'}</div></div><div class="btn-action-row"><button type="button" class="btn btn-secondary" onclick="mtArchiveYear(${y.year}, false)">Export ${y.year}</button><button type="button" class="btn btn-secondary" onclick="mtArchiveYear(${y.year}, true)">Export &amp; remove</button></div></div>`).join('')
        : `<div class="empty-note">No previous years found to archive yet.</div>`;

    const tests = mtTest ? mtTest.rows.map(r => `<div class="mt-test mt-${r.ok}"><span class="mt-ico">${icon(r.ok)}</span><div><b>${esc(r.title)}</b><div>${esc(r.text)}</div></div></div>`).join('') + `<div class="mv-note">Tested ${esc(alStamp(mtTest.at))}. The test only reads your data. It never changes anything.</div>` : `<div class="empty-note">Not tested yet. Press "Run all tests".</div>`;
    const fixes = Object.keys(MT_FIX).map(k => {
        const l = sc[k], f = MT_FIX[k];
        return `<div class="mt-fix"><div><b>${esc(f.title)}</b> <span class="mt-count ${l.length ? 'has' : ''}">${l.length ? l.length : '✓ none'}</span><div class="mt-what">${esc(f.what)}</div>${l.length ? `<details><summary>Show ${Math.min(l.length, 8)}${l.length > 8 ? ' of ' + l.length : ''}</summary>${l.slice(0, 8).map(x => `<div class="mt-li">${esc(x.text)}</div>`).join('')}</details>` : ''}</div>${l.length ? `<button type="button" class="btn btn-secondary" onclick="mtClean('${k}')">${f.verb} ${l.length}</button>` : ''}</div>`;
    }).join('');

    const storageKb = mtStorageUsageKb();
    box.innerHTML = `
        <div class="card"><div class="mt-stats">${stat(accts.length, 'accounts')}${stat(lines.toLocaleString('en-AU'), 'lines')}${stat(months, 'months')}${stat(kb + ' KB', 'data size')}${stat(storageKb + ' KB', 'browser storage')}${stat(mtAgo(lb), 'last backup')}</div></div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Reminders</h3><div class="mt-what">Quick nudges to keep backups, tests and cloud sync up to date.</div></div></div>${remHtml}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Previous versions (safety copies)</h3><div class="mt-what">Saved quietly in this browser, locked with your passphrase, before restores, clean-ups, bulk deletes, merges and archives (last 5 kept, survives a page reload).</div></div><button type="button" class="btn btn-secondary" onclick="takeSafetySnapshot('Manual safety copy'); renderMaintenance(); showToast('Safety copy saved');">Save copy now</button></div>${snapHtml}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Check or compare a backup file</h3><div class="mt-what">Inspect a backup without restoring it, or see every line added, removed or edited since a backup.</div></div><div class="btn-action-row"><button type="button" class="btn btn-secondary" onclick="mtPickBackupFile('check')">Check a backup file</button><button type="button" class="btn btn-secondary" onclick="mtPickBackupFile('compare')">Compare backup with now</button></div></div>${checkHtml}${cmpHtml}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Test my data</h3><div class="mt-what">Checks the shape of the data, runs the Health check, proves a backup can be unlocked again, and compares the cloud copy with this device.</div></div><button type="button" class="btn" onclick="runMaintenanceTests()" ${mtBusy ? 'disabled' : ''}>${mtBusy ? 'Testing…' : 'Run all tests'}</button></div>${tests}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Clean up the rubbish</h3><div class="mt-what">Only safe things are listed. Nothing is changed until you press a button, and you get an Undo.</div></div>${total ? `<button type="button" class="btn" onclick="mtClean('all')">Clean all ${total}</button>` : ''}</div>${fixes}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Duplicate finder</h3><div class="mt-what">Lists same-day, same-amount lines side by side so you can review and tick any accidental duplicates. Nothing is ever deleted automatically.</div></div><button type="button" class="btn btn-secondary" onclick="mtRunDuplicateScan()">${mtDupState ? 'Scan again' : 'Find duplicates'}</button></div>${dupHtml}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Category tidy-up</h3><div class="mt-what">Finds categories that look the same (e.g. "Groceries" vs "groceries ") or have never been used, and moves transactions and budgets safely when merging.</div></div><button type="button" class="btn btn-secondary" onclick="mtCatOpen = true; renderMaintenance()">${mtCatOpen ? 'Scan again' : 'Check categories'}</button></div>${catHtml}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Old data archive</h3><div class="mt-what">Export older years to a separate file and optionally remove them from the active dashboard to keep things fast.</div></div></div>${archHtml}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Private mode (work or shared computer)</h3><div class="mt-what">When on, this browser forgets everything about the dashboard every time you lock, sign out or close the tab. Your cloud data is not touched. Downloaded files stay in your Downloads folder, so delete those yourself.</div></div>
            <div class="pm-row"><label class="fx-toggle"><input type="checkbox" class="private-toggle" role="switch" aria-label="Private mode" ${deviceCleanOnLock() ? 'checked' : ''} onchange="setPrivateMode(this.checked)"><span class="fx-track"><span class="fx-knob"></span></span><span class="fx-text">Private mode</span></label><button type="button" class="help" data-help="When on, this browser forgets everything about the dashboard (remembered e-mail, activity log, safety copies) every time you lock, sign out or close the tab. Your cloud data is not touched. Downloaded files stay in your Downloads folder." aria-label="What is Private mode?">?</button></div></div>
            <div class="mt-nudge"><span>Wipe this browser right now (locks the vault first)</span><button type="button" class="btn-danger" style="padding:8px 12px;font-size:.85rem" onclick="clearThisDevice()">Lock and clear this device</button></div>
            <div style="margin-top:8px"><button type="button" class="btn btn-secondary" onclick="mtDeviceOpen = !mtDeviceOpen; renderMaintenance()">${mtDeviceOpen ? 'Hide' : 'Show what this browser remembers'}</button></div>${mtDeviceHtml()}</div>
        <div class="card mt-card"><div class="mt-h"><div><h3>Keep it safe</h3><div class="mt-what">Backups, cloud and connection tools in one place.</div></div></div>
            <div class="mt-tools">
                <button type="button" class="btn btn-secondary" onclick="exportEncryptedBackup().then(renderMaintenance)">Back up now (encrypted)</button>
                <button type="button" class="btn btn-secondary" onclick="exportJSON().then(renderMaintenance)">Download readable backup</button>
                <button type="button" class="btn btn-secondary" onclick="mtGoCloudSave()">Save to cloud now</button>
                <button type="button" class="btn btn-secondary" onclick="refreshFromCloud()">Reload from cloud</button>
                <button type="button" class="btn btn-secondary" onclick="testDatabaseConnection()">Test connection</button>
                <button type="button" class="btn btn-secondary" onclick="showView('health')">Open Health check</button>
                <button type="button" class="btn btn-secondary" onclick="showView('applog')">Open Activity log</button>
                <button type="button" class="btn btn-secondary" onclick="downloadDiagnosticReport()">Download diagnostic report</button>
            </div></div>`;
}

function mtStorageUsageKb() {
    try {
        let chars = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            const v = localStorage.getItem(k) || '';
            chars += k.length + v.length;
        }
        return Math.max(0, Math.round(chars / 1024));
    } catch (_) { return 0; }
}

function mtDryRunBackup(backupPayload) {
    if (!backupPayload || typeof backupPayload !== 'object') return { ok: false, error: 'Empty backup' };
    const origAccounts = accounts;
    const origActiveId = activeAccountId;
    try {
        const cloned = JSON.parse(JSON.stringify(backupPayload));
        const tmpAccts = Array.isArray(cloned.accounts) && cloned.accounts.length
            ? cloned.accounts
            : [{ id: 'dry_single', name: 'Backup account', type: 'everyday', data: cloned.datasets ? cloned : { datasets: cloned } }];
        accounts = tmpAccts;
        activeAccountId = '__dry_run__';
        const bad = mtStructure().filter(m => m !== 'The selected account does not exist.');
        if (bad.length) return { ok: false, error: bad.slice(0, 3).join(' ') };
        const hc = runHealthChecks();
        const hcProb = hc.filter(x => x.status === 'problem' || x.status === 'error').length;
        const hcLook = hc.filter(x => x.status === 'look').length;
        const hcOk = hc.filter(x => x.status === 'ok').length;
        return { ok: true, hcTotal: hc.length, hcOk, hcLook, hcProb, error: '' };
    } catch (e) {
        return { ok: false, error: (e && e.message) || 'Could not test restore' };
    } finally {
        accounts = origAccounts;
        activeAccountId = origActiveId;
    }
}

function downloadDiagnosticReport() {
    let acctsCount = 0, linesCount = 0, monthsCount = 0, vaultKb = 0;
    try {
        captureActiveAccount();
        const p = buildVaultPayload();
        acctsCount = p.accounts.length;
        linesCount = p.accounts.reduce((n, a) => n + mtLinesOf(a.data), 0);
        monthsCount = p.accounts.reduce((n, a) => n + Object.keys((a.data && a.data.datasets) || {}).length, 0);
        vaultKb = Math.max(1, Math.round(JSON.stringify(p).length / 1024));
    } catch (_) { }
    let hcSummary = [];
    try {
        hcSummary = runHealthChecks().map(r => ({ title: r.ch.title, status: r.status, count: r.items.length }));
    } catch (_) { }
    const report = {
        exportedAt: new Date().toISOString(),
        version: (document.documentElement && document.documentElement.getAttribute('data-build')) || '',
        environment: typeof activityLogEnv === 'function' ? activityLogEnv() : [],
        stats: {
            accountsCount: acctsCount,
            linesCount,
            monthsCount,
            vaultKb,
            browserStorageKb: mtStorageUsageKb(),
            safetyCopies: typeof getSafetySnapshots === 'function' ? getSafetySnapshots().length : 0
        },
        lastMaintenanceTests: mtTest ? { at: new Date(mtTest.at).toISOString(), rows: mtTest.rows } : null,
        healthCheckSummary: hcSummary,
        activityLog: typeof appLogEntries === 'function' ? appLogEntries() : []
    };
    const stamp = typeof isoDate === 'function' ? isoDate(new Date()) : new Date().toISOString().slice(0, 10);
    const filename = `finance_diagnostic_${stamp}.json`;
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
    if (typeof appLog === 'function') appLog('info', 'maintenance', 'Downloaded diagnostic report');
    showToast('Diagnostic report downloaded (no personal data inside)');
    return report;
}

// ===== PASSWORD LAB =====
// The word list is big (~740 KB), so the engine file pwlab.js is loaded only the first time this page opens.
let pwLabState = 'idle';   // idle | loading | ready | failed
let pwLabWaiters = [];
// Loads pwlab.js once and starts the engine; calls cb(true/false) when done.
function pwLabEnsure(cb) {
    if (pwLabState === 'ready') { cb(true); return; }
    if (pwLabState === 'failed') { cb(false); return; }
    pwLabWaiters.push(cb);
    if (pwLabState === 'loading') return;
    pwLabState = 'loading';
    const finish = ok => {
        let good = false;
        if (ok && typeof window.initPasswordLab === 'function') {
            try { window.initPasswordLab(); good = true; } catch (e) { try { appLog('error', 'pwlab', 'start failed: ' + (e && e.message)); } catch (_) { } }
        }
        pwLabState = good ? 'ready' : 'failed';
        const w = pwLabWaiters; pwLabWaiters = [];
        w.forEach(f => { try { f(good); } catch (_) { } });
    };
    const sc = document.createElement('script');
    sc.src = 'pwlab.js';
    sc.onload = () => finish(true);
    sc.onerror = () => finish(false);
    document.head.appendChild(sc);
}
function renderPwLab() {
    const load = document.getElementById('pl-loading');
    const wrap = document.getElementById('pl-wrap');
    if (!load || !wrap) return;
    if (pwLabState !== 'ready') { load.style.display = ''; load.textContent = 'Loading the word list…'; wrap.style.display = 'none'; }
    pwLabEnsure(ok => {
        if (ok) { load.style.display = 'none'; wrap.style.display = ''; }
        else { load.style.display = ''; load.textContent = 'The Password lab file (pwlab.js) could not be loaded. Make sure it is in the same folder as index.html, then reload.'; }
    });
}
// Called when the vault locks: forget anything typed or generated in the lab.
function pwLabClear() {
    ['pl-pw-input', 'pl-ctx-input'].forEach(id => { const e = document.getElementById(id); if (e && e.value) { e.value = ''; e.dispatchEvent(new Event('input')); } });
    const g = document.getElementById('pl-gen-output'); if (g) g.textContent = '—';
    try { if (typeof window.plQuizClear === 'function') window.plQuizClear(); } catch (_) { }
    ['sp-old', 'sp-new', 'sp-new2'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    try { spStrengthUpdate(); } catch (_) { }
}

// Live strength bar under "New passphrase" (Security window). Advice only; nothing is stored or logged.
function spStrengthUpdate() {
    const box = document.getElementById('sp-strength'), inp = document.getElementById('sp-new');
    if (!box || !inp) return;
    const v = inp.value.trim();
    if (!v) { box.style.display = 'none'; return; }
    pwLabEnsure(ok => {
        if (inp.value.trim() !== v) return;   // typed more meanwhile: a newer call will update
        if (!ok || typeof window.plAssess !== 'function') { box.style.display = 'none'; return; }
        const a = window.plAssess(v);
        if (!a) { box.style.display = 'none'; return; }
        box.style.display = '';
        const lab = document.getElementById('sp-st-label');
        lab.textContent = a.rating.label; lab.style.color = a.rating.color;
        document.getElementById('sp-st-detail').textContent = Math.round(a.bits) + ' bits · 1 GPU would need about ' + a.g1text;
        const f = document.getElementById('sp-st-fill');
        f.style.width = Math.max(4, Math.min(100, Math.round(a.bits))) + '%'; f.style.background = a.rating.color;
        const tip = document.getElementById('sp-st-tip');
        tip.textContent = a.bits < 60 ? 'Tip: use the 7-word generator in the Password lab (about 83 bits). Your vault is only as safe as this passphrase.' : (a.bits < 80 ? 'Good. A few more random words would make it Very Strong.' : 'Very strong. Write it down somewhere safe: nobody can recover it for you.');
    });
}
