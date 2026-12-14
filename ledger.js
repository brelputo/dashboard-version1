window.__build = window.__build || {}; window.__build['ledger.js'] = '2026-12-14-clear-device2';
/* LEDGER: the Transactions page, the New Transaction window, recurring bills, due-soon alerts and row selection.
   Part of the Financial Movement Dashboard. Plain script (not a module): functions here are shared with the other js files. */

    function exportCSV() {
        const key = lastMonthName + selectedYear;
        if (!datasets[key]) return;
        const rows = [['Date', 'Description', 'Expense Category', 'Credit Category', 'Type', 'Credit', 'Debit', 'Method', 'Paid', 'Note']];
        datasets[key].data.forEach(t => rows.push([
            t.date, t.desc, t.cost, t.creditCat, t.type,
            (parseFloat(t.credit) || 0).toFixed(2), (parseFloat(t.debit) || 0).toFixed(2), t.method, t.paid, t.note
        ]));
        const csv = rows.map(r => r.map(v => {
            let x = String(v ?? '');
            if (/^[=+\-@]/.test(x) && isNaN(Number(x))) x = "'" + x;
            return '"' + x.replace(/"/g, '""') + '"';
        }).join(',')).join('\r\n');
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `finance_${key}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('CSV exported');
    }

    function populateTxnModalCategories() {
        const type = document.getElementById('tm-type').value;
        const list = type === 'credit' ? creditCategories : categories;
        const isTr = type === 'transfer';
        document.getElementById('tm-cat-wrap').style.display = isTr ? 'none' : '';
        document.getElementById('tm-dest-wrap').style.display = isTr ? '' : 'none';
        const kindWrap = document.getElementById('tm-kind-wrap');
        if (kindWrap) kindWrap.style.display = type === 'expense' ? '' : 'none';
        if (isTr) {
            const targets = transferTargets();
            document.getElementById('tm-dest').innerHTML = targets.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
        }
        document.getElementById('tm-cat').innerHTML =
            '<option value="">-- None --</option>' + [...list].sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    }
    function onTxnTypeChange() {
        if (document.getElementById('tm-type').value === 'transfer' && !transferTargets().length) {
            document.getElementById('tm-type').value = 'expense';
            showToast('Add a second account first (Account menu at the top > New account)', true);
        }
        txmCatTouched = false;
        populateTxnModalCategories();
        onTxnDescInput();
    }
    function onTxnDescInput() {
        if (txmCatTouched || document.getElementById('tm-type').value !== 'expense') return;
        const d = document.getElementById('tm-desc').value.toLowerCase().trim();
        let hit = '';
        if (d) {
            for (const k in autoCategorizationMap) {
                if (k && d.includes(k) && categories.includes(autoCategorizationMap[k])) { hit = autoCategorizationMap[k]; break; }
            }
        }
        document.getElementById('tm-cat').value = hit;
    }
    function openTransactionModal() {
        if (!datasets[activeMonthKey]) ensureYearDatasetsExist(selectedYear);
        document.getElementById('tm-desc').value = '';
        document.getElementById('tm-amount').value = '';
        document.getElementById('tm-type').value = 'expense';
        document.getElementById('tm-paid').checked = false;
        document.getElementById('tm-repeat').value = 'once';
        document.getElementById('tm-kind').value = 'Variable';
        const dateEl = document.getElementById('tm-date');
        dateEl.min = allYears[0] + '-01-01';
        dateEl.max = allYears[allYears.length - 1] + '-12-31';
        dateEl.value = toISOFormat(getDefaultDateString(activeMonthKey));
        txmCatTouched = false;
        populateTxnModalCategories();
        updateTxnModalSummary();
        document.getElementById('txn-modal').style.display = 'flex';
        setTimeout(() => document.getElementById('tm-desc').focus(), 50);
    }
    function closeTransactionModal() {
        const m = document.getElementById('txn-modal');
        if (m) m.style.display = 'none';
        document.getElementById('tm-desc').value = '';
        document.getElementById('tm-amount').value = '';
    }

    function saveTransactionFromModal() {
        const desc = document.getElementById('tm-desc').value.trim();
        const amount = parseFloat(document.getElementById('tm-amount').value);
        const type = document.getElementById('tm-type').value;
        const cat = document.getElementById('tm-cat').value;
        const iso = document.getElementById('tm-date').value;
        if (!desc) { showToast('Add a description', true); document.getElementById('tm-desc').focus(); return; }
        if (!(amount > 0)) { showToast('Enter an amount above $0', true); document.getElementById('tm-amount').focus(); return; }
        const d = parseIso(iso);
        if (!d) { showToast('Pick a date', true); document.getElementById('tm-date').focus(); return; }
        const yr = String(d.getFullYear());
        if (!allYears.includes(yr)) { showToast(`Pick a date between ${allYears[0]} and ${allYears[allYears.length - 1]}`, true); return; }
        ensureYearDatasetsExist(yr);
        const monthName = rawMonthNames[d.getMonth()];
        const key = monthName + yr;
        const isTransfer = type === 'transfer';
        const isExpense = type === 'expense' || isTransfer;
        let destAcct = null;
        if (isTransfer) {
            destAcct = accounts.find(a => a.id === document.getElementById('tm-dest').value);
            if (!destAcct || destAcct.id === activeAccountId) { showToast('Pick the account to send the money to', true); return; }
            if (!categories.includes('Transfer Out')) categories.push('Transfer Out');
        }
        const tx = {
            date: toAUFormat(iso), desc,
            cost: isTransfer ? 'Transfer Out' : (isExpense ? cat : ''), creditCat: isExpense ? '' : cat,
            type: isExpense ? ((!isTransfer && (document.getElementById('tm-kind') || {}).value === 'Fixed') ? 'Fixed' : 'Variable') : '',
            credit: isExpense ? 0 : amount, debit: isExpense ? amount : 0,
            method: isTransfer ? 'Transfer' : (isExpense ? 'Debit' : 'Credit'), paid: document.getElementById('tm-paid').checked ? 'Yes' : 'NO'
        };
        datasets[key].data.push(tx);
        if (isTransfer) { tx.xfer = { to: destAcct.id, id: newLinkId() }; reconcileTransfers(); }
        const repeat = document.getElementById('tm-repeat').value;
        const schedMsg = repeat !== 'once' ? scheduleFromTransaction({ desc, amount, kind: isTransfer ? 'transfer' : (isExpense ? 'out' : 'in'), cat: isTransfer ? '' : cat, iso, cycle: repeat, toAccount: destAcct ? destAcct.id : '' }) : '';
        const askAfter = (isExpense && !isTransfer);
        const again = !!(document.getElementById('tm-again') || {}).checked;
        if (!again) closeTransactionModal();
        currentFilter = 'all';
        document.getElementById('search-input').value = '';
        document.querySelectorAll('.filter-pills .pill').forEach((p, i) => p.classList.toggle('active', i === 0));
        const moved = key !== activeMonthKey;
        selectedYear = yr;
        document.getElementById('year-dropdown').value = yr;
        selectedMonthName = monthName;
        lastMonthName = monthName;
        document.getElementById('month-dropdown').value = monthName;
        activeMonthKey = key;
        syncRolloverBalances(yr);
        sortTransactions();
        renderApp();
        saveToSupabase();
        if (askAfter) offerTransferLink(tx);
        const idx = datasets[key].data.indexOf(tx);
        requestAnimationFrame(() => {
            const row = document.querySelector(`#txn-tbody tr[data-idx="${idx}"]`);
            if (!row) return;
            row.scrollIntoView({ block: 'center', behavior: 'smooth' });
            row.classList.add('row-flash');
            setTimeout(() => row.classList.remove('row-flash'), 2600);
        });
        if (schedMsg) setTimeout(() => showToast(schedMsg), 1700);
        if (again) {
            resetTxnModalForAnother();
            showToast(moved ? `Added to ${currentMonthLabel()} · ready for the next one` : 'Added · ready for the next one');
        } else {
            showToast(isTransfer ? `Transfer added here and in ${destAcct.name}` : (moved ? `Transaction added to ${currentMonthLabel()}` : 'Transaction added'));
        }
    }

    function closeAllModals() { try { cancelTransferLink(); } catch (_) { } closeRecurringModal(); closeTransactionModal(); closeBudgetModal(); closeSecurityModal(); if (typeof closeFxModal === "function") closeFxModal(); closeScheduleModal(); closeGoalModal(); closeGoalFundModal(); try { closeSubEditModal(); } catch (_) { } try { uiCloseAll(); } catch (_) { } }   // goal and fund windows close on Escape/backdrop too

    function periodSummaryFor(monthKey) {
        const f = getMonthFinancials(monthKey);
        return { creditsRcvd: f.opening + f.paidIncome, debitsPaid: f.paidExpense, debitsToPay: f.pendingExpense, currBal: f.currentBalance, creditsToReceive: f.pendingIncome, projectedBal: f.projectedBalance };
    }

    function renderTxSummary() {
        const el = document.getElementById('tx-curr-bal');
        if (!el) return;
        const s = periodSummaryFor(activeMonthKey);
        document.getElementById('tx-credits-rcvd').innerText = fmt(s.creditsRcvd);
        const txRecv = document.getElementById('tx-credits-recv');
        if (txRecv) {
            txRecv.innerText = fmt(s.creditsToReceive);
            txRecv.className = s.creditsToReceive > 0 ? 'text-success' : '';
        }
        document.getElementById('tx-debits-paid').innerText = fmt(s.debitsPaid);
        const txToPay = document.getElementById('tx-debits-topay');
        txToPay.innerText = fmt(s.debitsToPay);
        txToPay.className = s.debitsToPay > 0 ? 'text-danger' : '';
        el.innerText = fmt(s.currBal);
        el.classList.toggle('text-danger', s.currBal < 0);
        const txProj = document.getElementById('tx-proj-bal');
        if (txProj) {
            txProj.innerText = fmt(s.projectedBal);
            txProj.className = s.projectedBal < 0 ? 'text-danger' : 'text-success';
        }
        document.getElementById('tx-ps-month').innerText = currentMonthLabel();
    }

    function updateTxnModalSummary() {
        const d = parseIso(document.getElementById('tm-date').value);
        const key = d ? rawMonthNames[d.getMonth()] + d.getFullYear() : activeMonthKey;
        const s = periodSummaryFor(key);
        const p = ovParseKey(key);
        document.getElementById('tm-sum-month').innerText = p ? rawMonthNames[p.idx].charAt(0).toUpperCase() + rawMonthNames[p.idx].slice(1) + ' ' + p.year : '';
        document.getElementById('tm-sum-cr').innerText = fmt(s.creditsRcvd);
        document.getElementById('tm-sum-db').innerText = fmt(s.debitsPaid);
        const tmToPay = document.getElementById('tm-sum-topay');
        tmToPay.innerText = fmt(s.debitsToPay);
        tmToPay.className = s.debitsToPay > 0 ? 'text-danger' : '';
        const bal = document.getElementById('tm-sum-bal');
        bal.innerText = fmt(s.currBal);
        bal.classList.toggle('text-danger', s.currBal < 0);
    }

    function togglePaid(index) {
        const ds = datasets[activeMonthKey];
        const tx = ds && ds.data[index];
        if (!tx) return;
        if (blockMirrorEdit(tx)) return;
        const wasPaid = String(tx.paid || '').toLowerCase() === 'yes';
        tx.paid = wasPaid ? 'NO' : 'Yes';
        if (!wasPaid) offerTransferLink(tx); else askUnlinkOnPending(tx);
        renderApp();
        saveToSupabase();
        showToast(wasPaid ? 'Marked as Pending' : 'Marked as Paid');
    }

    function markDueAsPaid() {
        const key = activeMonthKey;
        const ds = datasets[key];
        if (!ds) return;
        const today = startOfToday();
        const changed = ds.data.filter(t => {
            if (isRolloverTx(t) || String(t.paid || '').toLowerCase() !== 'no') return false;
            const d = parseTxDate(t.date);
            return d && d <= today;
        });
        if (!changed.length) { showToast('Nothing pending up to today'); return; }
        changed.forEach(t => { t.paid = 'Yes'; });
        renderApp();
        saveToSupabase();
        changed.forEach(t => offerTransferLink(t));
        showToast(`Marked ${changed.length} line${changed.length === 1 ? '' : 's'} as paid`, false, {
            label: 'Undo',
            fn: () => {
                changed.forEach(t => { t.paid = 'NO'; });
                renderApp();
                saveToSupabase();
                showToast('Undone');
            }
        });
    }

    function flashLedgerRow(idx) {
        requestAnimationFrame(() => {
            const row = document.querySelector(`#txn-tbody tr[data-idx="${idx}"]`);
            if (!row) return;
            row.scrollIntoView({ block: 'center', behavior: 'smooth' });
            row.classList.add('row-flash');
            setTimeout(() => row.classList.remove('row-flash'), 2600);
        });
    }

    function goToMonth(key) {
        const p = ovParseKey(key);
        if (!p || !allYears.includes(String(p.year))) return false;
        selectedYear = String(p.year);
        document.getElementById('year-dropdown').value = selectedYear;
        ensureYearDatasetsExist(selectedYear);
        selectedMonthName = rawMonthNames[p.idx];
        lastMonthName = selectedMonthName;
        document.getElementById('month-dropdown').value = selectedMonthName;
        activeMonthKey = key;
        sortTransactions();
        return true;
    }

    function renderGlobalSearch() {
        const box = document.getElementById('global-results');
        if (!box) return;
        const all = document.getElementById('search-all');
        const term = String((document.getElementById('search-input') || {}).value || '').trim().toLowerCase();
        if (!(all && all.checked) || !term) { box.style.display = 'none'; box.innerHTML = ''; globalHits = []; return; }
        const hits = [];
        Object.keys(datasets).forEach(k => {
            const ds = datasets[k];
            if (!ds || !Array.isArray(ds.data)) return;
            ds.data.forEach(t => {
                if (isRolloverTx(t)) return;
                const hay = [t.desc, t.cost, t.creditCat, t.date, t.method, t.debit, t.credit, t.note].join(' ').toLowerCase();
                if (hay.includes(term)) hits.push({ k, t });
            });
        });
        hits.sort((a, b) => parseDateString(b.t.date) - parseDateString(a.t.date));
        globalHits = hits.slice(0, 100);
        box.style.display = 'block';
        if (!hits.length) {
            box.innerHTML = '<div class="gr-head">No matches in any month.</div>';
            return;
        }
        box.innerHTML = `<div class="gr-head"><strong>${hits.length} match${hits.length === 1 ? '' : 'es'}</strong> across all months. Click one to open it.</div>
            <div class="gr-list">${globalHits.map((h, n) => {
                const net = (parseFloat(h.t.credit) || 0) - (parseFloat(h.t.debit) || 0);
                return `<button type="button" class="gr-row" onclick="jumpToHit(${n})" title="Open ${esc(monthLabelOfKey(h.k))}">
                    <span class="gr-date">${esc(h.t.date)}</span>
                    <span>${esc(h.t.desc || '(no description)')}</span>
                    <span class="gr-cat gr-month">${esc(h.t.cost || h.t.creditCat || '—')}</span>
                    <span class="gr-amt ${net >= 0 ? 'text-success' : 'text-danger'}">${net >= 0 ? '+' : '-'}${fmt(Math.abs(net))}</span>
                </button>`;
            }).join('')}</div>`;
    }

    function jumpToHit(n) {
        const h = globalHits[n];
        if (!h || !goToMonth(h.k)) return;
        document.getElementById('search-input').value = '';
        document.getElementById('search-all').checked = false;
        currentFilter = 'all';
        document.querySelectorAll('.filter-pills .pill').forEach((p, i) => p.classList.toggle('active', i === 0));
        renderApp();
        flashLedgerRow(datasets[h.k].data.indexOf(h.t));
    }

    function copyFromPreviousMonth(mode) {
        const key = activeMonthKey;
        const prevKey = ovShiftKey(key, -1);
        const src = datasets[prevKey];
        const here = datasets[key];
        const p = ovParseKey(key);
        if (!src || !Array.isArray(src.data) || !here || !p) { showToast('No data in the previous month', true); return; }
        const lines = src.data.filter(t => !isRolloverTx(t) && (mode === 'all' || t.type === 'Fixed'));
        if (!lines.length) { showToast(mode === 'all' ? 'Nothing to copy from the previous month' : 'No Fixed lines in the previous month', true); return; }
        const daysInMonth = new Date(p.year, p.idx + 1, 0).getDate();
        const same = (a, b) => String(a.desc || '').trim().toLowerCase() === String(b.desc || '').trim().toLowerCase()
            && Math.abs((parseFloat(a.debit) || 0) - (parseFloat(b.debit) || 0)) < 0.005
            && Math.abs((parseFloat(a.credit) || 0) - (parseFloat(b.credit) || 0)) < 0.005;
        const addedTx = [];
        let skipped = 0;
        lines.forEach(t => {
            if (here.data.some(x => same(x, t))) { skipped++; return; }
            const copy = JSON.parse(JSON.stringify(t));
            const old = parseTxDate(t.date);
            const day = Math.min(old ? old.getDate() : 1, daysInMonth);
            copy.date = `${String(day).padStart(2, '0')}/${String(p.idx + 1).padStart(2, '0')}/${p.year}`;
            copy.paid = 'NO';
            here.data.push(copy);
            addedTx.push(copy);
        });
        if (!addedTx.length) { showToast('Those lines are already in this month'); return; }
        sortTransactions();
        renderApp();
        saveToSupabase();
        showToast(`Copied ${addedTx.length} line${addedTx.length === 1 ? '' : 's'} from ${monthLabelOfKey(prevKey)}${skipped ? ` (${skipped} already here)` : ''}`, false, {
            label: 'Undo',
            fn: () => {
                if (datasets[key]) datasets[key].data = datasets[key].data.filter(x => !addedTx.includes(x));
                renderApp();
                saveToSupabase();
                showToast('Undone');
            }
        });
    }

    function autoApplyRecurringDue() {
        if (!autoApplyRecurring || !recurringTemplates.length) return 0;
        const today = startOfToday();
        const yr = String(today.getFullYear());
        if (!allYears.includes(yr)) return 0;
        ensureYearDatasetsExist(yr);
        const key = monthKeyOfDate(today);
        const ds = datasets[key];
        if (!ds) return 0;
        const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
        const done = recurringApplied[key] || (recurringApplied[key] = []);
        let added = 0, touched = false;
        recurringTemplates.forEach(t => {
            const day = Math.min(Math.max(parseInt(t.day, 10) || 1, 1), daysInMonth);
            if (day > today.getDate()) return;
            const amt = parseFloat(t.amount) || 0;
            const sig = `${String(t.desc || '').trim().toLowerCase()}|${amt.toFixed(2)}|${day}`;
            if (done.includes(sig)) return;
            done.push(sig);
            touched = true;
            const exists = ds.data.some(x => String(x.desc || '').trim().toLowerCase() === String(t.desc || '').trim().toLowerCase()
                && Math.abs((parseFloat(x.debit) || 0) - amt) < 0.005);
            if (exists) return;
            ds.data.push({
                date: `${String(day).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${yr}`,
                desc: t.desc, cost: t.category || '', creditCat: '', type: 'Fixed', credit: 0, debit: amt, method: 'Debit', paid: 'NO'
            });
            added++;
        });
        if (added) ds.data.sort((a, b) => parseDateString(a.date) - parseDateString(b.date));
        if (touched) saveToSupabase();
        return added;
    }

    function toggleAutoRecurring(checked) {
        autoApplyRecurring = !!checked;
        saveToSupabase();
        if (autoApplyRecurring) {
            const n = autoApplyRecurringDue();
            if (n) { renderApp(); showToast(`Auto-add is on · added ${n} bill${n === 1 ? '' : 's'} due`); return; }
        }
        showToast(autoApplyRecurring ? 'Recurring bills will be added when due' : 'Auto-add turned off');
    }

    function resetTxnModalForAnother() {
        document.getElementById('tm-desc').value = '';
        document.getElementById('tm-amount').value = '';
        document.getElementById('tm-cat').value = '';
        document.getElementById('tm-paid').checked = false;
        document.getElementById('tm-repeat').value = 'once';
        document.getElementById('tm-kind').value = 'Variable';
        txmCatTouched = false;
        updateTxnModalSummary();
        setTimeout(() => document.getElementById('tm-desc').focus(), 30);
    }

    function collectDueSoon(days) {
        const today = startOfToday();
        const end = addDays(today, days);
        const items = [];
        for (let off = -12; off <= 1; off++) {
            const key = monthKeyOfDate(new Date(today.getFullYear(), today.getMonth() + off, 1));
            const ds = datasets[key];
            if (!ds || !Array.isArray(ds.data)) continue;
            ds.data.forEach(t => {
                if (isRolloverTx(t) || String(t.paid || '').toLowerCase() !== 'no') return;
                const net = (parseFloat(t.credit) || 0) - (parseFloat(t.debit) || 0);
                if (net >= 0) return;
                const d = parseTxDate(t.date);
                if (!d || d > end) return;
                items.push({ kind: 'ledger', tx: t, date: d, desc: t.desc || '(no description)', amount: net, late: d < today, days: daysBetween(today, d) });
            });
        }
        schedules.forEach(sc => {
            if (sc.active === false || sc.kind === 'in') return;
            const d = parseIso(sc.nextDate);
            if (!d || d > end) return;
            if (ledgerHasScheduleOccurrence(sc, d)) return;   // the ledger already has this one
            items.push({ kind: 'sched', sched: sc, date: d, desc: sc.name, amount: -Math.abs(Number(sc.amount) || 0), late: d < today, days: daysBetween(today, d) });
        });
        subscriptions.forEach(sub => {
            if (!sub.active || scheduleCoversSub(sub)) return;
            subOccurrencesBetween(sub, today, end).forEach(d => {
                if (ledgerHasSubOccurrence(sub, d)) return;
                items.push({ kind: 'sub', date: d, desc: sub.name, amount: -Math.abs(Number(sub.amount) || 0), late: false, days: daysBetween(today, d) });
            });
        });
        items.sort((a, b) => (a.date - b.date) || (a.amount - b.amount));
        return items;
    }

    function dueRowClass(tx, today, end) {
        if (isRolloverTx(tx) || String(tx.paid || '').toLowerCase() !== 'no') return '';
        if ((parseFloat(tx.debit) || 0) - (parseFloat(tx.credit) || 0) <= 0) return '';
        const d = parseTxDate(tx.date);
        if (!d) return '';
        if (d < today) return 'due-late';
        return d <= end ? 'due-soon' : '';
    }

    function dueWhenLabel(it) {
        if (it.late) { const n = -it.days; return n === 1 ? '1 day late' : `${n} days late`; }
        if (it.days === 0) return 'Today';
        if (it.days === 1) return 'Tomorrow';
        return fmtDayLong(it.date);
    }

    function renderDueSoon() {
        dueItems = collectDueSoon(dueWindowDays);
        const count = dueItems.length;
        const late = dueItems.filter(x => x.late).length;
        const soon = count - late;
        const total = dueItems.reduce((a, x) => a + Math.abs(x.amount), 0);
        let html = '';
        if (count) {
            const warn = OV_SVG('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path>');
            const parts = [];
            if (late) parts.push(`${late} overdue`);
            if (soon) parts.push(`${soon} due in the next ${dueWindowDays} days`);
            const rows = dueItems.slice(0, 5).map((it, n) => `
                <div class="due-row ${it.late ? 'late' : (it.days <= 1 ? 'urgent' : '')}">
                    <span class="due-when">${esc(dueWhenLabel(it))}</span>
                    <span class="due-desc" title="${esc(it.desc)}">${esc(it.desc)}${it.kind === 'sub' ? '<em>subscription</em>' : it.kind === 'sched' ? '<em>schedule</em>' : ''}</span>
                    <span class="due-amt">${esc(fmt(Math.abs(it.amount)))}</span>
                    ${it.kind === 'ledger' ? `<button type="button" class="due-paid" onclick="dueMarkPaid(${n})" title="Mark as paid">✓ Paid</button>` : it.kind === 'sched' ? `<button type="button" class="due-paid" onclick="duePostSchedule(${n})" title="Add it to Transactions as Paid and move the schedule on">Post</button>` : '<span></span>'}
                </div>`).join('');
            html = `<div class="due-banner ${late ? 'has-late' : ''}" role="alert">
                <div class="due-head">
                    <span class="due-title">${warn}${esc(parts.join(' · '))}</span>
                    <span class="due-total">${esc(fmt(total))}</span>
                </div>
                ${rows}
                <div class="due-foot">
                    ${count > 5 ? `<span>+${count - 5} more</span>` : ''}
                    <button type="button" class="ov-link" onclick="showView('transactions')">Open ledger</button>
                    <button type="button" class="ov-link" onclick="showView('forecast')">Forecast</button>
                    <button type="button" class="ov-link" onclick="cycleDueDays()">Change window (${dueWindowDays} days)</button>
                </div>
            </div>`;
        }
        ['ov-due', 'tx-due'].forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = html; });
        ['nav-due-dash', 'nav-due-tx'].forEach(id => {
            const b = document.getElementById(id);
            if (!b) return;
            b.hidden = !count;
            b.innerText = String(count);
            b.classList.toggle('late', late > 0);
            b.title = count ? `${count} due soon${late ? ', ' + late + ' overdue' : ''}` : '';
        });
    }

    function duePostSchedule(n) {
        const it = dueItems[n];
        if (!it || it.kind !== 'sched') return;
        postSchedule(it.sched.id, true);
    }

    function dueMarkPaid(n) {
        const it = dueItems[n];
        if (!it || it.kind !== 'ledger') return;
        it.tx.paid = 'Yes';
        renderApp();
        saveToSupabase();
        offerTransferLink(it.tx);
        showToast(`Marked "${it.desc}" as paid`, false, {
            label: 'Undo',
            fn: () => { it.tx.paid = 'NO'; renderApp(); saveToSupabase(); showToast('Undone'); }
        });
    }

    function syncDueDaysLabel() {
        const b = document.getElementById('due-days-btn');
        if (b) b.textContent = `⏰ Due-soon alert: ${dueWindowDays} days`;
    }
    function cycleDueDays() {
        const opts = [3, 5, 7, 14];
        dueWindowDays = opts[(opts.indexOf(dueWindowDays) + 1) % opts.length];
        try { localStorage.setItem('dashboard_due_days', String(dueWindowDays)); } catch (_) { }
        syncDueDaysLabel();
        renderApp();
        showToast(`Due-soon alert: next ${dueWindowDays} days`);
    }
    function onRowSelect(ev, index) {
        const ds = datasets[activeMonthKey];
        const tx = ds && ds.data[index];
        if (!tx || isRolloverTx(tx)) return;
        const on = !!ev.target.checked;
        if (ev.shiftKey && lastSelIdx !== null && visibleSel.includes(lastSelIdx) && visibleSel.includes(index)) {
            const a = visibleSel.indexOf(lastSelIdx), b = visibleSel.indexOf(index);
            visibleSel.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(i => {
                const t = ds.data[i];
                if (t) { if (on) selectedTx.add(t); else selectedTx.delete(t); }
            });
        } else if (on) selectedTx.add(tx); else selectedTx.delete(tx);
        lastSelIdx = index;
        refreshSelectionUI();
    }

    function toggleSelectAll(checked) {
        const ds = datasets[activeMonthKey];
        if (!ds) return;
        visibleSel.forEach(i => {
            const t = ds.data[i];
            if (t) { if (checked) selectedTx.add(t); else selectedTx.delete(t); }
        });
        lastSelIdx = null;
        refreshSelectionUI();
    }

    function clearSelection() {
        selectedTx.clear();
        lastSelIdx = null;
        refreshSelectionUI();
    }

    function refreshSelectionUI() {
        const ds = datasets[activeMonthKey];
        const data = ds ? ds.data : [];
        const n = selectedTx.size;
        let out = 0, inn = 0, hidden = 0;
        selectedTx.forEach(t => {
            out += parseFloat(t.debit) || 0;
            inn += parseFloat(t.credit) || 0;
            if (!visibleSel.includes(data.indexOf(t))) hidden++;
        });
        const bar = document.getElementById('sel-bar');
        if (bar) bar.hidden = n === 0;
        const count = document.getElementById('sel-count');
        if (count) count.innerText = `${n} selected${hidden ? ` (${hidden} hidden by the filter)` : ''}`;
        const sum = document.getElementById('sel-sum');
        if (sum) sum.innerText = n ? `Out ${fmt(out)} · In ${fmt(inn)}` : '';
        const catPick = document.getElementById('sel-cat-pick');
        if (catPick) {
            catPick.innerHTML = '<option value="">Set category…</option>' + [...categories].sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        }
        const all = document.getElementById('sel-all');
        if (all) {
            const vis = visibleSel.map(i => data[i]).filter(Boolean);
            const picked = vis.filter(t => selectedTx.has(t)).length;
            all.checked = vis.length > 0 && picked === vis.length;
            all.indeterminate = picked > 0 && picked < vis.length;
        }
        const tbody = document.getElementById('txn-tbody');
        if (tbody) {
            Array.from(tbody.children).forEach(row => {
                const t = data[parseInt(row.dataset && row.dataset.idx, 10)];
                const on = !!t && selectedTx.has(t);
                const box = row.querySelector ? row.querySelector('.row-sel') : null;
                if (box) box.checked = on;
                row.classList.toggle('row-selected', on);
            });
        }
    }

    function lineMatches(a, b) {
        return String(a.desc || '').trim().toLowerCase() === String(b.desc || '').trim().toLowerCase()
            && Math.abs((parseFloat(a.debit) || 0) - (parseFloat(b.debit) || 0)) < 0.005
            && Math.abs((parseFloat(a.credit) || 0) - (parseFloat(b.credit) || 0)) < 0.005;
    }

    function bulkMarkPaidSelected(paidOn) {
        const key = activeMonthKey;
        const ds = datasets[key];
        const picked = ds ? ds.data.filter(t => selectedTx.has(t) && !isRolloverTx(t)) : [];
        if (!picked.length) { showToast('Tick the lines you want to update first', true); return; }
        const editable = picked.filter(t => !isMirrorLine(t));
        const skipped = picked.length - editable.length;
        if (!editable.length) { showToast('Selected lines are transfer copies — change them in the sending account', true); return; }
        const prev = editable.map(t => ({ t, paid: t.paid }));
        const nextVal = paidOn ? 'Yes' : 'NO';
        editable.forEach(t => { t.paid = nextVal; });
        syncRolloverBalances(selectedYear);
        clearSelection();
        renderApp();
        saveToSupabase();
        showToast(`Marked ${editable.length} line${editable.length === 1 ? '' : 's'} as ${paidOn ? 'Paid' : 'Pending'}${skipped ? ` (${skipped} transfer cop${skipped === 1 ? 'y' : 'ies'} skipped)` : ''}`, false, {
            label: 'Undo',
            fn: () => {
                prev.forEach(p => { p.t.paid = p.paid; });
                syncRolloverBalances(selectedYear);
                renderApp();
                saveToSupabase();
                showToast('Undone');
            }
        });
    }

    function bulkSetCategory(cat) {
        if (!cat) return;
        const key = activeMonthKey;
        const ds = datasets[key];
        const picked = ds ? ds.data.filter(t => selectedTx.has(t) && !isRolloverTx(t)) : [];
        if (!picked.length) { showToast('Tick the lines you want to update first', true); return; }
        const targets = picked.filter(t => !isMirrorLine(t) && ((parseFloat(t.debit) || 0) > 0 || !(parseFloat(t.credit) > 0)));
        if (!targets.length) { showToast('Only expense lines can be assigned an expense category', true); return; }
        const prev = targets.map(t => ({ t, cost: t.cost }));
        targets.forEach(t => { t.cost = cat; });
        clearSelection();
        renderApp();
        saveToSupabase();
        showToast(`Set category "${cat}" on ${targets.length} line${targets.length === 1 ? '' : 's'}`, false, {
            label: 'Undo',
            fn: () => {
                prev.forEach(p => { p.t.cost = p.cost; });
                renderApp();
                saveToSupabase();
                showToast('Undone');
            }
        });
    }

    async function bulkDeleteSelected() {
        const key = activeMonthKey;
        const ds = datasets[key];
        const picked = ds ? ds.data.filter(t => selectedTx.has(t) && !isRolloverTx(t)) : [];
        if (!picked.length) { showToast('Tick the lines you want to delete first', true); return; }
        if (!await uiConfirm(`Delete ${picked.length} selected line${picked.length === 1 ? '' : 's'}?`, { title: 'Delete selected', okText: 'Delete', danger: true })) return;
        if (typeof takeSafetySnapshot === 'function') takeSafetySnapshot(`Before deleting ${picked.length} selected line${picked.length === 1 ? '' : 's'}`);
        const removed = [];
        picked.forEach(t => {
            const idx = ds.data.indexOf(t);
            if (idx < 0) return;
            let unlinkedSender = null;
            if (t.xferFrom) {
                const linkId = t.xferFrom.id;
                accounts.forEach(a => {
                    const d = a.data && a.data.datasets;
                    if (d) Object.keys(d).forEach(k => ((d[k] && d[k].data) || []).forEach(s => {
                        if (s && s.xfer && s.xfer.id === linkId) unlinkedSender = { t: s, xfer: { ...s.xfer } };
                    }));
                });
            }
            removed.push({ idx, t, unlinkedSender });
        });
        removed.sort((a, b) => b.idx - a.idx).forEach(r => {
            ds.data.splice(r.idx, 1);
            if (r.t.xferFrom) unlinkTransferSource(r.t.xferFrom.id);
        });
        syncRolloverBalances(selectedYear);
        clearSelection();
        renderApp();
        saveToSupabase();
        showToast(`Deleted ${removed.length} line${removed.length === 1 ? '' : 's'}`, false, {
            label: 'Undo',
            fn: () => {
                if (!datasets[key]) return;
                removed.slice().sort((a, b) => a.idx - b.idx).forEach(r => {
                    if (r.unlinkedSender) {
                        r.unlinkedSender.t.xfer = r.unlinkedSender.xfer;
                        declinedLinks.delete(r.unlinkedSender.t);
                    }
                    datasets[key].data.splice(Math.min(r.idx, datasets[key].data.length), 0, r.t);
                });
                syncRolloverBalances(selectedYear);
                renderApp();
                saveToSupabase();
                showToast('Restored');
            }
        });
    }

    function copySelectedToNextMonth() {
        const key = activeMonthKey;
        const ds = datasets[key];
        const picked = ds ? ds.data.filter(t => selectedTx.has(t) && !isRolloverTx(t) && !isMirrorLine(t)) : [];   // received transfer lines are skipped: copying them would double the money
        if (!picked.length) { showToast('Tick the lines you want to copy first', true); return; }
        const nextKey = ovShiftKey(key, 1);
        const p = ovParseKey(nextKey);
        if (!p || !allYears.includes(String(p.year))) { showToast(`There is no month after ${monthLabelOfKey(key)} to copy into`, true); return; }
        ensureYearDatasetsExist(String(p.year));
        const target = datasets[nextKey];
        if (!target || !Array.isArray(target.data)) { showToast('Could not open the next month', true); return; }
        const daysInMonth = new Date(p.year, p.idx + 1, 0).getDate();
        const added = [];
        let skipped = 0;
        picked.forEach(t => {
            if (target.data.some(x => lineMatches(x, t))) { skipped++; return; }
            const copy = JSON.parse(JSON.stringify(t));
            const old = parseTxDate(t.date);
            const day = Math.min(old ? old.getDate() : 1, daysInMonth);
            copy.date = `${String(day).padStart(2, '0')}/${String(p.idx + 1).padStart(2, '0')}/${p.year}`;
            copy.paid = 'NO';
            delete copy.note;   // a comment belongs to the one line it was written on
            target.data.push(copy);
            added.push(copy);
        });
        const label = monthLabelOfKey(nextKey);
        if (!added.length) { showToast(`Those lines are already in ${label}`); return; }
        target.data.sort((a, b) => parseDateString(a.date) - parseDateString(b.date));
        clearSelection();
        renderApp();
        saveToSupabase();
        showToast(`Copied ${added.length} line${added.length === 1 ? '' : 's'} to ${label} as Pending${skipped ? ` (${skipped} already there)` : ''}`, false, {
            label: 'Undo',
            fn: () => {
                if (datasets[nextKey]) datasets[nextKey].data = datasets[nextKey].data.filter(x => !added.includes(x));
                renderApp();
                saveToSupabase();
                showToast('Undone');
            }
        });
    }

    function syncRolloverBalances(yr = selectedYear, depth = 0) {
        yr = String(yr);
        if (depth > 6 || !allYears.includes(yr)) return false;
        let changed = false;
        ensureYearDatasetsExist(yr);
        const prevYr = String(Number(yr) - 1);
        if (allYears.includes(prevYr) && depth < 6) {
            const prevHasActivity = earlierYearsHaveActivity(yr);
            if (prevHasActivity) changed = syncRolloverBalances(prevYr, depth + 1) || changed;
        }
        const keys = getMonthKeysOrderForYear(yr);
        keys.forEach((key, i) => {
            const rows = datasets[key].data;
            const rollovers = rows.filter(isRolloverTx);
            let rollover = rollovers.find(t => t.manual) || rollovers[0];
            const prevKey = i > 0 ? keys[i - 1] : 'december' + prevYr;
            const hasPriorYear = allYears.includes(prevYr) && earlierYearsHaveActivity(yr);
            const opening = (i > 0 || hasPriorYear) ? getMonthFinancials(prevKey).currentBalance : 0;
            if (!rollover) {
                rollover = { date: `01/${String(i + 1).padStart(2, '0')}/${yr}`, desc: i === 0 ? 'Starting Balance' : 'Previous Period Balance', cost: '', creditCat: 'Starting Balance', type: '', credit: opening, debit: 0, method: 'Previous Balance', paid: 'YES' };
                rows.unshift(rollover); changed = true;
            } else if (!rollover.manual && moneyCents(rollover.credit) !== moneyCents(opening)) {
                rollover.credit = opening; changed = true;
            }
            // Consolidate legacy duplicate opening rows without changing their combined value.
            rollovers.filter(t => t !== rollover).forEach(t => {
                if (t.manual) { rollover.manual = true; rollover.credit = centsMoney(moneyCents(rollover.credit) + moneyCents(t.credit)); }
                rows.splice(rows.indexOf(t), 1); changed = true;
            });
        });
        if (depth === 0 && changed && typeof saveToSupabase === 'function') saveToSupabase();
        return changed;
    }

    function calculateProjectedBalanceForMonth(monthKey) {
        return getMonthFinancials(monthKey).projectedBalance;
    }

    function sortTransactions() {
        if (datasets[activeMonthKey] && datasets[activeMonthKey].data) {
            datasets[activeMonthKey].data.sort((a, b) => parseDateString(a.date) - parseDateString(b.date));
        }
    }

    function sortTransactionsByDateManual() {
        sortTransactions();
        renderApp();
        saveToSupabase();
        showToast("Transactions sorted by date!");
    }

    // Click a category in Cost Breakdown: jump to Transactions showing only that category (this month)
    function openCategoryInLedger(cat) {
        ledgerCat = cat;
        ledgerMethod = '';
        currentFilter = 'all';
        document.querySelectorAll('.filter-pills .pill').forEach((p, i) => p.classList.toggle('active', i === 0));
        const s = document.getElementById('search-input'); if (s) s.value = '';
        const all = document.getElementById('search-all'); if (all) all.checked = false;
        showView('transactions');
    }
    function setCategoryFilter(cat) {
        ledgerCat = cat || '';
        renderTransactions();
    }
    function setMethodFilter(method) {
        ledgerMethod = method || '';
        renderTransactions();
    }
    function clearCategoryFilter() {
        ledgerCat = '';
        ledgerMethod = '';
        renderApp();
    }

    function setFilter(filterType, element) {
        currentFilter = filterType;
        document.querySelectorAll('.filter-pills .pill').forEach(p => p.classList.remove('active'));
        element.classList.add('active');
        renderApp();
    }

    let recEditIndex = -1;   // which template is being edited (-1 = adding a new one)
    function recResetForm() {
        recEditIndex = -1;
        ['rec-desc', 'rec-amount', 'rec-day'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
        const c = document.getElementById('rec-cat'); if (c) c.value = '';
        const b = document.getElementById('rec-add-btn'); if (b) b.textContent = '+ Add';
        const x = document.getElementById('rec-cancel-btn'); if (x) x.hidden = true;
    }
    function editRecurringTemplate(index) {
        const t = recurringTemplates[index]; if (!t) return;
        recEditIndex = index;
        document.getElementById('rec-desc').value = t.desc || '';
        const sel = document.getElementById('rec-cat');
        if (t.category && ![...sel.options].some(o => o.value === t.category)) sel.add(new Option(t.category, t.category));
        sel.value = t.category || '';
        document.getElementById('rec-amount').value = t.amount;
        document.getElementById('rec-day').value = t.day || 1;
        document.getElementById('rec-add-btn').textContent = 'Save changes';
        document.getElementById('rec-cancel-btn').hidden = false;
        document.getElementById('rec-amount').focus();
        renderRecurringTable();
    }
    function openRecurringModal() {
        recResetForm();
        document.getElementById('recurring-modal').style.display = 'flex';
        document.getElementById('rec-auto').checked = autoApplyRecurring;
        populateRecurringCategoryDropdown();
        renderRecurringTable();
    }
    function closeRecurringModal() {
        recResetForm();
        document.getElementById('recurring-modal').style.display = 'none';
    }
    function populateRecurringCategoryDropdown() {
        const select = document.getElementById('rec-cat');
        if (!select) return;
        select.innerHTML = '<option value="">-- Expense Cat --</option>' + [...categories].sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    }

    function addRecurringTemplate() {
        const desc = document.getElementById('rec-desc').value.trim();
        const cat = document.getElementById('rec-cat').value;
        const amount = parseFloat(document.getElementById('rec-amount').value) || 0;
        if (!desc || amount <= 0) { uiAlert('Please enter a description and a valid amount.', 'Check the form'); return; }
        const day = Math.min(31, Math.max(1, parseInt(document.getElementById('rec-day').value, 10) || 1));
        if (recEditIndex >= 0 && recurringTemplates[recEditIndex]) {
            const old = recurringTemplates[recEditIndex];
            const sigOf = (d, a, dy) => `${String(d || '').trim().toLowerCase()}|${(parseFloat(a) || 0).toFixed(2)}|${dy}`;
            const oldSig = sigOf(old.desc, old.amount, Math.max(parseInt(old.day, 10) || 1, 1));
            const newSig = sigOf(desc, amount, day);
            // Months where the old version was already added must not get a second line from the edited one.
            const oldKey = oldSig.split('|')[0];
            Object.keys(recurringApplied || {}).forEach(k => {
                const arr = recurringApplied[k];
                /* auto-add records the day clamped to the month length (e.g. 30 in June), so record the new version the same way */
                const pk = (typeof ovParseKey === 'function') ? ovParseKey(k) : null;
                const dayHere = pk ? Math.min(day, new Date(pk.year, pk.idx + 1, 0).getDate()) : day;
                const sigHere = sigOf(desc, amount, dayHere);
                if (Array.isArray(arr) && arr.some(x => String(x).split('|')[0] === oldKey)) { if (!arr.includes(newSig)) arr.push(newSig); if (!arr.includes(sigHere)) arr.push(sigHere); }
            });
            recurringTemplates[recEditIndex] = { desc, category: cat, amount, day };
            recResetForm();
            renderRecurringTable();
            saveToSupabase();
            showToast('Template updated. Lines already in your ledger are not changed.');
            return;
        }
        recurringTemplates.push({ desc, category: cat, amount, day });
        recResetForm();
        renderRecurringTable();
        saveToSupabase();
        showToast("Recurring template added!");
    }

    function deleteRecurringTemplate(index) {
        recResetForm();
        recurringTemplates.splice(index, 1);
        renderRecurringTable();
        saveToSupabase();
    }

    function renderRecurringTable() {
        const tbody = document.getElementById('recurring-tbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        recurringTemplates.forEach((t, index) => {
            let tr = document.createElement('tr');
            if (index === recEditIndex) tr.style.background = 'var(--accent-soft, rgba(109,74,255,.15))';
            tr.innerHTML = `
                <td>${esc(t.desc)}</td>
                <td>${esc(t.category || '--')}</td>
                <td style="text-align: center;">${esc(String(t.day || 1))}</td>
                <td class="col-num">${fmt(t.amount)}</td>
                <td style="text-align: center; white-space: nowrap;"><button class="btn-secondary" onclick="editRecurringTemplate(${index})" title="Change this template">Edit</button> <button class="btn-danger" onclick="deleteRecurringTemplate(${index})" title="Delete this template">✕</button></td>
            `;
            tbody.appendChild(tr);
        });
    }

    function applyRecurringToActiveMonth() {
        if (!datasets[activeMonthKey]) ensureYearDatasetsExist(selectedYear);
        let txs = datasets[activeMonthKey].data;
        let monthNum = rawMonthNames.indexOf(selectedMonthName) + 1;
        let monthNumStr = String(monthNum).padStart(2, '0');
        let added = 0, skipped = 0;
        recurringTemplates.forEach(t => {
            const amt = parseFloat(t.amount) || 0;
            const already = txs.some(x => String(x.desc || '').trim().toLowerCase() === String(t.desc || '').trim().toLowerCase()
                && Math.abs((parseFloat(x.debit) || 0) - amt) < 0.005);
            if (already) { skipped++; return; }
            txs.push({
                date: `${String(Math.min(Math.max(parseInt(t.day, 10) || 1, 1), new Date(parseInt(selectedYear, 10), monthNum, 0).getDate())).padStart(2, '0')}/${monthNumStr}/${selectedYear}`,
                desc: t.desc, cost: t.category || '', creditCat: "", type: "Fixed", credit: 0, debit: amt, method: "Debit", paid: "NO"
            });
            added++;
        });
        sortTransactions();
        renderApp();
        saveToSupabase();
        closeRecurringModal();
        showToast(added ? `Added ${added} recurring item${added === 1 ? '' : 's'}${skipped ? ` (${skipped} already in this month)` : ''}` : 'All recurring items are already in this month');
    }

    function renderTransactions() {
        const tbody = document.getElementById('txn-tbody');
        tbody.innerHTML = '';
        if (!datasets[activeMonthKey]) ensureYearDatasetsExist(selectedYear);
        let transactions = datasets[activeMonthKey].data;
        const searchInput = document.getElementById('search-input');
        const searchAllBox = document.getElementById('search-all');
        const searchTerm = (searchAllBox && searchAllBox.checked) ? '' : (searchInput ? searchInput.value.toLowerCase() : '');
        const sortedCats = [...categories].sort();
        const sortedCredits = [...creditCategories].sort();
        const catSel = document.getElementById('filter-cat');
        if (catSel) {
            const opts = ledgerCat && !sortedCats.includes(ledgerCat) ? [...sortedCats, ledgerCat].sort() : sortedCats;
            catSel.innerHTML = '<option value="">All categories</option>' + opts.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
            catSel.value = ledgerCat || '';
        }
        const methSel = document.getElementById('filter-method');
        if (methSel) {
            const methods = [...new Set(transactions.filter(t => !isRolloverTx(t) && String(t.method || '').trim()).map(t => String(t.method).trim()))].sort();
            if (ledgerMethod && !methods.includes(ledgerMethod)) methods.push(ledgerMethod);
            methSel.innerHTML = '<option value="">All methods</option>' + methods.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
            methSel.value = ledgerMethod || '';
        }
        const dueToday = startOfToday();
        const dueEnd = addDays(dueToday, dueWindowDays);
        visibleSel = [];
        if (selectedTx.size) {
            const here = new Set(datasets[activeMonthKey].data);
            selectedTx.forEach(t => { if (!here.has(t)) selectedTx.delete(t); });
        }
        transactions.forEach((tx, index) => {
            let cVal = parseFloat(tx.credit) || 0;
            let dVal = parseFloat(tx.debit) || 0;
            if (searchTerm && !String(tx.desc || '').toLowerCase().includes(searchTerm) && !String(tx.cost || '').toLowerCase().includes(searchTerm) && !String(tx.date || '').includes(searchTerm) && !String(tx.note || '').toLowerCase().includes(searchTerm)) {
                return;
            }
            if (ledgerCat && String(tx.cost || '') !== ledgerCat) return;
            if (ledgerMethod && String(tx.method || '').trim() !== ledgerMethod) return;
            if (currentFilter === 'cleared' && String(tx.paid || 'NO').toLowerCase() !== 'yes') return;
            if (currentFilter === 'pending' && String(tx.paid || 'NO').toUpperCase() !== 'NO') return;
            if (currentFilter === 'credits' && cVal <= 0) return;
            if (currentFilter === 'debits' && dVal <= 0) return;
            let isYes = String(tx.paid || 'NO').toLowerCase() === 'yes';
            let isoDate = toISOFormat(tx.date);
            if (!isRolloverTx(tx)) visibleSel.push(index);
            let tr = document.createElement('tr');
            tr.dataset.idx = index;
            if (selectedTx.has(tx)) tr.classList.add('row-selected');
            const dueCls = dueRowClass(tx, dueToday, dueEnd);
            if (dueCls) tr.classList.add(dueCls);
            tr.innerHTML = `
                <td class="col-sel">${isRolloverTx(tx) ? '' : `<input type="checkbox" class="row-sel" aria-label="Select this line" ${selectedTx.has(tx) ? 'checked' : ''} onclick="onRowSelect(event, ${index})">`}</td>
                <td><input type="date" class="col-date" aria-label="Date" value="${isoDate}" ${isRolloverTx(tx) ? 'disabled title="Opening balance date is fixed to this month"' : `onchange="updateTxDate(${index}, this.value)"`}></td>
                <td><input type="text" class="col-desc" aria-label="Description" value="${esc(tx.desc)}" onchange="updateTxDesc(${index}, this.value)"></td>
                <td>
                    <select class="col-cat" aria-label="Expense category" onchange="updateTx(${index}, 'cost', this.value)">
                        <option value="">-- None --</option>
                        ${sortedCats.map(c => `<option value="${esc(c)}" ${tx.cost === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                    </select>
                </td>
                <td>
                    <select class="col-cat" aria-label="Credit category" onchange="updateTx(${index}, 'creditCat', this.value)">
                        <option value="">-- None --</option>
                        ${sortedCredits.map(c => `<option value="${esc(c)}" ${tx.creditCat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                    </select>
                </td>
                <td>
                    <select class="col-type" aria-label="Type" onchange="updateTx(${index}, 'type', this.value)">
                        <option value="">--</option>
                        <option value="Fixed" ${tx.type === 'Fixed' ? 'selected' : ''}>Fixed</option>
                        <option value="Variable" ${tx.type === 'Variable' ? 'selected' : ''}>Variable</option>
                    </select>
                </td>
                <td><input type="text" inputmode="decimal" autocomplete="off" class="col-num" aria-label="Credit amount" ${isRolloverTx(tx) ? `title="${tx.manual ? 'Set by you. Clear the box to calculate it automatically again.' : 'Calculated automatically from last month. Type a number to set it yourself.'}"` : ''} ${tx.manual ? 'data-manual="1"' : ''} value="${Number(tx.credit) ? '$' + Number(tx.credit).toFixed(2) : ''}" oninput="moneyInput(this)" onchange="updateTx(${index}, 'credit', parseMoney(this.value)); moneyBlur(this)"></td>
                <td><input type="text" inputmode="decimal" autocomplete="off" class="col-num" aria-label="Debit amount" value="${tx.debit > 0 ? '$' + Number(tx.debit).toFixed(2) : ''}" ${isRolloverTx(tx) ? 'disabled title="Opening balance is edited in the Credit box"' : `oninput="moneyInput(this)" onchange="updateTx(${index}, 'debit', parseMoney(this.value)); moneyBlur(this)"`}></td>
                <td><input type="text" class="col-method" aria-label="Payment method" value="${esc(tx.method)}" onchange="updateTx(${index}, 'method', this.value)"></td>
                <td class="col-paid">
                    <label class="paid-toggle" title="${isYes ? 'Paid — click to mark as Pending' : 'Pending — click to mark as Paid'}">
                        <input type="checkbox" aria-label="Paid status" ${isYes ? 'checked' : ''} onchange="handlePaidChange(${index}, this.checked ? 'Yes' : 'NO')">
                        <span class="pt-track"><span class="pt-knob"></span></span>
                    </label>
                </td>
                <td class="col-action">
                    <div class="btn-action-row">
                        ${(isRolloverTx(tx) || tx.xferFrom) ? '' : `<button type="button" class="btn-note${tx.note ? ' has-note' : ''}" onclick="openTxNote(${index}, this)" title="${tx.note ? esc(String(tx.note).slice(0, 200)) : 'Add a note to this line'}" aria-label="${tx.note ? 'Edit note' : 'Add note'}">${txIco('note')}</button>`}
                        ${isRolloverTx(tx) ? '' : `<button type="button" class="btn-actions" onclick="openTxMenu(${index}, this)" aria-haspopup="menu" aria-label="Actions for this line">Actions ${txIco('chev', 12)}</button>`}
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });
        if (!tbody.children.length) {
            tbody.innerHTML = '<tr class="empty-state"><td colspan="11">No transactions found for this view.</td></tr>';
        }
        renderLedgerFooter();
        renderGlobalSearch();
        refreshSelectionUI();
    }

    function renderLedgerFooter() {
        const tfoot = document.getElementById('txn-tfoot');
        if (!tfoot || !datasets[activeMonthKey]) return;
        let totalCreditSum = 0, totalDebitSum = 0;
        datasets[activeMonthKey].data.forEach(t => {
            if (ledgerCat && String(t.cost || '') !== ledgerCat) return;
            if (ledgerMethod && String(t.method || '').trim() !== ledgerMethod) return;
            totalCreditSum += parseFloat(t.credit) || 0;
            totalDebitSum += parseFloat(t.debit) || 0;
        });
        const chip = document.getElementById('cat-chip');
        const filterParts = [];
        if (ledgerCat) filterParts.push('Category: ' + ledgerCat);
        if (ledgerMethod) filterParts.push('Method: ' + ledgerMethod);
        if (chip) {
            chip.style.display = filterParts.length ? '' : 'none';
            chip.textContent = filterParts.length ? filterParts.join(' · ') + '  ✕' : '';
        }
        const footLabel = [ledgerCat, ledgerMethod].filter(Boolean).join(' · ');
        tfoot.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: right; font-weight: 700; color: var(--text-muted);">${footLabel ? esc(footLabel) + ' Totals:' : 'Ledger Totals:'}</td>
                <td class="col-num text-success">${fmt(totalCreditSum)}</td>
                <td class="col-num text-danger">${fmt(totalDebitSum)}</td>
                <td colspan="3" style="text-align: right; padding-right: 8px;">
                    <button class="btn" style="padding: 4px 10px; font-size: 0.75rem;" onclick="openTransactionModal()">+ Add Transaction</button>
                </td>
            </tr>
        `;
    }

    function offerInlineUndo(rowLabel, tx, field, oldValue) {
        if (!tx) return;
        if (String(tx[field]) === String(oldValue)) return;
        showToast(`Edited ${rowLabel}`, false, {
            label: 'Undo',
            fn: () => {
                tx[field] = oldValue;
                renderApp();
                saveToSupabase();
                showToast('Edit undone');
            }
        });
    }

    function updateTxDesc(index, descVal) {
        const tx = datasets[activeMonthKey].data[index];
        if (blockMirrorEdit(tx)) return;
        const oldDesc = tx['desc'];
        tx['desc'] = descVal;
        if (descVal !== oldDesc) declinedLinks.delete(tx);   // a changed description gets a fresh question
        offerTransferLink(tx);
        let lowerDesc = descVal.toLowerCase();
        for (let keyword in autoCategorizationMap) {
            if (lowerDesc.includes(keyword)) {
                let suggestedCat = autoCategorizationMap[keyword];
                if (!tx['cost'] && categories.includes(suggestedCat)) {
                    tx['cost'] = suggestedCat;
                    showToast(`🧠 Auto-tagged as "${suggestedCat}"`);
                    break;
                }
            }
        }
        renderTransactions();
        calculateMetrics();
        saveToSupabase();
        offerInlineUndo('description', tx, 'desc', oldDesc);
    }

    function transferToNextMonth(index) {
        const key = activeMonthKey;
        const ds = datasets[key];
        const txToMove = ds && ds.data[index];
        if (!txToMove) return;
        if (blockMirrorEdit(txToMove)) return;   // the copy of a transfer follows its sending line; move that one instead
        if (isRolloverTx(txToMove)) {
            uiAlert('System rollover balance lines cannot be transferred directly.', 'Cannot transfer');
            return;
        }
        const nextKey = ovShiftKey(key, 1);
        const p = ovParseKey(nextKey);
        if (!p || !allYears.includes(String(p.year))) {
            showToast(`There is no month after ${monthLabelOfKey(key)} to move this into`, true);
            return;
        }
        ensureYearDatasetsExist(String(p.year));
        const target = datasets[nextKey];
        if (!target || !Array.isArray(target.data)) { showToast('Could not open the next month', true); return; }
        const daysInMonth = new Date(p.year, p.idx + 1, 0).getDate();
        const copy = JSON.parse(JSON.stringify(txToMove));
        const old = parseTxDate(txToMove.date);
        const day = Math.min(old ? old.getDate() : 1, daysInMonth);
        copy.date = `${String(day).padStart(2, '0')}/${String(p.idx + 1).padStart(2, '0')}/${p.year}`;
        copy.paid = 'NO';
        ds.data.splice(index, 1);
        target.data.push(copy);
        target.data.sort((a, b) => parseDateString(a.date) - parseDateString(b.date));
        syncRolloverBalances(String(p.year));
        renderApp();
        saveToSupabase();
        showToast(`Moved to ${monthLabelOfKey(nextKey)} as Pending`, false, {
            label: 'Undo',
            fn: () => {
                if (!datasets[nextKey] || !datasets[key]) return;
                datasets[nextKey].data = datasets[nextKey].data.filter(x => x !== copy);
                datasets[key].data.splice(Math.min(index, datasets[key].data.length), 0, txToMove);
                syncRolloverBalances(String(p.year));
                sortTransactions();
                renderApp();
                saveToSupabase();
                showToast('Moved back');
            }
        });
    }



    /* ---------- line icons for the Transactions table (same thin style as the side menu) ---------- */
    const TX_ICONS = {
        note: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
        chev: '<path d="m6 9 6 6 6-6"/>',
        link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
        repeat: '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>',
        move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
        copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
        trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>'
    };
    function txIco(name, size) { return `<svg class="tx-ico" viewBox="0 0 24 24" width="${size || 16}" height="${size || 16}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TX_ICONS[name] || ''}</svg>`; }

    /* ---------- the Actions menu of one line ---------- */
    function closeTxMenu() { const m = document.getElementById('tx-menu'); if (m) m.remove(); document.querySelectorAll('.btn-actions.open').forEach(b => b.classList.remove('open')); }
    function openTxMenu(index, btn) {
        const wasOpen = document.getElementById('tx-menu') && document.getElementById('tx-menu').dataset.idx === String(index);
        closeTxMenu(); closeTxNote(true);
        if (wasOpen) return;
        const tx = datasets[activeMonthKey] && datasets[activeMonthKey].data[index];
        if (!tx || isRolloverTx(tx)) return;
        const hasAmt = ((parseFloat(tx.debit) || 0) > 0) || ((parseFloat(tx.credit) || 0) > 0);
        const items = [];
        const add = (cls, icon, label, fn, linked, title) => items.push(`<button type="button" role="menuitem" class="mi ${cls}${linked ? ' linked' : ''}" ${title ? `title="${esc(title)}"` : ''} onclick="closeTxMenu(); ${fn}"><span class="mi-ic">${txIco(icon, 15)}</span>${label}</button>`);
        if (!tx.xferFrom && accounts.length > 1 && (parseFloat(tx.debit) || 0) > 0)
            add('mi-xfer', 'link', tx.xfer ? 'Unlink transfer' : 'Link as transfer', `openLinkPicker(${index})`, !!tx.xfer, tx.xfer ? 'Linked to another account - click to unlink' : 'Also record this line in another account');
        if (!tx.xferFrom && hasAmt) {
            const sc = findScheduleForTx(tx);
            add('mi-sched', 'repeat', sc ? 'Open in Schedules' : 'Repeat (add to Schedules)', `openScheduleFromTx(${index})`, !!sc, sc ? 'Already in Schedules - click to open it' : 'Add this line to Schedules (weekly, monthly, yearly...)');
        }
        add('mi-move', 'move', 'Move to next month', `transferToNextMonth(${index})`, false, 'Move this line to the next month as Pending');
        add('mi-copy', 'copy', 'Copy line', `duplicateTransaction(${index})`, false);
        items.push('<div class="mi-sep" role="separator"></div>');
        add('mi-del', 'trash', 'Delete line', `deleteTx(${index})`, false);
        const m = document.createElement('div');
        m.id = 'tx-menu'; m.className = 'tx-menu'; m.setAttribute('role', 'menu'); m.dataset.idx = index; m.dataset.t = Date.now();
        m.innerHTML = items.join('');
        document.body.appendChild(m);
        btn.classList.add('open');
        const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
        const left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w));
        let top = r.bottom + 6;
        if (top + h + 8 > window.innerHeight && r.top > h + 14) top = r.top - h - 6;
        m.style.left = (left + window.scrollX) + 'px'; m.style.top = (top + window.scrollY) + 'px';
        const first = m.querySelector('.mi'); if (first) first.focus({ preventScroll: true });
        m.addEventListener('keydown', e => {
            const els = [...m.querySelectorAll('.mi')], i = els.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length].focus(); }
        });
    }
    document.addEventListener('mousedown', e => { if (document.getElementById('tx-menu') && !e.target.closest('#tx-menu') && !e.target.closest('.btn-actions')) closeTxMenu(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('tx-menu')) { const b = document.querySelector('.btn-actions.open'); closeTxMenu(); if (b) b.focus(); } });
    if (typeof window.addEventListener === 'function') window.addEventListener('resize', closeTxMenu);
    /* the menu moves with the page; it only closes when the table itself is scrolled sideways/up-down inside its box (not within the first moments after opening) */
    document.addEventListener('scroll', e => { const m = document.getElementById('tx-menu'); if (!m || e.target === document || Date.now() - (+m.dataset.t || 0) < 600) return; closeTxMenu(); }, true);

    /* ---------- notes: a small balloon with a comment for one line (saved as tx.note, 500 characters at most) ---------- */
    const TX_NOTE_MAX = 500;
    let txNoteOpen = null;   // { tx, key, btn }
    function closeTxNote(save) {
        const b = document.getElementById('note-balloon');
        const st = txNoteOpen; txNoteOpen = null;
        if (b) {
            const ta = b.querySelector('textarea');
            if (save && st && ta) commitTxNote(st, ta.value);
            b.remove();
        }
    }
    function commitTxNote(st, raw) {
        const text = String(raw || '').replace(/\r\n?/g, '\n').trim().slice(0, TX_NOTE_MAX);
        const rows = datasets[st.key] && datasets[st.key].data;
        if (!rows || !rows.includes(st.tx)) return;
        if (text === String(st.tx.note || '')) return;   // nothing changed
        if (text) st.tx.note = text; else delete st.tx.note;
        saveToSupabase();
        renderTransactions();
        showToast(text ? 'Note saved' : 'Note removed');
    }
    function openTxNote(index, btn) {
        const tx = datasets[activeMonthKey] && datasets[activeMonthKey].data[index];
        if (!tx || isRolloverTx(tx) || tx.xferFrom) return;
        const same = txNoteOpen && txNoteOpen.tx === tx;
        closeTxNote(true);
        if (same) return;
        const b = document.createElement('div');
        b.id = 'note-balloon'; b.className = 'note-balloon'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Note for this line');
        b.innerHTML = `<div class="nb-head"><b>${txIco('note', 15)} Note</b><span class="nb-for">${esc(tx.desc || 'This line')} · ${esc(tx.date || '')}</span></div>
            <textarea maxlength="${TX_NOTE_MAX}" rows="4" placeholder="Write a comment about this line…" aria-label="Note text"></textarea>
            <div class="nb-foot"><span class="nb-count"></span><span class="nb-btns">${tx.note ? '<button type="button" class="nb-remove">Remove</button>' : ''}<button type="button" class="nb-save">Save</button></span></div>
            <div class="nb-hint">Saves when you click outside · Esc cancels</div><span class="nb-arrow"></span>`;
        document.body.appendChild(b);
        const ta = b.querySelector('textarea'), cnt = b.querySelector('.nb-count');
        ta.value = tx.note || '';
        const upd = () => { cnt.textContent = ta.value.length + '/' + TX_NOTE_MAX; };
        ta.addEventListener('input', upd); upd();
        const st = { tx, key: activeMonthKey, btn };
        txNoteOpen = st;
        b.querySelector('.nb-save').onclick = () => closeTxNote(true);
        const rm = b.querySelector('.nb-remove'); if (rm) rm.onclick = () => { ta.value = ''; closeTxNote(true); };
        ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); closeTxNote(true); } });
        const r = btn.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
        let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w + 20));
        let top = r.bottom + 10 + window.scrollY, up = false;
        if (r.bottom + h + 14 > window.innerHeight && r.top > h + 14) { top = r.top - h - 10 + window.scrollY; up = true; }
        b.style.left = (left + window.scrollX) + 'px'; b.style.top = top + 'px';
        b.classList.toggle('up', up);
        b.style.setProperty('--ax', Math.max(14, Math.min(w - 24, r.left + r.width / 2 - left - 6)) + 'px');
        ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    document.addEventListener('mousedown', e => { if (txNoteOpen && !e.target.closest('#note-balloon') && !e.target.closest('.btn-note')) closeTxNote(true); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && txNoteOpen) closeTxNote(false); });

    function duplicateTransaction(index) {
        let txToCopy = datasets[activeMonthKey].data[index];
        if (!txToCopy || blockMirrorEdit(txToCopy)) return;
        if (isRolloverTx(txToCopy)) { showToast('Opening balance lines cannot be copied (the balance would double). Edit the amount instead.', true); return; }   // copying the receiving side of a transfer would double the money
        let newTx = JSON.parse(JSON.stringify(txToCopy));
        newTx.paid = "NO";
        delete newTx.note;   // a comment belongs to the one line it was written on
        datasets[activeMonthKey].data.splice(index + 1, 0, newTx);
        renderApp();
        saveToSupabase();
        showToast("Transaction duplicated!");
    }

    function handlePaidChange(index, value) {
        if (blockMirrorEdit(datasets[activeMonthKey].data[index])) return;
        datasets[activeMonthKey].data[index]['paid'] = value;
        if (String(value).toLowerCase() === 'yes') offerTransferLink(datasets[activeMonthKey].data[index]); else askUnlinkOnPending(datasets[activeMonthKey].data[index]);
        syncRolloverBalances();   // keep the next months' opening balances in step straight away
        calculateMetrics();
        renderTransactions();
        scheduleSideAccounts();
        saveToSupabase();
        showToast(value.toLowerCase() === 'yes' ? 'Marked as Paid' : 'Marked as Pending');
    }

    function updateTxDate(index, isoDateVal) {
        if (!isoDateVal) return;
        const fromKey = activeMonthKey;
        const ds = datasets[fromKey];
        const tx = ds && ds.data[index];
        if (!tx) return;
        if (blockMirrorEdit(tx)) return;
        const d = parseIso(isoDateVal);
        if (!d) { showToast('That date could not be read', true); return; }
        const yr = String(d.getFullYear());
        if (!allYears.includes(yr)) {
            showToast(`Pick a date between ${allYears[0]} and ${allYears[allYears.length - 1]}`, true);
            renderTransactions();
            return;
        }
        const oldDate = tx.date;
        tx.date = toAUFormat(isoDateVal);
        const monthName = rawMonthNames[d.getMonth()];
        const toKey = monthName + yr;
        if (toKey !== fromKey) {
            ensureYearDatasetsExist(yr);
            ds.data.splice(index, 1);
            datasets[toKey].data.push(tx);
            datasets[toKey].data.sort((a, b) => parseDateString(a.date) - parseDateString(b.date));
            selectedYear = yr;
            document.getElementById('year-dropdown').value = yr;
            selectedMonthName = monthName;
            lastMonthName = monthName;
            document.getElementById('month-dropdown').value = monthName;
            activeMonthKey = toKey;
            renderApp();
            saveToSupabase();
            showToast(`Moved to ${monthLabelOfKey(toKey)} (new date)`, false, {
                label: 'Undo',
                fn: () => {
                    if (!datasets[toKey] || !datasets[fromKey]) return;
                    datasets[toKey].data = datasets[toKey].data.filter(x => x !== tx);
                    tx.date = oldDate;
                    datasets[fromKey].data.push(tx);
                    const p = ovParseKey(fromKey);
                    selectedYear = String(p.year);
                    document.getElementById('year-dropdown').value = selectedYear;
                    selectedMonthName = rawMonthNames[p.idx];
                    lastMonthName = selectedMonthName;
                    document.getElementById('month-dropdown').value = selectedMonthName;
                    activeMonthKey = fromKey;
                    renderApp();
                    saveToSupabase();
                    showToast('Moved back');
                }
            });
        } else {
            sortTransactions();
            renderApp();
            saveToSupabase();
        }
    }

    function updateTx(index, field, value) {
        const tx = datasets[activeMonthKey].data[index];
        if (field === 'debit' && isRolloverTx(tx)) return;
        if ((field === 'debit' || field === 'credit') && blockMirrorEdit(tx)) return;
        const oldValue = tx[field];
        tx[field] = value;
        if (field === 'credit' && isRolloverTx(tx)) {
            // Previous Period Balance: a number you type is kept (and later months carry on from it); clearing the box goes back to automatic
            if (parseFloat(value) > 0) tx.manual = true; else delete tx.manual;
            syncRolloverBalances();
            renderApp();
            saveToSupabase();
            showToast(tx.manual ? 'Starting balance set. Later months carry on from it.' : 'Starting balance is automatic again.');
            return;
        }
        if (field === 'cost' && value) {
            let desc = tx['desc'].toLowerCase().trim();
            if (desc && desc.length > 2 && !autoCategorizationMap[desc]) {
                autoCategorizationMap[desc] = value;
            }
        }
        if (field === 'debit' || field === 'credit') syncRolloverBalances();
        calculateMetrics();
        renderLedgerFooter();
        saveToSupabase();
        const labels = { cost: 'category', creditCat: 'credit category', type: 'type', debit: 'amount', credit: 'amount', method: 'method' };
        offerInlineUndo(labels[field] || field, tx, field, oldValue);
    }

    function deleteTx(index) {
        const key = activeMonthKey;
        const ds = datasets[key];
        const tx = ds && ds.data[index];
        if (!tx) return;
        let unlinkedSender = null;
        if (tx.xferFrom) {
            const linkId = tx.xferFrom.id;
            accounts.forEach(a => {
                const d = a.data && a.data.datasets;
                if (d) Object.keys(d).forEach(k => ((d[k] && d[k].data) || []).forEach(t => {
                    if (t && t.xfer && t.xfer.id === linkId) unlinkedSender = { t, xfer: { ...t.xfer } };
                }));
            });
        }
        ds.data.splice(index, 1);
        if (tx.xferFrom) unlinkTransferSource(tx.xferFrom.id);
        syncRolloverBalances(selectedYear);
        renderApp();
        saveToSupabase();
        showToast(`Deleted "${tx.desc || 'line'}"`, false, {
            label: 'Undo',
            fn: () => {
                if (!datasets[key]) return;
                if (unlinkedSender) {
                    unlinkedSender.t.xfer = unlinkedSender.xfer;
                    declinedLinks.delete(unlinkedSender.t);
                }
                datasets[key].data.splice(Math.min(index, datasets[key].data.length), 0, tx);
                syncRolloverBalances(selectedYear);
                renderApp();
                saveToSupabase();
                showToast('Restored');
            }
        });
    }

    async function resetMonthData() {
        if (!await uiConfirm(`Reset all changes for ${selectedMonthName.toUpperCase()} ${selectedYear}?`, { title: 'Reset month', okText: 'Reset month', danger: true })) return;
        const key = activeMonthKey;
        const backup = JSON.parse(JSON.stringify(datasets[key] || { title: monthLabelOfKey(key), data: [] }));
        const monthNum = String(rawMonthNames.indexOf(selectedMonthName) + 1).padStart(2, '0');
        datasets[key] = {
            title: monthLabelOfKey(key),
            data: [{ date: `01/${monthNum}/${selectedYear}`, desc: selectedMonthName === 'january' ? 'Starting Balance' : 'Previous Period Balance', cost: '', creditCat: 'Starting Balance', type: '', credit: 0, debit: 0, method: 'Previous Balance', paid: 'YES' }]
        };
        syncRolloverBalances(selectedYear);
        sortTransactions();
        renderApp();
        saveToSupabase();
        showToast('Month reset', false, {
            label: 'Undo',
            fn: () => { datasets[key] = backup; syncRolloverBalances(selectedYear); renderApp(); saveToSupabase(); showToast('Month restored'); }
        });
    }
