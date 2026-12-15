window.__build = window.__build || {}; window.__build['views.js'] = '2026-12-15-password-lab2';
/* VIEWS: page navigation, Dashboard overview, Annual, Multi-Year and Month vs Last Month pages.
   Part of the Financial Movement Dashboard. Plain script (not a module): functions here are shared with the other js files. */

    function changeMonth(delta) {
        let idx = rawMonthNames.indexOf(selectedMonthName);
        if (idx === -1) idx = rawMonthNames.indexOf(lastMonthName);
        idx += delta;
        let yr = parseInt(selectedYear, 10);
        if (idx < 0) { idx = 11; yr--; }
        else if (idx > 11) { idx = 0; yr++; }
        if (!allYears.includes(String(yr))) { showToast(`No data beyond ${selectedYear}`, true); return; }
        selectedYear = String(yr);
        document.getElementById('year-dropdown').value = selectedYear;
        ensureYearDatasetsExist(selectedYear);
        document.getElementById('month-dropdown').value = rawMonthNames[idx];
        switchMonth(rawMonthNames[idx]);
    }

    function spendByCategory(key, cutoffDay) {
        const map = {};
        let total = 0;
        const ds = datasets[key];
        if (!ds || !Array.isArray(ds.data)) return { map, total, exists: false };
        ds.data.forEach(t => {
            if (!isReportableTx(t)) return;
            const d = parseFloat(t.debit) || 0;
            if (d <= 0) return;
            const day = parseInt(String(t.date || '').slice(0, 2), 10);
            if (!Number.isFinite(day) || day < 1 || day > 31) return;
            if (cutoffDay && day > cutoffDay) return;
            const c = t.cost || 'Uncategorised';
            map[c] = (map[c] || 0) + d;
            total += d;
        });
        return { map, total, exists: true };
    }

    function renderCategoryComparison() {
        const box = document.getElementById('cmp-body');
        if (!box) return;
        const mName = rawMonthNames.find(m => activeMonthKey.startsWith(m));
        if (!mName) { box.innerHTML = ''; return; }
        const yr = parseInt(activeMonthKey.slice(mName.length), 10);
        const mIdx = rawMonthNames.indexOf(mName);
        const selectedStart = new Date(yr, mIdx, 1);
        const today = startOfToday();
        const currentStart = new Date(today.getFullYear(), today.getMonth(), 1);
        if (selectedStart > currentStart) {
            box.innerHTML = '<div class="empty-note">Choose the current month or an earlier month to compare spending.</div>';
            return;
        }

        const isCurrent = selectedStart.getTime() === currentStart.getTime();
        const currentCutoff = isCurrent ? today.getDate() : 0;
        const previousDate = new Date(yr, mIdx - 1, 1);
        const previousKey = monthKeyOfDate(previousDate);
        const previousCutoff = isCurrent
            ? Math.min(currentCutoff, new Date(previousDate.getFullYear(), previousDate.getMonth() + 1, 0).getDate())
            : 0;
        const current = spendByCategory(activeMonthKey, currentCutoff);
        const previous = spendByCategory(previousKey, previousCutoff);

        if (!previous.exists) {
            box.innerHTML = `<div class="empty-note">There is no saved spending data for ${previousDate.toLocaleString('en-AU', { month: 'long', year: 'numeric' })} yet.</div>`;
            return;
        }

        const selectedMonthLabel = mName.charAt(0).toUpperCase() + mName.slice(1);
        const currentLabel = isCurrent ? 'This month so far' : selectedMonthLabel;
        const previousLabel = isCurrent ? 'Same period last month' : previousDate.toLocaleString('en-AU', { month: 'long' });
        const difference = current.total - previous.total;
        const percent = previous.total > 0 ? (difference / previous.total) * 100 : null;
        const trendClass = difference > 0.005 ? 'up' : difference < -0.005 ? 'down' : 'flat';
        const trendText = percent === null
            ? (current.total > 0 ? 'New spending' : 'No change')
            : `${Math.abs(percent).toFixed(0)}% ${difference > 0.005 ? 'higher' : difference < -0.005 ? 'lower' : 'the same'}`;
        const trendDescription = difference > 0.005 ? 'higher than' : difference < -0.005 ? 'lower than' : 'the same as';
        const summary = `
            <div class="cmp-summary">
                <div class="cmp-summary-main">
                    <span class="cmp-kicker">Total spending</span>
                    <div class="cmp-total-line"><strong>${fmt(current.total)}</strong><span>vs ${fmt(previous.total)}</span></div>
                    <span class="cmp-summary-caption">${currentLabel} is ${trendDescription} ${previousLabel}</span>
                </div>
                <span class="cmp-delta ${trendClass}">${trendText}</span>
            </div>`;

        const cats = new Set([...Object.keys(current.map), ...Object.keys(previous.map)]);
        const rows = [...cats]
            .map(c => ({ name: c, current: current.map[c] || 0, previous: previous.map[c] || 0 }))
            .map(r => ({ ...r, difference: r.current - r.previous }))
            .filter(r => Math.abs(r.difference) >= 5)
            .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
            .slice(0, 6);
        const list = rows.length ? rows.map(r => {
            const isNew = r.previous === 0 && r.current > 0;
            const cls = isNew ? 'new' : r.difference > 0.005 ? 'up' : r.difference < -0.005 ? 'down' : 'flat';
            const pct = isNew ? 'New' : r.previous > 0
                ? `${r.difference > 0 ? '▲' : r.difference < 0 ? '▼' : '—'} ${Math.abs((r.difference / r.previous) * 100).toFixed(0)}%`
                : 'No change';
            const max = Math.max(r.current, r.previous, 1);
            const currentWidth = Math.min(100, (r.current / max) * 100);
            const previousWidth = Math.min(100, (r.previous / max) * 100);
            return `
                <div class="cmp-row">
                    <div class="cmp-top"><span class="cmp-name">${esc(r.name)}</span><span class="cmp-delta ${cls}">${pct}</span></div>
                    <div class="cmp-bar" aria-label="${esc(r.name)} spending comparison"><div class="cmp-fill ${cls}" style="width: ${currentWidth.toFixed(1)}%"></div><div class="cmp-tick" style="left: calc(${previousWidth.toFixed(1)}% - 1px)" title="${previousLabel}: ${fmt(r.previous)}"></div></div>
                    <div class="cmp-sub"><span>${currentLabel}: ${fmt(r.current)}</span><span>${previousLabel}: ${fmt(r.previous)}</span></div>
                </div>`;
        }).join('') : '<div class="empty-note">No category changed by $5 or more between these periods.</div>';
        const periodNote = isCurrent
            ? `Comparing ${selectedMonthLabel} 1–${currentCutoff} with ${previousDate.toLocaleString('en-AU', { month: 'long' })} 1–${previousCutoff}. The previous month is capped at its last calendar day.`
            : `Comparing the full ${selectedMonthLabel} month with the full ${previousDate.toLocaleString('en-AU', { month: 'long' })} month.`;
        box.innerHTML = `${summary}<div class="cmp-legend"><span><i class="cmp-legend-bar"></i> Selected month</span><span><i class="cmp-legend-tick"></i> Previous month</span></div><div class="cmp-section-label">Biggest category changes</div><div class="cmp-list">${list}</div><div class="cmp-foot">${periodNote} Transfers between your own accounts and opening-balance entries are excluded.</div>`;
    }

    function setNavGroupOpen(group, open) {
        group.classList.toggle('open', open);
        const btn = group.querySelector('.nav-parent');
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    function toggleNavGroup(btn) {
        const group = btn.closest('.nav-group');
        if (group) setNavGroupOpen(group, !group.classList.contains('open'));
    }
    function toggleSidebar() {
        const open = document.getElementById('sidebar').classList.toggle('open');
        document.getElementById('sidebar-backdrop').classList.toggle('show', open);
    }
    function closeSidebar() {
        const sb = document.getElementById('sidebar');
        const bd = document.getElementById('sidebar-backdrop');
        if (sb) sb.classList.remove('open');
        if (bd) bd.classList.remove('show');
    }
    function showView(view) {
        if (!VIEWS[view]) view = 'dashboard';
        currentView = view;
        const meta = VIEWS[view];
        document.querySelectorAll('.view-pane').forEach(p => { p.style.display = 'none'; });
        document.getElementById(meta.pane).style.display = 'block';
        document.querySelectorAll('.nav-item[data-view], .nav-sub[data-view]').forEach(b => {
            const on = b.dataset.view === view;
            b.classList.toggle('active', on);
            if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        });
        document.querySelectorAll('.nav-group').forEach(g => {
            const hasActive = !!g.querySelector('.nav-sub[data-view="' + view + '"]');
            g.classList.toggle('has-active', hasActive);
            if (hasActive) setNavGroupOpen(g, true);
        });
        document.getElementById('month-nav').classList.toggle('hidden', !meta.month);
        document.getElementById('year-dropdown').style.display = meta.year === false ? 'none' : '';
        closeSidebar();
        updateAccountUi();
        renderApp();
        window.scrollTo(0, 0);
    }

    function ovTrend(id, tone, dir, text) {
        const el = document.getElementById(id);
        if (!el) return;
        el.className = 'ov-trend ' + tone;
        el.innerHTML = OV_ICON[dir] + '<span>' + esc(text) + '</span>';
    }

    function renderOverview() {
        if (!document.getElementById('ov-balance')) return;
        if (activeAcctType() === 'savings') { renderSavingsDashboard(); return; }
        const sv = document.getElementById('ov-savings'); if (sv) sv.innerHTML = '';
        const ds = datasets[activeMonthKey];
        if (!ds || !Array.isArray(ds.data)) return;
        const txs = ds.data;
        const num = v => parseFloat(v) || 0;
        const state = t => String(t.paid || '').toLowerCase();
        const sum = (list, f) => list.reduce((a, t) => a + f(t), 0);
        const monthFinance = getMonthFinancials(activeMonthKey);
        const prevBal = monthFinance.opening;
        const currBal = monthFinance.currentBalance;
        const creditsRecv = monthFinance.pendingIncome;
        const debitsPay = monthFinance.pendingExpense;
        const projBal = monthFinance.projectedBalance;
        const cur = ovMonthTotals(activeMonthKey) || { income: 0, expenses: 0 };
        const prev = ovMonthTotals(ovShiftKey(activeMonthKey, -1));
        document.getElementById('ov-month').innerText = currentMonthLabel();
        const balEl = document.getElementById('ov-balance');
        balEl.innerText = fmt(currBal);
        balEl.classList.toggle('text-danger', currBal < 0);
        balEl.classList.toggle('text-success', currBal > 0);
        const bp = ovPct(currBal, prevBal);
        if (bp === null) ovTrend('ov-balance-trend', 'flat', 'flat', 'No opening balance');
        else ovTrend('ov-balance-trend', bp >= 0 ? 'good' : 'bad', bp >= 0 ? 'up' : 'down', ovFmtPct(bp) + ' from last month');
        const incEl = document.getElementById('ov-income');
        incEl.innerText = fmt(cur.income);
        incEl.classList.toggle('text-success', cur.income > 0);
        const ip = prev ? ovPct(cur.income, prev.income) : null;
        if (ip === null) ovTrend('ov-income-trend', 'flat', 'flat', 'No income last month');
        else ovTrend('ov-income-trend', ip >= 0 ? 'good' : 'bad', ip >= 0 ? 'up' : 'down', ovFmtPct(ip) + ' vs last month');
        const expEl = document.getElementById('ov-expenses');
        expEl.innerText = fmt(cur.expenses);
        expEl.classList.toggle('text-danger', cur.expenses > 0);
        const ep = prev ? ovPct(cur.expenses, prev.expenses) : null;
        if (ep === null) ovTrend('ov-expenses-trend', 'flat', 'flat', 'No spending last month');
        else ovTrend('ov-expenses-trend', ep > 0 ? 'bad' : 'good', ep >= 0 ? 'up' : 'down', ovFmtPct(ep) + ' vs last month');
        const projEl = document.getElementById('ov-proj');
        projEl.innerText = fmt(projBal);
        projEl.classList.toggle('text-danger', projBal < 0);
        projEl.classList.toggle('text-success', projBal > 0);
        const delta = projBal - currBal;
        if (Math.abs(delta) < 0.005) ovTrend('ov-proj-trend', 'flat', 'flat', 'Nothing pending');
        else ovTrend('ov-proj-trend', delta >= 0 ? 'good' : 'bad', delta >= 0 ? 'up' : 'down', (delta >= 0 ? '+' : '-') + fmt(Math.abs(delta)) + ' still to settle');
        const n = parseInt(document.getElementById('cf-range').value, 10) || 6;
        const rows = [];
        for (let i = n - 1; i >= 0; i--) {
            const key = ovShiftKey(activeMonthKey, -i);
            const p = ovParseKey(key);
            const t = ovMonthTotals(key) || { income: 0, expenses: 0 };
            rows.push({ label: OV_MONTHS[p.idx], year: p.year, income: t.income, expenses: t.expenses });
        }
        const crossYear = new Set(rows.map(r => r.year)).size > 1;
        const max = ovNiceMax(Math.max(0, ...rows.map(r => Math.max(r.income, r.expenses))));
        let axis = '', grid = '';
        for (let i = 0; i <= 4; i++) {
            axis += `<span>${Math.round(max * (4 - i) / 4).toLocaleString('en-AU')}</span>`;
            grid += '<i></i>';
        }
        document.getElementById('cf-axis').innerHTML = axis;
        document.getElementById('cf-grid').innerHTML = grid;
        const cols = document.getElementById('cf-cols');
        const labels = document.getElementById('cf-labels');
        cols.style.gridTemplateColumns = labels.style.gridTemplateColumns = `repeat(${rows.length}, minmax(0, 1fr))`;
        cols.innerHTML = rows.map(r => `
            <div class="cf-col" title="${esc(r.label + ' ' + r.year)}: Income ${esc(fmt(r.income))} · Expenses ${esc(fmt(r.expenses))}">
                <div class="cf-bar inc" style="height: ${(r.income / max * 100).toFixed(1)}%"></div>
                <div class="cf-bar exp" style="height: ${(r.expenses / max * 100).toFixed(1)}%"></div>
            </div>`).join('');
        labels.innerHTML = rows.map(r => `<span>${r.label}${crossYear ? " '" + String(r.year).slice(2) : ''}</span>`).join('');
        const net = rows.reduce((a, r) => a + r.income - r.expenses, 0);
        const netEl = document.getElementById('cf-net');
        netEl.innerText = `Net over period: ${net >= 0 ? '+' : '-'}${fmt(Math.abs(net))}`;
        netEl.className = net >= 0 ? 'text-success' : 'text-danger';
        netEl.style.fontWeight = '700';
        const catMap = {};
        let total = 0;
        txs.forEach(t => {
            const d = num(t.debit);
            if (d > 0 && isReportableTx(t)) { const k = t.cost || 'Uncategorised'; catMap[k] = (catMap[k] || 0) + d; total += d; }
        });
        const sorted = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
        const parts = sorted.slice(0, 5).map(([name, v]) => ({ name, v }));
        const rest = sorted.slice(5).reduce((a, e) => a + e[1], 0);
        if (rest > 0) parts.push({ name: 'Other', v: rest });
        const ring = document.getElementById('dn-ring');
        const legend = document.getElementById('dn-legend');
        document.getElementById('dn-total').innerText = fmt(total);
        if (total > 0) {
            let acc = 0;
            const stops = parts.map((p, i) => {
                const start = acc / total * 100;
                acc += p.v;
                return `${OV_PALETTE[i % OV_PALETTE.length]} ${start.toFixed(2)}% ${(acc / total * 100).toFixed(2)}%`;
            });
            ring.style.background = `conic-gradient(${stops.join(', ')})`;
            legend.innerHTML = parts.map((p, i) => `
                <li title="${esc(p.name)}: ${esc(fmt(p.v))}">
                    <i style="background: ${OV_PALETTE[i % OV_PALETTE.length]}"></i>
                    <span class="dn-name">${esc(p.name)}</span>
                    <span class="dn-pct">${(p.v / total * 100).toFixed(0)}%</span>
                </li>`).join('');
        } else {
            ring.style.background = '';
            legend.innerHTML = '<li class="dn-none">No expenses recorded this month</li>';
        }
        const allRecent = txs.map((t, i) => ({ t, i }))
            .filter(e => !isRolloverTx(e.t))
            .sort((a, b) => (parseDateString(b.t.date) - parseDateString(a.t.date)) || (b.i - a.i));
        const isThisMonth = activeMonthKey === monthKeyOfDate(startOfToday());
        const settled = isThisMonth ? allRecent.filter(e => { const d = parseTxDate(e.t.date); return !d || d <= startOfToday(); }) : allRecent;
        const recent = (settled.length ? settled : allRecent).slice(0, 7);
        const tbody = document.getElementById('ov-recent-tbody');
        if (!recent.length) {
            tbody.innerHTML = '<tr class="empty-state"><td colspan="5">No transactions yet this month.</td></tr>';
        } else {
            tbody.innerHTML = recent.map(({ t }) => {
                const netAmt = num(t.credit) - num(t.debit);
                const isIn = netAmt >= 0;
                const paid = state(t) === 'yes';
                const cat = t.cost || t.creditCat || '—';
                const idx = txs.indexOf(t);
                return `
                    <tr>
                        <td><div class="ov-desc">
                            <span class="ov-tx-ico ${isIn ? 'ov-ico-green' : 'ov-ico-red'}">${isIn ? OV_ICON.in : OV_ICON.out}</span>
                            <span class="t" title="${esc(t.desc)}">${esc(t.desc || '(no description)')}</span>
                        </div></td>
                        <td class="hide-sm"><span class="ov-cat">${esc(cat)}</span></td>
                        <td class="hide-sm" style="color: var(--text-muted);">${esc(t.date)}</td>
                        <td class="hide-sm"><button type="button" class="ov-status ${paid ? '' : 'pending'}" onclick="togglePaid(${idx})" title="${paid ? 'Click to mark as pending' : 'Click to mark as paid'}"><i></i>${paid ? 'Paid' : 'Pending'}</button></td>
                        <td class="ov-amt ${isIn ? 'text-success' : 'text-danger'}">${isIn ? '+' : '-'}${fmt(Math.abs(netAmt))}</td>
                    </tr>`;
            }).join('');
        }
        renderOverviewExtras(txs);
    }

    function buildReportHtml(key) {
        key = key || activeMonthKey;
        const ds = datasets[key];
        const txs = ds && Array.isArray(ds.data) ? ds.data : [];
        const num = v => parseFloat(v) || 0;
        const st = t => String(t.paid || '').toLowerCase();
        const s = periodSummaryFor(key);
        const pendCr = txs.filter(t => !isRolloverTx(t) && st(t) === 'no' && num(t.credit) > 0).reduce((a, t) => a + num(t.credit), 0);
        const pendDb = txs.filter(t => st(t) === 'no' && num(t.debit) > 0).reduce((a, t) => a + num(t.debit), 0);
        const proj = s.projectedBal;
        const income = txs.filter(isReportableTx).reduce((a, t) => a + num(t.credit), 0);
        const spend = txs.filter(isReportableTx).reduce((a, t) => a + num(t.debit), 0);
        const rate = income > 0 ? ((income - spend) / income * 100).toFixed(1) + '%' : '—';
        const catMap = {};
        txs.forEach(t => { if (!isBudgetSpendTx(t, key)) return; const d = num(t.debit); if (d > 0) { const c = t.cost || 'Uncategorised'; catMap[c] = (catMap[c] || 0) + d; } });
        const catRows = Object.entries(catMap).sort((a, b) => b[1] - a[1]).map(([c, v]) => {
            const base = c === 'Uncategorised' ? 0 : getCategoryBudgetForMonth(c, key);
            const lim = base > 0 ? base + getCategoryRolloverCarryover(c, key) : 0;
            return `<tr><td>${esc(c)}</td><td class="n">${fmt(v)}</td><td class="n">${lim > 0 ? fmt(lim) : '—'}</td><td class="n">${lim > 0 ? Math.round(v / lim * 100) + '%' : '—'}</td></tr>`;
        }).join('') || '<tr><td colspan="4">No expenses recorded.</td></tr>';
        const lines = [...txs].sort((a, b) => parseDateString(a.date) - parseDateString(b.date)).map(t =>
            `<tr><td>${esc(t.date)}</td><td>${esc(t.desc)}</td><td>${esc(t.cost || t.creditCat || '')}</td><td class="n">${num(t.credit) ? fmt(t.credit) : ''}</td><td class="n">${num(t.debit) ? fmt(t.debit) : ''}</td><td>${st(t) === 'yes' ? 'Paid' : 'Pending'}</td></tr>`
        ).join('');
        const row = (label, val) => `<tr><td>${label}</td><td class="n">${val}</td></tr>`;
        return `
            <h1>Financial Report — ${esc(monthLabelOfKey(key))}</h1>
            <div class="meta">Generated ${esc(new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
            <h2>Period Summary</h2>
            <table class="sum"><tbody>
                ${row('Credits received (incl. opening balance)', fmt(s.creditsRcvd))}
                ${row('Debits paid', fmt(s.debitsPaid))}
                ${row('<strong>Current balance</strong>', '<strong>' + fmt(s.currBal) + '</strong>')}
                ${row('Pending credits', fmt(pendCr))}
                ${row('Pending debits', fmt(pendDb))}
                ${row('<strong>Projected balance</strong>', '<strong>' + fmt(proj) + '</strong>')}
                ${row('Savings rate', rate)}
            </tbody></table>
            <h2>Spending by Category</h2>
            <table><thead><tr><th>Category</th><th class="n">Spent</th><th class="n">Budget</th><th class="n">Used</th></tr></thead><tbody>${catRows}</tbody></table>
            ${investReportHtml(key)}
            <h2>Transactions</h2>
            <table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="n">Credit</th><th class="n">Debit</th><th>Status</th></tr></thead><tbody>${lines}</tbody></table>
            <div class="foot">This report contains personal financial information. Store or share it carefully.</div>`;
    }

    function printReport() {
        const el = document.getElementById('print-report');
        if (!el) return;
        const oldTitle = document.title;
        el.innerHTML = buildReportHtml(activeMonthKey);
        document.title = 'Financial Report - ' + monthLabelOfKey(activeMonthKey);
        document.body.classList.add('printing-report');
        const cleanup = () => {
            document.body.classList.remove('printing-report');
            el.innerHTML = '';
            document.title = oldTitle;
            window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        setTimeout(() => window.print(), 80);
    }

    function renderYtd() {
        if (!document.getElementById('ytd-income')) return;
        const year = selectedYear;
        let earned = 0, spent = 0;
        const entered = [];
        getMonthKeysOrderForYear(year).forEach(k => {
            const ds = datasets[k];
            const t = ovMonthTotals(k);
            if (t) { earned += t.income; spent += t.expenses; }
            if (t && ds && Array.isArray(ds.data) && ds.data.some(isReportableTx)) {
                const p = ovParseKey(k);
                entered.push({ name: OV_MONTHS[p.idx], net: t.income - t.expenses });
            }
        });
        const months = entered.length;
        const net = earned - spent;
        const avgText = total => months ? `${months} month${months === 1 ? '' : 's'} · avg ${fmt(total / months)}/mo` : 'No months with entries yet';
        const signed = n => (n >= 0 ? '+' : '-') + fmt(Math.abs(n));
        document.getElementById('ytd-year').innerText = year;
        const incEl = document.getElementById('ytd-income');
        incEl.innerText = fmt(earned);
        incEl.className = earned > 0 ? 'text-success' : '';
        document.getElementById('ytd-income-sub').innerText = avgText(earned);
        const expEl = document.getElementById('ytd-expenses');
        expEl.innerText = fmt(spent);
        expEl.className = spent > 0 ? 'text-danger' : '';
        document.getElementById('ytd-expenses-sub').innerText = avgText(spent);
        const netEl = document.getElementById('ytd-net');
        netEl.innerText = signed(net);
        netEl.className = net > 0 ? 'text-success' : (net < 0 ? 'text-danger' : '');
        document.getElementById('ytd-net-sub').innerText = !earned && !spent ? 'Earned minus Spent'
            : (net >= 0 ? "Earned minus Spent. You're ahead." : "Earned minus Spent. You're behind.");
        const rateEl = document.getElementById('ytd-rate');
        const rateSub = document.getElementById('ytd-rate-sub');
        if (earned > 0) {
            const rate = net / earned * 100;
            rateEl.innerText = rate.toFixed(1) + '%';
            rateEl.className = rate >= 0 ? 'text-success' : 'text-danger';
            const v = rate >= 20 ? ['Great', 'good'] : rate >= 10 ? ['Healthy', 'good'] : rate >= 0 ? ['Low', 'ok'] : ['Overspending', 'bad'];
            rateSub.innerHTML = `<span class="verdict ${v[1]}">${v[0]}</span> · ` + (rate >= 0
                ? `you keep ${Math.round(rate)}¢ of every $1 you earn`
                : `you spend ${fmt(spent / earned)} for every $1 you earn`);
        } else {
            rateEl.innerText = '--';
            rateEl.className = '';
            rateSub.innerText = 'Needs some income entered first';
        }
        const sentence = document.getElementById('ytd-summary');
        if (!earned && !spent) sentence.innerText = `Nothing has been entered for ${year} yet.`;
        else if (!earned) sentence.innerHTML = `So far in ${esc(year)} you have spent <strong class="down">${esc(fmt(spent))}</strong> and no income is entered.`;
        else sentence.innerHTML = `So far in ${esc(year)} you earned <strong class="up">${esc(fmt(earned))}</strong> and spent <strong class="down">${esc(fmt(spent))}</strong>, so you are <strong class="${net >= 0 ? 'up' : 'down'}">${esc(fmt(Math.abs(net)))} ${net >= 0 ? 'ahead' : 'behind'}</strong>.`;
        const pct = earned > 0 ? spent / earned * 100 : (spent > 0 ? 100 : 0);
        document.getElementById('ytd-bar-pct').innerText = earned > 0 ? `${Math.round(pct)}% spent` : (spent > 0 ? 'No income to compare' : '--');
        const fill = document.getElementById('ytd-bar-fill');
        fill.style.width = Math.min(100, pct).toFixed(1) + '%';
        fill.className = 'progress-bar-fill ' + (pct > 100 ? 'over-budget' : pct > 80 ? 'warn' : 'success-fill');
        const lines = [];
        lines.push(months
            ? `Counts the ${months} month${months === 1 ? '' : 's'} you have entered in ${esc(year)}. Lines marked Pending are included, and empty months are skipped.`
            : `No months have been entered for ${esc(year)} yet.`);
        if (months >= 2) {
            const best = entered.reduce((a, m) => (m.net > a.net ? m : a));
            const worst = entered.reduce((a, m) => (m.net < a.net ? m : a));
            lines.push(`Best month: <strong>${best.name}</strong> (${esc(signed(best.net))}) · Toughest month: <strong>${worst.name}</strong> (${esc(signed(worst.net))}).`);
        }
        const cur = ovMonthTotals(activeMonthKey);
        if (cur && (cur.income || cur.expenses)) {
            const curNet = cur.income - cur.expenses;
            lines.push(`This month on its own: <strong>${esc(signed(curNet))}</strong>${cur.income > 0 ? ` (${(curNet / cur.income * 100).toFixed(1)}% saved)` : ''}.`);
        }
        document.getElementById('ytd-note').innerHTML = lines.join('<br>');
    }

    function renderThisMonth(txs) {
        if (!document.getElementById('mo-earned')) return;
        const num = v => parseFloat(v) || 0;
        const st = t => String(t.paid || '').toLowerCase();
        const sum = (list, f) => list.reduce((a, t) => a + f(t), 0);
        const credits = txs.filter(t => isReportableTx(t) && num(t.credit) > 0);
        const debits = txs.filter(t => isReportableTx(t) && num(t.debit) > 0);
        const earned = sum(credits, t => num(t.credit));
        const earnedPaid = sum(credits.filter(t => st(t) === 'yes'), t => num(t.credit));
        const spent = sum(debits, t => num(t.debit));
        const spentPaid = sum(debits.filter(t => st(t) === 'yes'), t => num(t.debit));
        const net = earned - spent;
        const label = currentMonthLabel();
        document.getElementById('mo-month').innerText = label;
        const earnedEl = document.getElementById('mo-earned');
        earnedEl.innerText = fmt(earned);
        earnedEl.className = earned > 0 ? 'text-success' : '';
        document.getElementById('mo-earned-sub').innerText = earned > 0
            ? `${fmt(earnedPaid)} received · ${fmt(earned - earnedPaid)} still to come` : 'No income entered yet';
        const spentEl = document.getElementById('mo-spent');
        spentEl.innerText = fmt(spent);
        spentEl.className = spent > 0 ? 'text-danger' : '';
        document.getElementById('mo-spent-sub').innerText = spent > 0
            ? `${fmt(spentPaid)} paid · ${fmt(spent - spentPaid)} still to pay` : 'No spending entered yet';
        const leftEl = document.getElementById('mo-left');
        leftEl.innerText = (net >= 0 ? '+' : '-') + fmt(Math.abs(net));
        leftEl.className = net > 0 ? 'text-success' : (net < 0 ? 'text-danger' : '');
        document.getElementById('mo-left-sub').innerText = !earned && !spent ? 'Earned minus Spent'
            : (net >= 0 ? "Earned minus Spent. You're ahead." : "Earned minus Spent. You're behind.");
        const rateEl = document.getElementById('mo-rate');
        const rateSub = document.getElementById('mo-rate-sub');
        if (earned > 0) {
            const rate = net / earned * 100;
            rateEl.innerText = rate.toFixed(1) + '%';
            rateEl.className = rate >= 0 ? 'text-success' : 'text-danger';
            const v = rate >= 20 ? ['Great', 'good'] : rate >= 10 ? ['Healthy', 'good'] : rate >= 0 ? ['Low', 'ok'] : ['Overspending', 'bad'];
            rateSub.innerHTML = `<span class="verdict ${v[1]}">${v[0]}</span> · ` + (rate >= 0
                ? `you keep ${Math.round(rate)}¢ of every $1 you earn`
                : `you spend ${fmt(spent / earned)} for every $1 you earn`);
        } else {
            rateEl.innerText = '--';
            rateEl.className = '';
            rateSub.innerText = 'Needs some income entered first';
        }
        const sentence = document.getElementById('mo-summary');
        if (!earned && !spent) sentence.innerText = `Nothing has been entered for ${label} yet.`;
        else if (!earned) sentence.innerHTML = `You have spent <strong class="down">${esc(fmt(spent))}</strong> and no income is entered for ${esc(label)}.`;
        else sentence.innerHTML = `You earned <strong class="up">${esc(fmt(earned))}</strong> and spent <strong class="down">${esc(fmt(spent))}</strong>, so you are <strong class="${net >= 0 ? 'up' : 'down'}">${esc(fmt(Math.abs(net)))} ${net >= 0 ? 'ahead' : 'behind'}</strong>.`;
        const pct = earned > 0 ? spent / earned * 100 : (spent > 0 ? 100 : 0);
        document.getElementById('mo-bar-pct').innerText = earned > 0 ? `${Math.round(pct)}% spent` : (spent > 0 ? 'No income to compare' : '--');
        const fill = document.getElementById('mo-bar-fill');
        fill.style.width = Math.min(100, pct).toFixed(1) + '%';
        fill.className = 'progress-bar-fill ' + (pct > 100 ? 'over-budget' : pct > 80 ? 'warn' : 'success-fill');
        const p = ovParseKey(activeMonthKey);
        const today = startOfToday();
        const dim = p ? new Date(p.year, p.idx + 1, 0).getDate() : 30;
        let when = '';
        if (p) {
            const first = new Date(p.year, p.idx, 1), last = new Date(p.year, p.idx, dim);
            if (today >= first && today <= last) when = `Today is day ${today.getDate()} of ${dim}, so the month is not over and these numbers can still change.`;
            else if (today > last) when = 'This month is finished.';
            else when = 'This month has not started yet, so these are planned amounts.';
        }
        document.getElementById('mo-note').innerText = `${when} Lines marked Pending are included.`.trim();
    }

    function renderOverviewExtras(txs) {
        renderDueSoon();
        renderBudgetStrip(txs);
        renderThisMonth(txs);
        renderYtd();
        renderUpcoming7();
        renderGoalsCard();
    }

    function switchYear(yr) {
        selectedYear = yr;
        ensureYearDatasetsExist(selectedYear);
        syncRolloverBalances();
        activeMonthKey = selectedMonthName + selectedYear;
        sortTransactions();
        renderApp();
        showToast(`Switched to ${selectedYear}`);
    }

    function switchMonth(val) {
        selectedMonthName = val;
        lastMonthName = val;
        ensureYearDatasetsExist(selectedYear);
        syncRolloverBalances(selectedYear);
        activeMonthKey = selectedMonthName + selectedYear;
        sortTransactions();
        renderApp();
    }

    function renderApp() {
        scheduleSideAccounts();
        reconcileTransfers();   // keep the receiving side of linked transfers in step with the sending side
        updateAccountUi();
        updateSchedBadge();
        renderDueSoon();   // refresh the due-soon banner and menu badges for THIS account on every page
        document.getElementById('app-title-header').innerText = `Financial Movement Dashboard — ${selectedYear}` + (accounts.length > 1 ? ` · ${activeAccountName()}` : '');
        const mLabel = document.getElementById('mobile-month-label');
        if (mLabel) mLabel.textContent = currentMonthLabel();
        switch (currentView) {
            case 'annual': renderAnnualSummary(); return;
            case 'multiyear': renderMultiYearSummary(); return;
            case 'trend': renderMonthlyTrendView(); return;
            case 'cattrend': renderCategoryTrend(); return;
            case 'goals': renderGoals(); return;
            case 'forecast': renderForecast(); return;
            case 'subscriptions': renderSubscriptions(); return;
            case 'schedules': renderSchedules(); return;
            case 'investments': renderInvestments(); return;
            case 'networth': renderNetWorth(); return;
            case 'health': renderHealthCheck(); return;
            case 'applog': renderActivityLog(); return;
            case 'maint': renderMaintenance(); return;
            case 'pwlab': renderPwLab(); return;
            case 'review': renderYearReview(); return;
            case 'accounts': renderAccountsView(); return;
            case 'interest': renderInterest(); return;
            case 'interestall': renderInterestAll(); return;
            case 'insights': renderInsights(); return;
        }
        syncRolloverBalances();
        renderTransactions();
        renderCategoryManagement();
        calculateMetrics();
        renderBudgets();
    }

    function setMvMode(m) { mvMode = m; renderMonthlyTrendView(); }

    function setCtCat(cat) { ctCat = cat || ''; renderCategoryTrend(); }
    function setCtMonths(n) { ctMonths = n === 12 ? 12 : 6; renderCategoryTrend(); }
    async function ctCreateCategory() {
        const raw = await uiPrompt('Type a name for the new expense category.', { title: 'New category', label: 'Category name', okText: 'Create' });
        if (raw === null || raw === undefined) return;
        const trimmed = String(raw).trim();
        if (!trimmed) return;
        if (categories.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
            await uiAlert('This expense category already exists.', 'Already there');
            return;
        }
        categories.push(trimmed);
        ctCat = trimmed;
        renderApp();
        saveToSupabase();
        showToast(`Expense category "${trimmed}" added!`);
    }
    async function ctEditCategory() {
        if (!ctCat) return;
        await renameCategory(ctCat, 'Expense');
    }
    function ctOpenMonthCat(key, cat) {
        if (!goToMonth(key)) return;
        openCategoryInLedger(cat);
    }


    /* =====================================================================
       INSIGHTS: plain-language observations worked out from your own numbers.
       Fixed rules only (no AI, nothing leaves the computer). Not financial advice.
       computeInsights(today) -> [{ level: 'warn'|'good'|'info', icon, title, text, acct, acctId, view }]
       ===================================================================== */
    const INS_RULES = { risePct: 0.20, riseMin: 30, paceMinDay: 7, bufferWarnMonths: 1, bufferGoodMonths: 3, rateGapPts: 1.0, rateMinBalance: 500, goodSavingsRate: 0.20, lowSavingsRate: 0.10 };

    /* everything the rules need from ONE account (must be called inside withAccount) */
    function insAccountFacts(today) {
        const yr = today.getFullYear(), curKey = monthKeyOfDate(today);
        ensureYearDatasetsExist(String(yr)); syncRolloverBalances(yr);
        const f = { budgets: [], months: [], interest: null, balance: 0, subsMonthly: 0, goals: [], forecast: null };
        const cur = getMonthFinancials(curKey);
        f.balance = cur.currentBalance;
        f.cur = { income: cur.reportIncome, expense: cur.reportExpense };
        /* the 4 months before this one, newest first: spending by category and totals */
        for (let k = 1; k <= 6; k++) {
            const md = new Date(today.getFullYear(), today.getMonth() - k, 1), key = monthKeyOfDate(md);
            const ds = datasets[key];
            if (!ds || !Array.isArray(ds.data) || !ds.data.length) { f.months.push({ key, md, exists: false }); continue; }
            const fin = getMonthFinancials(key), sp = spendByCategory(key, 0);
            f.months.push({ key, md, exists: true, income: fin.reportIncome, expense: fin.reportExpense, map: sp.map });
        }
        /* budgets for this month: spent so far vs limit */
        const sp = spendByCategory(curKey, 0);
        Object.keys(sp.map).forEach(cat => {
            const limit = Number(getCategoryBudgetForMonth(cat, curKey)) || 0;
            if (limit > 0) f.budgets.push({ cat, limit, spent: sp.map[cat] });
        });
        /* latest interest rate (newest month in the last 4 that actually paid interest) */
        for (let k = 0; k <= 4 && !f.interest; k++) {
            const md = new Date(today.getFullYear(), today.getMonth() - k, 1), r = interestMonth(monthKeyOfDate(md));
            if (r && r.interest > 0 && r.avg > 0) f.interest = { rate: r.interest / r.avg * (365 / r.days) * 100, avg: r.avg, interest: r.interest, key: r.key };
        }
        subscriptions.forEach(s => { if (s.active && !scheduleCoversSub(s)) f.subsMonthly += subMonthlyCost(s); });
        f.goals = savingsGoals.map(g => ({ name: g.name, target: Number(g.target) || 0, saved: Number(g.saved) || 0, monthly: Number(g.monthlyContribution) || 0, deadline: g.deadline || '' }));
        try { f.forecast = buildForecast(30); } catch (_) { f.forecast = null; }
        return f;
    }

    function computeInsights(today) {
        today = today || startOfToday();
        const out = [];
        const add = (o) => out.push(Object.assign({ level: 'info', icon: '💡', view: '' }, o));
        const dim = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate(), day = today.getDate();
        const R = INS_RULES;
        const facts = [];
        accounts.forEach(a => {
            try { const f = withAccount(a.id, () => insAccountFacts(today)); if (f) { f.id = a.id; f.name = a.name; facts.push(f); } }
            catch (e) { console.warn('Insights: could not read account', a.name, e); }
        });
        const tag = f => ({ acct: f.name, acctId: f.id });

        /* 1. budgets: over already, or on pace to go over */
        facts.forEach(f => f.budgets.forEach(b => {
            if (b.spent > b.limit) {
                add(Object.assign(tag(f), { level: 'warn', icon: '🚨', view: 'budgets', title: `${b.cat} is over budget`, text: `You have spent ${fmt(b.spent)} of your ${fmt(b.limit)} budget this month (${fmt(b.spent - b.limit)} over).` }));
            } else if (day >= R.paceMinDay) {
                const proj = b.spent / day * dim;
                if (proj > b.limit * 1.05) add(Object.assign(tag(f), { level: 'warn', icon: '⏱️', view: 'budgets', title: `${b.cat} is on pace to go over`, text: `${fmt(b.spent)} spent after ${day} days of ${dim}. At this pace the month ends near ${fmt(proj)}, against a ${fmt(b.limit)} budget.` }));
            }
        }));

        /* 2. categories rising or falling: last full month against the 3 months before it */
        facts.forEach(f => {
            const m = f.months;
            if (!m[0] || !m[0].exists) return;
            const prior = m.slice(1, 4).filter(x => x.exists);
            if (prior.length < 2) return;
            const rises = [], falls = [];
            Object.keys(m[0].map).forEach(cat => {
                const last = m[0].map[cat];
                const past = prior.map(x => x.map[cat] || 0).filter(v => v > 0);
                if (past.length < 2) return;
                const avg = past.reduce((a, b) => a + b, 0) / past.length, diff = last - avg;
                if (diff >= R.riseMin && last >= avg * (1 + R.risePct)) rises.push({ cat, last, avg, diff });
                else if (-diff >= R.riseMin && last <= avg * (1 - R.risePct)) falls.push({ cat, last, avg, diff });
            });
            const mn = m[0].md.toLocaleString('en-AU', { month: 'long' });
            rises.sort((a, b) => b.diff - a.diff).slice(0, 3).forEach(r => add(Object.assign(tag(f), { level: 'warn', icon: '📈', view: 'cattrend', cat: r.cat, title: `${r.cat} is rising`, text: `${mn}: ${fmt(r.last)}, against a usual ${fmt(r.avg)} over the 3 months before (${fmt(r.diff)} more, +${Math.round(r.diff / r.avg * 100)}%).` })));
            falls.sort((a, b) => a.diff - b.diff).slice(0, 2).forEach(r => add(Object.assign(tag(f), { level: 'good', icon: '📉', view: 'cattrend', cat: r.cat, title: `${r.cat} is down`, text: `${mn}: ${fmt(r.last)}, against a usual ${fmt(r.avg)} (${fmt(-r.diff)} less, -${Math.round(-r.diff / r.avg * 100)}%).` })));
        });

        /* 3. savings rate across all accounts, last full month */
        const lm = facts.filter(f => f.months[0] && f.months[0].exists);
        if (lm.length) {
            const inc = lm.reduce((a, f) => a + f.months[0].income, 0), exp = lm.reduce((a, f) => a + f.months[0].expense, 0);
            const mn = lm[0].months[0].md.toLocaleString('en-AU', { month: 'long' });
            if (inc > 0) {
                const rate = (inc - exp) / inc;
                const t = `${mn}: income ${fmt(inc)}, spending ${fmt(exp)} (transfers between your own accounts are not counted).`;
                if (rate < 0) add({ level: 'warn', icon: '⚠️', view: 'trend', title: `You spent more than you earned in ${mn}`, text: `${t} That is ${fmt(exp - inc)} more going out than coming in.` });
                else if (rate < R.lowSavingsRate) add({ level: 'info', icon: '🪙', view: 'trend', title: `Savings rate was ${Math.round(rate * 100)}% in ${mn}`, text: `${t} Many people aim for 10–20% or more.` });
                else if (rate >= R.goodSavingsRate) add({ level: 'good', icon: '🌱', view: 'trend', title: `You kept ${Math.round(rate * 100)}% of your income in ${mn}`, text: `${t} That is a strong savings rate.` });
                else add({ level: 'info', icon: '🪙', view: 'trend', title: `Savings rate was ${Math.round(rate * 100)}% in ${mn}`, text: t });
            }
        }

        /* 4. cash buffer: all balances against average monthly spending */
        const spendMonths = [];
        facts.forEach(f => f.months.slice(0, 3).forEach((x, i) => { if (x.exists) { spendMonths[i] = (spendMonths[i] || 0) + x.expense; } }));
        const sm = spendMonths.filter(v => v !== undefined && v > 0);
        if (sm.length) {
            const avgSpend = sm.reduce((a, b) => a + b, 0) / sm.length, total = facts.reduce((a, f) => a + f.balance, 0);
            const months = total / avgSpend;
            const t = `Your accounts hold ${fmt(total)} in total and you spend about ${fmt(avgSpend)} a month (average of the last ${sm.length} full month${sm.length > 1 ? 's' : ''}). That covers about ${months.toFixed(1)} months. This includes money set aside for goals.`;
            if (months < R.bufferWarnMonths) add({ level: 'warn', icon: '🛟', view: 'networth', title: 'Your cash would last less than a month', text: t + ' A common guide is to keep 3–6 months of spending available.' });
            else if (months < R.bufferGoodMonths) add({ level: 'info', icon: '🛟', view: 'networth', title: `Your cash covers about ${months.toFixed(1)} months`, text: t + ' A common guide is 3–6 months.' });
            else add({ level: 'good', icon: '🛟', view: 'networth', title: `Your cash covers about ${months.toFixed(1)} months`, text: t });
        }

        /* 5. upcoming bills against the balance (next 30 days, per account) */
        facts.forEach(f => {
            const fc = f.forecast;
            if (!fc) return;
            if (fc.firstNeg) add(Object.assign(tag(f), { level: 'warn', icon: '📅', view: 'forecast', title: 'Balance could go below zero', text: `Based on your pending lines, schedules and subscriptions, the balance is forecast to drop below $0 around ${fmtDayLong(fc.firstNeg.date)} (lowest point ${fmt(fc.low.balance)} on ${fmtDay(fc.low.date)}). Move money in before then.` }));
        });

        /* 6. interest: a much better rate in another account */
        const rated = facts.filter(f => f.interest);
        rated.forEach(lo => {
            const best = rated.filter(h => h.id !== lo.id && h.interest.rate - lo.interest.rate >= R.rateGapPts).sort((a, b) => b.interest.rate - a.interest.rate)[0];
            if (!best || lo.interest.avg < R.rateMinBalance) return;
            const gain = Math.min(1000, lo.interest.avg) * (best.interest.rate - lo.interest.rate) / 100;
            add({ level: 'info', icon: '💸', view: 'interestall', title: `${best.name} pays more interest than ${lo.name}`, text: `${lo.name} earned about ${lo.interest.rate.toFixed(2)}% a year on an average ${fmt(lo.interest.avg)}, while ${best.name} earned ${best.interest.rate.toFixed(2)}%. Every ${fmt(Math.min(1000, lo.interest.avg))} moved would earn about ${fmt(gain)} more a year. Check the bank's conditions first: bonus rates often need regular deposits.` });
        });

        /* 7. subscriptions */
        const subs = facts.reduce((a, f) => a + f.subsMonthly, 0);
        if (subs > 0) add({ level: 'info', icon: '🔁', view: 'subscriptions', title: `Subscriptions cost ${fmt(subs)} a month`, text: `That is about ${fmt(subs * 12)} a year across your active subscriptions. Worth a look for any you no longer use.` });

        /* 8. goals: is the monthly saving enough for the target date? */
        facts.forEach(f => f.goals.forEach(g => {
            const rem = g.target - g.saved;
            if (g.target <= 0 || rem <= 0 || !g.deadline) return;
            const dl = parseIso(g.deadline);
            if (!dl) return;
            if (dl < today) { add(Object.assign(tag(f), { level: 'warn', icon: '🎯', view: 'goals', title: `Goal "${g.name}" is past its date`, text: `${fmt(rem)} is still to save and the target date (${fmtDay(dl)} ${dl.getFullYear()}) has passed.` })); return; }
            const monthsLeft = Math.max(1, (dl - today) / 86400000 / 30.4375), need = rem / monthsLeft;
            if (g.monthly < need * 0.95) add(Object.assign(tag(f), { level: 'warn', icon: '🎯', view: 'goals', title: `Goal "${g.name}" needs more each month`, text: `${fmt(rem)} left to save by ${fmtDay(dl)} ${dl.getFullYear()} means about ${fmt(need)} a month. You are putting in ${fmt(g.monthly)}.` }));
            else add(Object.assign(tag(f), { level: 'good', icon: '🎯', view: 'goals', title: `Goal "${g.name}" is on track`, text: `${fmt(rem)} left, about ${fmt(need)} a month needed, and you are saving ${fmt(g.monthly)}.` }));
        }));

        computeInsights.lastFacts = facts;
        const order = { warn: 0, info: 1, good: 2 };
        return out.map((o, i) => Object.assign(o, { _i: i })).sort((a, b) => (order[a.level] - order[b.level]) || (a._i - b._i));
    }


    /* the "at a glance" part: big numbers, 6-month chart, top categories (all accounts together) */
    const insHelp = (txt, label) => `<button type="button" class="help" data-help="${esc(txt)}" aria-label="What is ${esc(label)}?">?</button>`;
    function insSummaryHtml(facts, today, list) {
        if (!facts || !facts.length) return '';
        const total = facts.reduce((a, f) => a + f.balance, 0);
        const monthName = d => d.toLocaleString('en-AU', { month: 'short' });
        /* 6 months, oldest first */
        const hist = [];
        for (let i = 5; i >= 0; i--) {
            let inc = 0, exp = 0, has = false, md = null;
            facts.forEach(f => { const m = f.months[i]; if (m) { md = m.md; if (m.exists) { has = true; inc += m.income; exp += m.expense; } } });
            hist.push({ md, has, inc, exp });
        }
        const last = hist[hist.length - 1];
        const curInc = facts.reduce((a, f) => a + f.cur.income, 0), curExp = facts.reduce((a, f) => a + f.cur.expense, 0);
        const withData = hist.filter(h => h.has && h.exp > 0);
        const avgSpend = withData.slice(-3).length ? withData.slice(-3).reduce((a, h) => a + h.exp, 0) / withData.slice(-3).length : 0;
        const cover = avgSpend > 0 ? total / avgSpend : null;
        const tile = (label, val, note, cls, help) => `<div class="ins-tile"><div class="ins-tile-l">${label}${help ? insHelp(help, label) : ''}</div><div class="ins-tile-v ${cls || ''}">${val}</div><div class="ins-tile-n">${note}</div></div>`;
        let html = '<div class="ins-tiles">';
        html += tile('Total in your accounts', fmt(total), facts.length + ' account' + (facts.length > 1 ? 's' : '') + ', today', '', 'Today\'s balance of all your accounts added together. Only lines marked Paid count.');
        html += tile(today.toLocaleString('en-AU', { month: 'long' }) + ' so far', fmt(curInc - curExp), 'in ' + fmt(curInc) + ' · out ' + fmt(curExp), (curInc - curExp) < 0 ? 'neg' : 'pos', 'Money in minus money out for this month so far, including lines still marked Pending. Transfers between your own accounts are not counted.');
        if (last.has && last.inc > 0) { const r = Math.round((last.inc - last.exp) / last.inc * 100); html += tile('Kept last month', r + '%', monthName(last.md) + ': ' + fmt(last.inc - last.exp) + ' of ' + fmt(last.inc), r < 0 ? 'neg' : (r >= 20 ? 'pos' : ''), 'The share of last month\'s income that you did not spend: (income minus spending) divided by income. 20% or more is strong. Below 0% means you spent more than you earned.'); }
        if (cover !== null) html += tile('Cash cover', cover.toFixed(1) + ' months', 'at ' + fmt(avgSpend) + ' a month', cover < 1 ? 'neg' : (cover >= 3 ? 'pos' : ''), 'How many months your total balance would last at your average monthly spending (the last 3 full months). 3 to 6 months is a common safety guide. It includes money you have set aside for goals.');
        html += '</div>';
        /* headline */
        const n = l => list.filter(i => i.level === l).length;
        html += `<div class="ins-head"><span class="ins-pill warn">${n('warn')} need attention</span><span class="ins-pill info">${n('info')} worth knowing</span><span class="ins-pill good">${n('good')} going well</span></div>`;
        /* chart */
        const max = Math.max(1, ...hist.map(h => Math.max(h.inc, h.exp)));
        if (withData.length >= 2) {
            html += '<div class="card ins-chartcard"><div class="ins-sec">Money in and out, last 6 months' + insHelp('Green is money in and red is money out for each of the last 6 months. The small figure under each month is what you kept (+) or overspent (-). Hover a month for the exact amounts. Transfers between your own accounts are not counted.', 'Money in and out') + '</div><div class="ins-chart">' + hist.map(h => {
                if (!h.has) return `<div class="ins-col"><div class="ins-bars"></div><div class="ins-mn">${h.md ? monthName(h.md) : ''}</div></div>`;
                const kept = h.inc - h.exp;
                return `<div class="ins-col" title="${esc(monthName(h.md))}: in ${esc(fmt(h.inc))}, out ${esc(fmt(h.exp))}"><div class="ins-bars"><div class="ins-bar in" style="height:${Math.round(h.inc / max * 100)}%"></div><div class="ins-bar out" style="height:${Math.round(h.exp / max * 100)}%"></div></div><div class="ins-mn">${monthName(h.md)}</div><div class="ins-kept ${kept < 0 ? 'neg' : 'pos'}">${kept < 0 ? '-' : '+'}$${Math.round(Math.abs(kept)).toLocaleString('en-AU')}</div></div>`;
            }).join('') + '</div><div class="ins-legend"><span><i class="in"></i>Money in</span><span><i class="out"></i>Money out</span><span class="ins-legend-n">Transfers between your own accounts are not counted.</span></div></div>';
        }
        /* top categories last month vs usual */
        const lastMonthIdx = 0, cats = {};
        facts.forEach(f => {
            const m0 = f.months[lastMonthIdx];
            if (!m0 || !m0.exists) return;
            Object.keys(m0.map).forEach(c => { cats[c] = (cats[c] || 0) + m0.map[c]; });
        });
        const top = Object.keys(cats).filter(c => cats[c] > 0).sort((a, b) => cats[b] - cats[a]).slice(0, 6);
        if (top.length) {
            const tmax = cats[top[0]], mname = facts[0].months[0].md.toLocaleString('en-AU', { month: 'long' }), totalSp = Object.keys(cats).reduce((a, c) => a + cats[c], 0);
            html += `<div class="card ins-chartcard"><div class="ins-sec">Where ${esc(mname)}'s money went${insHelp('Your biggest spending categories last month, with each one\'s share of the total. A red arrow up or green arrow down appears when a category is well above or below its usual amount (the average of the 3 months before).', 'Where the money went')}</div>` + top.map(c => {
                let usualTxt = '';
                const perMonth = [1, 2, 3].map(i => { let t = 0, ex = false; facts.forEach(f => { const x = f.months[i]; if (x && x.exists) { ex = true; t += x.map[c] || 0; } }); return ex && t > 0 ? t : null; }).filter(v => v !== null);
                if (perMonth.length >= 2) { const avg = perMonth.reduce((a, b) => a + b, 0) / perMonth.length, d = cats[c] - avg; if (Math.abs(d) >= 30 && Math.abs(d) >= avg * 0.2) usualTxt = `<span class="ins-delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${esc(fmt(Math.abs(d)))} vs usual</span>`; }
                return `<div class="ins-catrow"><div class="ins-catname">${esc(c)}</div><div class="ins-catbar"><div style="width:${Math.max(2, Math.round(cats[c] / tmax * 100))}%"></div></div><div class="ins-catamt">${esc(fmt(cats[c]))}<small>${Math.round(cats[c] / totalSp * 100)}%</small></div>${usualTxt}</div>`;
            }).join('') + '</div>';
        }
        return html;
    }

    function renderInsights() {
        const box = document.getElementById('insights-body'), sub = document.getElementById('insights-sub');
        if (!box) return;
        const today = startOfToday();
        if (sub) sub.textContent = 'All accounts · ' + today.getDate() + ' ' + today.toLocaleString('en-AU', { month: 'long' }) + ' ' + today.getFullYear();
        let list;
        try { list = computeInsights(today); } catch (e) { console.error(e); box.innerHTML = '<div class="card"><div class="empty-note">Insights could not be worked out. Your data is not affected.</div></div>'; return; }
        const summary = insSummaryHtml(computeInsights.lastFacts, today, list);
        const groups = [['warn', 'Needs your attention', 'Things worth acting on soon: a budget that is over or heading over, spending more than you earn, a balance forecast to go below zero, or a goal that needs more each month.'], ['info', 'Worth knowing', 'Useful to know, but not urgent: for example a better interest rate in another account, or what your subscriptions cost.'], ['good', 'Going well', 'Things that are on track. Nothing to do here except keep it up.']];
        let html = summary;
        groups.forEach(([lvl, title, gHelp]) => {
            const items = list.filter(i => i.level === lvl);
            if (!items.length) return;
            html += `<h3 class="ins-group">${title} <span class="ins-count">${items.length}</span>${insHelp(gHelp, title)}</h3><div class="ins-list">` + items.map(i => `
                <div class="ins-card ins-${i.level}">
                    <div class="ins-icon" aria-hidden="true">${i.icon}</div>
                    <div class="ins-main">
                        <div class="ins-title">${esc(i.title)}${i.acct ? ` <span class="ins-acct">${esc(i.acct)}</span>` : ''}</div>
                        <div class="ins-text">${esc(i.text)}</div>
                        ${i.view ? `<button type="button" class="cat-link ins-open" data-view="${esc(i.view)}" data-acct="${esc(i.acctId || '')}" data-cat="${esc(i.cat || '')}" onclick="openInsight(this)">Open ${esc(({ budgets: 'Budgets', cattrend: 'Category Trend', trend: 'Month vs Last Month', networth: 'Net Worth', forecast: 'Forecast', interestall: 'Interest · All Accounts', subscriptions: 'Subscriptions', goals: 'Goals' })[i.view] || i.view)} →</button>` : ''}
                    </div>
                </div>`).join('') + '</div>';
        });
        if (!list.length) html = '<div class="card"><div class="empty-note">Nothing stands out right now. Keep recording your spending and this page will fill with tips.</div></div>';
        box.innerHTML = html + '<div class="mv-note" style="margin-top:18px">These tips are worked out from your own records by fixed rules. They are observations, not financial advice, and they are only as complete as what you have entered. For decisions about investing, loans or tax, speak to a licensed adviser or accountant.</div>';
    }

    function openInsight(btn) {
        const id = btn.dataset.acct, view = btn.dataset.view, cat = btn.dataset.cat;
        if (cat && view === 'cattrend') ctCat = cat;
        if (id && id !== activeAccountId) switchAccount(id);
        showView(view);
    }

    /* "Biggest changes" for every category: the latest month against the average of the earlier months in the window (only months that had spending) */
    function ctMoves(monthSpends) {
        if (monthSpends.length < 2) return [];
        const cur = monthSpends[monthSpends.length - 1], earlier = monthSpends.slice(0, -1);
        const names = new Set();
        monthSpends.forEach(m => Object.keys(m.s.map).forEach(c => names.add(c)));
        const out = [];
        names.forEach(cat => {
            const now = cur.s.map[cat] || 0;
            const past = earlier.map(m => m.s.map[cat] || 0).filter(v => v > 0);
            const avg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
            if (now <= 0 && avg <= 0) return;
            const change = now - avg;
            if (Math.abs(change) < 0.005) return;
            out.push({ cat, now, avg, change, pct: avg > 0 ? (change / avg) * 100 : null, isNew: avg <= 0 });
        });
        return out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    }
    function ctMovesHtml(monthSpends, curFull) {
        const all = ctMoves(monthSpends);
        if (!all.length) return '';
        const rows = all.slice(0, 10).map(r => {
            const up = r.change > 0;
            const pct = r.isNew ? 'new' : (r.pct === null ? '' : Math.abs(r.pct).toFixed(0) + '%');
            return `<tr><td><button type="button" class="cat-link" data-cat="${esc(r.cat)}" onclick="setCtCat(this.dataset.cat)" title="Show ${esc(r.cat)} trend">${esc(r.cat)}</button></td>
                <td class="col-num">${r.now > 0 ? fmt(r.now) : '—'}</td>
                <td class="col-num">${r.avg > 0 ? fmt(r.avg) : '—'}</td>
                <td class="col-num ${up ? 'text-danger' : 'text-success'}">${up ? '▲ +' : '▼ −'}${fmt(Math.abs(r.change))}</td>
                <td class="col-num ${up ? 'text-danger' : 'text-success'}">${pct}</td></tr>`;
        }).join('');
        const live = activeMonthKey === monthKeyOfDate(new Date()) ? ' This month is still in progress, so its amounts are only what has been spent so far.' : '';
        return `<div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Biggest changes · ${esc(curFull)} vs earlier months<button type="button" class="help" data-help="Compares this month against the average of earlier months in the window that had spending in each category. Click a category to view its trend." aria-label="What is Biggest changes?">?</button></h2></div>
            <div class="table-container-clean iv-scroll"><table class="iv-table ct-moves"><thead><tr><th>Category</th><th class="col-num">${esc(curFull)}</th><th class="col-num">Earlier average</th><th class="col-num">Change</th><th class="col-num">%</th></tr></thead><tbody>${rows}</tbody></table></div>
            <div class="mv-note">Red = you spent more than usual, green = less. Earlier average counts only months that had spending in that category. Click a category to see its trend.${live}</div>
        </div>`;
    }

    function renderCategoryTrend() {
        const box = document.getElementById('ct-body');
        if (!box) return;
        const win = ctMonths === 12 ? 12 : 6;
        document.querySelectorAll('#ct-pills .pill').forEach(b => b.classList.toggle('active', Number(b.dataset.months) === win));
        const keys = [];
        for (let i = win - 1; i >= 0; i--) {
            const k = ovShiftKey(activeMonthKey, -i);
            if (k) keys.push(k);
        }
        const monthSpends = keys.map(k => ({ k, p: ovParseKey(k), s: spendByCategory(k, 0) }));
        const catTotals = {};
        monthSpends.forEach(m => {
            Object.entries(m.s.map).forEach(([c, v]) => { catTotals[c] = (catTotals[c] || 0) + v; });
        });
        const allCats = [...new Set([...(typeof categories !== 'undefined' ? categories : []), ...Object.keys(catTotals)])].sort((a, b) => a.localeCompare(b));
        const sel = document.getElementById('ct-cat');
        const editBtn = document.getElementById('ct-edit-btn');
        if (!allCats.length) {
            if (sel) sel.innerHTML = '';
            if (editBtn) editBtn.disabled = true;
            document.getElementById('ct-sub').textContent = '';
            box.innerHTML = '<div class="card"><div class="empty-note">No expense categories found yet.</div></div>';
            return;
        }
        if (editBtn) editBtn.disabled = false;
        if (!ctCat || !allCats.includes(ctCat)) {
            const top = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];
            ctCat = top ? top[0] : allCats[0];
        }
        if (sel) {
            sel.innerHTML = allCats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
            sel.value = ctCat;
        }

        const crossYear = new Set(monthSpends.map(m => m.p && m.p.year)).size > 1;
        const rows = monthSpends.map(m => {
            const v = m.s.map[ctCat] || 0;
            const lbl = m.p ? `${SHORT_MONTHS[m.p.idx]}${crossYear ? " '" + String(m.p.year).slice(2) : ''}` : m.k;
            const full = m.p ? `${SHORT_MONTHS[m.p.idx]} ${m.p.year}` : m.k;
            return { key: m.k, label: lbl, full, val: v };
        });

        const total = rows.reduce((a, r) => a + r.val, 0);
        const activeRows = rows.filter(r => r.val > 0);
        const avg = activeRows.length ? total / activeRows.length : 0;
        const cur = rows[rows.length - 1] || { val: 0, full: '' };
        const prev = rows.length >= 2 ? rows[rows.length - 2] : { val: 0, full: '' };
        const peak = rows.reduce((b, r) => (r.val > b.val ? r : b), rows[0]);

        document.getElementById('ct-sub').textContent = `${ctCat} · ${rows[0].full} to ${cur.full}`;

        if (total <= 0) {
            box.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="empty-note">No spending in <strong>${esc(ctCat)}</strong> between ${esc(rows[0].full)} and ${esc(cur.full)}.</div></div>` + ctMovesHtml(monthSpends, cur.full);
            return;
        }

        const diffAvg = cur.val - avg;
        const avgPct = avg > 0 ? (diffAvg / avg) * 100 : null;
        const heroCls = Math.abs(diffAvg) < 0.005 ? 'flat' : (diffAvg > 0 ? 'up' : 'down');
        const heroIc = Math.abs(diffAvg) < 0.005 ? '＝' : (diffAvg > 0 ? '▲' : '▼');
        const heroTxt = cur.val === 0
            ? `Nothing spent on <strong>${esc(ctCat)}</strong> in ${esc(cur.full)}. Your ${win}-month active average is <strong>${fmt(avg)}</strong>/mo.`
            : Math.abs(diffAvg) < 0.005
                ? `In ${esc(cur.full)}, you spent <strong>${fmt(cur.val)}</strong> on <strong>${esc(ctCat)}</strong> — right on your ${win}-month average.`
                : `In ${esc(cur.full)}, you spent <strong>${fmt(cur.val)}</strong> on <strong>${esc(ctCat)}</strong> — <strong>${fmt(Math.abs(diffAvg))} ${diffAvg > 0 ? 'more' : 'less'}</strong>${avgPct !== null ? ` (${Math.abs(avgPct).toFixed(0)}%)` : ''} than your ${win}-month active average (${fmt(avg)}/mo).`;

        const prevDiff = cur.val - prev.val;
        const prevPct = mvPct(cur.val, prev.val);
        const kpiCard = (label, val, sub, pillHtml) => `
            <div class="card mv-kpi">
                <div class="mv-kpi-top"><span>${label}</span></div>
                <div class="mv-kpi-val">${val}</div>
                ${pillHtml || ''}
                <div class="mv-kpi-prev">${sub}</div>
            </div>`;
        const curPill = `<div class="mv-kpi-delta">${mvPill(prevDiff, prevPct, mvTone(prevDiff, false))}<span class="mv-amt ${mvTone(prevDiff, false)}">${Math.abs(prevDiff) < 0.005 ? '' : (prevDiff > 0 ? '+' : '−') + fmt(Math.abs(prevDiff))}</span></div>`;

        // SVG Bar Chart + Average Dashed Line
        const W = Math.max(320, Math.min(960, Math.round((box.clientWidth || 720) - 44))), H = W < 500 ? 220 : 250;
        const pl = 56, pr = 16, pt = 24, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
        const maxV = Math.max(10, ...rows.map(r => r.val), avg);
        const step = mvNiceStep(maxV, 4), tickN = Math.ceil(maxV / step), top = tickN * step;
        const yy = v => pt + (1 - v / top) * ih;
        const slot = iw / rows.length, bw = Math.min(48, slot * 0.58);
        let grid = '', xl = '', bars = '';
        for (let k = 0; k <= tickN; k++) {
            const v = k * step, y = yy(v);
            grid += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${top >= 10000 ? fmtCompact.format(v) : fmt(v).replace(/\.00$/, '')}</text>`;
        }
        rows.forEach((r, idx) => {
            const cx = pl + slot * idx + slot / 2;
            xl += `<text class="mv-axis${idx === rows.length - 1 ? ' int-axis-now' : ''}" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(r.label)}</text>`;
            if (r.val > 0) {
                const h = Math.max(2, (r.val / top) * ih);
                const cls = idx === rows.length - 1 ? 'now' : 'other';
                const tip = `${r.full}: ${fmt(r.val)} (click to view in Transactions)`;
                bars += `<rect class="int-bar ${cls}" style="cursor:pointer" x="${(cx - bw / 2).toFixed(1)}" y="${(pt + ih - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" data-key="${esc(r.key)}" data-cat="${esc(ctCat)}" onclick="ctOpenMonthCat(this.dataset.key, this.dataset.cat)"><title>${esc(tip)}</title></rect>`;
                if (win <= 6 || W >= 620 || idx === rows.length - 1) {
                    bars += `<text class="int-val" x="${cx.toFixed(1)}" y="${(pt + ih - h - 6).toFixed(1)}" text-anchor="middle">${esc(fmt(r.val))}</text>`;
                }
            }
        });
        const avgY = yy(avg);
        const avgLine = avg > 0 ? `<line class="iv-goal" x1="${pl}" x2="${W - pr}" y1="${avgY.toFixed(1)}" y2="${avgY.toFixed(1)}"/>` : '';
        const avgLegend = avg > 0 ? `<span style="color:var(--warning,#f59e0b);font-weight:600;margin-right:10px">┄ Avg ${esc(fmt(avg))}</span>` : '';

        const tableRows = rows.slice().reverse().map(r => {
            const d = r.val - avg;
            const cls = r.val === 0 ? '' : (d > 0.005 ? 'text-danger' : (d < -0.005 ? 'text-success' : ''));
            const vsTxt = r.val === 0 ? '—' : (Math.abs(d) < 0.005 ? 'On average' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`);
            return `<tr>
                <td><button type="button" class="cat-link" data-key="${esc(r.key)}" data-cat="${esc(ctCat)}" onclick="ctOpenMonthCat(this.dataset.key, this.dataset.cat)">${esc(r.full)}</button></td>
                <td class="col-num">${r.val > 0 ? fmt(r.val) : '—'}</td>
                <td class="col-num ${cls}">${vsTxt}</td>
            </tr>`;
        }).join('');

        box.innerHTML = `
            <div class="card mv-hero"><span class="mv-hero-ic ${heroCls}" aria-hidden="true">${heroIc}</span><div class="mv-hero-text">${heroTxt}</div></div>
            <div class="mv-kpis">
                ${kpiCard(esc(cur.full), fmt(cur.val), `vs ${esc(prev.full)}: ${fmt(prev.val)}`, curPill)}
                ${kpiCard(`${win}-month average`, fmt(avg), `Across ${activeRows.length} active month${activeRows.length === 1 ? '' : 's'} · Total ${fmt(total)}`, '')}
                ${kpiCard('Highest month', fmt(peak.val), esc(peak.full), '')}
            </div>
            <div class="card int-card" style="margin-bottom:16px">
                <div class="card-header"><h2>${esc(ctCat)} · last ${win} months<button type="button" class="help" data-help="Monthly spending for this category over the selected window. The dashed orange line shows the average across months that had spending. Click any bar to inspect those transactions." aria-label="What is this chart?">?</button></h2><span style="font-size:0.76rem;color:var(--text-muted)">${avgLegend}Click a bar to open in Transactions</span></div>
                <div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ctCat)} spending over the last ${win} months">${grid}${xl}${bars}${avgLine}</svg></div>
            </div>
            <div class="card">
                <div class="card-header"><h2>Month by month<button type="button" class="help" data-help="Shows each month's total spent in this category and how it compares to your active-month average. Click a month to open those transactions." aria-label="What is Month by month?">?</button></h2></div>
                <div class="table-container-clean iv-scroll"><table class="iv-table"><thead><tr><th>Month</th><th class="col-num">Spent</th><th class="col-num">vs Average</th></tr></thead><tbody>${tableRows}</tbody></table></div>
            </div>
            ${ctMovesHtml(monthSpends, cur.full)}
            <div class="mv-note">Excludes internal transfers and opening-balance rows. Active average divides by months that had spending in ${esc(ctCat)}.</div>`;
    }

    // per-day totals for one month (index 1..days). kind: 'debit' | 'credit'. Rollover lines are skipped.
    function mvDaily(key, kind, days) {
        const arr = new Array(days + 1).fill(0);
        const ds = datasets[key];
        if (!ds || !Array.isArray(ds.data)) return arr;
        ds.data.forEach(t => {
            if (!isReportableTx(t)) return;
            const v = parseFloat(t[kind]) || 0;
            if (v <= 0) return;
            const day = parseInt(String(t.date).slice(0, 2), 10);
            if (day >= 1 && day <= days) arr[day] += v;
        });
        return arr;
    }
    function mvPct(cur, prev) { return prev > 0 ? ((cur - prev) / prev) * 100 : null; }
    // tone: for spending, up is bad; for income / saved, up is good
    function mvTone(diff, upIsGood) { if (Math.abs(diff) < 0.005) return 'flat'; return (diff > 0) === upIsGood ? 'good' : 'bad'; }
    function mvPill(diff, pct, tone) {
        if (Math.abs(diff) < 0.005) return '<span class="mv-pill flat">● No change</span>';
        const arrow = diff > 0 ? '▲' : '▼';
        return `<span class="mv-pill ${tone}">${arrow} ${pct === null ? 'New' : Math.abs(pct).toFixed(1) + '%'}</span>`;
    }

    function renderMonthlyTrendView() {
        const box = document.getElementById('mv-body');
        if (!box) return;
        const key = activeMonthKey;
        const mName = rawMonthNames.find(m => key.startsWith(m));
        if (!mName) { box.innerHTML = ''; return; }
        const yr = parseInt(key.slice(mName.length), 10), mIdx = rawMonthNames.indexOf(mName);
        const prevDate = new Date(yr, mIdx - 1, 1);
        const prevKey = monthKeyOfDate(prevDate);
        const curLabel = SHORT_MONTHS[mIdx] + ' ' + yr, prevLabel = SHORT_MONTHS[prevDate.getMonth()] + ' ' + prevDate.getFullYear();
        const curFull = new Date(yr, mIdx, 1).toLocaleString('en-AU', { month: 'long' });
        const prevFull = prevDate.toLocaleString('en-AU', { month: 'long' });
        const dimCur = new Date(yr, mIdx + 1, 0).getDate(), dimPrev = new Date(yr, mIdx, 0).getDate();
        const today = startOfToday();
        const monthStart = new Date(yr, mIdx, 1), thisMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
        document.getElementById('mv-title').textContent = `${curFull} vs ${prevFull}`;
        const modeBox = document.getElementById('mv-mode');

        if (monthStart > thisMonthStart) {
            modeBox.style.display = 'none';
            document.getElementById('mv-sub').textContent = '';
            box.innerHTML = '<div class="card"><div class="empty-note">Comparisons are available for the current and past months.</div></div>';
            return;
        }
        const isCurrent = monthStart.getTime() === thisMonthStart.getTime();
        const todayDay = isCurrent ? today.getDate() : dimCur;
        modeBox.style.display = isCurrent ? '' : 'none';
        modeBox.querySelectorAll(".pill").forEach(b => b.classList.toggle('active', b.dataset.mode === mvMode));
        const samePoint = isCurrent && mvMode === 'same';
        const cutPrev = samePoint ? Math.min(todayDay, dimPrev) : dimPrev;       // how much of last month is compared
        const cutCur = todayDay;

        const spCur = mvDaily(key, 'debit', dimCur), spPrev = mvDaily(prevKey, 'debit', dimPrev);
        const inCur = mvDaily(key, 'credit', dimCur), inPrev = mvDaily(prevKey, 'credit', dimPrev);
        const prevHas = mvSum(spPrev, dimPrev) > 0 || mvSum(inPrev, dimPrev) > 0;
        document.getElementById('mv-sub').textContent = samePoint
            ? `${curLabel} up to day ${todayDay}, against ${prevLabel} up to day ${cutPrev}`
            : (isCurrent ? `${curLabel} so far, against all of ${prevLabel}` : `${curLabel} against ${prevLabel}`);
        if (!prevHas) {
            box.innerHTML = `<div class="card"><div class="empty-note">There is no spending or income recorded for ${esc(prevLabel)} yet, so there is nothing to compare with.</div></div>`;
            return;
        }

        const S = { cur: mvSum(spCur, cutCur), prev: mvSum(spPrev, cutPrev) };
        const I = { cur: mvSum(inCur, cutCur), prev: mvSum(inPrev, cutPrev) };
        const N = { cur: I.cur - S.cur, prev: I.prev - S.prev };
        const sd = S.cur - S.prev, id = I.cur - I.prev, nd = N.cur - N.prev;
        const sTone = mvTone(sd, false), iTone = mvTone(id, true), nTone = mvTone(nd, true);
        const sPct = mvPct(S.cur, S.prev), iPct = mvPct(I.cur, I.prev), nPct = N.prev !== 0 ? (nd / Math.abs(N.prev)) * 100 : null;

        // headline sentence
        const when = samePoint ? 'at this point' : (isCurrent ? 'so far' : '');
        let heroCls = 'flat', heroIc = '＝', heroTxt;
        if (Math.abs(sd) < 0.005) heroTxt = `You have spent <strong>the same amount</strong> as in ${esc(prevFull)}${when ? ' ' + when : ''}.`;
        else {
            heroCls = sd > 0 ? 'up' : 'down'; heroIc = sd > 0 ? '▲' : '▼';
            heroTxt = `You have spent <strong>${fmt(Math.abs(sd))} ${sd > 0 ? 'more' : 'less'}</strong>${sPct === null ? '' : ` (${Math.abs(sPct).toFixed(1)}%)`} than in ${esc(prevFull)}${when ? ' ' + when : ''}. ${sd > 0 ? 'Spending is up.' : 'Nice, spending is down.'}`;
        }

        // categories
        const catCur = {}, catPrev = {};
        const addCat = (key2, cut, out) => {
            const ds = datasets[key2];
            ((ds && ds.data) || []).forEach(t => {
                if (!isReportableTx(t)) return;
                const v = parseFloat(t.debit) || 0;
                if (v <= 0) return;
                const day = parseInt(String(t.date).slice(0, 2), 10);
                if (cut && day > cut) return;
                const c = t.cost || 'Uncategorised';
                out[c] = (out[c] || 0) + v;
            });
        };
        addCat(key, cutCur, catCur); addCat(prevKey, cutPrev, catPrev);
        const rows = [...new Set([...Object.keys(catCur), ...Object.keys(catPrev)])]
            .map(c => ({ c, cur: catCur[c] || 0, prev: catPrev[c] || 0 }))
            .map(r => ({ ...r, diff: r.cur - r.prev }))
            .sort((a, b) => Math.max(b.cur, b.prev) - Math.max(a.cur, a.prev));
        const shown = rows.slice(0, 8);
        const maxCat = Math.max(1, ...shown.map(r => Math.max(r.cur, r.prev)));
        const inc = rows.filter(r => r.diff > 0.005).sort((a, b) => b.diff - a.diff)[0];
        const dec = rows.filter(r => r.diff < -0.005).sort((a, b) => a.diff - b.diff)[0];
        const daysC = Math.max(1, cutCur), daysP = Math.max(1, cutPrev);
        const avgC = S.cur / daysC, avgP = S.prev / daysP, ad = avgC - avgP;

        const kpi = (label, icon, o, d, pct, tone, valCls) => `
            <div class="card mv-kpi">
                <div class="mv-kpi-top"><span>${label}</span><span aria-hidden="true">${icon}</span></div>
                <div class="mv-kpi-val ${valCls || ''}">${o.cur < 0 ? '−' : ''}${fmt(Math.abs(o.cur))}</div>
                <div class="mv-kpi-delta">${mvPill(d, pct, tone)}<span class="mv-amt ${tone}">${Math.abs(d) < 0.005 ? '' : (d > 0 ? '+' : '−') + fmt(Math.abs(d))}</span></div>
                <div class="mv-kpi-prev">${esc(prevFull)}: ${o.prev < 0 ? '−' : ''}${fmt(Math.abs(o.prev))}</div>
            </div>`;

        const catHtml = shown.length ? shown.map(r => {
            const isNew = r.prev === 0, gone = r.cur === 0;
            const tone = Math.abs(r.diff) < 0.005 ? 'flat' : (r.diff > 0 ? 'bad' : 'good');
            const pill = Math.abs(r.diff) < 0.005 ? '<span class="mv-pill flat">No change</span>'
                : isNew ? '<span class="mv-pill new">New</span>'
                : `<span class="mv-pill ${tone}">${r.diff > 0 ? '▲' : '▼'} ${gone ? '100' : Math.abs((r.diff / r.prev) * 100).toFixed(0)}%</span>`;
            return `
                <div class="mv-cat">
                    <div class="mv-cat-top">${r.c === 'Uncategorised' ? `<span class="mv-cat-name" title="${esc(r.c)}">${esc(r.c)}</span>` : `<button type="button" class="cat-link mv-cat-name" data-open-cat="${esc(r.c)}" title="See every ${esc(r.c)} line in Transactions">${esc(r.c)}</button>`}
                        <span class="mv-cat-right"><span class="mv-amt ${tone}">${Math.abs(r.diff) < 0.005 ? '' : (r.diff > 0 ? '+' : '−') + fmt(Math.abs(r.diff))}</span>${pill}</span></div>
                    <div class="mv-bars">
                        <div class="mv-bar-row"><div class="mv-track"><div class="mv-fill now" style="width:${((r.cur / maxCat) * 100).toFixed(1)}%"></div></div><span class="mv-bar-val now">${fmt(r.cur)}</span></div>
                        <div class="mv-bar-row"><div class="mv-track"><div class="mv-fill prev" style="width:${((r.prev / maxCat) * 100).toFixed(1)}%"></div></div><span class="mv-bar-val">${fmt(r.prev)}</span></div>
                    </div>
                </div>`;
        }).join('') : '<div class="empty-note">No spending in either month yet.</div>';

        const ins = (tone, icon, label, main, sub) => `<div class="mv-ins"><span class="mv-ins-ic ${tone}" aria-hidden="true">${icon}</span><div style="min-width:0"><small>${label}</small><strong title="${esc(main)}">${esc(main)}</strong><span class="s">${sub}</span></div></div>`;
        const insights =
            (inc ? ins('bad', '▲', 'Biggest increase', inc.c, `${signedMoney(inc.diff)}${inc.prev > 0 ? ' (' + ((inc.diff / inc.prev) * 100).toFixed(0) + '%)' : ' · new this month'}`) : ins('flat', '＝', 'Biggest increase', 'None', 'No category went up')) +
            (dec ? ins('good', '▼', 'Biggest saving', dec.c, `${signedMoney(dec.diff)}${dec.cur > 0 ? ' (' + ((dec.diff / dec.prev) * 100).toFixed(0) + '%)' : ' · none this month'}`) : ins('flat', '＝', 'Biggest saving', 'None', 'No category went down')) +
            ins(mvTone(ad, false), ad > 0 ? '▲' : ad < 0 ? '▼' : '＝', 'Average per day', fmt(avgC), `${esc(prevFull)}: ${fmt(avgP)} · ${signedMoney(ad)} a day`);

        box.innerHTML = `
            <div class="card mv-hero"><span class="mv-hero-ic ${heroCls}" aria-hidden="true">${heroIc}</span><div class="mv-hero-text">${heroTxt}</div></div>
            <div class="mv-kpis">
                ${kpi('Spending', '💸', S, sd, sPct, sTone)}
                ${kpi('Income', '💰', I, id, iPct, iTone)}
                ${kpi('Left over', '🏦', N, nd, nPct, nTone, N.cur < 0 ? 'text-danger' : '')}
            </div>
            <div class="mv-grid">
                <div class="card">
                    <div class="card-header"><h2>Spending day by day</h2><span style="font-size:0.76rem;color:var(--text-muted)">Running total</span></div>
                    <div class="mv-chart-wrap"><div id="mv-chart"></div><div class="mv-tip" id="mv-tip" role="status"></div></div>
                    <div class="mv-legend"><span><i style="border-color:var(--mv-now)"></i>${esc(curLabel)}</span><span><i class="prev" style="border-color:var(--mv-prev)"></i>${esc(prevLabel)}</span></div>
                </div>
                <div class="card">
                    <div class="card-header"><h2>By category</h2><span style="font-size:0.76rem;color:var(--text-muted)">${esc(curFull)} ▪ ${esc(prevFull)}</span></div>
                    <div class="mv-legend" style="margin:0 0 14px"><span><i style="border-color:var(--mv-now)"></i>${esc(curLabel)}</span><span><i style="border-color:var(--mv-prev)"></i>${esc(prevLabel)}</span></div>
                    <div class="mv-cats">${catHtml}</div>
                    ${rows.length > shown.length ? `<div class="mv-note">Showing the ${shown.length} biggest categories of ${rows.length}.</div>` : ''}
                </div>
            </div>
            <div class="mv-insights">${insights}</div>
            <div class="mv-note">${samePoint ? `Both months are compared up to day ${cutPrev} so a part-way month is not judged against a full one. Switch to “Full previous month” to see the whole of ${esc(prevFull)}.` : `Spending excludes the carried-over balance line. Green means better for you (less spending, more income), red means worse.`}</div>`;

        // cumulative chart
        const cumNow = [0], cumPrev = [0];
        for (let d = 1; d <= dimCur; d++) cumNow[d] = cumNow[d - 1] + spCur[d];
        for (let d = 1; d <= dimPrev; d++) cumPrev[d] = cumPrev[d - 1] + spPrev[d];
        mvChartState = { cumNow, cumPrev, dimCur, dimPrev, todayDay: cutCur, isCurrent, curLabel, prevLabel };
        mvDrawChart();
    }

    function mvNiceStep(maxVal, ticks) {
        const rough = maxVal / ticks, mag = Math.pow(10, Math.floor(Math.log10(rough))), n = rough / mag;
        return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
    }
    function mvDrawChart() {
        const st = mvChartState, host = document.getElementById('mv-chart');
        if (!st || !host) return;
        mvLastWidth = host.clientWidth;
        const W = Math.max(280, Math.round(host.clientWidth || 560)), H = 280, pl = 54, pr = 14, pt = 12, pb = 28;
        const iw = W - pl - pr, ih = H - pt - pb;
        const nowEnd = st.isCurrent ? Math.min(st.todayDay, st.dimCur) : st.dimCur;
        const days = Math.max(st.dimCur, st.dimPrev);
        const maxVal = Math.max(100, st.cumNow[nowEnd], st.cumPrev[st.dimPrev]);
        const step = mvNiceStep(maxVal, 4), tickN = Math.ceil(maxVal / step), top = tickN * step;
        const x = d => pl + ((d - 1) / Math.max(1, days - 1)) * iw;
        const y = v => pt + (1 - v / top) * ih;
        const compact = top >= 10000;
        let grid = '', xl = '';
        for (let t = 0; t <= tickN; t++) {
            const v = t * step, yy = y(v);
            grid += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${compact ? fmtCompact.format(v) : '$' + Math.round(v).toLocaleString('en-AU')}</text>`;
        }
        const every = W < 480 ? 7 : 5;
        for (let d = 1; d <= days; d++) if (d === 1 || d % every === 0 || (d === days && days % every >= 3)) xl += `<text class="mv-axis" x="${x(d).toFixed(1)}" y="${H - 8}" text-anchor="middle">${d}</text>`;
        const path = (arr, end) => { let p = ''; for (let d = 1; d <= end; d++) p += (d === 1 ? 'M' : 'L') + x(d).toFixed(1) + ',' + y(arr[d]).toFixed(1); return p; };
        const nowPath = path(st.cumNow, nowEnd), prevPath = path(st.cumPrev, st.dimPrev);
        const area = nowPath + `L${x(nowEnd).toFixed(1)},${y(0).toFixed(1)}L${x(1).toFixed(1)},${y(0).toFixed(1)}Z`;
        const endDot = (d, v, c) => `<circle class="mv-dot" cx="${x(d).toFixed(1)}" cy="${y(v).toFixed(1)}" r="5" fill="${c}"/>`;
        host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Running total of spending by day: ${esc(st.curLabel)} ends at ${esc(fmt(st.cumNow[nowEnd]))}, ${esc(st.prevLabel)} ends at ${esc(fmt(st.cumPrev[st.dimPrev]))}">
            ${grid}${xl}
            <path class="mv-area-now" d="${area}"/>
            <path class="mv-line-prev" d="${prevPath}"/>
            <path class="mv-line-now" d="${nowPath}"/>
            ${endDot(st.dimPrev, st.cumPrev[st.dimPrev], 'var(--mv-prev)')}${endDot(nowEnd, st.cumNow[nowEnd], 'var(--mv-now)')}
            <line class="mv-cross" id="mv-cross" y1="${pt}" y2="${H - pb}"/>
            <circle class="mv-dot mv-hover-dot" id="mv-hd-now" r="5" fill="var(--mv-now)"/><circle class="mv-dot mv-hover-dot" id="mv-hd-prev" r="5" fill="var(--mv-prev)"/>
            <rect x="${pl}" y="${pt}" width="${iw}" height="${ih + pb}" fill="transparent" id="mv-hit"/>
        </svg>`;
        const svg = host.querySelector('svg'), tip = document.getElementById('mv-tip'), wrap = host.parentElement;
        const cross = svg.querySelector('#mv-cross'), hdN = svg.querySelector('#mv-hd-now'), hdP = svg.querySelector('#mv-hd-prev');
        const hide = () => { tip.classList.remove('show'); cross.style.opacity = 0; hdN.style.opacity = 0; hdP.style.opacity = 0; };
        const row = (color, dash, name, val) => {
            const r = document.createElement('div'); r.className = 't-row';
            const k = document.createElement('span'); k.className = 't-key';
            const sw = document.createElement('i'); sw.className = 't-sw'; sw.style.background = color; if (dash) sw.style.opacity = 0.8;
            k.appendChild(sw); k.appendChild(document.createTextNode(name));
            const v = document.createElement('span'); v.className = 't-val'; v.textContent = val;
            r.appendChild(k); r.appendChild(v); return r;
        };
        svg.addEventListener('pointermove', e => {
            const rect = svg.getBoundingClientRect();
            const px = (e.clientX - rect.left) * (W / rect.width);
            const d = Math.min(days, Math.max(1, Math.round(((px - pl) / iw) * (days - 1) + 1)));
            const hasNow = d <= nowEnd, hasPrev = d <= st.dimPrev;
            const vn = hasNow ? st.cumNow[d] : null, vp = hasPrev ? st.cumPrev[d] : null;
            tip.textContent = '';
            const t = document.createElement('div'); t.className = 't-title'; t.textContent = 'Day ' + d; tip.appendChild(t);
            tip.appendChild(row('var(--mv-now)', false, st.curLabel, vn === null ? '—' : fmt(vn)));
            tip.appendChild(row('var(--mv-prev)', true, st.prevLabel, vp === null ? '—' : fmt(vp)));
            if (vn !== null && vp !== null) { const df = vn - vp; tip.appendChild(row('var(--text-muted)', false, 'Difference', (Math.abs(df) < 0.005 ? '' : df > 0 ? '+' : '−') + fmt(Math.abs(df)))); }
            tip.classList.add('show');
            const tw = tip.offsetWidth, xx = x(d) * (rect.width / W);
            tip.style.left = Math.min(Math.max(xx - tw / 2, 0), Math.max(0, wrap.clientWidth - tw)) + 'px';
            cross.setAttribute('x1', x(d)); cross.setAttribute('x2', x(d)); cross.style.opacity = 0.7;
            if (hasNow) { hdN.setAttribute('cx', x(d)); hdN.setAttribute('cy', y(vn)); hdN.style.opacity = 1; } else hdN.style.opacity = 0;
            if (hasPrev) { hdP.setAttribute('cx', x(d)); hdP.setAttribute('cy', y(vp)); hdP.style.opacity = 1; } else hdP.style.opacity = 0;
        });
        svg.addEventListener('pointerleave', hide);
    }
    function renderMultiYearSummary() {
        let multiYearData = [];
        let maxVal = 1000;
        allYears.forEach(yr => {
            let monthKeys = getMonthKeysOrderForYear(yr);
            let yIncome = 0, ySpend = 0, yMonths = 0;
            monthKeys.forEach(mKey => {
                if (datasets[mKey] && datasets[mKey].data) {
                    let txs = datasets[mKey].data;
                    const mi = txs.filter(t => isReportableTx(t) && (parseFloat(t.credit) || 0) > 0).reduce((acc, t) => acc + (parseFloat(t.credit) || 0), 0);
                    const ms = txs.filter(t => isReportableTx(t) && (parseFloat(t.debit) || 0) > 0).reduce((acc, t) => acc + (parseFloat(t.debit) || 0), 0);
                    yIncome += mi; ySpend += ms;
                    if (mi > 0 || ms > 0) yMonths++;   // only months that have entries count towards the monthly average
                }
            });
            let ySavings = yIncome - ySpend;
            multiYearData.push({ year: yr, income: yIncome, spend: ySpend, savings: ySavings, avgSpend: yMonths ? ySpend / yMonths : 0 });
            maxVal = Math.max(maxVal, yIncome, ySpend, Math.abs(ySavings));
        });
        const chartEl = document.getElementById('multi-year-bar-chart');
        chartEl.innerHTML = '';
        multiYearData.forEach(d => {
            let incHeight = Math.round((d.income / maxVal) * 100);
            let spdHeight = Math.round((d.spend / maxVal) * 100);
            let savHeight = Math.round((Math.max(0, d.savings) / maxVal) * 100);
            let col = document.createElement('div');
            col.className = 'bar-column';
            col.innerHTML = `
                <div class="bar-tooltip">
                    <strong>Year ${d.year}</strong><br>
                    Income: ${fmt(d.income)}<br>
                    Spend: ${fmt(d.spend)}<br>
                    Net Savings: ${fmt(d.savings)}
                </div>
                <div class="bar-group-flex">
                    <div class="bar-bar bar-income" style="height: ${incHeight}%;"></div>
                    <div class="bar-bar bar-spend" style="height: ${spdHeight}%;"></div>
                    <div class="bar-bar bar-savings" style="height: ${savHeight}%;"></div>
                </div>
                <div class="bar-label">${d.year}</div>
            `;
            chartEl.appendChild(col);
        });
        const tbody = document.getElementById('multi-year-tbody');
        tbody.innerHTML = '';
        multiYearData.forEach(d => {
            let tr = document.createElement('tr');
            let savClass = d.savings >= 0 ? 'text-success' : 'text-danger';
            tr.innerHTML = `
                <td style="font-weight: 700;">${d.year}</td>
                <td class="col-num text-success">${fmt(d.income)}</td>
                <td class="col-num text-danger">${fmt(d.spend)}</td>
                <td class="col-num ${savClass}" style="font-weight: 700;">${fmt(d.savings)}</td>
                <td class="col-num" style="color: var(--accent);">${fmt(d.avgSpend)}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    function renderAnnualSummary() {
        ensureYearDatasetsExist(selectedYear);
        let monthKeys = getMonthKeysOrderForYear(selectedYear);
        let totalIncomeAll = 0, totalSpendAll = 0, monthsWithEntries = 0;
        let monthlyDataList = [];
        let annualCatMap = {};
        monthKeys.forEach((mKey, idx) => {
            let txs = datasets[mKey] ? datasets[mKey].data || [] : [];
            let mIncome = txs.filter(t => isReportableTx(t) && (parseFloat(t.credit) || 0) > 0).reduce((acc, t) => acc + (parseFloat(t.credit) || 0), 0);
            let mSpend = txs.filter(t => isReportableTx(t) && (parseFloat(t.debit) || 0) > 0).reduce((acc, t) => acc + (parseFloat(t.debit) || 0), 0);
            totalIncomeAll += mIncome;
            totalSpendAll += mSpend;
            if (mIncome > 0 || mSpend > 0) monthsWithEntries++;
            txs.forEach(t => {
                if (!isReportableTx(t)) return;
                let dVal = parseFloat(t.debit) || 0;
                if (t.cost && dVal > 0) annualCatMap[t.cost] = (annualCatMap[t.cost] || 0) + dVal;
            });
            const shortNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            monthlyDataList.push({ name: shortNames[idx], income: mIncome, spend: mSpend, diff: mIncome - mSpend });
        });
        let netSavings = totalIncomeAll - totalSpendAll;
        let avgSpend = monthsWithEntries ? totalSpendAll / monthsWithEntries : 0;   // same rule as the dashboard and Year in Review: empty months are skipped
        document.getElementById('annual-chart-title').innerText = `Monthly Income vs Spends Performance (${selectedYear})`;
        document.getElementById('ann-total-income').innerText = `${fmt(totalIncomeAll)}`;
        document.getElementById('ann-total-spends').innerText = `${fmt(totalSpendAll)}`;
        let netEl = document.getElementById('ann-net-savings');
        netEl.innerText = `${fmt(netSavings)}`;
        netEl.className = netSavings >= 0 ? 'stat-card-value text-success' : 'stat-card-value text-danger';
        document.getElementById('ann-avg-spend').innerText = `${fmt(avgSpend)}`;
        const chartEl = document.getElementById('annual-bar-chart');
        chartEl.innerHTML = '';
        let maxVal = Math.max(...monthlyDataList.map(m => Math.max(m.income, m.spend)), 1000);
        monthlyDataList.forEach(m => {
            let incomeHeight = Math.round((m.income / maxVal) * 100);
            let spendHeight = Math.round((m.spend / maxVal) * 100);
            let col = document.createElement('div');
            col.className = 'bar-column';
            col.innerHTML = `
                <div class="bar-tooltip">
                    <strong>${m.name} ${selectedYear}</strong><br>
                    Income: ${fmt(m.income)}<br>
                    Spend: ${fmt(m.spend)}<br>
                    Diff: ${m.diff >= 0 ? '+' : ''}${fmt(m.diff)}
                </div>
                <div class="bar-group-flex">
                    <div class="bar-bar bar-income" style="height: ${incomeHeight}%;"></div>
                    <div class="bar-bar bar-spend" style="height: ${spendHeight}%;"></div>
                </div>
                <div class="bar-label">${m.name}</div>
            `;
            chartEl.appendChild(col);
        });
        let catTbody = document.getElementById('annual-categories-tbody');
        catTbody.innerHTML = '';
        Object.keys(annualCatMap).sort((a, b) => annualCatMap[b] - annualCatMap[a]).slice(0, 20).forEach((cat, index) => {
            let amt = annualCatMap[cat];
            let share = totalSpendAll > 0 ? (amt / totalSpendAll) * 100 : 0;
            let tr = document.createElement('tr');
            tr.innerHTML = `
                <td><span style="color:var(--text-muted); font-size:0.7rem; margin-right:6px;">#${index + 1}</span>${esc(cat)}</td>
                <td class="col-num">${fmt(amt)}</td>
                <td style="padding-left: 12px;">
                    <div class="progress-cell">
                        <span style="font-size:0.7rem;">${share.toFixed(1)}%</span>
                        <div class="progress-bar-bg"><div class="progress-bar-fill" style="width: ${share}%"></div></div>
                    </div>
                </td>
            `;
            catTbody.appendChild(tr);
        });
        let monthsTbody = document.getElementById('annual-months-tbody');
        monthsTbody.innerHTML = '';
        const fullMonthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        monthlyDataList.forEach((m, idx) => {
            let diffClass = m.diff >= 0 ? 'text-success' : 'text-danger';
            let diffSign = m.diff >= 0 ? '+' : '';
            let tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight: 500;">${fullMonthNames[idx]}</td>
                <td class="col-num text-success">${fmt(m.income)}</td>
                <td class="col-num text-danger">${fmt(m.spend)}</td>
                <td class="col-num ${diffClass}" style="font-weight: 700;">${diffSign}${fmt(m.diff)}</td>
            `;
            monthsTbody.appendChild(tr);
        });
    }

    function calculateMetrics() {
        const f = getMonthFinancials(activeMonthKey);
        let transactions = (datasets[activeMonthKey] && datasets[activeMonthKey].data) || [];
        let prevBal = f.opening;
        let paidCredits = f.paidIncome;
        let creditsRcvdTotal = prevBal + paidCredits;
        let debitsPaid = f.paidExpense;
        let currBal = f.currentBalance;
        let creditsRecv = f.pendingIncome;
        let debitsPay = f.pendingExpense;
        let projBal = f.projectedBalance;
        let totalCreditsAll = f.opening + f.reportIncome;
        (function txHero() {
            const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
            const unc = creditsRecv - debitsPay;
            set('tx-hero-kind', activeAcctType() === 'savings' ? 'Savings & Investing account' : 'Everyday account');
            set('tx-hero-title', activeAccountName() || 'Account');
            set('tx-hero-month', currentMonthLabel());
            const bal = document.getElementById('tx-hero-bal');
            if (bal) { bal.textContent = fmt(currBal); bal.classList.toggle('neg', currBal < 0); }
            set('tx-hero-cleared', 'Cleared total: ' + fmt(currBal));
            set('tx-hero-uncleared', 'Uncleared total: ' + (unc < 0 ? '−' : '') + fmt(Math.abs(unc)));
        })();
        document.getElementById('lbl-credits-rcvd').innerText = `${fmt(creditsRcvdTotal)}`;
        document.getElementById('lbl-debits-paid').innerText = `${fmt(debitsPaid)}`;
        const psToPayEl = document.getElementById('lbl-ps-debits-topay');
        psToPayEl.innerText = `${fmt(debitsPay)}`;
        psToPayEl.className = debitsPay > 0 ? 'text-danger' : '';
        document.getElementById('lbl-curr-bal').innerText = `${fmt(currBal)}`;
        document.getElementById('lbl-curr-bal').classList.toggle('text-danger', currBal < 0);
        const creditsRecvEl = document.getElementById('lbl-credits-recv');
        creditsRecvEl.innerText = `${fmt(creditsRecv)}`;
        creditsRecvEl.className = creditsRecv > 0 ? 'text-success' : '';
        const debitsPayEl = document.getElementById('lbl-debits-pay');
        debitsPayEl.innerText = `${fmt(debitsPay)}`;
        debitsPayEl.className = debitsPay > 0 ? 'text-danger' : '';
        document.getElementById('lbl-proj-bal').innerText = `${fmt(projBal)}`;
        document.getElementById('lbl-proj-bal').classList.toggle('text-danger', projBal < 0);
        (function carriedRow() {
            const row = document.getElementById('row-carried'), el = document.getElementById('lbl-carried');
            if (!row || !el) return;
            const c = f.carriedPending || 0;
            row.style.display = c ? '' : 'none';
            el.textContent = (c < 0 ? '−' : '+') + fmt(Math.abs(c));
        })();
        let fixedTotal = transactions.filter(t => isReportableTx(t) && t.type === 'Fixed').reduce((acc, t) => acc + (parseFloat(t.debit) || 0), 0);
        let varTotal = transactions.filter(t => isReportableTx(t) && t.type === 'Variable').reduce((acc, t) => acc + (parseFloat(t.debit) || 0), 0);
        let totalDebits = f.reportExpense;
        document.getElementById('lbl-fixed').innerText = `${fmt(fixedTotal)}`;
        document.getElementById('lbl-fixed-pct').innerText = `(${totalDebits > 0 ? ((fixedTotal/totalDebits)*100).toFixed(1) : 0}%)`;
        document.getElementById('lbl-variable').innerText = `${fmt(varTotal)}`;
        document.getElementById('lbl-variable-pct').innerText = `(${totalDebits > 0 ? ((varTotal/totalDebits)*100).toFixed(1) : 0}%)`;
        document.getElementById('lbl-total-debits').innerText = `${fmt(totalDebits)}`;
        let catMap = {};
        transactions.forEach(t => {
            if (isBudgetSpendTx(t) && t.cost && (parseFloat(t.debit) || 0) > 0) {
                catMap[t.cost] = (catMap[t.cost] || 0) + parseFloat(t.debit);
            }
        });
        let catTbody = document.getElementById('category-tbody');
        catTbody.innerHTML = '';
        Object.keys(catMap).sort((a, b) => catMap[b] - catMap[a]).forEach(cat => {
            let amt = catMap[cat];
            let baseLimit = getCategoryBudgetForMonth(cat, activeMonthKey);
            let rolloverCarryover = getCategoryRolloverCarryover(cat, activeMonthKey);
            let effectiveLimit = baseLimit + rolloverCarryover;
            let displayInfo = '';
            if (effectiveLimit > 0) {
                let pctUsed = Math.min((amt / effectiveLimit) * 100, 100);
                let isOver = amt > effectiveLimit;
                let barClass = isOver ? 'progress-bar-fill over-budget' : (pctUsed >= 80 ? 'progress-bar-fill warn' : 'progress-bar-fill');
                let rolloverLabel = rolloverCarryover > 0 ? ` (+$${rolloverCarryover.toFixed(0)} roll)` : '';
                displayInfo = `
                    <div class="progress-cell" title="Budget: ${fmt(effectiveLimit)}${rolloverLabel} (${pctUsed.toFixed(1)}%)">
                        <span style="font-size:0.7rem; color:${isOver ? 'var(--danger)' : 'var(--text-muted)'}">$${effectiveLimit.toFixed(0)}${rolloverLabel} (${pctUsed.toFixed(0)}%)</span>
                        <div class="progress-bar-bg"><div class="${barClass}" style="width: ${pctUsed}%"></div></div>
                    </div>
                `;
            } else {
                let share = totalDebits > 0 ? (amt / totalDebits) * 100 : 0;
                displayInfo = `
                    <div class="progress-cell">
                        <span style="font-size:0.7rem;">${share.toFixed(1)}%</span>
                        <div class="progress-bar-bg"><div class="progress-bar-fill" style="width: ${share}%"></div></div>
                    </div>
                `;
            }
            let tr = document.createElement('tr');
            tr.innerHTML = `
                <td><button type="button" class="cat-link" title="See every ${esc(cat)} line in Transactions"></button></td>
                <td class="col-num">${fmt(amt)}</td>
                <td style="padding-left: 12px;">${displayInfo}</td>
            `;
            const link = tr.querySelector('.cat-link');
            link.textContent = cat;
            link.onclick = () => openCategoryInLedger(cat);
            catTbody.appendChild(tr);
        });
        renderBudgetHealth(catMap, projBal, transactions);
        renderUpcomingSummary();
        renderCategoryComparison();
        let catTfoot = document.getElementById('category-tfoot');
        catTfoot.innerHTML = `
            <tr>
                <td style="font-weight: 700; color: var(--text-muted);">Total</td>
                <td class="col-num text-danger" style="font-weight: 700;">${fmt(totalDebits)}</td>
                <td style="padding-left: 12px; font-weight: 700;">100.0%</td>
            </tr>
        `;
        let creditMap = {};
        transactions.forEach(t => {
            let cVal = parseFloat(t.credit) || 0;
            if (cVal > 0 && (isRolloverTx(t) || !isInternalTransferTx(t))) {
                let cKey = t.creditCat ? t.creditCat : (t.method === 'Previous Balance' ? 'Starting Balance' : 'Other Credits');
                creditMap[cKey] = (creditMap[cKey] || 0) + cVal;
            }
        });
        let creditsTbody = document.getElementById('credits-breakdown-tbody');
        creditsTbody.innerHTML = '';
        Object.keys(creditMap).sort((a, b) => creditMap[b] - creditMap[a]).forEach(cCat => {
            let amt = creditMap[cCat];
            let share = totalCreditsAll > 0 ? (amt / totalCreditsAll) * 100 : 0;
            let tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${esc(cCat)}</td>
                <td class="col-num">${fmt(amt)}</td>
                <td style="padding-left: 12px;">
                    <div class="progress-cell">
                        <span style="font-size:0.7rem;">${share.toFixed(1)}%</span>
                        <div class="progress-bar-bg"><div class="progress-bar-fill success-fill" style="width: ${share}%"></div></div>
                    </div>
                </td>
            `;
            creditsTbody.appendChild(tr);
        });
        let creditsTfoot = document.getElementById('credits-breakdown-tfoot');
        creditsTfoot.innerHTML = `
            <tr>
                <td style="font-weight: 700; color: var(--text-muted);">Total</td>
                <td class="col-num text-success" style="font-weight: 700;">${fmt(totalCreditsAll)}</td>
                <td style="padding-left: 12px; font-weight: 700;">100.0%</td>
            </tr>
        `;
        let methodMap = {};
        transactions.forEach(t => {
            if (isReportableTx(t) && t.method && t.method !== 'Previous Balance' && (parseFloat(t.debit) || 0) > 0) {
                methodMap[t.method] = (methodMap[t.method] || 0) + parseFloat(t.debit);
            }
        });
        let methodsTbody = document.getElementById('methods-tbody');
        methodsTbody.innerHTML = '';
        let totalMethodDebits = Object.values(methodMap).reduce((a, b) => a + b, 0);
        Object.keys(methodMap).sort((a, b) => methodMap[b] - methodMap[a]).forEach(m => {
            let amt = methodMap[m];
            let share = totalMethodDebits > 0 ? (amt / totalMethodDebits) * 100 : 0;
            let tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${esc(m)}</td>
                <td class="col-num">${fmt(amt)}</td>
                <td style="padding-left: 12px;">${share.toFixed(1)}%</td>
            `;
            methodsTbody.appendChild(tr);
        });
        renderOverview();
        renderTxSummary();
    }

/* ---------- YEAR IN REVIEW ----------
   Uses the same rules as the rest of the app: income without the carried-over balance, spending = every expense line (paid or planned).
   Investments are shown on their own and left out of "biggest category" so they do not hide your real spending. */
function renderYearReview() {
    const box = document.getElementById('yr-body');
    if (!box) return;
    const yr = parseInt(selectedYear, 10);
    document.getElementById('yr-title').textContent = `${yr} in Review`;
    const months = getMonthKeysOrderForYear(yr).map((k, i) => {
        const ds = datasets[k], lines = ((ds && ds.data) || []).filter(isReportableTx);
        let earned = 0, spent = 0;
        lines.forEach(t => {
            const c = parseFloat(t.credit) || 0, d = parseFloat(t.debit) || 0;
            if (c > 0) earned += c;
            if (d > 0) spent += d;
        });
        const invested = investMonth(k).paidPutTotal;
        return { i, earned, spent, invested, net: earned - spent, has: lines.length > 0 };
    });
    const active = months.filter(m => m.has);
    document.getElementById('yr-sub').textContent = active.length ? `${active.length} month${active.length === 1 ? '' : 's'} with entries` : ' ';
    if (!active.length) { box.innerHTML = `<div class="card"><div class="empty-note">There are no transactions in ${yr} yet.</div></div>`; return; }

    const earned = active.reduce((a, m) => a + m.earned, 0), spent = active.reduce((a, m) => a + m.spent, 0), invested = active.reduce((a, m) => a + m.invested, 0);
    const left = earned - spent, rate = earned > 0 ? (left / earned) * 100 : null;
    const mFull = i => new Date(yr, i, 1).toLocaleString('en-AU', { month: 'long' });

    // categories (investments left out) and the biggest single expense
    const cats = {}; let big = null;
    getMonthKeysOrderForYear(yr).forEach((k, i) => (((datasets[k] || {}).data) || []).forEach(t => {
        if (!isReportableTx(t)) return;
        const d = parseFloat(t.debit) || 0;
        if (d <= 0 || INVEST_RE.test(t.cost || '')) return;
        const c = t.cost || 'Uncategorised';
        cats[c] = (cats[c] || 0) + d;
        if (!big || d > big.d) big = { d, desc: t.desc, date: t.date, cat: c };
    }));
    const catRows = Object.keys(cats).map(c => ({ c, v: cats[c] })).sort((a, b) => b.v - a.v);
    const catTotal = catRows.reduce((a, r) => a + r.v, 0);
    const top = catRows.slice(0, 6), topMax = Math.max(1, ...top.map(r => r.v));
    const best = active.reduce((b, m) => (m.net > b.net ? m : b), active[0]);
    const priciest = active.reduce((b, m) => (m.spent > b.spent ? m : b), active[0]);
    const inGreen = active.filter(m => m.net > 0).length;
    const avgSpend = spent / active.length;

    const hero = left >= 0
        ? `In ${yr} you earned <strong>${fmt(earned)}</strong>, spent <strong>${fmt(spent)}</strong> and kept <strong>${fmt(left)}</strong>${rate === null ? '' : ` (${rate.toFixed(1)}% of what you earned)`}.`
        : `In ${yr} you earned <strong>${fmt(earned)}</strong> and spent <strong>${fmt(spent)}</strong>, which is <strong>${fmt(-left)}</strong> more than you earned.`;
    const ins = (tone, icon, label, main, sub) => `<div class="mv-ins"><span class="mv-ins-ic ${tone}" aria-hidden="true">${icon}</span><div style="min-width:0"><small>${label}</small><strong title="${esc(main)}">${esc(main)}</strong><span class="s">${sub}</span></div></div>`;
    const stat = (label, val, desc, cls) => `<div class="stat-card"><span class="stat-card-title">${label}</span><span class="stat-card-value ${cls || ''}">${val}</span><span class="iv-desc">${esc(desc)}</span></div>`;

    const maxV = Math.max(1, ...months.map(m => Math.max(m.earned, m.spent)));
    const chart = months.map(m => {
        const tip = `${mFull(m.i)} ${yr}: earned ${fmt(m.earned)}, spent ${fmt(m.spent)}, ${m.net >= 0 ? 'kept ' + fmt(m.net) : 'overspent by ' + fmt(-m.net)}`;
        return `<div class="iv-col${best === m && m.has ? ' now' : ''}" title="${esc(tip)}" role="img" aria-label="${esc(tip)}">
            <span class="iv-bars"><span class="iv-bar out" style="height:${m.earned ? Math.max(3, (m.earned / maxV) * 100) : 0}%"></span><span class="iv-bar in" style="height:${m.spent ? Math.max(3, (m.spent / maxV) * 100) : 0}%"></span></span>
            <span class="iv-lbl">${SHORT_MONTHS[m.i]}</span></div>`;
    }).join('');

    box.innerHTML = `
        <div class="card mv-hero"><span class="mv-hero-ic ${left >= 0 ? 'down' : 'up'}" aria-hidden="true">${left >= 0 ? '▲' : '▼'}</span><div class="mv-hero-text">${hero}</div></div>
        <div class="annual-grid iv-year">
            ${stat('Earned', fmt(earned), 'All income entered this year.', 'text-success')}
            ${stat('Spent', fmt(spent), `About ${fmt(avgSpend)} a month.`)}
            ${stat('Kept', (left < 0 ? '−' : '') + fmt(Math.abs(left)), 'Earned minus spent.', left < 0 ? 'text-danger' : '')}
            ${stat('Savings rate', rate === null ? '—' : rate.toFixed(1) + '%', 'Share of your income you kept.')}
        </div>
        <div class="mv-insights yr-ins" style="margin:0 0 16px">
            ${ins('good', '🏆', 'Best month', mFull(best.i), best.net >= 0 ? `Kept ${fmt(best.net)}` : `Overspent by ${fmt(-best.net)}`)}
            ${ins('bad', '💸', 'Most spent in a month', mFull(priciest.i), fmt(priciest.spent))}
            ${ins('flat', '🛒', 'Biggest category', top.length ? top[0].c : 'None', top.length ? `${fmt(top[0].v)} · ${((top[0].v / catTotal) * 100).toFixed(0)}% of spending` : 'No spending yet')}
            ${ins('flat', '🧾', 'Biggest single expense', big ? (big.desc || big.cat) : 'None', big ? `${fmt(big.d)} on ${esc(big.date)}` : '')}
            ${ins('good', '🌱', 'Invested this year', fmt(invested), invested > 0 ? 'Shown separately from spending below' : 'Nothing put into investments')}
            ${ins(inGreen === active.length ? 'good' : 'flat', '📅', 'Months in the green', `${inGreen} of ${active.length}`, 'Months you earned more than you spent')}
        </div>
        <div class="mv-grid">
            <div class="card">
                <div class="card-header"><h2>Earned and spent by month</h2><span style="font-size:0.76rem;color:var(--text-muted)">Best month outlined</span></div>
                <div class="iv-chart" role="group" aria-label="Earned and spent by month">${chart}</div>
                <div class="mv-legend"><span><i style="border-color:var(--iv-out)"></i>Earned</span><span><i style="border-color:var(--iv-in)"></i>Spent</span></div>
            </div>
            <div class="card">
                <div class="card-header"><h2>Where the money went</h2><span style="font-size:0.76rem;color:var(--text-muted)">Top ${top.length}</span></div>
                <div class="mv-cats">${top.length ? top.map(r => `
                    <div class="mv-cat"><div class="mv-cat-top"><button type="button" class="cat-link mv-cat-name" data-open-cat="${esc(r.c)}" title="See every ${esc(r.c)} line in Transactions">${esc(r.c)}</button><span class="mv-cat-right"><span class="mv-amt flat">${((r.v / catTotal) * 100).toFixed(0)}%</span><strong>${fmt(r.v)}</strong></span></div>
                    <div class="mv-bars"><div class="mv-bar-row"><div class="mv-track"><div class="mv-fill now" style="width:${((r.v / topMax) * 100).toFixed(1)}%"></div></div></div></div></div>`).join('') : '<div class="empty-note">No spending yet.</div>'}</div>
            </div>
        </div>
        <div class="mv-note">Counts every line entered in ${yr}, paid or planned. Investments are counted in “Spent” like everywhere else in the dashboard, but they are left out of the biggest category, the category list and the biggest single expense so they do not hide your everyday spending. Clicking a category opens it in the month you were last viewing.</div>`;
}

