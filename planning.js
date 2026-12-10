window.__build = window.__build || {}; window.__build['planning.js'] = '2026-12-10-insights-help';
/* PLANNING: savings goals, subscriptions, the cash-flow forecast and the Investments page.
   Part of the Financial Movement Dashboard. Plain script (not a module): functions here are shared with the other js files. */

    function getYearNetStats(yr) {
        let income = 0, spend = 0, months = 0;
        getMonthKeysOrderForYear(yr).forEach(k => {
            const ds = datasets[k];
            ((ds && ds.data) || []).forEach(t => {
                const c = parseFloat(t.credit) || 0, d = parseFloat(t.debit) || 0;
                if (isReportableTx(t)) { if (c > 0) income += c; if (d > 0) spend += d; }
            });
            if (ds && Array.isArray(ds.data) && ds.data.some(isReportableTx)) months++;
        });
        if (!months) months = 1;
        return { net: income - spend, months, avg: (income - spend) / months };
    }

    // =========================================================================
    // SAVINGS GOALS: Modal creation/editing, monthly pace, fund moves & chart
    // =========================================================================
    let editingGoalId = null; // Holds goal id when editing an existing goal; null for new goal
    let fundingGoalId = null; // Holds goal id when adding or withdrawing funds

    // Format today's local calendar date as YYYY-MM-DD for <input type="date">
    function todayIsoLocal() {
        const d = new Date();
        const pad = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    // Project a future date by adding `monthsToAdd` months to `fromDate`
    function addMonthsIso(fromDate, monthsToAdd) {
        const base = fromDate instanceof Date ? new Date(fromDate.getTime()) : new Date();
        const wholeMonths = Math.max(0, Math.ceil(monthsToAdd));
        const target = new Date(base.getFullYear(), base.getMonth() + wholeMonths, base.getDate());
        const pad = n => String(n).padStart(2, '0');
        return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
    }

    // Turn a fractional month count into a human-readable duration (e.g. "1 year 3 months")
    function formatDurationMonths(monthsFloat) {
        const totalMonths = Math.max(1, Math.ceil(monthsFloat));
        const years = Math.floor(totalMonths / 12);
        const remMonths = totalMonths % 12;
        if (years > 0 && remMonths > 0) {
            return `${years} ${years === 1 ? 'year' : 'years'} ${remMonths} ${remMonths === 1 ? 'month' : 'months'}`;
        }
        if (years > 0) {
            return `${years} ${years === 1 ? 'year' : 'years'}`;
        }
        return `${totalMonths} ${totalMonths === 1 ? 'month' : 'months'}`;
    }

    // Calculate progress %, remaining balance, time to reach at monthly saving, and target-date pace
    function computeGoalProjection(targetVal, savedVal, monthlyVal, deadlineStr) {
        const target = Math.max(0, Number(targetVal) || 0);
        const saved = Math.max(0, Number(savedVal) || 0);
        const monthly = Math.max(0, Number(monthlyVal) || 0);
        const remaining = Math.max(0, target - saved);
        const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;

        let etaText = 'Set monthly saving';
        let finishDateText = '--';
        let exactMonths = null;

        if (target <= 0) {
            etaText = 'Set a target';
        } else if (remaining <= 0) {
            etaText = 'Reached 🎉';
            finishDateText = 'Done';
            exactMonths = 0;
        } else if (monthly > 0) {
            exactMonths = remaining / monthly;
            etaText = `~${formatDurationMonths(exactMonths)}`;
            finishDateText = toAUFormat(addMonthsIso(new Date(), exactMonths));
        }

        let targetPaceText = 'No target date';
        let targetMonthsLeft = null;
        if (deadlineStr) {
            const dl = new Date(deadlineStr + 'T00:00:00');
            if (!isNaN(dl.getTime())) {
                targetMonthsLeft = (dl - new Date()) / (1000 * 60 * 60 * 24 * 30.44);
                if (remaining <= 0) targetPaceText = 'Goal reached 🎉';
                else if (targetMonthsLeft <= 0) targetPaceText = 'Past target date';
                else targetPaceText = `${fmt(remaining / Math.max(1, Math.ceil(targetMonthsLeft)))}/mo needed`;
            }
        }

        let comparisonText = '';
        if (remaining > 0 && monthly > 0 && deadlineStr && targetMonthsLeft !== null) {
            if (targetMonthsLeft <= 0) {
                comparisonText = 'Target date has passed';
            } else if (exactMonths <= Math.max(1, Math.ceil(targetMonthsLeft))) {
                comparisonText = `On schedule for ${toAUFormat(deadlineStr)}`;
            } else {
                comparisonText = `Arrives after ${toAUFormat(deadlineStr)} target`;
            }
        }

        return {
            target, saved, monthly, remaining, pct,
            etaText, finishDateText, exactMonths,
            targetPaceText, targetMonthsLeft, comparisonText
        };
    }

    // Ensure `g.history` exists and stays in sync with `g.saved` so the mini-chart never lags
    function ensureGoalHistory(g, initialSaved) {
        const curSaved = Math.max(0, Number.isFinite(Number(initialSaved)) ? Number(initialSaved) : (Number(g.saved) || 0));
        if (!Array.isArray(g.history) || !g.history.length) {
            g.history = [
                { date: todayIsoLocal(), saved: 0, delta: 0, label: 'Start' },
                { date: todayIsoLocal(), saved: curSaved, delta: curSaved, label: 'Initial' }
            ];
            return g.history;
        }
        g.history = g.history.map((pt, idx) => ({
            date: pt && pt.date ? String(pt.date) : todayIsoLocal(),
            saved: Math.max(0, Number(pt && pt.saved) || 0),
            delta: Number.isFinite(Number(pt && pt.delta)) ? Number(pt.delta) : 0,
            label: pt && pt.label ? String(pt.label) : (idx === 0 ? 'Start' : 'Update')
        }));
        const last = g.history[g.history.length - 1];
        if (Math.abs(last.saved - curSaved) > 0.001) {
            const diff = curSaved - last.saved;
            if (last.date === todayIsoLocal()) {
                last.saved = curSaved;
                last.delta = (Number(last.delta) || 0) + diff;
                last.label = `${diff >= 0 ? '+' : '-'}${fmt(Math.abs(diff))}`;
            } else {
                g.history.push({
                    date: todayIsoLocal(),
                    saved: curSaved,
                    delta: diff,
                    label: `${diff >= 0 ? '+' : '-'}${fmt(Math.abs(diff))}`
                });
            }
        }
        return g.history;
    }

    // Record a balance snapshot in `g.history` whenever funds are added/withdrawn or saved changes
    function recordGoalSnapshot(g, newSaved, dateStr, delta, label) {
        // g.saved has usually just been changed, so rebuild a missing history from the balance BEFORE this change;
        // otherwise the earlier point is overwritten with the new balance and the chart shows the wrong history
        const hist = (Array.isArray(g.history) && g.history.length) ? g.history : ensureGoalHistory(g, Math.max(0, (Number(newSaved) || 0) - (Number(delta) || 0)));
        const dt = dateStr || todayIsoLocal();
        const val = Math.max(0, Number(newSaved) || 0);
        const dVal = Number.isFinite(Number(delta)) ? Number(delta) : 0;
        const last = hist[hist.length - 1];
        if (last && last.date === dt && Math.abs(dVal) < 0.001) {
            last.saved = val;
            if (label) last.label = label;
        } else {
            hist.push({ date: dt, saved: val, delta: dVal, label: label || '' });
        }
        if (hist.length > 30) g.history = hist.slice(hist.length - 30);
    }

    // Refresh live numbers inside the New/Edit Goal modal as inputs change
    function updateGoalModalPreview() {
        const target = Math.max(0, parseFloat(document.getElementById('gm-target')?.value) || 0);
        const saved = Math.max(0, parseFloat(document.getElementById('gm-saved')?.value) || 0);
        const monthly = Math.max(0, parseFloat(document.getElementById('gm-monthly')?.value) || 0);
        const deadline = document.getElementById('gm-deadline')?.value || '';
        const proj = computeGoalProjection(target, saved, monthly, deadline);

        const pctEl = document.getElementById('gm-prev-pct');
        const remEl = document.getElementById('gm-prev-rem');
        const etaEl = document.getElementById('gm-prev-eta');
        const finishEl = document.getElementById('gm-prev-finish');
        const paceEl = document.getElementById('gm-prev-pace');

        if (pctEl) pctEl.textContent = `${proj.pct.toFixed(0)}%`;
        if (remEl) remEl.textContent = fmt(proj.remaining);
        if (etaEl) etaEl.textContent = proj.etaText;
        if (finishEl) finishEl.textContent = proj.finishDateText;
        if (paceEl) paceEl.textContent = proj.targetPaceText;
    }

    // Open New Goal modal (goalId = null) or Edit Goal modal (goalId provided)
    function openGoalModal(goalId = null) {
        const modal = document.getElementById('goal-modal');
        if (!modal) return;
        const g = goalId ? savingsGoals.find(x => x.id === goalId) : null;
        editingGoalId = g ? g.id : null;

        document.getElementById('goal-modal-title').textContent = g ? 'Edit Goal' : 'New Goal';
        document.getElementById('gm-save-btn').textContent = g ? 'Update Goal' : 'Save Goal';
        document.getElementById('gm-name').value = g ? (g.name || '') : '';
        document.getElementById('gm-target').value = g && Number(g.target) > 0 ? g.target : '';
        document.getElementById('gm-saved').value = g ? (Number(g.saved) || 0) : '';
        document.getElementById('gm-monthly').value = g && Number(g.monthlyContribution) > 0 ? g.monthlyContribution : '';
        document.getElementById('gm-deadline').value = g ? (g.deadline || '') : '';

        updateGoalModalPreview();
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('gm-name')?.focus(), 30);
    }

    function closeGoalModal() {
        const modal = document.getElementById('goal-modal');
        if (modal) modal.style.display = 'none';
        editingGoalId = null;
    }

    // Save either a newly created goal or edits to an existing goal
    function saveGoalFromModal() {
        const name = document.getElementById('gm-name').value.trim();
        const target = parseFloat(document.getElementById('gm-target').value) || 0;
        const saved = Math.max(0, parseFloat(document.getElementById('gm-saved').value) || 0);
        const monthlyContribution = Math.max(0, parseFloat(document.getElementById('gm-monthly').value) || 0);
        const deadline = document.getElementById('gm-deadline').value || '';

        if (!name || target <= 0) {
            showToast('Enter a goal name and a target above $0', true);
            return;
        }

        if (editingGoalId) {
            const g = savingsGoals.find(x => x.id === editingGoalId);
            if (!g) return;
            const prevSaved = Number(g.saved) || 0;
            const diff = saved - prevSaved;
            g.name = name;
            g.target = target;
            g.saved = saved;
            g.monthlyContribution = monthlyContribution;
            g.deadline = deadline;
            if (Math.abs(diff) > 0.001) {
                recordGoalSnapshot(g, saved, todayIsoLocal(), diff, `${diff >= 0 ? '+' : '-'}${fmt(Math.abs(diff))}`);
            } else {
                ensureGoalHistory(g, saved);
            }
            renderGoals();
            saveToSupabase();
            closeGoalModal();
            showToast(`Goal "${name}" updated`);
        } else {
            const newGoal = {
                id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                name,
                target,
                saved,
                monthlyContribution,
                deadline,
                history: [
                    { date: todayIsoLocal(), saved: 0, delta: 0, label: 'Start' },
                    { date: todayIsoLocal(), saved, delta: saved, label: 'Created' }
                ]
            };
            savingsGoals.push(newGoal);
            renderGoals();
            saveToSupabase();
            closeGoalModal();
            showToast(`Goal "${name}" added`);
        }
    }

    // Update live balance preview in the Add/Withdraw Funds modal
    function updateGoalFundPreview() {
        const g = fundingGoalId ? savingsGoals.find(x => x.id === fundingGoalId) : null;
        const curr = g ? (Number(g.saved) || 0) : 0;
        const target = g ? (Number(g.target) || 0) : 0;
        const mode = document.getElementById('gfm-mode')?.value || 'add';
        const amt = Math.max(0, parseFloat(document.getElementById('gfm-amount')?.value) || 0);
        const after = mode === 'withdraw' ? Math.max(0, curr - amt) : Math.max(0, curr + amt);
        const pct = target > 0 ? Math.min(100, (after / target) * 100) : 0;

        const currEl = document.getElementById('gfm-prev-curr');
        const afterEl = document.getElementById('gfm-prev-after');
        const pctEl = document.getElementById('gfm-prev-pct');
        const noteEl = document.getElementById('gfm-prev-note');
        const btnEl = document.getElementById('gfm-save-btn');

        if (currEl) currEl.textContent = fmt(curr);
        if (afterEl) {
            afterEl.textContent = fmt(after);
            afterEl.className = mode === 'withdraw' ? 'text-danger' : 'text-success';
        }
        if (pctEl) pctEl.textContent = `${pct.toFixed(0)}% of target`;
        if (btnEl) btnEl.textContent = mode === 'withdraw' ? 'Withdraw Funds' : 'Add Funds';
        if (noteEl) {
            noteEl.textContent = mode === 'withdraw'
                ? 'Subtracts from your saved balance (never below $0.00) and updates the progress chart.'
                : 'Adds to your saved balance and updates the progress chart.';
        }
    }

    // Open the Add/Withdraw Funds modal for a specific goal
    function openGoalFundModal(goalId, defaultMode = 'add') {
        const modal = document.getElementById('goal-fund-modal');
        const g = savingsGoals.find(x => x.id === goalId);
        if (!modal || !g) return;
        fundingGoalId = g.id;

        document.getElementById('goal-fund-modal-title').textContent = `Manage Funds — ${g.name}`;
        document.getElementById('gfm-goal-sub').textContent = `Target: ${fmt(Number(g.target) || 0)} · Currently saved: ${fmt(Number(g.saved) || 0)}`;
        document.getElementById('gfm-mode').value = defaultMode === 'withdraw' ? 'withdraw' : 'add';
        document.getElementById('gfm-amount').value = '';
        document.getElementById('gfm-date').value = todayIsoLocal();

        updateGoalFundPreview();
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('gfm-amount')?.focus(), 30);
    }

    function closeGoalFundModal() {
        const modal = document.getElementById('goal-fund-modal');
        if (modal) modal.style.display = 'none';
        fundingGoalId = null;
    }

    // Apply fund addition/withdrawal, log a chart point, and persist to cloud
    function saveGoalFundFromModal() {
        if (!fundingGoalId) return;
        const g = savingsGoals.find(x => x.id === fundingGoalId);
        if (!g) return;
        const mode = document.getElementById('gfm-mode')?.value || 'add';
        const amt = parseFloat(document.getElementById('gfm-amount')?.value) || 0;
        const dt = document.getElementById('gfm-date')?.value || todayIsoLocal();

        if (!isFinite(amt) || amt <= 0) {
            showToast('Enter an amount above $0', true);
            return;
        }

        const prevSaved = Number(g.saved) || 0;
        const nextSaved = mode === 'withdraw' ? Math.max(0, prevSaved - amt) : Math.max(0, prevSaved + amt);
        const actualDelta = nextSaved - prevSaved;
        const label = actualDelta >= 0 ? `+${fmt(actualDelta)}` : `-${fmt(Math.abs(actualDelta))}`;

        g.saved = nextSaved;
        recordGoalSnapshot(g, nextSaved, dt, actualDelta, label);
        renderGoals();
        saveToSupabase();
        closeGoalFundModal();
        showToast(`${mode === 'withdraw' ? 'Withdrew' : 'Added'} ${fmt(Math.abs(actualDelta))} ${mode === 'withdraw' ? 'from' : 'to'} "${g.name}"` + (mode === 'withdraw' && Math.abs(actualDelta) < amt - 0.005 ? ' (only that much was saved)' : ''));
    }

    function contributeToGoal(id) {
        openGoalFundModal(id, 'add');
    }

    // Render the monthly saving time-to-goal block inside a goal card
    function buildGoalProjectionBoxHtml(g, proj) {
        const monthlyLabel = proj.monthly > 0 ? `${fmt(proj.monthly)}/mo` : 'No monthly saving set';
        let detailText = 'Edit goal to set a monthly saving amount';
        if (proj.remaining <= 0) {
            detailText = 'Target reached';
        } else if (proj.monthly > 0) {
            detailText = `Est. finish ${proj.finishDateText}${proj.comparisonText ? ' · ' + proj.comparisonText : ''}`;
        }
        return `
            <div class="goal-pace-box">
                <div class="goal-pace-top">
                    <span>At ${esc(monthlyLabel)}</span>
                    <strong>${esc(proj.etaText)}</strong>
                </div>
                <div class="goal-pace-sub">${esc(detailText)}</div>
            </div>
        `;
    }

    // Render an inline SVG savings progress chart using `g.history` with scaled Y-axis ticks
    function buildGoalMiniChartHtml(g) {
        const target = Math.max(0, Number(g.target) || 0);
        const saved = Math.max(0, Number(g.saved) || 0);
        const hist = ensureGoalHistory(g, saved);

        const pts = hist.map((p, i) => ({
            date: p.date || todayIsoLocal(),
            val: Math.max(0, Number(p.saved) || 0),
            label: p.label || '',
            idx: i
        }));
        if (pts.length === 1) {
            pts.unshift({ date: pts[0].date, val: 0, label: 'Start', idx: -1 });
        }

        const maxObserved = Math.max(saved, ...pts.map(p => p.val), 0);
        const minObserved = Math.min(0, saved, ...pts.map(p => p.val));
        let topScale = maxObserved > 0 ? maxObserved * 1.15 : (target > 0 ? target : 100);
        if (target > 0 && target <= maxObserved * 1.35) {
            topScale = Math.max(topScale, target * 1.05);
        }
        const span = Math.max(1, topScale - minObserved);

        const W = 320, H = 74, padX = 6, padY = 8;
        const innerW = W - padX * 2;
        const innerH = H - padY * 2;

        const yForVal = v => {
            const ratio = Math.max(0, Math.min(1, (v - minObserved) / span));
            return Number((padY + innerH - ratio * innerH).toFixed(1));
        };

        const coords = pts.map((p, i) => {
            const x = pts.length <= 1 ? padX + innerW / 2 : padX + (i / (pts.length - 1)) * innerW;
            return { x: Number(x.toFixed(1)), y: yForVal(p.val), val: p.val, date: p.date, label: p.label };
        });

        const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
        const baseY = padY + innerH;
        const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${baseY} L ${coords[0].x} ${baseY} Z`;
        const targetY = target > 0 && target <= topScale ? yForVal(target) : null;

        const moveCount = Math.max(0, hist.length - 1);
        const lastPt = coords[coords.length - 1];
        const firstDate = pts[0]?.date ? toAUFormat(pts[0].date) : '';
        const lastDate = pts[pts.length - 1]?.date ? toAUFormat(pts[pts.length - 1].date) : '';

        return `
            <div class="goal-chart-box">
                <div class="goal-chart-head">
                    <span>Savings Progress</span>
                    <span>${moveCount} ${moveCount === 1 ? 'entry' : 'entries'}</span>
                </div>
                <div class="goal-chart-scale">
                    <div class="goal-chart-y">
                        <span>${fmt(topScale)}</span>
                        <span>${fmt(minObserved + span / 2)}</span>
                        <span>${fmt(minObserved)}</span>
                    </div>
                    <svg class="goal-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Savings progress chart for ${esc(g.name)}">
                        <line x1="${padX}" y1="${padY + innerH * 0.5}" x2="${W - padX}" y2="${padY + innerH * 0.5}" stroke="currentColor" stroke-opacity="0.12" stroke-width="1" />
                        ${targetY !== null ? `<line x1="${padX}" y1="${targetY}" x2="${W - padX}" y2="${targetY}" stroke="var(--success)" stroke-opacity="0.65" stroke-dasharray="4 3" stroke-width="1.2" />` : ''}
                        <path d="${areaPath}" fill="var(--accent)" fill-opacity="0.18"></path>
                        <path d="${linePath}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>
                        ${coords.map((c, idx) => {
                            const isLast = idx === coords.length - 1;
                            return `<circle cx="${c.x}" cy="${c.y}" r="${isLast ? '4' : '3'}" fill="${isLast ? 'var(--success)' : 'var(--accent)'}" stroke="var(--surface)" stroke-width="1.2"><title>${esc(toAUFormat(c.date))}: ${fmt(c.val)}${c.label ? ' (' + esc(c.label) + ')' : ''}</title></circle>`;
                        }).join('')}
                    </svg>
                </div>
                <div class="goal-chart-axis">
                    <span>${esc(firstDate)}</span>
                    <span>Latest: ${fmt(lastPt ? lastPt.val : saved)}</span>
                    <span>${esc(lastDate)}</span>
                </div>
            </div>
        `;
    }

    async function deleteGoal(id) {
        const g = savingsGoals.find(x => x.id === id);
        if (!g || !await uiConfirm(`Delete goal "${g.name}"?`, { title: 'Delete goal', okText: 'Delete', danger: true })) return;
        savingsGoals = savingsGoals.filter(x => x.id !== id);
        renderGoals();
        saveToSupabase();
    }

    // Render all savings goal cards, monthly pace projections, progress charts, and top stats
    function renderGoals() {
        const list = document.getElementById('goals-list');
        if (!list) return;
        const stats = getYearNetStats(selectedYear);
        let totalTarget = 0, totalSaved = 0, totalNeeded = 0;
        list.innerHTML = '';
        if (!savingsGoals.length) {
            list.innerHTML = '<div class="empty-goals">No goals yet. Click <strong>+ Add Goal</strong> above to create an emergency fund, holiday, or deposit goal.</div>';
        }
        savingsGoals.forEach(g => {
            const proj = computeGoalProjection(g.target, g.saved, g.monthlyContribution, g.deadline);
            totalTarget += proj.target;
            totalSaved += Math.min(proj.saved, proj.target);

            let chip = '<span class="chip">No target date</span>';
            let deadlineText = '';
            if (g.deadline) {
                deadlineText = `Target date ${toAUFormat(g.deadline)}`;
                if (proj.remaining <= 0) { chip = '<span class="chip chip-ok">Goal reached 🎉</span>'; }
                else if (proj.targetMonthsLeft !== null && proj.targetMonthsLeft <= 0) { chip = '<span class="chip chip-bad">Past target date</span>'; }
                else if (proj.targetMonthsLeft !== null) {
                    const needed = proj.remaining / Math.max(1, Math.ceil(proj.targetMonthsLeft));
                    totalNeeded += needed;
                    chip = `<span class="chip">Need ${fmt(needed)}/month</span>`;
                }
            } else if (proj.remaining <= 0) {
                chip = '<span class="chip chip-ok">Goal reached 🎉</span>';
            }

            const card = document.createElement('div');
            card.className = 'goal-card';
            card.innerHTML = `
                <div class="goal-top">
                    <span class="goal-name">${esc(g.name)}</span>
                    <span class="goal-pct">${proj.pct.toFixed(0)}%</span>
                </div>
                <div class="progress-bar-bg"><div class="progress-bar-fill ${proj.remaining <= 0 ? 'success-fill' : ''}" style="width: ${proj.pct}%"></div></div>
                <div class="goal-amounts"><span>${fmt(proj.saved)} saved</span><span>of ${fmt(proj.target)}</span></div>
                ${buildGoalProjectionBoxHtml(g, proj)}
                ${buildGoalMiniChartHtml(g)}
                <div class="goal-meta">${chip}<span>${esc(deadlineText)}</span></div>
                <div class="goal-actions">
                    <button class="btn" style="padding: 5px 10px; font-size: 0.75rem;" data-id="${esc(g.id)}" onclick="openGoalFundModal(this.dataset.id, 'add')">+ Add funds</button>
                    <button class="btn-secondary" style="padding: 5px 10px; font-size: 0.75rem;" data-id="${esc(g.id)}" onclick="openGoalFundModal(this.dataset.id, 'withdraw')" title="Withdraw funds">− Withdraw</button>
                    <button class="btn-secondary" data-id="${esc(g.id)}" onclick="openGoalModal(this.dataset.id)" title="Edit goal">✏️ Edit</button>
                    <button class="btn-danger" data-id="${esc(g.id)}" onclick="deleteGoal(this.dataset.id)" title="Delete goal">✕</button>
                </div>
            `;
            list.appendChild(card);
        });
        document.getElementById('goals-total-saved').innerText = fmt(totalSaved);
        document.getElementById('goals-total-target').innerText = fmt(totalTarget);
        document.getElementById('goals-needed').innerText = fmt(totalNeeded);
        document.getElementById('goals-avg-title').innerText = `Avg Net Savings / Month (${selectedYear})`;
        const avgEl = document.getElementById('goals-avg');
        avgEl.innerText = fmt(stats.avg);
        avgEl.className = 'stat-card-value ' + (stats.avg >= 0 ? 'text-success' : 'text-danger');
        const status = document.getElementById('goals-status');
        if (!savingsGoals.length) { status.className = 'chip'; status.innerText = 'No goals yet'; }
        else if (totalNeeded <= 0) { status.className = 'chip chip-ok'; status.innerText = 'Nothing due right now'; }
        else if (stats.avg >= totalNeeded) { status.className = 'chip chip-ok'; status.innerText = 'On track: your average savings cover these goals'; }
        else { status.className = 'chip chip-bad'; status.innerText = `Shortfall of ${fmt(totalNeeded - stats.avg)} per month`; }
    }

    function addMonthsClamped(d, n) {
        const day = d.getDate();
        const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
        const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
        r.setDate(Math.min(day, last));
        return r;
    }
    function subOccurrence(sub, k) {
        const a = parseIso(sub.nextDue);
        if (!a) return null;
        switch (sub.cycle) {
            case 'weekly': return addDays(a, 7 * k);
            case 'fortnightly': return addDays(a, 14 * k);
            case 'quarterly': return addMonthsClamped(a, 3 * k);
            case 'yearly': return addMonthsClamped(a, 12 * k);
            default: return addMonthsClamped(a, k);
        }
    }
    function subOccurrencesBetween(sub, from, to) {
        const out = [];
        for (let k = 0; k < 4000; k++) {
            const d = subOccurrence(sub, k);
            if (!d || d > to) break;
            if (d >= from) out.push(d);
        }
        return out;
    }
    function subNextOccurrence(sub, from) {
        for (let k = 0; k < 4000; k++) {
            const d = subOccurrence(sub, k);
            if (!d) return null;
            if (d >= from) return d;
        }
        return null;
    }
    function subMonthlyCost(sub) {
        const c = SUB_CYCLES[sub.cycle] || SUB_CYCLES.monthly;
        return (Number(sub.amount) || 0) * c.perYear / 12;
    }

    // A bill that is in Schedules takes priority over the same-named bill in Subscriptions, so it is only counted once.
    function scheduleCoversSub(sub) {
        const nm = String(sub.name || '').toLowerCase().trim();
        return !!nm && schedules.some(sc => sc.active !== false && sc.kind === 'out' && String(sc.name || '').toLowerCase().trim() === nm);
    }
    // true when the ledger already holds this schedule's occurrence (same name and amount, near that date), paid or not
    function ledgerFindScheduleOccurrence(sc, occ) {
        const names = [String(sc.name || '').toLowerCase().trim(), String(sc.payee || '').toLowerCase().trim()].filter(Boolean);
        if (!names.length || !occ) return null;
        const tol = { weekly: 3, fortnightly: 6, monthly: 12, quarterly: 40, yearly: 150, once: 12 }[sc.cycle] || 12;
        const out = sc.kind !== 'in';
        for (let off = -1; off <= 1; off++) {
            const md = new Date(occ.getFullYear(), occ.getMonth() + off, 1);
            const ds = datasets[monthKeyOfDate(md)];
            if (!ds || !Array.isArray(ds.data)) continue;
            const hit = ds.data.find(t => {
                if (isRolloverTx(t) || t.xferFrom) return false;
                // A transfer schedule can only be satisfied by an explicitly linked transfer
                // to its exact destination. Legacy/unlinked transfer-looking rows are ambiguous
                // and must never suppress a scheduled transfer.
                const tIsTr = !!(t.xfer && t.xfer.to) || String(t.cost || '').trim().toLowerCase() === 'transfer out';   // the Method text is free typing ("Transfer" often just means paid by bank transfer), so it is not used to tell real transfers apart
                if (sc.kind === 'transfer') {
                    if (!sc.toAccount || !t.xfer || t.xfer.to !== sc.toAccount) return false;
                } else if (tIsTr || t.xfer || t.xferFrom) return false;
                const td = String(t.desc || '').toLowerCase().trim();
                if (!names.includes(td)) return false;
                if (Math.abs((parseFloat(out ? t.debit : t.credit) || 0) - Math.abs(Number(sc.amount) || 0)) > 0.005) return false;
                const dt = parseTxDate(t.date);
                return dt ? Math.abs(daysBetween(dt, occ)) <= tol : false;
            });
            if (hit) return hit;
        }
        return null;
    }
    function ledgerHasScheduleOccurrence(sc, occ) { return !!ledgerFindScheduleOccurrence(sc, occ); }

    function ledgerHasSubOccurrence(sub, occ) {
        const nm = String(sub.name || '').toLowerCase().trim();
        if (!nm) return false;
        const tol = (SUB_CYCLES[sub.cycle] || SUB_CYCLES.monthly).tol;
        for (let off = -1; off <= 1; off++) {
            const md = new Date(occ.getFullYear(), occ.getMonth() + off, 1);
            const ds = datasets[monthKeyOfDate(md)];
            if (!ds || !Array.isArray(ds.data)) continue;
            const hit = ds.data.some(t => {
                if (isRolloverTx(t) || !((parseFloat(t.debit) || 0) > 0)) return false;
                const td = String(t.desc || '').toLowerCase().trim();
                if (!td || !(td.includes(nm) || (td.length >= 3 && nm.includes(td)))) return false;
                const dt = parseTxDate(t.date);
                return dt ? Math.abs(daysBetween(dt, occ)) <= tol : false;
            });
            if (hit) return true;
        }
        return false;
    }

    function buildForecast(days) {
        const today = startOfToday();
        const yr = String(today.getFullYear());
        if (!allYears.includes(yr)) return null;
        if (!datasets[monthKeyOfDate(today)]) ensureYearDatasetsExist(yr);
        const cur = datasets[monthKeyOfDate(today)];
        if (!cur) return null;
        const end = addDays(today, days);
        let start = 0;
        cur.data.forEach(t => {
            const c = parseFloat(t.credit) || 0, d = parseFloat(t.debit) || 0;
            if (isRolloverTx(t) || txIsPaid(t)) start += c - d;
        });
        const events = [];
        for (let off = -6; off <= 4; off++) {
            const md = new Date(today.getFullYear(), today.getMonth() + off, 1);
            const ds = datasets[monthKeyOfDate(md)];
            if (!ds || !Array.isArray(ds.data)) continue;
            ds.data.forEach(t => {
                if (isRolloverTx(t) || txIsPaid(t)) return;
                const amt = (parseFloat(t.credit) || 0) - (parseFloat(t.debit) || 0);
                if (!amt) return;
                const dt = parseTxDate(t.date) || (off === 0 ? today : md);
                const overdue = dt < today;
                const when = overdue ? today : dt;
                if (when > end) return;
                events.push({ date: when, desc: t.desc || '(no description)', amount: amt, source: 'Ledger', overdue, cat: t.cost || t.creditCat || '' });
            });
        }
        subscriptions.forEach(sub => {
            if (!sub.active || scheduleCoversSub(sub)) return;
            subOccurrencesBetween(sub, today, end).forEach(d => {
                if (ledgerHasSubOccurrence(sub, d)) return;
                events.push({ date: d, desc: sub.name, amount: -Math.abs(Number(sub.amount) || 0), source: 'Subscription', overdue: false, cat: sub.category || '' });
            });
        });
        schedules.forEach(sc => {
            if (sc.active === false || !(Number(sc.amount) > 0)) return;
            const sign = sc.kind === 'in' ? 1 : -1;
            let cursor = { nextDate: sc.nextDate, cycle: sc.cycle, anchor: sc.anchor };
            for (let guard = 0; guard < 200; guard++) {
                const d = parseIso(cursor.nextDate);
                if (!d || d > end) break;
                const overdue = d < today;
                if (!ledgerHasScheduleOccurrence(sc, d)) events.push({ date: overdue ? today : d, desc: sc.name, amount: sign * Math.abs(Number(sc.amount)), source: 'Schedule', overdue, cat: sc.category || '' });
                const nx = schedNextDate(cursor);
                if (!nx) break;
                cursor.nextDate = isoDate(nx);
            }
        });
        events.sort((a, b) => (a.date - b.date) || (a.amount - b.amount));
        const series = [];
        let balCents = moneyCents(start), ei = 0;
        for (let i = 0; i <= days; i++) {
            const flows = [];
            while (ei < events.length && daysBetween(today, events[ei].date) <= i) {
                balCents += moneyCents(events[ei].amount);
                balCents = moneyCents(centsMoney(balCents));
                events[ei].after = centsMoney(balCents);
                flows.push(events[ei]);
                ei++;
            }
            series.push({ date: addDays(today, i), balance: centsMoney(balCents), flows });
        }
        let low = series[0];
        series.forEach(p => { if (p.balance < low.balance) low = p; });
        return {
            today, end, days, start, events, series, low,
            endBalance: series[series.length - 1].balance,
            firstNeg: series.find(p => p.balance < 0) || null,
            totalIn: events.filter(e => e.amount > 0).reduce((a, e) => a + e.amount, 0),
            totalOut: events.filter(e => e.amount < 0).reduce((a, e) => a + e.amount, 0)
        };
    }

    function setForecastDays(n) {
        forecastDays = n;
        document.querySelectorAll('#fc-pills .pill').forEach(p => p.classList.toggle('active', Number(p.dataset.days) === n));
        renderForecast();
    }

    function buildForecastSvg(f) {
        const W = 900, H = 300, pl = 66, pr = 18, pt = 16, pb = 30;
        const iw = W - pl - pr, ih = H - pt - pb;
        const vals = f.series.map(p => p.balance);
        let minV = Math.min(0, ...vals), maxV = Math.max(0, ...vals);
        if (maxV === minV) maxV = minV + 1;
        const pad = (maxV - minV) * 0.08;
        if (minV < 0) minV -= pad;
        maxV += pad;
        const rough = (maxV - minV) / 4;
        const mag = Math.pow(10, Math.floor(Math.log10(rough)));
        const norm = rough / mag;
        const tickStep = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
        minV = Math.floor(minV / tickStep) * tickStep;
        maxV = Math.ceil(maxV / tickStep) * tickStep;
        const n = Math.max(1, f.series.length - 1);
        const x = i => pl + (i / n) * iw;
        const y = v => pt + (1 - (v - minV) / (maxV - minV)) * ih;
        const y0 = y(0);
        let grid = '', ylab = '';
        for (let v = minV; v <= maxV + tickStep / 2; v += tickStep) {
            v = Math.round(v / tickStep) * tickStep;
            grid += `<line class="fc-grid-line" x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`;
            ylab += `<text class="fc-axis-text" x="${pl - 10}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${fmtCompact.format(v)}</text>`;
        }
        const zero = minV < 0 ? `<line class="fc-zero-line" x1="${pl}" x2="${W - pr}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}"/>` : '';
        let xlab = '';
        const step = Math.max(1, Math.ceil(n / 6));
        for (let i = 0; i <= n; i += step) {
            xlab += `<text class="fc-axis-text" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : 'middle'}">${i === 0 ? 'Today' : fmtDay(f.series[i].date)}</text>`;
        }
        let d = `M${x(0).toFixed(1)},${y(vals[0]).toFixed(1)}`;
        for (let i = 1; i <= n; i++) d += ` L${x(i).toFixed(1)},${y(vals[i - 1]).toFixed(1)} L${x(i).toFixed(1)},${y(vals[i]).toFixed(1)}`;
        const area = `${d} L${x(n).toFixed(1)},${y0.toFixed(1)} L${x(0).toFixed(1)},${y0.toFixed(1)} Z`;
        let hover = '', dots = '';
        const bw = iw / n;
        f.series.forEach((p, i) => {
            hover += `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${pt}" width="${bw.toFixed(1)}" height="${ih}" fill="transparent"><title>${esc(fmtDayLong(p.date))} — balance ${esc(fmt(p.balance))}</title></rect>`;
            if (p.flows.length) {
                const net = p.flows.reduce((a, e) => a + e.amount, 0);
                const tip = p.flows.map(e => `${e.desc}: ${signedMoney(e.amount)}`).join('\n');
                dots += `<circle class="fc-dot ${net >= 0 ? 'in' : 'out'}" cx="${x(i).toFixed(1)}" cy="${y(p.balance).toFixed(1)}" r="4.5"><title>${esc(fmtDayLong(p.date))}\n${esc(tip)}\nBalance after: ${esc(fmt(p.balance))}</title></circle>`;
            }
        });
        const li = f.series.indexOf(f.low);
        const lowMark = li >= 0 ? `<circle class="fc-low-ring" cx="${x(li).toFixed(1)}" cy="${y(f.low.balance).toFixed(1)}" r="8"/><text class="fc-low-label" x="${Math.min(Math.max(x(li), pl + 14), W - pr - 14).toFixed(1)}" y="${(y(f.low.balance) - 14).toFixed(1)}" text-anchor="middle">Low ${esc(fmtCompact.format(f.low.balance))}</text>` : '';
        return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected balance over the next ${f.days} days">
            <defs>
                <linearGradient id="fcAreaPos" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color: var(--accent); stop-opacity: 0.38"/><stop offset="100%" style="stop-color: var(--accent); stop-opacity: 0.02"/></linearGradient>
                <linearGradient id="fcAreaNeg" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" style="stop-color: var(--danger); stop-opacity: 0.4"/><stop offset="100%" style="stop-color: var(--danger); stop-opacity: 0.03"/></linearGradient>
                <clipPath id="fcAbove"><rect x="0" y="0" width="${W}" height="${Math.max(0, y0).toFixed(1)}"/></clipPath>
                <clipPath id="fcBelow"><rect x="0" y="${y0.toFixed(1)}" width="${W}" height="${Math.max(0, H - y0).toFixed(1)}"/></clipPath>
            </defs>
            ${grid}${ylab}${xlab}
            <path d="${area}" fill="url(#fcAreaPos)" clip-path="url(#fcAbove)"/>
            <path d="${area}" fill="url(#fcAreaNeg)" clip-path="url(#fcBelow)"/>
            ${zero}
            <path class="fc-line pos" d="${d}" clip-path="url(#fcAbove)"/>
            <path class="fc-line neg" d="${d}" clip-path="url(#fcBelow)"/>
            ${hover}${dots}${lowMark}
        </svg>`;
    }

    function renderForecast() {
        const chart = document.getElementById('forecast-chart');
        if (!chart) return;
        const f = buildForecast(forecastDays);
        const banner = document.getElementById('fc-banner');
        if (!f) {
            chart.innerHTML = '<div class="empty-note">Forecast is only available for years that exist in the dashboard.</div>';
            banner.style.display = 'none';
            return;
        }
        banner.style.display = 'flex';
        const setVal = (id, v, colorize) => {
            const el = document.getElementById(id);
            el.innerText = fmt(v);
            if (colorize) el.classList.toggle('text-danger', v < 0);
        };
        setVal('fc-today', f.start, true);
        document.getElementById('fc-end-title').innerText = `Balance in ${f.days} Days`;
        setVal('fc-end', f.endBalance, true);
        const delta = f.endBalance - f.start;
        document.getElementById('fc-end-sub').innerText = `${delta >= 0 ? 'Up' : 'Down'} ${fmt(Math.abs(delta))} from today`;
        setVal('fc-low', f.low.balance, true);
        document.getElementById('fc-low-date').innerText = f.low.date.getTime() === f.today.getTime() ? 'Right now' : fmtDayLong(f.low.date);
        setVal('fc-safe', Math.max(0, f.low.balance), false);
        const overdue = f.events.filter(e => e.overdue).length;
        const overdueNote = overdue ? ` ${overdue} overdue pending item${overdue > 1 ? 's are' : ' is'} counted as due today.` : '';
        if (f.firstNeg) {
            banner.className = 'fc-banner bad';
            banner.innerText = `⚠️ Your balance is projected to go below $0 on ${fmtDayLong(f.firstNeg.date)} (lowest: ${fmt(f.low.balance)}). Move a bill or top up before then.${overdueNote}`;
        } else if (f.low.balance < 100) {
            banner.className = 'fc-banner warn';
            banner.innerText = `⚡ Tight: your balance drops to ${fmt(f.low.balance)} on ${fmtDayLong(f.low.date)}.${overdueNote}`;
        } else {
            banner.className = 'fc-banner ok';
            banner.innerText = `✓ You stay above $0 for the next ${f.days} days. Lowest point: ${fmt(f.low.balance)} on ${fmtDayLong(f.low.date)}.${overdueNote}`;
        }
        chart.innerHTML = buildForecastSvg(f);
        const tbody = document.getElementById('forecast-tbody');
        document.getElementById('fc-count').innerText = `${f.events.length} item${f.events.length === 1 ? '' : 's'} · ${fmt(Math.abs(f.totalOut))} out · ${fmt(f.totalIn)} in`;
        if (!f.events.length) {
            tbody.innerHTML = '<tr class="empty-state"><td colspan="5">Nothing pending or scheduled in this window.</td></tr>';
            return;
        }
        tbody.innerHTML = f.events.map(e => `
            <tr>
                <td>${esc(fmtDayLong(e.date))}${e.overdue ? ' <span class="tag tag-bad">Overdue</span>' : ''}</td>
                <td>${esc(e.desc)}${e.cat ? `<span style="color: var(--text-muted);"> · ${esc(e.cat)}</span>` : ''}</td>
                <td><span class="tag ${e.source === 'Subscription' ? 'tag-sub' : e.source === 'Schedule' ? 'tag-sched' : ''}">${e.source}</span></td>
                <td class="col-num ${e.amount < 0 ? 'text-danger' : 'text-success'}">${signedMoney(e.amount)}</td>
                <td class="col-num ${e.after < 0 ? 'text-danger' : ''}">${fmt(e.after)}</td>
            </tr>`).join('');
    }

    function renderUpcomingSummary() {
        const el = document.getElementById('bh-due7');
        if (!el) return;
        const f = buildForecast(7);
        if (!f) { el.innerText = '--'; el.className = ''; return; }
        const out = Math.abs(f.totalOut);
        el.innerText = out > 0 ? fmt(out) : fmt(0);
        el.className = out > 0 ? 'text-danger' : '';
    }

    function detectSubscriptionCandidates() {
        const found = {};
        const yrs = [String(selectedYear)];
        const prev = String(parseInt(selectedYear, 10) - 1);
        if (allYears.includes(prev)) yrs.push(prev);
        yrs.forEach(yr => {
            getMonthKeysOrderForYear(yr).forEach(key => {
                const ds = datasets[key];
                if (!ds || !Array.isArray(ds.data)) return;
                ds.data.forEach(t => {
                    const amt = parseFloat(t.debit) || 0;
                    const raw = String(t.desc || '').trim();
                    if (isRolloverTx(t) || amt <= 0 || raw.length < 2) return;
                    const k = raw.toLowerCase().replace(/\s+/g, ' ');
                    const dt = parseTxDate(t.date);
                    const rec = found[k] || (found[k] = { name: raw, amounts: [], months: new Set(), hasFixed: false, last: null, lastAmt: amt, cat: '' });
                    rec.amounts.push(amt);
                    rec.months.add(key);
                    if (t.type === 'Fixed') rec.hasFixed = true;
                    if (dt && (!rec.last || dt >= rec.last)) { rec.last = dt; rec.lastAmt = amt; rec.name = raw; rec.cat = t.cost || ''; }
                });
            });
        });
        return Object.keys(found).map(k => ({ key: k, ...found[k] })).filter(r => {
            if (r.months.size < 2 || !r.last) return false;
            if (!(r.hasFixed || r.months.size >= 3)) return false;
            const med = median(r.amounts);
            if (!(med > 0) || (Math.max(...r.amounts) - Math.min(...r.amounts)) / med > 0.15) return false;
            return !subscriptions.some(s => {
                const nm = String(s.name || '').toLowerCase().trim();
                return nm && (r.key.includes(nm) || nm.includes(r.key));
            });
        }).sort((a, b) => b.lastAmt - a.lastAmt).slice(0, 8);
    }

    function addSubscription() {
        const name = document.getElementById('sub-name').value.trim();
        const amount = parseFloat(document.getElementById('sub-amount').value) || 0;
        const cycle = document.getElementById('sub-cycle').value;
        const nextDue = document.getElementById('sub-next').value;
        const category = document.getElementById('sub-cat').value;
        if (!name || amount <= 0) { showToast('Enter a name and an amount above $0', true); return; }
        if (!SUB_CYCLES[cycle]) { showToast('Pick a billing cycle', true); return; }
        if (!parseIso(nextDue)) { showToast('Pick the next due date', true); return; }
        subscriptions.push({ id: newId(), name, amount, cycle, nextDue, category, active: true });
        ['sub-name', 'sub-amount', 'sub-next'].forEach(id => { document.getElementById(id).value = ''; });
        renderSubscriptions();
        saveToSupabase();
        showToast(`"${name}" is now tracked`);
    }

    function trackCandidate(i) {
        const c = subCandidates[i];
        if (!c) return;
        subscriptions.push({ id: newId(), name: c.name, amount: c.lastAmt, cycle: 'monthly', nextDue: isoDate(c.last), category: c.cat || '', active: true });
        renderSubscriptions();
        saveToSupabase();
        showToast(`"${c.name}" is now tracked`);
    }

    function toggleSubscription(id) {
        const s = subscriptions.find(x => x.id === id);
        if (!s) return;
        s.active = !s.active;
        renderSubscriptions();
        saveToSupabase();
        showToast(s.active ? `"${s.name}" resumed` : `"${s.name}" paused`);
    }

    let editingSubId = null;

    function openSubEditModal(id) {
        const s = subscriptions.find(x => x.id === id);
        if (!s) return;
        editingSubId = id;
        const cycleSelect = document.getElementById('sem-cycle');
        if (cycleSelect && typeof SUB_CYCLES === 'object') {
            cycleSelect.innerHTML = Object.entries(SUB_CYCLES)
                .map(([key, cfg]) => `<option value="${esc(key)}">${esc(cfg.label)}</option>`)
                .join('');
        }
        document.getElementById('sem-name').value = s.name || '';
        document.getElementById('sem-amount').value = Number(s.amount) || '';
        document.getElementById('sem-cycle').value = SUB_CYCLES[s.cycle] ? s.cycle : 'monthly';
        document.getElementById('sem-next').value = parseIso(s.nextDue) ? s.nextDue : '';
        const modal = document.getElementById('sub-edit-modal');
        if (modal) modal.style.display = 'flex';
        const nameInput = document.getElementById('sem-name');
        if (nameInput) {
            nameInput.focus();
            nameInput.select();
        }
    }

    function closeSubEditModal() {
        const modal = document.getElementById('sub-edit-modal');
        if (modal) modal.style.display = 'none';
        editingSubId = null;
    }

    function saveSubEditFromModal() {
        const s = subscriptions.find(x => x.id === editingSubId);
        if (!s) { closeSubEditModal(); return; }
        const rawName = document.getElementById('sem-name').value.trim();
        const amt = parseFloat(document.getElementById('sem-amount').value);
        const cy = document.getElementById('sem-cycle').value;
        const nextVal = document.getElementById('sem-next').value.trim();
        if (!isFinite(amt) || amt <= 0) {
            showToast('Enter an amount above $0', true);
            return;
        }
        if (!SUB_CYCLES[cy]) {
            showToast('Pick a billing cycle', true);
            return;
        }
        if (!parseIso(nextVal)) {
            showToast('Pick a valid next-due date', true);
            return;
        }
        if (rawName) s.name = rawName;
        s.amount = amt;
        s.cycle = cy;
        s.nextDue = nextVal;
        closeSubEditModal();
        renderSubscriptions();
        saveToSupabase();
        showToast(`"${s.name}" updated`);
    }

    function editSubscriptionAmount(id) {
        openSubEditModal(id);
    }

    async function deleteSubscription(id) {
        const s = subscriptions.find(x => x.id === id);
        if (!s || !await uiConfirm(`Stop tracking "${s.name}"?`, { title: 'Stop tracking', okText: 'Stop tracking', danger: true })) return;
        subscriptions = subscriptions.filter(x => x.id !== id);
        renderSubscriptions();
        saveToSupabase();
    }

    function renderSubscriptions() {
        const tbody = document.getElementById('subs-tbody');
        if (!tbody) return;
        const today = startOfToday();
        const sel = document.getElementById('sub-cat');
        const keep = sel.value;
        sel.innerHTML = '<option value="">Category (optional)</option>' + [...categories].sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
        const rows = subscriptions.map(s => ({ s, next: subNextOccurrence(s, today) })).sort((a, b) => {
            if (a.s.active !== b.s.active) return a.s.active ? -1 : 1;
            const ta = a.next ? a.next.getTime() : Infinity, tb = b.next ? b.next.getTime() : Infinity;
            return ta < tb ? -1 : ta > tb ? 1 : 0;
        });
        const active = rows.filter(r => r.s.active);
        const monthly = active.reduce((a, r) => a + subMonthlyCost(r.s), 0);
        document.getElementById('subs-monthly').innerText = fmt(monthly);
        document.getElementById('subs-yearly').innerText = fmt(monthly * 12);
        document.getElementById('subs-yearly-sub').innerText = monthly > 0 ? `About ${fmt(monthly * 12 / 52)} every week` : ' ';
        document.getElementById('subs-count').innerText = String(active.length);
        document.getElementById('subs-paused').innerText = rows.length - active.length ? `${rows.length - active.length} paused` : ' ';
        const soonest = active.filter(r => r.next)[0];
        document.getElementById('subs-next').innerText = soonest ? soonest.s.name : '--';
        document.getElementById('subs-next-date').innerText = soonest ? `${fmtDayLong(soonest.next)} · ${relDays(daysBetween(today, soonest.next))}` : ' ';
        if (!rows.length) {
            tbody.innerHTML = '<tr class="empty-state"><td colspan="8">Nothing tracked yet. Add one above, or pick from the detected charges below.</td></tr>';
        } else {
            tbody.innerHTML = rows.map(({ s, next }) => `
                <tr class="${s.active ? '' : 'sub-row-paused'}">
                    <td style="font-weight: 600;">${esc(s.name)}${s.active ? '' : ' <span class="tag tag-paused">Paused</span>'}</td>
                    <td>${esc(s.category || '--')}</td>
                    <td>${esc((SUB_CYCLES[s.cycle] || SUB_CYCLES.monthly).label)}</td>
                    <td class="col-num">${fmt(s.amount)}</td>
                    <td class="col-num">${fmt(subMonthlyCost(s))}</td>
                    <td class="col-num">${fmt(subMonthlyCost(s) * 12)}</td>
                    <td>${next ? `${esc(fmtDayLong(next))} <span style="color: var(--text-muted);">· ${relDays(daysBetween(today, next))}</span>` : '--'}</td>
                    <td class="col-action">
                        <div class="btn-action-row">
                            <label class="sub-toggle" title="${s.active ? 'Active — click to pause' : 'Paused — click to resume'}">
                                <input type="checkbox" aria-label="${s.active ? 'Pause subscription' : 'Resume subscription'}" ${s.active ? 'checked' : ''} onchange="toggleSubscription('${s.id}')">
                                <span class="st-track"><span class="st-knob"></span></span>
                                <span class="st-label">${s.active ? 'Active' : 'Paused'}</span>
                            </label>
                            <button class="btn-copy" data-id="${esc(s.id)}" onclick="editSubscriptionAmount(this.dataset.id)" title="Edit name, amount, cycle, next due">✏️</button>
                            <button class="btn-danger" data-id="${esc(s.id)}" onclick="deleteSubscription(this.dataset.id)" title="Stop tracking">✕</button>
                        </div>
                    </td>
                </tr>`).join('');
        }
        subCandidates = detectSubscriptionCandidates();
        const sug = document.getElementById('subs-suggestions');
        sug.innerHTML = subCandidates.length ? subCandidates.map((c, i) => `
            <div class="suggest-item">
                <div><strong>${esc(c.name)}</strong><small>Seen in ${c.months.size} months · about ${fmt(c.lastAmt)} each time${c.cat ? ' · ' + esc(c.cat) : ''}</small></div>
                <button class="btn" style="padding: 6px 12px; font-size: 0.78rem;" onclick="trackCandidate(${i})">Track monthly</button>
            </div>`).join('') : '<div class="empty-note">No untracked repeating charges found.</div>';
    }

    function renderUpcoming7() {
        const list = document.getElementById('ov-upcoming');
        const foot = document.getElementById('ov-upcoming-foot');
        if (!list) return;
        const f = buildForecast(7);
        if (!f) { list.innerHTML = '<div class="ov-empty">Forecast is not available for this year.</div>'; foot.innerHTML = ''; return; }
        const shown = f.events.slice(0, 6);
        list.innerHTML = shown.length ? shown.map(e => `
            <div class="ov-up-row">
                <span class="ov-up-date ${e.overdue ? 'late' : ''}">${e.overdue ? 'Overdue' : esc(fmtDay(e.date))}</span>
                <span class="ov-up-desc" title="${esc(e.desc)}">${esc(e.desc)}</span>
                <span class="ov-up-amt ${e.amount < 0 ? 'text-danger' : 'text-success'}">${esc(signedMoney(e.amount))}</span>
            </div>`).join('') : '<div class="ov-empty">Nothing due in the next 7 days 🎉</div>';
        foot.innerHTML = (f.events.length > shown.length ? `<span>+${f.events.length - shown.length} more</span>` : '') +
            `<span>Out ${esc(fmt(Math.abs(f.totalOut)))} · In ${esc(fmt(f.totalIn))}</span><span>Balance in 7 days: <strong class="${f.endBalance < 0 ? 'text-danger' : ''}">${esc(fmt(f.endBalance))}</strong></span>`;
    }

    function renderGoalsCard() {
        const list = document.getElementById('ov-goals');
        if (!list) return;
        if (!savingsGoals.length) {
            list.innerHTML = '<div class="ov-empty">No goals yet. <button type="button" class="ov-link" onclick="showView(\'goals\')">Add one</button></div>';
            return;
        }
        list.innerHTML = savingsGoals.slice(0, 3).map(g => {
            const target = Number(g.target) || 0, saved = Number(g.saved) || 0;
            const pct = target > 0 ? Math.min(100, saved / target * 100) : 0;
            return `<div class="ov-goal">
                <div class="ov-goal-top"><span title="${esc(g.name)}">${esc(g.name)}</span><span>${pct.toFixed(0)}%</span></div>
                <small>${esc(fmt(saved))} of ${esc(fmt(target))}${g.deadline ? ' · by ' + esc(toAUFormat(g.deadline)) : ''}</small>
                <div class="progress-bar-bg"><div class="progress-bar-fill ${pct >= 100 ? 'success-fill' : ''}" style="width: ${pct}%"></div></div>
            </div>`;
        }).join('') + (savingsGoals.length > 3 ? `<div class="ov-empty" style="padding-bottom:0;">+${savingsGoals.length - 3} more goal${savingsGoals.length - 3 === 1 ? '' : 's'}</div>` : '');
    }


/* ---------- INVESTMENTS ----------
   Anything whose category name contains "invest" counts:
   - an expense line (debit) with an "Investment..." category = money put in
   - a credit line with an "Investment Return..." category   = money coming back */
const INVEST_RE = /invest/i;

function cleanInvestGoal(g) {
    return {
        target: Math.max(0, parseFloat(g && g.target) || 0),
        date: (g && typeof g.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.date)) ? g.date : ''
    };
}
function cleanInvestValue(v) {
    return {
        amount: Math.max(0, parseFloat(v && v.amount) || 0),
        date: (v && typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date)) ? v.date : ''
    };
}
function saveInvestValue() {
    const amt = parseMoney(document.getElementById('iv-val-amt').value);
    if (!(amt > 0)) { showToast('Enter a portfolio value above $0', true); return; }
    investValue = cleanInvestValue({ amount: amt, date: document.getElementById('iv-val-date').value });
    renderInvestments();
    saveToSupabase();
    showToast('Current portfolio value saved');
}
function clearInvestValue() {
    investValue = { amount: 0, date: '' };
    renderInvestments();
    saveToSupabase();
    showToast('Current portfolio value cleared');
}
function saveInvestGoal() {
    const t = parseMoney(document.getElementById('ig-target').value);
    if (t <= 0) { showToast('Enter a goal amount above $0', true); return; }
    investGoal = cleanInvestGoal({ target: t, date: document.getElementById('ig-date').value });
    renderInvestments();
    saveToSupabase();
    showToast('Investment goal saved');
}
function clearInvestGoal() {
    investGoal = { target: 0, date: '' };
    renderInvestments();
    saveToSupabase();
    showToast('Investment goal removed');
}

function investMonth(key) {
    const out = { put: [], ret: [], putTotal: 0, retTotal: 0, paidPutTotal: 0, paidRetTotal: 0 };
    const ds = datasets[key];
    const sav = activeAcctType() === 'savings';
    ((ds && ds.data) || []).forEach(t => {
        if (isRolloverTx(t)) return;
        const d = parseFloat(t.debit) || 0, c = parseFloat(t.credit) || 0;
        const paid = txIsPaid(t);
        if (sav) {
            if (c > 0) {
                if (INTEREST_RE.test(t.creditCat || '') || INVEST_RE.test(t.creditCat || '')) { out.ret.push({ t, amt: c, paid }); out.retTotal += c; if (paid) out.paidRetTotal += c; }
                else { out.put.push({ t, amt: c, paid }); out.putTotal += c; if (paid) out.paidPutTotal += c; }
            }
            return;
        }
        if (d > 0 && INVEST_RE.test(t.cost || '')) { out.put.push({ t, amt: d, paid }); out.putTotal += d; if (paid) out.paidPutTotal += d; }
        if (c > 0 && INVEST_RE.test(t.creditCat || '')) { out.ret.push({ t, amt: c, paid }); out.retTotal += c; if (paid) out.paidRetTotal += c; }
    });
    return out;
}

function investGroup(lines) {
    const m = new Map();
    lines.forEach(l => {
        const label = String(l.t.desc || '').trim() || '(no description)';
        const k = label.toLowerCase();
        const g = m.get(k) || { label, amt: 0 };
        g.amt += l.amt;
        m.set(k, g);
    });
    return m;
}

function ivGoMonth(i) {
    const name = rawMonthNames[i];
    const dd = document.getElementById('month-dropdown');
    if (dd) dd.value = name;
    switchMonth(name);
}

function renderInvestments() {
    const box = document.getElementById('iv-body');
    if (!box) return;
    const key = activeMonthKey;
    const mName = rawMonthNames.find(m => key.startsWith(m));
    if (!mName) { box.innerHTML = ''; return; }
    const yr = parseInt(key.slice(mName.length), 10), mIdx = rawMonthNames.indexOf(mName);
    const prevDate = new Date(yr, mIdx - 1, 1), prevKey = monthKeyOfDate(prevDate);
    const curLabel = SHORT_MONTHS[mIdx] + ' ' + yr, prevLabel = SHORT_MONTHS[prevDate.getMonth()] + ' ' + prevDate.getFullYear();
    const curFull = new Date(yr, mIdx, 1).toLocaleString('en-AU', { month: 'long' });
    const prevFull = prevDate.toLocaleString('en-AU', { month: 'long' });
    document.getElementById('iv-sub').textContent = `${curLabel} against ${prevLabel}`;

    const cur = investMonth(key), prev = investMonth(prevKey);
    const months = rawMonthNames.map((n, i) => ({ i, ...investMonth(n + yr) }));
    const yPut = months.reduce((a, m) => a + m.putTotal, 0), yRet = months.reduce((a, m) => a + m.retTotal, 0);

    if (!yPut && !yRet && !cur.put.length && !cur.ret.length && !prev.put.length && !prev.ret.length && !investEverPut()) {
        box.innerHTML = activeAcctType() === 'savings' ? `<div class="card"><div class="empty-note">Nothing has been put into this account yet.<br>Add a <strong>credit</strong> (money received, or a Transfer from another account) and it will show up here as money you put in, with a running total. Interest goes in with the category <strong>Interest</strong> and counts as a return.</div></div>` : `<div class="card"><div class="empty-note">Nothing is recorded as an investment yet.<br>Add a transaction with the category <strong>Investment</strong> (money you put in) and it will show up here, with a running total of how much you have invested.</div></div>`;
        return;
    }

    // running total of everything ever put in (all years) up to and including a month
    const ym = k => { const m = rawMonthNames.find(n => k.startsWith(n)); return m ? parseInt(k.slice(m.length), 10) * 12 + rawMonthNames.indexOf(m) : null; };
    const allPut = Object.keys(datasets).map(k => ({ v: ym(k), put: investMonth(k).putTotal })).filter(x => x.v !== null);
    const cumTo = (y, mi) => allPut.reduce((a, x) => a + (x.v <= y * 12 + mi ? x.put : 0), 0);
    const T = { cur: cumTo(yr, mIdx), prev: cumTo(yr, mIdx - 1) };
    const td = T.cur - T.prev, tPct = mvPct(T.cur, T.prev);
    const avgTo = i => { const xs = months.slice(0, i + 1).filter(m => m.putTotal > 0); return xs.length ? xs.reduce((a, m) => a + m.putTotal, 0) / xs.length : 0; };
    const A = { cur: avgTo(mIdx), prev: mIdx > 0 ? avgTo(mIdx - 1) : 0 };
    const ad = A.cur - A.prev, aPct = mvPct(A.cur, A.prev);

    const P = { cur: cur.putTotal, prev: prev.putTotal };
    const R = { cur: cur.retTotal, prev: prev.retTotal };
    const pd = P.cur - P.prev, rd = R.cur - R.prev;
    const pPct = mvPct(P.cur, P.prev), rPct = mvPct(R.cur, R.prev);

    // headline: the running total first, then what this month added
    let heroCls = 'flat', heroIc = '＝', heroTxt;
    if (!T.cur) heroTxt = `Nothing has been put into investments up to the end of ${esc(curFull)}.`;
    else {
        heroCls = P.cur > 0 ? 'down' : 'flat'; heroIc = P.cur > 0 ? '▲' : '＝';
        let add = P.cur > 0 ? `${esc(curFull)} added <strong>${fmt(P.cur)}</strong>` : `Nothing was added in ${esc(curFull)}`;
        if (P.cur > 0 && P.prev > 0 && Math.abs(pd) >= 0.005) add += `, ${fmt(Math.abs(pd))} ${pd > 0 ? 'more' : 'less'} than ${esc(prevFull)}`;
        else if (P.cur > 0 && P.prev > 0) add += `, the same as ${esc(prevFull)}`;
        heroTxt = `You have invested <strong>${fmt(T.cur)}</strong> in total so far. ${add}${tPct === null || P.cur <= 0 ? '' : `, which grew the total by ${tPct.toFixed(1)}%`}.`;
    }

    const kpi = (label, icon, o, d, pct, tone, help, desc, prevLabelTxt) => `
        <div class="card mv-kpi">
            <div class="mv-kpi-top"><span>${label}<button type="button" class="help" data-help="${esc(help)}" aria-label="What is ${esc(label)}?">?</button></span><span aria-hidden="true">${icon}</span></div>
            <div class="mv-kpi-val">${fmt(o.cur)}</div>
            <div class="iv-desc">${esc(desc)}</div>
            <div class="mv-kpi-delta">${mvPill(d, pct, tone)}<span class="mv-amt ${tone}">${Math.abs(d) < 0.005 ? '' : (d > 0 ? '+' : '−') + fmt(Math.abs(d))}</span></div>
            <div class="mv-kpi-prev">${esc(prevLabelTxt || prevFull)}: ${fmt(o.prev)}</div>
        </div>`;

    // this year
    const best = months.reduce((b, m) => (m.putTotal > b.putTotal ? m : b), { putTotal: 0, i: 0 });
    const yPct = yPut > 0 ? (yRet / yPut) * 100 : null;
    const yearStats = `
        <div class="annual-grid iv-year">
            <div class="stat-card"><span class="stat-card-title">Put in · ${yr}<button type="button" class="help" data-help="All the money you have put into investments in ${yr}, January to December, paid or planned." aria-label="What is Put in this year?">?</button></span><span class="stat-card-value">${fmt(yPut)}</span><span class="iv-desc">Added to your investments this year.</span></div>
            <div class="stat-card"><span class="stat-card-title">Biggest month<button type="button" class="help" data-help="The month of ${yr} when you put the most money into investments." aria-label="What is Biggest month?">?</button></span><span class="stat-card-value">${best.putTotal ? fmt(best.putTotal) : '—'}</span><span class="iv-desc">${best.putTotal ? esc(new Date(yr, best.i, 1).toLocaleString('en-AU', { month: 'long' })) + ' was your biggest month.' : 'No money put in yet this year.'}</span></div>
            <div class="stat-card"><span class="stat-card-title">Returns · ${yr}<button type="button" class="help" data-help="Cash that came back to you from investments in ${yr} (dividends, interest, sales). Only lines with the category Investment Return count. It does not include what your investments are worth today." aria-label="What are Returns this year?">?</button></span><span class="stat-card-value text-success">${fmt(yRet)}</span><span class="iv-desc">Cash that came back this year.</span></div>
            <div class="stat-card"><span class="stat-card-title">Returns as % of put in<button type="button" class="help" data-help="Returns divided by Put in. For example, put in $1,000 and $68 came back as cash: 6.8%. It is only a rough guide, because it does not know what your investments are worth today." aria-label="What is Returns as a percentage?">?</button></span><span class="stat-card-value">${yPct === null ? '—' : yPct.toFixed(1) + '%'}</span><span class="iv-desc">Cash back for every $100 put in.</span></div>
        </div>`;

    // growth chart: total invested over the year (running total)
    const t0 = startOfToday(), thisStart = new Date(t0.getFullYear(), t0.getMonth(), 1);
    const pts = months.filter(m => new Date(yr, m.i, 1) <= thisStart || m.putTotal > 0)
        .map(m => ({ i: m.i, v: cumTo(yr, m.i), add: m.putTotal }));
    const baseV = cumTo(yr, -1);
    let growth = '<div class="empty-note">Nothing to show for this year yet.</div>';
    if (pts.length) {
        // draw at the real card width so the chart keeps a modest height on wide screens
        const W = Math.max(320, Math.min(960, Math.round((box.clientWidth || 640) - 44))), H = W < 500 ? 220 : 240;
        const pl = 58, pr = 18, pt = 22, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
        const gOn = investGoal.target > 0 && investGoal.target <= Math.max(...pts.map(q => q.v)) * 3;
        const maxV = Math.max(100, ...pts.map(q => q.v), gOn ? investGoal.target : 0);
        const step = mvNiceStep(maxV, 4), tickN = Math.ceil(maxV / step), top = tickN * step;
        const x = i => pl + (i / 11) * iw, y = v => pt + (1 - v / top) * ih;
        let grid = '', xl = '';
        for (let k = 0; k <= tickN; k++) { const v = k * step, yy = y(v); grid += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${top >= 10000 ? fmtCompact.format(v) : fmt(v).replace('.00', '')}</text>`; }
        for (let k = 0; k < 12; k++) if (W >= 500 || k % 2 === 0) xl += `<text class="mv-axis" x="${x(k).toFixed(1)}" y="${H - 8}" text-anchor="middle">${SHORT_MONTHS[k]}</text>`;
        const goalLine = gOn ? `<line class="iv-goal" x1="${pl}" x2="${W - pr}" y1="${y(investGoal.target).toFixed(1)}" y2="${y(investGoal.target).toFixed(1)}"/><text class="iv-goal-lbl" x="${W - pr}" y="${(y(investGoal.target) - 6).toFixed(1)}" text-anchor="end">Goal ${fmt(investGoal.target)}</text>` : '';
        const line = pts.map((q, n) => (n ? 'L' : 'M') + x(q.i).toFixed(1) + ',' + y(q.v).toFixed(1)).join('');
        const area = line + `L${x(pts[pts.length - 1].i).toFixed(1)},${y(0).toFixed(1)}L${x(pts[0].i).toFixed(1)},${y(0).toFixed(1)}Z`;
        const dots = pts.map(q => {
            const sel = q.i === mIdx, before = q.i === mIdx - 1;
            const tip = `${SHORT_MONTHS[q.i]} ${yr}: ${fmt(q.v)} invested in total` + (q.add > 0 ? ` (${signedMoney(q.add)} this month)` : ' (nothing added this month)');
            return `<circle class="iv-dot${sel ? ' sel' : ''}${before ? ' before' : ''}" cx="${x(q.i).toFixed(1)}" cy="${y(q.v).toFixed(1)}" r="${sel ? 7 : 4.5}" onclick="ivGoMonth(${q.i})"><title>${esc(tip)}</title></circle>`;
        }).join('');
        const selPt = pts.find(q => q.i === mIdx);
        const selLbl = selPt ? `<text class="iv-val" x="${Math.min(W - pr - 30, Math.max(pl + 30, x(mIdx))).toFixed(1)}" y="${(y(selPt.v) - 14).toFixed(1)}" text-anchor="middle">${fmt(selPt.v)}</text>` : '';
        const endV = pts[pts.length - 1].v, gained = endV - baseV;
        growth = `
            <div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Total invested over ${yr}: from ${esc(fmt(baseV))} to ${esc(fmt(endV))}">${grid}${xl}<path class="iv-area" d="${area}"/><path class="iv-line" d="${line}"/>${dots}${selLbl}${goalLine}</svg></div>
            <div class="iv-grow-sum"><span>Start of ${yr}: <strong>${fmt(baseV)}</strong></span><span>Now: <strong>${fmt(endV)}</strong></span><span class="${gained > 0 ? 'text-success' : ''}">Added in ${yr}: <strong>${gained > 0 ? '+' : ''}${fmt(gained)}</strong></span></div>`;
    }

    // investment goal card
    const gd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(investGoal.date || '');
    let goalBody = '<div class="iv-desc">Set a target, for example $20,000 by December 2027. You will see how close you are and what you need to put in each month.</div>';
    if (investGoal.target > 0) {
        const remaining = Math.max(0, investGoal.target - T.cur);
        const pct = Math.min(100, (T.cur / investGoal.target) * 100);
        const usual = A.cur;
        const lines = [];
        let chip = '';
        if (remaining <= 0) { chip = '<span class="chip chip-ok">Goal reached 🎉</span>'; }
        else {
            if (usual > 0) {
                const n = Math.ceil(remaining / usual);
                lines.push(n > 600 ? `At your usual ${fmt(usual)} a month, this is more than 50 years away.`
                    : `At your usual <strong>${fmt(usual)}</strong> a month you would reach it around <strong>${esc(new Date(yr, mIdx + n, 1).toLocaleString('en-AU', { month: 'long', year: 'numeric' }))}</strong>.`);
            } else lines.push('Put some money in this year to see an estimate of when you would reach it.');
            if (gd) {
                const left = (parseInt(gd[1], 10) * 12 + parseInt(gd[2], 10) - 1) - (yr * 12 + mIdx);
                if (left <= 0) chip = '<span class="chip chip-bad">Past the target date</span>';
                else {
                    const need = remaining / left;
                    lines.push(`To reach it by <strong>${esc(toAUFormat(investGoal.date))}</strong> you need about <strong>${fmt(need)}</strong> a month.`);
                    chip = usual >= need - 0.005 ? '<span class="chip chip-ok">On track</span>' : `<span class="chip chip-bad">Behind by ${fmt(need - usual)} a month</span>`;
                }
            }
        }
        goalBody = `
            <div class="iv-goal-top"><span><strong>${fmt(T.cur)}</strong> of ${fmt(investGoal.target)}</span><span class="iv-goal-pct">${pct.toFixed(0)}%</span></div>
            <div class="progress-bar-bg iv-goal-bar"><div class="progress-bar-fill ${remaining <= 0 ? 'success-fill' : ''}" style="width:${pct.toFixed(1)}%"></div></div>
            <div class="iv-goal-sub">${remaining > 0 ? `${fmt(remaining)} to go` : ''} ${chip}</div>
            ${lines.map(l => `<div class="iv-goal-line">${l}</div>`).join('')}`;
    }
    let valBody = '<div class="iv-desc">Record what your investments are worth today to see unrealised gain or loss against what you put in.</div>';
    if (investValue && investValue.amount > 0) {
        const gain = investValue.amount - T.cur;
        const gainPct = T.cur > 0 ? (gain / T.cur) * 100 : null;
        const cashRet = returnsThrough(yr, mIdx);
        const totalRet = gain + cashRet;
        valBody = `
            <div class="iv-goal-top"><span>Current value: <strong>${fmt(investValue.amount)}</strong>${investValue.date ? ` <span style="color:var(--text-muted);font-weight:500;">· as of ${esc(toAUFormat(investValue.date))}</span>` : ''}</span><span class="${gain >= 0 ? 'text-success' : 'text-danger'}" style="font-weight:700;">${signedMoney(gain)}${gainPct === null ? '' : ` (${gainPct >= 0 ? '+' : ''}${gainPct.toFixed(1)}%)`}</span></div>
            <div class="iv-goal-line">Put in so far (cost basis): <strong>${fmt(T.cur)}</strong> · Unrealised ${gain >= 0 ? 'gain' : 'loss'}: <strong class="${gain >= 0 ? 'text-success' : 'text-danger'}">${signedMoney(gain)}</strong></div>
            ${cashRet > 0 ? `<div class="iv-goal-line">Including ${fmt(cashRet)} cash returns: <strong class="${totalRet >= 0 ? 'text-success' : 'text-danger'}">${signedMoney(totalRet)}</strong> total return</div>` : ''}`;
    }
    const valCard = `
        <div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Current portfolio value<button type="button" class="help" data-help="Optional snapshot of what your investments are worth today. Saved inside your encrypted vault without affecting your account cash balance." aria-label="What is current portfolio value?">?</button></h2></div>
            ${valBody}
            <div class="iv-goal-form">
                <input type="text" inputmode="decimal" autocomplete="off" id="iv-val-amt" placeholder="Current value ($)" aria-label="Current portfolio value" value="${investValue && investValue.amount > 0 ? '$' + investValue.amount : ''}" oninput="moneyInput(this)" onkeydown="if(event.key==='Enter') saveInvestValue()">
                <input type="date" id="iv-val-date" title="Valuation date (optional)" aria-label="Portfolio valuation date" value="${esc((investValue && investValue.date) || '')}">
                <button class="btn" onclick="saveInvestValue()">${investValue && investValue.amount > 0 ? 'Update value' : 'Save value'}</button>
                ${investValue && investValue.amount > 0 ? '<button class="btn-secondary" onclick="clearInvestValue()">Clear</button>' : ''}
            </div>
        </div>`;

    const goalCard = `
        <div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Investment goal<button type="button" class="help" data-help="A target for your total invested. The estimate uses your usual monthly amount this year (the Average per month card). The goal is saved inside your encrypted vault." aria-label="What is the investment goal?">?</button></h2></div>
            ${goalBody}
            <div class="iv-goal-form">
                <input type="text" inputmode="decimal" autocomplete="off" id="ig-target" placeholder="Goal amount ($)" aria-label="Investment goal amount" value="${investGoal.target > 0 ? '$' + investGoal.target : ''}" oninput="moneyInput(this)" onkeydown="if(event.key==='Enter') saveInvestGoal()">
                <input type="date" id="ig-date" title="Target date (optional)" aria-label="Investment goal date" value="${esc(investGoal.date)}">
                <button class="btn" onclick="saveInvestGoal()">${investGoal.target > 0 ? 'Update goal' : 'Set goal'}</button>
                ${investGoal.target > 0 ? '<button class="btn-secondary" onclick="clearInvestGoal()">Remove</button>' : ''}
            </div>
        </div>`;

    // month by month bars (money put in; returns lighter)
    const maxV = Math.max(1, ...months.map(m => Math.max(m.putTotal, m.retTotal)));
    const decPrev = investMonth('december' + (yr - 1));
    const chg = (c, p) => {
        if (!c && !p) return { t: '', cls: '' };
        if (!p) return { t: 'new', cls: 'up' };
        const pc = ((c - p) / p) * 100;
        if (Math.abs(pc) < 0.05) return { t: '=', cls: '' };
        const big = Math.abs(pc) >= 1000;
        return { t: (pc > 0 ? '+' : '−') + (big ? '999+' : Math.abs(pc).toFixed(0)) + '%', cls: pc > 0 ? 'up' : 'down' };
    };
    const chart = months.map(m => {
        const before = m.i > 0 ? months[m.i - 1] : decPrev;
        const beforeName = SHORT_MONTHS[(m.i + 11) % 12];
        const future = new Date(yr, m.i, 1) > thisStart;
        const c = future ? { t: '', cls: '' } : chg(m.putTotal, before.putTotal);
        const tip = `${SHORT_MONTHS[m.i]} ${yr}: put in ${fmt(m.putTotal)}, returns ${fmt(m.retTotal)}.` + (future ? '' : ` Against ${beforeName}: put in ${signedMoney(m.putTotal - before.putTotal)}, returns ${signedMoney(m.retTotal - before.retTotal)}.`);
        const hIn = m.putTotal ? Math.max(3, (m.putTotal / maxV) * 100) : 0, hOut = m.retTotal ? Math.max(3, (m.retTotal / maxV) * 100) : 0;
        return `<button type="button" class="iv-col${m.i === mIdx ? ' now' : ''}${m.i === mIdx - 1 ? ' before' : ''}" title="${esc(tip)}" aria-label="${esc(tip)}. Open this month." onclick="ivGoMonth(${m.i})">
            <span class="iv-bars"><span class="iv-bar in" style="height:${hIn}%"></span><span class="iv-bar out" style="height:${hOut}%"></span></span>
            <span class="iv-lbl">${SHORT_MONTHS[m.i]}</span><span class="iv-chg ${c.cls}">${c.t || '&nbsp;'}</span></button>`;
    }).join('');

    const cmpItem = (label, o, d, pct, tone) => `
        <div class="iv-cmp-item"><span class="iv-cmp-lbl">${label}</span>
            <span class="iv-cmp-nums"><strong>${fmt(o.cur)}</strong> <span class="iv-vs">in ${esc(curFull)}</span> · ${fmt(o.prev)} <span class="iv-vs">in ${esc(prevFull)}</span></span>
            <span class="iv-cmp-delta">${mvPill(d, pct, tone)}<span class="mv-amt ${tone}">${Math.abs(d) < 0.005 ? '' : (d > 0 ? '+' : '−') + fmt(Math.abs(d))}</span></span></div>`;
    const cmpStrip = `<div class="iv-cmp"><div class="iv-cmp-head">${esc(curFull)} against ${esc(prevFull)}</div>
        ${cmpItem('Put in', P, pd, pPct, mvTone(pd, true))}${cmpItem('Returns', R, rd, rPct, mvTone(rd, true))}</div>`;

    // by investment (grouped by description) for this month against last month
    const rowsFor = (curLines, prevLines) => {
        const a = investGroup(curLines), b = investGroup(prevLines);
        const rows = [...new Set([...a.keys(), ...b.keys()])].map(k => {
            const c = a.get(k), p = b.get(k);
            return { label: (c || p).label, cur: c ? c.amt : 0, prev: p ? p.amt : 0 };
        }).map(r => ({ ...r, diff: r.cur - r.prev })).sort((x, y) => Math.max(y.cur, y.prev) - Math.max(x.cur, x.prev));
        if (!rows.length) return '<div class="empty-note">Nothing in either month.</div>';
        const mx = Math.max(1, ...rows.map(r => Math.max(r.cur, r.prev)));
        return rows.map(r => {
            const isNew = r.prev === 0, gone = r.cur === 0, tone = Math.abs(r.diff) < 0.005 ? 'flat' : (r.diff > 0 ? 'good' : 'flat');
            const pill = Math.abs(r.diff) < 0.005 ? '<span class="mv-pill flat">No change</span>'
                : isNew ? '<span class="mv-pill new">New</span>'
                : `<span class="mv-pill ${r.diff > 0 ? 'good' : 'flat'}">${r.diff > 0 ? '▲' : '▼'} ${gone ? '100' : Math.abs((r.diff / r.prev) * 100).toFixed(0)}%</span>`;
            return `
            <div class="mv-cat">
                <div class="mv-cat-top"><span class="mv-cat-name" title="${esc(r.label)}">${esc(r.label)}</span>
                    <span class="mv-cat-right"><span class="mv-amt ${tone}">${Math.abs(r.diff) < 0.005 ? '' : (r.diff > 0 ? '+' : '−') + fmt(Math.abs(r.diff))}</span>${pill}</span></div>
                <div class="mv-bars">
                    <div class="mv-bar-row"><div class="mv-track"><div class="mv-fill now" style="width:${((r.cur / mx) * 100).toFixed(1)}%"></div></div><span class="mv-bar-val now">${fmt(r.cur)}</span></div>
                    <div class="mv-bar-row"><div class="mv-track"><div class="mv-fill prev" style="width:${((r.prev / mx) * 100).toFixed(1)}%"></div></div><span class="mv-bar-val">${fmt(r.prev)}</span></div>
                </div>
            </div>`;
        }).join('');
    };

    const lineRows = (label, m) => {
        const all = [...m.put.map(l => ({ ...l, kind: 'put' })), ...m.ret.map(l => ({ ...l, kind: 'ret' }))]
            .sort((a, b) => String(a.t.date).localeCompare(String(b.t.date)));
        if (!all.length) return `<tr class="iv-month-row"><td colspan="5">${esc(label)}</td></tr><tr><td colspan="5" class="iv-none">No investment lines.</td></tr>`;
        return `<tr class="iv-month-row"><td colspan="5">${esc(label)}</td></tr>` + all.map(l => `
            <tr><td>${esc(l.t.date)}</td><td>${esc(l.t.desc)}</td>
            <td class="col-num">${l.kind === 'put' ? fmt(l.amt) : ''}</td>
            <td class="col-num text-success">${l.kind === 'ret' ? fmt(l.amt) : ''}</td>
            <td>${l.paid ? '<span class="mv-pill good">Paid</span>' : '<span class="mv-pill flat">Planned</span>'}</td></tr>`).join('');
    };

    box.innerHTML = `
        <div class="card mv-hero"><span class="mv-hero-ic ${heroCls}" aria-hidden="true">${heroIc}</span><div class="mv-hero-text">${heroTxt}</div></div>
        <div class="mv-kpis">
            ${kpi('Total invested', '🏦', T, td, tPct, mvTone(td, true),
                'Everything you have ever put into investments, added together, up to the end of this month. It grows every time you put more in.',
                'All the money you have put in so far.')}
            ${kpi('Put in this month', '📈', P, pd, pPct, mvTone(pd, true),
                'The money you moved into investments this month (shares, ETFs, crypto and so on). It adds up every expense line with the category Investment, paid or planned.',
                `Added in ${curFull}.`)}
            ${kpi('Average per month', '📊', A, ad, aPct, mvTone(ad, true),
                `Your ${yr} money put in so far, divided by the months where you put something in. It shows your usual monthly amount.`,
                `Your usual amount in ${yr}.`)}
        </div>
        ${yearStats}
        <div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Total invested · ${yr}</h2><span style="font-size:0.76rem;color:var(--text-muted)">Running total. Click a dot to open that month</span></div>
            ${growth}
        </div>
        ${valCard}
        ${goalCard}
        <div class="mv-grid">
            <div class="card">
                <div class="card-header"><h2>Put in each month · ${yr}</h2><span style="font-size:0.76rem;color:var(--text-muted)">Click a month to open it</span></div>
                <div class="iv-chart" role="group" aria-label="Investments by month">${chart}</div>
                <div class="mv-legend"><span><i style="border-color:var(--iv-in)"></i>Put in</span><span><i style="border-color:var(--iv-out)"></i>Returns</span><span><i class="iv-sw now"></i>${esc(curFull)}</span><span><i class="iv-sw before"></i>Month before</span></div>
                <div class="iv-note-small">The % under each month is how much “Put in” changed compared with the month before it.</div>
                ${cmpStrip}
            </div>
            <div class="card">
                <div class="card-header"><h2>By investment</h2><span style="font-size:0.76rem;color:var(--text-muted)">${esc(curFull)} ▪ ${esc(prevFull)}</span></div>
                <div class="mv-legend" style="margin:0 0 14px"><span><i style="border-color:var(--mv-now)"></i>${esc(curLabel)}</span><span><i style="border-color:var(--mv-prev)"></i>${esc(prevLabel)}</span></div>
                <div class="iv-sect">Put in</div>
                <div class="mv-cats">${rowsFor(cur.put, prev.put)}</div>
                <div class="iv-sect">Returns</div>
                <div class="mv-cats">${rowsFor(cur.ret, prev.ret)}</div>
            </div>
        </div>
        <div class="card" style="margin-top:16px">
            <div class="card-header"><h2>Investment lines</h2></div>
            <div class="table-container-clean iv-scroll"><table class="iv-table">
                <thead><tr><th>Date</th><th>Description</th><th class="col-num">Put in</th><th class="col-num">Returns</th><th>Status</th></tr></thead>
                <tbody>${lineRows(curFull + ' ' + yr, cur)}${lineRows(prevFull + ' ' + prevDate.getFullYear(), prev)}</tbody>
            </table></div>
        </div>
        <div class="mv-note">Counts every line you have entered, paid or planned. Any category with “invest” in its name counts: <strong>Investment</strong> for money put in and <strong>Investment Return</strong> for money coming back. Lines are grouped by description, so keep the same description each month to compare like with like.</div>`;
}

// true if any month of any year has an investment line (used for the empty page)
function investEverPut() {
    return Object.keys(datasets).some(k => { const m = investMonth(k); return m.put.length || m.ret.length; });
}


/* ---------- NET WORTH ----------
   Cash (paid lines, same as the Dashboard "Total Balance") + savings goals + money put into investments.
   Investments are shown at paid contribution cost, less no withdrawals or market movements, because current valuations are not recorded. */
function cashBalanceFor(key) {
    if (!datasets[key] || !Array.isArray(datasets[key].data)) return null;
    return getMonthFinancials(key).currentBalance;
}

function investedThrough(y, mi) {
    let sum = 0;
    Object.keys(datasets).forEach(k => {
        const m = rawMonthNames.find(n => k.startsWith(n));
        if (!m) return;
        if (parseInt(k.slice(m.length), 10) * 12 + rawMonthNames.indexOf(m) <= y * 12 + mi) sum += investMonth(k).paidPutTotal;
    });
    return sum;
}
function returnsThrough(y, mi) {
    let sum = 0;
    Object.keys(datasets).forEach(k => {
        const m = rawMonthNames.find(n => k.startsWith(n));
        if (!m) return;
        if (parseInt(k.slice(m.length), 10) * 12 + rawMonthNames.indexOf(m) <= y * 12 + mi) sum += investMonth(k).paidRetTotal;
    });
    return sum;
}
// in a Savings & Investing account the money put in is already inside the cash balance, so Net Worth must not add it twice
function nwInvested(y, mi) { return activeAcctType() === 'savings' ? 0 : investedThrough(y, mi); }
function nwGoalsIncluded() { try { return localStorage.getItem('nw_goals_in_cash') === '1'; } catch (_) { return false; } }
function setNwGoalsIncluded(on) { try { localStorage.setItem('nw_goals_in_cash', on ? '1' : '0'); } catch (_) { } renderNetWorth(); }

function nwUnlinkedIncluded() { try { return localStorage.getItem('nw_unlinked_invest') === '1'; } catch (_) { return false; } }
function setNwUnlinkedIncluded(on) { try { localStorage.setItem('nw_unlinked_invest', on ? '1' : '0'); } catch (_) { } renderNetWorth(); }

// Everything Net Worth needs from ONE account. Runs inside withAccount(), so the account you are looking at is not changed.
function nwReadAccount(yr, mIdx, type) {
    const sy = String(yr);
    ensureYearDatasetsExist(sy); syncRolloverBalances(sy);
    const prevDate = new Date(yr, mIdx - 1, 1);
    if (prevDate.getFullYear() !== yr && allYears.includes(String(prevDate.getFullYear()))) { ensureYearDatasetsExist(String(prevDate.getFullYear())); syncRolloverBalances(String(prevDate.getFullYear())); }
    const absIdx = k => { const m = rawMonthNames.find(n => k.startsWith(n)); return m ? parseInt(k.slice(m.length), 10) * 12 + rawMonthNames.indexOf(m) : null; };
    const target = yr * 12 + mIdx;
    let startedAt = null;
    const unl = {};                       // paid money put into "Investment" that is NOT linked to one of your accounts, per month
    Object.keys(datasets).forEach(k => {
        const n = absIdx(k); if (n === null) return;
        const lines = (datasets[k] && datasets[k].data) || [];
        if (lines.some(t => !isRolloverTx(t))) startedAt = startedAt === null ? n : Math.min(startedAt, n);
        if (type !== 'savings') lines.forEach(t => {
            if (isRolloverTx(t) || t.xfer || !txIsPaid(t)) return;
            const d = parseFloat(t.debit) || 0;
            if (d > 0 && INVEST_RE.test(t.cost || '')) unl[n] = (unl[n] || 0) + d;
        });
    });
    const unlThrough = n => Object.keys(unl).reduce((s, k) => s + (Number(k) <= n ? unl[k] : 0), 0);
    return {
        startedAt, target,
        cash: cashBalanceFor(rawMonthNames[mIdx] + yr), prev: cashBalanceFor(monthKeyOfDate(prevDate)),
        months: rawMonthNames.map((m, i) => cashBalanceFor(m + yr)),
        goals: (savingsGoals || []).reduce((a, g) => a + (Number(g.saved) || 0), 0),
        unl: unlThrough(target), unlPrev: unlThrough(target - 1),
        unlMonths: rawMonthNames.map((m, i) => unlThrough(yr * 12 + i))
    };
}

function renderNetWorth() {
    const box = document.getElementById('nw-body');
    if (!box) return;
    const key = activeMonthKey;
    const mName = rawMonthNames.find(m => key.startsWith(m));
    if (!mName) { box.innerHTML = ''; return; }
    const yr = parseInt(key.slice(mName.length), 10), mIdx = rawMonthNames.indexOf(mName);
    const prevDate = new Date(yr, mIdx - 1, 1);
    const curLabel = SHORT_MONTHS[mIdx] + ' ' + yr, prevLabel = SHORT_MONTHS[prevDate.getMonth()] + ' ' + prevDate.getFullYear();
    const prevFull = prevDate.toLocaleString('en-AU', { month: 'long' });
    captureActiveAccount();
    const empty = { startedAt: null, target: yr * 12 + mIdx, cash: 0, prev: 0, months: [], goals: 0, unl: 0, unlPrev: 0, unlMonths: [] };
    const infos = accounts.map(a => {
        const r = withAccount(a.id, () => nwReadAccount(yr, mIdx, a.type)) || empty;
        const bal = r.cash || 0;
        const existedPrev = r.startedAt !== null && r.startedAt <= r.target - 1;
        const started = r.startedAt !== null && r.startedAt <= r.target;
        return { a, r, bal, started, existedPrev, before: existedPrev ? (r.prev || 0) : null };
    });
    document.getElementById('nw-sub').textContent = `All ${infos.length === 1 ? 'your account' : infos.length + ' accounts'} together · ${curLabel} against ${prevLabel}`;

    const goalsIncluded = nwGoalsIncluded(), unlOn = nwUnlinkedIncluded();
    const goalsSaved = infos.reduce((s, i) => s + i.r.goals, 0);
    const goalsPart = goalsIncluded ? 0 : goalsSaved;
    const unlNow = infos.reduce((s, i) => s + i.r.unl, 0), unlPrev = infos.reduce((s, i) => s + i.r.unlPrev, 0);
    const sumBal = infos.reduce((s, i) => s + i.bal, 0);
    const total = sumBal + goalsPart + (unlOn ? unlNow : 0);

    // compare with last month using only the accounts that already existed then, so a newly added account never looks like growth
    const cmp = infos.filter(i => i.existedPrev), newOnes = infos.filter(i => i.started && !i.existedPrev);
    const hasPrev = cmp.length > 0 && newOnes.length === 0;   // no fair total comparison in a month when an account was added
    const cmpNow = cmp.reduce((s, i) => s + i.bal, 0), cmpPrev = cmp.reduce((s, i) => s + i.before, 0);
    const td = hasPrev ? (cmpNow - cmpPrev) + (unlOn ? unlNow - unlPrev : 0) : 0;
    const totalPrev = hasPrev ? cmpPrev + goalsPart + (unlOn ? unlPrev : 0) : 0;
    const pctOf = (d, base) => (base && Math.abs(base) > 0.005) ? (d / Math.abs(base)) * 100 : null;
    const money = v => (v < 0 ? '−' : '') + fmt(Math.abs(v));
    const delta = (d, base, show) => !show ? '<div class="mv-kpi-prev">No earlier month to compare with.</div>' :
        `<div class="mv-kpi-delta">${mvPill(d, pctOf(d, base), mvTone(d, true))}<span class="mv-amt ${mvTone(d, true)}">${Math.abs(d) < 0.005 ? '' : (d > 0 ? '+' : '−') + fmt(Math.abs(d))}</span></div>`;
    const card = (label, icon, val, help, desc, dHtml) => `
        <div class="card mv-kpi">
            <div class="mv-kpi-top"><span>${label}<button type="button" class="help" data-help="${esc(help)}" aria-label="What is ${esc(label)}?">?</button></span><span aria-hidden="true">${icon}</span></div>
            <div class="mv-kpi-val">${money(val)}</div>
            <div class="iv-desc">${esc(desc)}</div>
            ${dHtml}
        </div>`;
    const ofType = (t, list) => list.filter(i => (i.a.type === 'savings') === (t === 'savings'));
    const grp = t => { const all = ofType(t, infos), c = ofType(t, cmp); return { n: all.length, bal: all.reduce((s, i) => s + i.bal, 0), cNow: c.reduce((s, i) => s + i.bal, 0), cPrev: c.reduce((s, i) => s + i.before, 0), has: c.length > 0 }; };
    const ev = grp('everyday'), sv = grp('savings');

    // headline
    let heroCls = 'flat', heroIc = '＝', heroTxt = `Your net worth is <strong>${money(total)}</strong>${infos.length > 1 ? ` across your ${infos.length} accounts` : ''}.`;
    if (hasPrev && Math.abs(td) >= 0.005) {
        heroCls = td > 0 ? 'down' : 'up'; heroIc = td > 0 ? '▲' : '▼';
        heroTxt += ` That is <strong>${fmt(Math.abs(td))} ${td > 0 ? 'more' : 'less'}</strong> than at the end of ${esc(prevFull)}.`;
    } else if (hasPrev) heroTxt += ` That is the same as at the end of ${esc(prevFull)}.`;
    if (newOnes.length) heroTxt += ` <span class="nw-hero-note">${esc(newOnes.map(i => i.a.name).join(', '))} ${newOnes.length > 1 ? 'were' : 'was'} added this month, so there is nothing fair to compare the total with. Money moved into a new account is not a gain or a loss.</span>`;

    // account-by-account table
    const palette = ['#6d4aff', '#1ea885', '#f59e0b', '#a78bfa', '#ec4899', '#14b8a6', '#ef4444', '#84cc16'];
    const items = infos.map((i, n) => ({ name: i.a.name, kind: i.a.type === 'savings' ? 'Savings & Investing' : 'Everyday', v: i.bal, color: palette[n % palette.length],
        change: !i.started ? '<span class="nw-na">Not started yet</span>' : (!i.existedPrev ? '<span class="nw-na">New this month</span>' :
            `<span class="mv-amt ${mvTone(i.bal - i.before, true)}">${Math.abs(i.bal - i.before) < 0.005 ? 'No change' : (i.bal > i.before ? '+' : '−') + fmt(Math.abs(i.bal - i.before))}</span>`) }));
    if (goalsPart > 0) items.push({ name: 'Savings goals', kind: 'Set aside in goals', v: goalsPart, color: '#94a3b8', change: '<span class="nw-na">—</span>' });
    if (unlOn && unlNow > 0) items.push({ name: 'Investments not linked to an account', kind: 'At cost', v: unlNow, color: '#64748b', change: `<span class="mv-amt ${mvTone(unlNow - unlPrev, true)}">${Math.abs(unlNow - unlPrev) < 0.005 ? 'No change' : '+' + fmt(unlNow - unlPrev)}</span>` });
    const tbl = `
        <div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Account by account</h2><span style="font-size:0.76rem;color:var(--text-muted)">Money in each account at the end of ${esc(curLabel)}</span></div>
            <div class="table-container-clean"><table>
                <thead><tr><th>Account</th><th class="col-num">Balance</th><th class="col-num">Change vs ${esc(SHORT_MONTHS[prevDate.getMonth()])}</th></tr></thead>
                <tbody>${items.map(it => `<tr><td><i class="nw-sw" style="background:${it.color}"></i> <strong>${esc(it.name)}</strong><br><small style="color:var(--text-muted)">${esc(it.kind)}</small></td><td class="col-num">${money(it.v)}</td><td class="col-num">${it.change}</td></tr>`).join('')}
                <tr class="nw-total-row"><td><strong>Net worth</strong></td><td class="col-num"><strong>${money(total)}</strong></td><td class="col-num">${hasPrev ? `<span class="mv-amt ${mvTone(td, true)}">${Math.abs(td) < 0.005 ? 'No change' : (td > 0 ? '+' : '−') + fmt(Math.abs(td))}</span>` : '<span class="nw-na">—</span>'}</td></tr></tbody>
            </table></div>
        </div>`;

    // what it is made of
    const pos = items.filter(p => p.v > 0), posTotal = pos.reduce((a, p) => a + p.v, 0);
    const comp = (posTotal > 0 && pos.length > 1) ? `
        <div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Where your money is</h2></div>
            <div class="nw-bar" role="img" aria-label="${esc(pos.map(p => p.name + ' ' + ((p.v / posTotal) * 100).toFixed(0) + '%').join(', '))}">${pos.map(p => `<span class="nw-seg" style="background:${p.color};width:${((p.v / posTotal) * 100).toFixed(2)}%"></span>`).join('')}</div>
            <div class="mv-legend">${pos.map(p => `<span><i class="nw-sw" style="background:${p.color}"></i>${esc(p.name)} · ${((p.v / posTotal) * 100).toFixed(0)}%</span>`).join('')}</div>
        </div>` : '';

    // trend: total of all accounts at the end of each month, up to the latest month that has happened
    const t0 = startOfToday(), thisStart = new Date(t0.getFullYear(), t0.getMonth(), 1);
    const rows = [];
    for (let i = 0; i < 12; i++) {
        if (new Date(yr, i, 1) > thisStart) break;
        if (!infos.some(x => x.r.startedAt !== null && x.r.startedAt <= yr * 12 + i)) continue;
        const tot = infos.reduce((s, x) => s + ((x.r.startedAt !== null && x.r.startedAt <= yr * 12 + i) ? (x.r.months[i] || 0) : 0), 0) + goalsPart + (unlOn ? infos.reduce((s, x) => s + (x.r.unlMonths[i] || 0), 0) : 0);
        rows.push({ i, tot });
    }
    let trend = '<div class="empty-note">Not enough months to draw a trend yet.</div>';
    if (rows.length >= 2) {
        const W = Math.max(320, Math.min(960, Math.round((box.clientWidth || 640) - 44))), H = W < 500 ? 220 : 250;
        const pl = 62, pr = 18, pt = 16, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
        const all = rows.map(r => r.tot);
        let lo = Math.min(0, ...all), hi = Math.max(100, ...all);
        const step = mvNiceStep(hi - lo, 4);
        lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
        const x = i => pl + (i / 11) * iw, y = v => pt + (1 - (v - lo) / (hi - lo)) * ih;
        let grid = '', xl = '';
        for (let v = lo; v <= hi + 1e-6; v += step) grid += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${Math.abs(hi) >= 10000 ? fmtCompact.format(v) : fmt(v).replace('.00', '')}</text>`;
        for (let k = 0; k < 12; k++) if (W >= 500 || k % 2 === 0) xl += `<text class="mv-axis" x="${x(k).toFixed(1)}" y="${H - 8}" text-anchor="middle">${SHORT_MONTHS[k]}</text>`;
        const path = rows.map((r, n) => (n ? 'L' : 'M') + x(r.i).toFixed(1) + ',' + y(r.tot).toFixed(1)).join('');
        const dots = rows.map(r => `<circle class="nw-dot tot${r.i === mIdx ? ' sel' : ''}" cx="${x(r.i).toFixed(1)}" cy="${y(r.tot).toFixed(1)}" r="${r.i === mIdx ? 5 : 3}"><title>${esc(SHORT_MONTHS[r.i] + ' ' + yr + ': ' + fmt(r.tot))}</title></circle>`).join('');
        trend = `<div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Net worth by month in ${yr}">${grid}${xl}<path class="nw-line tot" d="${path}"/>${dots}</svg></div>`;
    }

    box.innerHTML = `
        <div class="card mv-hero"><span class="mv-hero-ic ${heroCls}" aria-hidden="true">${heroIc}</span><div class="mv-hero-text">${heroTxt}</div></div>
        <div class="mv-kpis nw-kpis">
            ${card('Net worth', '🏦', total, 'Everything you own in your accounts, added together: the balance of every account, plus savings goals if they are not already inside those balances.', 'All accounts together.', delta(td, totalPrev, hasPrev))}
            ${card('Everyday accounts', '💵', ev.bal, 'The money in your everyday accounts: opening balance plus every income line marked Paid, minus every expense marked Paid. Same as Total Balance on that account\'s Dashboard.', ev.n + (ev.n === 1 ? ' account' : ' accounts'), delta(ev.cNow - ev.cPrev, ev.cPrev, ev.has))}
            ${card('Savings accounts', '🐖', sv.bal, 'The money in your Savings & Investing accounts. Money you moved there from an everyday account is counted here, and only here.', sv.n + (sv.n === 1 ? ' account' : ' accounts'), delta(sv.cNow - sv.cPrev, sv.cPrev, sv.has))}
            ${card('Savings goals', '🎯', goalsSaved, 'The total you have set aside across your Savings Goals. Goals are tracked separately from your transactions, so tick the first box below if that money is already part of an account balance.', goalsIncluded ? 'Already inside your balances.' : 'Added on top of your balances.', '<div class="mv-kpi-prev">Goals do not keep a history.</div>')}
        </div>
        ${tbl}
        <label class="nw-check"><input type="checkbox" ${goalsIncluded ? 'checked' : ''} onchange="setNwGoalsIncluded(this.checked)"> My savings goals are already inside my account balances (do not add them again)</label>
        ${unlNow > 0 ? `<label class="nw-check"><input type="checkbox" ${unlOn ? 'checked' : ''} onchange="setNwUnlinkedIncluded(this.checked)"> Also add ${fmt(unlNow)} that I recorded as “Investment” but did not link to an account (leave unticked if it went into one of the accounts above)</label>` : ''}
        ${comp}
        <div class="card" style="margin-bottom:16px">
            <div class="card-header"><h2>Net worth by month · ${yr}</h2><span style="font-size:0.76rem;color:var(--text-muted)">End of each month</span></div>
            ${trend}
        </div>
        <div class="mv-note">How this is worked out: each account's balance is the money in it from lines marked Paid (opening balance plus paid income, minus paid expenses). Net worth is those balances added together. Money moved between your own accounts is counted once, in the account that now holds it. Pending bills and income are not included until they are paid. Your investments are shown at what you put in, not their market value. A jump in the chart usually means you started tracking a new account that month.</div>`;
}

// Investments section for the printed monthly report (empty when there is nothing to show)
function investReportHtml(key) {
    const mName = rawMonthNames.find(m => String(key).startsWith(m));
    if (!mName) return '';
    const yr = parseInt(key.slice(mName.length), 10), mIdx = rawMonthNames.indexOf(mName);
    const cur = investMonth(key), prev = investMonth(monthKeyOfDate(new Date(yr, mIdx - 1, 1)));
    const total = investedThrough(yr, mIdx);
    if (!total && !cur.put.length && !cur.ret.length) return '';
    const row = (label, val) => `<tr><td>${label}</td><td class="n">${val}</td></tr>`;
    return `
            <h2>Investments</h2>
            <table class="sum"><tbody>
                ${row('Put in this month', fmt(cur.putTotal))}
                ${row('Put in last month', fmt(prev.putTotal))}
                ${row('Returns this month', fmt(cur.retTotal))}
                ${row('<strong>Total invested so far</strong>', '<strong>' + fmt(total) + '</strong>')}
            </tbody></table>`;
}



/* ---------- INTEREST ----------
   Interest = credit lines whose category starts with "Interest" (paid ones count as received).
   The rate is worked out from what the bank actually paid you:
   interest received / average daily balance, scaled to a full year. */
const INTEREST_RE = /^\s*interest/i;

/* interest credited on day 1..interestLateDays (per account, default 3) is counted in the month before; 0 turns this off */
function cleanLateDays(v) { const n = Number(v); return (v !== undefined && v !== null && v !== '' && Number.isInteger(n) && n >= 0 && n <= 5) ? n : 3; }
function intDayOf(t) { return parseInt(String(t.date || '').slice(0, 2), 10) || 99; }
/* the earlier month only "owns" a late payment if the earlier month has data (otherwise there is nothing to attach it to) */
function intHasPrevMonth(y, i) { const k = rawMonthNames[(i + 11) % 12] + (i === 0 ? y - 1 : y); const d = datasets[k]; return !!(d && Array.isArray(d.data)); }
function interestMonth(key) {
    const m = rawMonthNames.find(n => key.startsWith(n));
    const ds = datasets[key];
    if (!m || !ds || !Array.isArray(ds.data)) return null;
    const y = parseInt(key.slice(m.length), 10), i = rawMonthNames.indexOf(m);
    const days = new Date(y, i + 1, 0).getDate();
    const today = startOfToday(), first = new Date(y, i, 1), last = new Date(y, i, days);
    const elapsed = today < first ? 0 : (today < last ? today.getDate() : days);
    const open = getMonthFinancials(key).opening;
    const byDay = new Array(days + 1).fill(0);
    let interest = 0, received = 0, last_ = null;
    ds.data.forEach(t => {
        if (isRolloverTx(t)) return;
        const paid = txIsPaid(t);
        const c = parseFloat(t.credit) || 0;
        if (paid) { const d = Math.min(days, Math.max(1, parseInt(String(t.date).slice(0, 2), 10) || 1)); byDay[d] += c - (parseFloat(t.debit) || 0); }
        if (paid && c > 0 && INTEREST_RE.test(t.creditCat || '')) {
            received += c;   // what actually landed in this month (used by the sidebar)
            /* Banks pay on the 1st-3rd for the month that just ended, so those lines belong to the PREVIOUS month (counted there below) */
            if (intDayOf(t) <= interestLateDays && intHasPrevMonth(y, i)) return;
            interest += c; if (!last_ || parseDateString(t.date) > parseDateString(last_.date)) last_ = { date: t.date, amt: c };
        }
    });
    /* ...and interest that the bank paid in the first days of NEXT month is for this month */
    const nk = rawMonthNames[(i + 1) % 12] + (i === 11 ? y + 1 : y), nds = datasets[nk];
    if (nds && Array.isArray(nds.data)) nds.data.forEach(t => {
        if (isRolloverTx(t) || !txIsPaid(t)) return;
        const c = parseFloat(t.credit) || 0;
        if (c > 0 && INTEREST_RE.test(t.creditCat || '') && intDayOf(t) <= interestLateDays) { interest += c; if (!last_ || parseDateString(t.date) > parseDateString(last_.date)) last_ = { date: t.date, amt: c }; }
    });
    /* records that start part-way through the month: the balance before that day is unknown and is assumed to equal the opening balance */
    const startTx = ds.data.find(t => isRolloverTx(t) && (parseInt(String(t.date || '').slice(0, 2), 10) || 1) > 1);
    const partialFrom = startTx ? (parseInt(String(startTx.date).slice(0, 2), 10) || 0) : 0;
    let bal = open, sum = 0;
    for (let d = 1; d <= elapsed; d++) { bal += byDay[d]; sum += bal; }
    return { key, y, i, days, elapsed, avg: elapsed ? sum / elapsed : 0, interest, received, last: last_, partialFrom };
}

function openInterestEntry() {
    if (!creditCategories.some(c => INTEREST_RE.test(c))) { creditCategories.push('Interest'); saveToSupabase(); }
    openTransactionModal();
    document.getElementById('tm-type').value = 'credit';
    onTxnTypeChange();
    document.getElementById('tm-cat').value = 'Interest';
    txmCatTouched = true;
    document.getElementById('tm-desc').value = 'Interest';
    document.getElementById('tm-paid').checked = true;
    setTimeout(() => document.getElementById('tm-amount').focus(), 60);
}


/* ---- Interest charts: month vs previous month, month by month, growth, payment by payment ---- */
const INT_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function intRate(r) { return (r && r.avg > 0 && r.interest > 0 && r.days) ? (r.interest / r.avg) * (365 / r.days) * 100 : null; }
function intPrevMonth(r, yr) {
    const pi = (r.i + 11) % 12, py = r.i === 0 ? yr - 1 : yr;
    const p = interestMonth(rawMonthNames[pi] + py);
    return (p && p.elapsed > 0) ? p : null;
}
function interestPayments(yr) {
    const out = [];
    for (let i = 0; i < 12; i++) {
        const ds = datasets[rawMonthNames[i] + yr];
        if (!ds || !Array.isArray(ds.data)) continue;
        ds.data.forEach(t => {
            if (isRolloverTx(t) || !txIsPaid(t)) return;
            const c = parseFloat(t.credit) || 0;
            if (c > 0 && INTEREST_RE.test(t.creditCat || '')) { const d = parseDateString(t.date); if (d) out.push({ date: t.date, d, amt: c }); }
        });
    }
    out.sort((a, b) => a.d - b.d);
    return out;
}
function intChange(now, before) {
    if (before === null || before === undefined) return { txt: '—', cls: '' };
    const diff = now - before, pct = before > 0 ? (diff / before) * 100 : null;
    const cls = diff > 0.004 ? 'text-success' : (diff < -0.004 ? 'text-danger' : '');
    return { diff, pct, cls, txt: (Math.abs(diff) < 0.005 ? 'no change' : signedMoney(diff)) + (pct === null || Math.abs(diff) < 0.005 ? '' : ' (' + (pct > 0 ? '+' : '−') + Math.abs(pct).toFixed(1) + '%)') };
}
function intChartsHtml(yr, months, box) {
    const paid = months.filter(r => r.interest > 0);
    if (!paid.length) return '';
    const cur = paid[paid.length - 1], prev = intPrevMonth(cur, yr);
    const curName = INT_LONG[cur.i], prevName = prev ? INT_LONG[prev.i] : INT_LONG[(cur.i + 11) % 12];
    // 1) this month vs last month
    const cr = intRate(cur), pr = prev ? intRate(prev) : null;
    const ch = intChange(cur.interest, prev && prev.interest > 0 ? prev.interest : (prev ? 0 : null));
    const rch = (cr !== null && pr !== null) ? (cr - pr) : null;
    const maxCmp = Math.max(cur.interest, prev ? prev.interest : 0, 0.01);
    const bar = (label, val, rate, cls) => `<div class="int-cmp-row"><div class="int-cmp-lbl">${esc(label)}</div><div class="int-cmp-track"><div class="int-cmp-fill ${cls}" style="width:${Math.max(val > 0 ? 3 : 0, (val / maxCmp) * 100).toFixed(1)}%"></div></div><div class="int-cmp-val">${val > 0 ? fmt(val) : '—'}<span>${rate === null ? '' : rate.toFixed(2) + '% a year'}</span></div></div>`;
    const cmp = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">${esc(curName)} compared with ${esc(prevName)}</div>
        ${bar(curName, cur.interest, cr, 'now')}${bar(prevName, prev ? prev.interest : 0, pr, 'before')}
        <div class="int-cmp-sum">Change: <strong class="${ch.cls}">${esc(ch.txt)}</strong>${rch === null ? '' : ` &nbsp;·&nbsp; Yearly rate: <strong class="${rch > 0.004 ? 'text-success' : (rch < -0.004 ? 'text-danger' : '')}">${rch >= 0 ? '+' : '−'}${Math.abs(rch).toFixed(2)} points</strong>`}</div>
        <p class="acct-note" style="margin:8px 0 0">Months have different numbers of days, so the yearly rate is the fairest way to compare them.</p></div>`;

    // 2) month by month bars
    const W = Math.max(320, Math.min(960, Math.round((box.clientWidth || 640) - 44))), H = W < 500 ? 220 : 250;
    const pl = 54, pr_ = 14, pt = 26, pb = 30, iw = W - pl - pr_, ih = H - pt - pb;
    const maxV = Math.max(1, ...months.map(r => r.interest));
    const step = mvNiceStep(maxV, 4), tickN = Math.ceil(maxV / step), top = tickN * step;
    const yy = v => pt + (1 - v / top) * ih, slot = iw / 12, bw = Math.min(46, slot * 0.62);
    let grid = '', xl = '', bars = '';
    for (let k = 0; k <= tickN; k++) { const v = k * step, y = yy(v); grid += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr_}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(v).replace(/\.00$/, '')}</text>`; }
    const isPrev = r => !!(prev && r && prev.y === yr && r.i === prev.i), isCur = r => !!(r && r.i === cur.i);
    const byI = {}; months.forEach(r => { byI[r.i] = r; });
    for (let k = 0; k < 12; k++) {
        const cx = pl + slot * k + slot / 2, r = byI[k];
        if (W >= 500 || k % 2 === 0 || (r && isCur(r))) xl += `<text class="mv-axis${isCur(r) ? ' int-axis-now' : ''}" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${SHORT_MONTHS[k]}</text>`;
        if (!r || !(r.interest > 0)) continue;
        const h = Math.max(2, (r.interest / top) * ih), cls = isCur(r) ? 'now' : (isPrev(r) ? 'before' : 'other');
        const pm = intPrevMonth(r, yr), c2 = intChange(r.interest, pm && pm.interest > 0 ? pm.interest : null);
        const tip = `${INT_LONG[k]} ${yr}: ${fmt(r.interest)} interest` + (intRate(r) !== null ? ` (${intRate(r).toFixed(2)}% a year)` : '') + (c2.txt !== '—' ? `. Compared with ${INT_LONG[(k + 11) % 12]}: ${c2.txt}` : '');
        bars += `<rect class="int-bar ${cls}" x="${(cx - bw / 2).toFixed(1)}" y="${(pt + ih - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4"><title>${esc(tip)}</title></rect>`;
        if (W >= 560 || isCur(r)) bars += `<text class="int-val" x="${cx.toFixed(1)}" y="${(pt + ih - h - 6).toFixed(1)}" text-anchor="middle">${esc(fmt(r.interest))}</text>`;
    }
    const monthly = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Interest paid, month by month · ${yr}</div>
        <div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Interest paid each month in ${yr}">${grid}${xl}${bars}</svg></div>
        <div class="int-legend"><span><i class="int-sw now"></i>${esc(curName)}</span>${prev ? `<span><i class="int-sw before"></i>${esc(prevName)}</span>` : ''}<span><i class="int-sw other"></i>Other months</span></div></div>`;

    // 3) running total
    let run = 0; const pts = months.map(r => { run += r.interest; return { i: r.i, v: run, add: r.interest }; });
    const maxT = Math.max(1, run), stepT = mvNiceStep(maxT, 4), tickT = Math.ceil(maxT / stepT), topT = tickT * stepT;
    const x = i => pl + (i / 11) * iw, y2 = v => pt + (1 - v / topT) * ih;
    let g2 = '', x2 = '';
    for (let k = 0; k <= tickT; k++) { const v = k * stepT, y = y2(v); g2 += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr_}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(v).replace(/\.00$/, '')}</text>`; }
    for (let k = 0; k < 12; k++) if (W >= 500 || k % 2 === 0) x2 += `<text class="mv-axis" x="${x(k).toFixed(1)}" y="${H - 8}" text-anchor="middle">${SHORT_MONTHS[k]}</text>`;
    const line = pts.map((q, n) => (n ? 'L' : 'M') + x(q.i).toFixed(1) + ',' + y2(q.v).toFixed(1)).join('');
    const area = line + `L${x(pts[pts.length - 1].i).toFixed(1)},${y2(0).toFixed(1)}L${x(pts[0].i).toFixed(1)},${y2(0).toFixed(1)}Z`;
    const dots = pts.map(q => `<circle class="iv-dot${q.i === cur.i ? ' sel' : ''}" cx="${x(q.i).toFixed(1)}" cy="${y2(q.v).toFixed(1)}" r="${q.i === cur.i ? 6 : 4.5}"><title>${esc(SHORT_MONTHS[q.i] + ' ' + yr + ': ' + fmt(q.v) + ' earned so far (' + signedMoney(q.add) + ' this month)')}</title></circle>`).join('');
    const lastP = pts[pts.length - 1];
    const lbl = `<text class="iv-val" x="${Math.min(W - pr_ - 30, Math.max(pl + 30, x(lastP.i))).toFixed(1)}" y="${(y2(lastP.v) - 14).toFixed(1)}" text-anchor="middle">${esc(fmt(lastP.v))}</text>`;
    const growth = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Total interest earned so far · ${yr}</div>
        <div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Total interest earned so far in ${yr}: ${esc(fmt(lastP.v))}">${g2}${x2}<path class="iv-area" d="${area}"/><path class="iv-line" d="${line}"/>${dots}${lbl}</svg></div>
        <p class="acct-note" style="margin:8px 0 0">The line climbs each time the bank pays you. A steeper climb means bigger payments.</p></div>`;

    // 4) payment by payment
    const pays = interestPayments(yr);
    let list = '';
    if (pays.length) {
        const maxP = Math.max(...pays.map(p => p.amt));
        const rows = pays.map((p, n) => {
            const c = intChange(p.amt, n ? pays[n - 1].amt : null);
            return `<div class="int-pay"><div class="int-pay-date">${esc(p.date)}</div><div class="int-pay-track"><div class="int-pay-fill${n === pays.length - 1 ? ' now' : ''}" style="width:${Math.max(3, (p.amt / maxP) * 100).toFixed(1)}%"></div></div><div class="int-pay-amt">${fmt(p.amt)}</div><div class="int-pay-chg ${c.cls}">${n ? esc(c.txt) : 'first payment'}</div></div>`;
        }).reverse().join('');
        list = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Every interest payment, one by one · ${yr}</div><div class="int-pays">${rows}</div><p class="acct-note" style="margin:8px 0 0">Newest first. The change on each line is compared with the payment before it.</p></div>`;
    }
    return `<div class="int-charts">${cmp}${monthly}${growth}${list}</div>`;
}

function renderInterest() {
    const box = document.getElementById('int-body'), sub = document.getElementById('int-sub');
    if (!box) return;
    syncRolloverBalances();
    const yr = parseInt(selectedYear, 10);
    const months = [];
    for (let i = 0; i < 12; i++) { const r = interestMonth(rawMonthNames[i] + yr); if (r && r.elapsed > 0) months.push(r); }
    const firstInt = months.findIndex(r => r.interest > 0);
    const lastInt = months.reduce((n, r, k) => r.interest > 0 ? k : n, -1);   // months after the last payment have not been paid yet, so they are left out of the rate
    const counted = firstInt < 0 ? [] : months.slice(firstInt, lastInt + 1);
    const total = months.reduce((s, r) => s + r.interest, 0);
    const effDays = r => (r.interest > 0 ? r.days : r.elapsed);
    const days = counted.reduce((s, r) => s + effDays(r), 0);
    const wAvg = days ? counted.reduce((s, r) => s + r.avg * effDays(r), 0) / days : 0;
    const cTotal = counted.reduce((s, r) => s + r.interest, 0);
    const rate = (wAvg > 0 && days) ? (cTotal / wAvg) * (365 / days) * 100 : null;
    const lastPay = months.map(r => r.last).filter(Boolean).sort((a, b) => parseDateString(b.date) - parseDateString(a.date))[0] || null;
    sub.textContent = activeAccountName() + ' · ' + yr;
    if (!months.length || total <= 0) {
        box.innerHTML = `<div class="card"><div class="empty-note">No interest recorded for ${yr} yet.<br>When the bank pays you interest, add it as a credit with the category <strong>Interest</strong> (the button above does this for you). Then this page shows how much you earned and the rate you are really getting.</div></div>`;
        return;
    }
    const help = (t, h) => `<span class="stat-card-title">${t}<button type="button" class="help" data-help="${esc(h)}" aria-label="What is ${esc(t)}?">?</button></span>`;
    const firstActive = months.findIndex(r => r.avg > 0 || r.interest > 0);
    const rows = months.slice(Math.max(0, firstActive)).map(r => {
        const mr = (r.avg > 0 && r.interest > 0) ? (r.interest / r.avg) * (365 / r.days) * 100 : null;
        const mm = (r.avg > 0 && r.interest > 0) ? (r.interest / r.avg) * 100 : null;
        const pm = intPrevMonth(r, yr), cc = (r.interest > 0 && pm && pm.interest > 0) ? intChange(r.interest, pm.interest) : { txt: '—', cls: '' };
        return `<tr><td>${esc(new Date(yr, r.i, 1).toLocaleString('en-AU', { month: 'long' }))}${r.partialFrom ? ' <span class="int-est" title="Estimate: records start on day ' + r.partialFrom + '">≈</span>' : ''}</td><td>${fmt(r.avg)}</td><td class="${r.interest > 0 ? 'text-success' : ''}">${r.interest > 0 ? fmt(r.interest) : '—'}</td><td>${mm === null ? '—' : mm.toFixed(2) + '%'}</td><td>${mr === null ? '—' : mr.toFixed(2) + '%'}</td><td class="${cc.cls}">${esc(cc.txt)}</td></tr>`;
    }).join('');
    box.innerHTML = `
        <p class="int-hero">You earned <strong>${fmt(total)}</strong> in interest in ${yr}${rate === null ? '' : `, which works out to about <strong>${rate.toFixed(2)}% a year</strong> on an average balance of <strong>${fmt(wAvg)}</strong>`}.</p>
        <div class="ov-stats">
            <div class="stat-card">${help('Interest earned · ' + yr, 'All the interest the bank has paid into this account in ' + yr + '. Only lines with the category Interest that are marked Paid count.')}<span class="stat-card-value text-success">${fmt(total)}</span><span class="iv-desc">Paid into this account this year.</span></div>
            <div class="stat-card">${help('Rate you are getting', 'Interest received divided by your average daily balance, scaled up to a full year. Example: $500 earned on an average of $12,000 over 12 months is 4.17% a year. It is an estimate: it uses the balance recorded here, and starts from the first month interest was paid.')}<span class="stat-card-value">${rate === null ? '—' : rate.toFixed(2) + '%'}</span><span class="iv-desc">Per year, from what you were actually paid.</span></div>
            <div class="stat-card">${help('Average balance', 'The average of your daily balance since the first month interest was paid. Only lines marked Paid are counted.')}<span class="stat-card-value">${fmt(wAvg)}</span><span class="iv-desc">What the interest was earned on.</span></div>
            <div class="stat-card">${help('Last payment', 'The most recent interest payment recorded in this account.')}<span class="stat-card-value">${lastPay ? fmt(lastPay.amt) : '—'}</span><span class="iv-desc">${lastPay ? 'Paid on ' + esc(lastPay.date) : 'None yet.'}</span></div>
        </div>
        ${intChartsHtml(yr, months.slice(Math.max(0, firstActive)), box)}
        <div class="iv-sect" style="margin-top:20px">Month by month · ${yr}</div>
        <div class="table-container-clean iv-scroll"><table class="iv-table"><thead><tr><th>Month</th><th>Average balance</th><th>Interest paid</th><th>Rate per month</th><th>Rate per year</th><th>Change vs previous month</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="acct-note">A month with no interest is shown with a dash. If your bank pays interest monthly and a month is missing, add it so the rate stays accurate.</p>
        ${intEstimateNote(months)}
        <p class="acct-note">${interestLateDays > 0 ? `Interest paid on day 1–${interestLateDays} of a month is counted in the month before (banks pay for the month that just ended).` : 'Interest is counted in the month it was paid.'} <button type="button" class="cat-link" onclick="changeInterestLateDays()">Change</button></p>`;
}
/* note shown when an account's records start part-way through a month, which makes that month's balance (and rate) an estimate */
function intEstimateNote(ms) {
    const est = ms.filter(m => m && m.partialFrom && m.avg > 0);
    if (!est.length) return '';
    const names = est.map(m => INT_LONG[m.i] + ' (records start on the ' + m.partialFrom + 'th)').join(', ');
    return `<p class="acct-note">≈ <strong>Estimate:</strong> ${esc(names)}. The balance before that day is not in the app, so it is assumed to equal the opening balance. Months after it are exact.</p>`;
}
async function changeInterestLateDays() {
    const v = await uiChoice('Banks usually pay interest on the 1st for the month that just ended. How many days at the start of a month should count towards the month before?\n\nThis is saved for this account only.', [
        { text: 'Off', value: 0, kind: 'secondary' }, { text: '1 day', value: 1, kind: 'secondary' }, { text: '2 days', value: 2, kind: 'secondary' }, { text: '3 days (usual)', value: 3 }, { text: '5 days', value: 5, kind: 'secondary' }
    ], { title: 'Interest timing' });
    if (v === null || v === undefined) return;
    interestLateDays = cleanLateDays(v);
    captureActiveAccount(); saveToSupabase();
    showView(currentView);
    showToast(interestLateDays > 0 ? 'Interest on day 1–' + interestLateDays + ' now counts in the month before' : 'Interest now counts in the month it was paid');
}


/* ---------- INTEREST · ALL ACCOUNTS (Analytics) ----------
   Same idea as the Interest page, but adds up every account and also shows each account on its own. */
const INT_COLORS = ['#6d4aff', '#1ea885', '#e0932b', '#e5484d', '#2f8fe0', '#c04fd0', '#7a8699', '#b5a400'];
function intAllCollect(yr) {
    const out = [];
    accounts.forEach(a => {
        const d = withAccount(a.id, () => {
            ensureYearDatasetsExist(yr); syncRolloverBalances(yr);
            const ms = {};
            for (let i = 0; i < 12; i++) { const r = interestMonth(rawMonthNames[i] + yr); if (r && r.elapsed > 0) ms[i] = { interest: r.interest, avg: r.avg, days: r.days, elapsed: r.elapsed, partialFrom: r.partialFrom }; }
            const pd = interestMonth('december' + (yr - 1));
            const prevDec = (pd && pd.elapsed > 0) ? { interest: pd.interest, avg: pd.avg, days: pd.days, elapsed: pd.elapsed } : null;
            return { id: a.id, name: a.name, type: a.type, ms, prevDec, pays: interestPayments(yr) };
        });
        if (d) out.push(d);
    });
    return out;
}
function openAccountInterest(id) {
    switchAccount(id);
    showView('interest');
}
function renderInterestAll() {
    const box = document.getElementById('intall-body'), sub = document.getElementById('intall-sub');
    if (!box) return;
    const yr = parseInt(selectedYear, 10);
    if (sub) sub.textContent = 'All accounts · ' + yr;
    const all = intAllCollect(yr);
    const A = all.filter(d => Object.values(d.ms).some(m => m.interest > 0));
    if (!A.length) {
        box.innerHTML = `<div class="card"><div class="empty-note">No interest recorded in any account for ${yr} yet.<br>When a bank pays you interest, add it as a credit with the category <strong>Interest</strong> (the <strong>Interest</strong> page under Savings &amp; Investing has a button for this). Then this page adds everything up and compares your accounts.</div></div>`;
        return;
    }
    A.forEach((d, n) => { d.color = INT_COLORS[n % INT_COLORS.length]; });
    const months = [];
    for (let i = 0; i < 12; i++) {
        const parts = A.map(d => d.ms[i]);
        if (!parts.some(Boolean)) continue;
        months.push({ i, interest: parts.reduce((s, m) => s + (m ? m.interest : 0), 0), avg: parts.reduce((s, m) => s + (m ? m.avg : 0), 0), days: (parts.find(Boolean)).days, elapsed: (parts.find(Boolean)).elapsed });
    }
    const monthOf = i => months.find(m => m.i === i) || null;
    const totalPrev = i => {   // the calendar month before i, all accounts
        if (i > 0) return monthOf(i - 1);
        const parts = A.map(d => d.prevDec).filter(Boolean);
        return parts.length ? { interest: parts.reduce((s, m) => s + m.interest, 0), avg: parts.reduce((s, m) => s + m.avg, 0), days: parts[0].days, i: 11 } : null;
    };
    const acctPrev = (d, i) => i > 0 ? (d.ms[i - 1] || null) : d.prevDec;
    const rateOf = m => (m && m.avg > 0 && m.interest > 0 && m.days) ? (m.interest / m.avg) * (365 / m.days) * 100 : null;
    const paid = months.filter(m => m.interest > 0);
    const cur = paid[paid.length - 1], prev = totalPrev(cur.i);
    const total = months.reduce((s, m) => s + m.interest, 0);
    const firstI = paid[0].i;
    const counted = months.filter(m => m.i >= firstI && m.i <= paid[paid.length - 1].i);
    const effM = m => (m.interest > 0 ? m.days : m.elapsed);
    const cDays = counted.reduce((s, m) => s + effM(m), 0);
    const wAvg = cDays ? counted.reduce((s, m) => s + m.avg * effM(m), 0) / cDays : 0;
    const cTotal = counted.reduce((s, m) => s + m.interest, 0);
    const rate = (wAvg > 0 && cDays) ? (cTotal / wAvg) * (365 / cDays) * 100 : null;
    const allPays = [];
    A.forEach(d => d.pays.forEach(p => allPays.push({ ...p, acct: d })));
    allPays.sort((a, b) => a.d - b.d);
    const lastPay = allPays[allPays.length - 1] || null;
    const help = (t, h) => `<span class="stat-card-title">${t}<button type="button" class="help" data-help="${esc(h)}" aria-label="What is ${esc(t)}?">?</button></span>`;
    const dot = c => `<i class="int-sw" style="background:${c};opacity:1"></i>`;

    const hero = `<p class="int-hero">Across <strong>${A.length}</strong> account${A.length === 1 ? '' : 's'} you earned <strong>${fmt(total)}</strong> in interest in ${yr}${rate === null ? '' : `, about <strong>${rate.toFixed(2)}% a year</strong> on an average combined balance of <strong>${fmt(wAvg)}</strong>`}.</p>
        <div class="ov-stats">
            <div class="stat-card">${help('Interest earned · ' + yr, 'All interest paid into every account in ' + yr + ' (lines with the category Interest that are marked Paid).')}<span class="stat-card-value text-success">${fmt(total)}</span><span class="iv-desc">All accounts together.</span></div>
            <div class="stat-card">${help('Combined rate', 'Total interest divided by the combined average daily balance of the accounts, scaled to a full year. It starts from the first month any interest was paid.')}<span class="stat-card-value">${rate === null ? '—' : rate.toFixed(2) + '%'}</span><span class="iv-desc">Per year, all accounts.</span></div>
            <div class="stat-card">${help('Average balance', 'The average daily balance of these accounts added together, since the first month interest was paid.')}<span class="stat-card-value">${fmt(wAvg)}</span><span class="iv-desc">What the interest was earned on.</span></div>
            <div class="stat-card">${help('Last payment', 'The most recent interest payment in any account.')}<span class="stat-card-value">${lastPay ? fmt(lastPay.amt) : '—'}</span><span class="iv-desc">${lastPay ? esc(lastPay.acct.name) + ' · ' + esc(lastPay.date) : 'None yet.'}</span></div>
        </div>`;

    // 1) all accounts: latest month vs month before, then each account
    const curName = INT_LONG[cur.i], prevName = INT_LONG[(cur.i + 11) % 12];
    const pInt = prev && prev.interest > 0 ? prev.interest : (prev ? 0 : null);
    const ch = intChange(cur.interest, pInt), cr = rateOf(cur), pr = prev ? rateOf(prev) : null;
    const rch = (cr !== null && pr !== null) ? cr - pr : null;
    const mx = Math.max(cur.interest, prev ? prev.interest : 0, 0.01);
    const bar = (label, val, r, cls) => `<div class="int-cmp-row"><div class="int-cmp-lbl">${esc(label)}</div><div class="int-cmp-track"><div class="int-cmp-fill ${cls}" style="width:${Math.max(val > 0 ? 3 : 0, (val / mx) * 100).toFixed(1)}%"></div></div><div class="int-cmp-val">${val > 0 ? fmt(val) : '—'}<span>${r === null ? '' : r.toFixed(2) + '% a year'}</span></div></div>`;
    const acctRows = A.map(d => {
        const c = d.ms[cur.i], p = acctPrev(d, cur.i);
        const ci = c ? c.interest : 0, pi = p ? p.interest : null;
        const cc = (ci > 0 && pi !== null && pi > 0) ? intChange(ci, pi) : { txt: '—', cls: '' };
        return `<tr><td>${dot(d.color)}<button type="button" class="cat-link" data-acct="${esc(d.id)}" onclick="openAccountInterest(this.dataset.acct)" title="Open ${esc(d.name)}">${esc(d.name)}</button></td><td>${pi !== null && pi > 0 ? fmt(pi) : '—'}</td><td class="${ci > 0 ? 'text-success' : ''}">${ci > 0 ? fmt(ci) : '—'}</td><td class="${cc.cls}">${esc(cc.txt)}</td></tr>`;
    }).join('');
    const cmp = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">${esc(curName)} compared with ${esc(prevName)} · all accounts</div>
        ${bar(curName, cur.interest, cr, 'now')}${bar(prevName, prev ? prev.interest : 0, pr, 'before')}
        <div class="int-cmp-sum">Change: <strong class="${ch.cls}">${esc(ch.txt)}</strong>${rch === null ? '' : ` &nbsp;·&nbsp; Yearly rate: <strong class="${rch > 0.004 ? 'text-success' : (rch < -0.004 ? 'text-danger' : '')}">${rch >= 0 ? '+' : '−'}${Math.abs(rch).toFixed(2)} points</strong>`}</div>
        <div class="iv-sect" style="margin-top:16px">Account by account</div>
        <div class="table-container-clean iv-scroll"><table class="iv-table"><thead><tr><th>Account</th><th>${esc(prevName)}</th><th>${esc(curName)}</th><th>Change</th></tr></thead><tbody>${acctRows}</tbody></table></div>
        <p class="acct-note" style="margin:8px 0 0">Months have different numbers of days, so the yearly rate is the fairest way to compare them.</p></div>`;

    // shared chart geometry
    const W = Math.max(320, Math.min(960, Math.round((box.clientWidth || 640) - 44))), H = W < 500 ? 220 : 250;
    const pl = 54, pr_ = 14, pt = 26, pb = 30, iw = W - pl - pr_, ih = H - pt - pb;
    const gridFor = (maxV, yfn) => {
        const step = mvNiceStep(maxV, 4), n = Math.ceil(maxV / step); let g = '';
        for (let k = 0; k <= n; k++) { const v = k * step, y = yfn(v, n * step); g += `<line class="mv-grid-line" x1="${pl}" x2="${W - pr_}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="mv-axis" x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(v).replace(/\.00$/, '')}</text>`; }
        return { g, top: n * step };
    };
    const legend = `<div class="int-legend">${A.map(d => `<span>${dot(d.color)}${esc(d.name)}</span>`).join('')}</div>`;

    // 2) stacked bars by account
    const maxM = Math.max(1, ...months.map(m => m.interest));
    const gb = gridFor(maxM, (v, top) => pt + (1 - v / top) * ih);
    const slot = iw / 12, bw = Math.min(46, slot * 0.62);
    let xl = '', bars = '';
    for (let k = 0; k < 12; k++) {
        const cx = pl + slot * k + slot / 2, m = monthOf(k);
        if (W >= 500 || k % 2 === 0 || (m && k === cur.i)) xl += `<text class="mv-axis${k === cur.i ? ' int-axis-now' : ''}" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${SHORT_MONTHS[k]}</text>`;
        if (!m || !(m.interest > 0)) continue;
        let acc = 0;
        A.forEach(d => {
            const v = d.ms[k] ? d.ms[k].interest : 0; if (!(v > 0)) return;
            const h = Math.max(1.5, (v / gb.top) * ih), y = pt + ih - (acc / gb.top) * ih - h; acc += v;
            bars += `<rect class="int-seg" x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${d.color}"><title>${esc(d.name + ', ' + INT_LONG[k] + ' ' + yr + ': ' + fmt(v))}</title></rect>`;
        });
        if (W >= 560 || k === cur.i) bars += `<text class="int-val" x="${cx.toFixed(1)}" y="${(pt + ih - (m.interest / gb.top) * ih - 6).toFixed(1)}" text-anchor="middle">${esc(fmt(m.interest))}</text>`;
    }
    const monthly = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Interest paid each month, by account · ${yr}</div>
        <div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Interest paid each month in ${yr}, split by account">${gb.g}${xl}${bars}</svg></div>${legend}</div>`;

    // 3) running totals: one line per account + the total
    const cum = (get) => { let r = 0; return months.map(m => { r += get(m.i); return { i: m.i, v: r }; }); };
    const totPts = cum(i => (monthOf(i) ? monthOf(i).interest : 0));
    const acctPts = A.map(d => ({ d, pts: cum(i => (d.ms[i] ? d.ms[i].interest : 0)) }));
    const maxT = Math.max(1, totPts[totPts.length - 1].v);
    const gt = gridFor(maxT, (v, top) => pt + (1 - v / top) * ih);
    const x = i => pl + (i / 11) * iw, y2 = v => pt + (1 - v / gt.top) * ih;
    let x2 = '';
    for (let k = 0; k < 12; k++) if (W >= 500 || k % 2 === 0) x2 += `<text class="mv-axis" x="${x(k).toFixed(1)}" y="${H - 8}" text-anchor="middle">${SHORT_MONTHS[k]}</text>`;
    const path = pts => pts.map((q, n) => (n ? 'L' : 'M') + x(q.i).toFixed(1) + ',' + y2(q.v).toFixed(1)).join('');
    const area = path(totPts) + `L${x(totPts[totPts.length - 1].i).toFixed(1)},${y2(0).toFixed(1)}L${x(totPts[0].i).toFixed(1)},${y2(0).toFixed(1)}Z`;
    const aLines = acctPts.map(o => `<path class="int-aline" d="${path(o.pts)}" stroke="${o.d.color}"><title>${esc(o.d.name)}</title></path>`).join('');
    const tDots = totPts.map(q => `<circle class="int-tdot" cx="${x(q.i).toFixed(1)}" cy="${y2(q.v).toFixed(1)}" r="${q.i === cur.i ? 6 : 4.5}"><title>${esc('All accounts, ' + SHORT_MONTHS[q.i] + ' ' + yr + ': ' + fmt(q.v) + ' earned so far')}</title></circle>`).join('');
    const lastT = totPts[totPts.length - 1];
    const lbl = `<text class="iv-val" x="${Math.min(W - pr_ - 30, Math.max(pl + 30, x(lastT.i))).toFixed(1)}" y="${(y2(lastT.v) - 14).toFixed(1)}" text-anchor="middle">${esc(fmt(lastT.v))}</text>`;
    const growth = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Total interest earned so far · ${yr}</div>
        <div class="iv-grow"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Total interest earned so far in ${yr}: ${esc(fmt(lastT.v))}">${gt.g}${x2}<path class="iv-area int-tarea" d="${area}"/>${aLines}<path class="int-tline" d="${path(totPts)}"/>${tDots}${lbl}</svg></div>
        ${legend}<p class="acct-note" style="margin:8px 0 0">The thick white (or dark, in light mode) line is all accounts together. The thin coloured lines are each account.</p></div>`;

    // 4) account-by-account table for the year
    const rows = A.map(d => {
        const tot = Object.values(d.ms).reduce((s, m) => s + m.interest, 0);
        const fi = Math.min(...Object.keys(d.ms).filter(k => d.ms[k].interest > 0).map(Number));
        const li = Math.max(...Object.keys(d.ms).filter(k => d.ms[k].interest > 0).map(Number));
        const cs = Object.keys(d.ms).map(Number).filter(k => k >= fi && k <= li);
        const effK = k => (d.ms[k].interest > 0 ? d.ms[k].days : d.ms[k].elapsed);
        const dd = cs.reduce((s, k) => s + effK(k), 0), av = dd ? cs.reduce((s, k) => s + d.ms[k].avg * effK(k), 0) / dd : 0;
        const ct = cs.reduce((s, k) => s + d.ms[k].interest, 0), r = (av > 0 && dd) ? (ct / av) * (365 / dd) * 100 : null;
        const rm = r !== null ? r / 12 : null;
        const share = total > 0 ? (tot / total) * 100 : 0;
        return `<tr><td>${dot(d.color)}<button type="button" class="cat-link" data-acct="${esc(d.id)}" onclick="openAccountInterest(this.dataset.acct)" title="Open ${esc(d.name)}">${esc(d.name)}</button></td><td class="text-success">${fmt(tot)}</td><td>${fmt(av)}</td><td>${rm === null ? '—' : rm.toFixed(2) + '%'}</td><td>${r === null ? '—' : r.toFixed(2) + '%'}</td><td><span class="int-share"><span style="width:${share.toFixed(1)}%;background:${d.color}"></span></span> ${share.toFixed(0)}%</td></tr>`;
    }).join('');
    const table = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Each account · ${yr}</div>
        <div class="table-container-clean iv-scroll"><table class="iv-table"><thead><tr><th>Account</th><th>Interest earned</th><th>Average balance</th><th>Rate per month</th><th>Rate per year</th><th>Share of total</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;

    // 5) every payment, one by one (change compared with the same account's previous payment)
    const lastBy = {};
    allPays.forEach(p => { p.before = lastBy[p.acct.id] === undefined ? null : lastBy[p.acct.id]; lastBy[p.acct.id] = p.amt; });
    const maxP = Math.max(...allPays.map(p => p.amt));
    const prow = allPays.map((p, n) => {
        const c = intChange(p.amt, p.before);
        return `<div class="int-pay int-pay-all"><div class="int-pay-date">${esc(p.date)}</div><div class="int-pay-acct">${dot(p.acct.color)}${esc(p.acct.name)}</div><div class="int-pay-track"><div class="int-pay-fill${n === allPays.length - 1 ? ' now' : ''}" style="width:${Math.max(3, (p.amt / maxP) * 100).toFixed(1)}%;background:${p.acct.color}"></div></div><div class="int-pay-amt">${fmt(p.amt)}</div><div class="int-pay-chg ${c.cls}">${p.before === null ? 'first payment' : esc(c.txt)}</div></div>`;
    }).reverse().join('');
    const pays = `<div class="card int-card"><div class="iv-sect" style="margin-top:0">Every interest payment, one by one · ${yr}</div><div class="int-pays">${prow}</div><p class="acct-note" style="margin:8px 0 0">Newest first. The change on each line is compared with the previous payment into the same account.</p></div>`;

    const estAll = [];
    A.forEach(d => { Object.keys(d.ms).forEach(k => { const m = d.ms[k]; if (m.partialFrom && m.avg > 0) estAll.push(d.name + ' – ' + INT_LONG[k] + ' (starts on the ' + m.partialFrom + 'th)'); }); });
    const estNote = estAll.length ? `<p class="acct-note" style="margin:10px 4px 0">≈ <strong>Estimates:</strong> ${esc(estAll.join(', '))}. The balance before that day is not in the app, so it is assumed to equal the opening balance.</p>` : '';
    box.innerHTML = hero + `<div class="int-charts">${cmp}${monthly}${growth}${table}${pays}</div>` + estNote;
}

/* ---------- SCHEDULES: payments you expect, with Missed / Due / Upcoming / Scheduled status ---------- */
    let editingSchedId = null;
    const SCHED_CYCLES = { once: 'Does not repeat', weekly: 'Weekly', fortnightly: 'Fortnightly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };

    function schedStatus(s, today) {
        if (s.active === false) return { key: 'paused', label: 'Paused' };
        const d = parseIso(s.nextDate);
        if (!d) return { key: 'scheduled', label: 'Scheduled' };
        const n = daysBetween(today, d);
        if (n < 0) return { key: 'missed', label: 'Missed' };
        if (n === 0) return { key: 'due', label: 'Due' };
        if (n <= 7) return { key: 'upcoming', label: 'Upcoming' };
        return { key: 'scheduled', label: 'Scheduled' };
    }
    // the date after this one (keeps "the 31st" meaning the last day of shorter months)
    function schedNextDate(s) {
        const a = parseIso(s.nextDate);
        if (!a || !s.cycle || s.cycle === 'once') return null;
        if (s.cycle === 'weekly') return addDays(a, 7);
        if (s.cycle === 'fortnightly') return addDays(a, 14);
        const step = s.cycle === 'quarterly' ? 3 : s.cycle === 'yearly' ? 12 : 1;
        const d = addMonthsClamped(a, step);
        const anchor = s.anchor || a.getDate();
        const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        return new Date(d.getFullYear(), d.getMonth(), Math.min(anchor, last));
    }
    function schedMoveOn(s) {
        const nx = schedNextDate(s);
        if (!nx) { schedules = schedules.filter(x => x !== s); return 'done'; }
        s.nextDate = isoDate(nx);
        return 'moved';
    }
    /* display only: this schedule's next date is already in Transactions (same name and amount), so nothing is left to post.
       Returns the matching line or null. It never changes any data, and the auto-add / Post logic is unchanged. */
    function schedCoveredBy(s) {
        if (!s || s.active === false || s.kind === 'transfer') return null;
        const d = parseIso(s.nextDate);
        return d ? ledgerFindScheduleOccurrence(s, d) : null;
    }
    function schedOpenCount() {
        const t = startOfToday();
        let n = 0, late = 0;
        schedules.forEach(s => { if (schedCoveredBy(s)) return; const k = schedStatus(s, t).key; if (k === 'missed') { n++; late++; } else if (k === 'due') n++; });
        return { n, late };
    }
    function updateSchedBadge() {
        const b = document.getElementById('nav-due-sched');
        if (!b) return;
        const c = schedOpenCount();
        b.hidden = !c.n;
        b.innerText = String(c.n);
        b.classList.toggle('late', c.late > 0);
        b.title = c.n ? `${c.n} schedule${c.n === 1 ? '' : 's'} due${c.late ? ', ' + c.late + ' missed' : ''}` : '';
    }

    function renderSchedules() {
        const tbody = document.getElementById('sched-tbody');
        if (!tbody) return;
        const today = startOfToday();
        const q = (document.getElementById('sched-filter').value || '').toLowerCase().trim();
        const acctName = activeAccountName();
        const rows = schedules.map(s => ({ s, st: schedStatus(s, today), d: parseIso(s.nextDate) }))
            .filter(r => !q || [r.s.name, r.s.payee, acctName, r.s.category].join(' ').toLowerCase().includes(q))
            .sort((a, b) => (a.d ? a.d.getTime() : Infinity) - (b.d ? b.d.getTime() : Infinity));
        const c = schedOpenCount();
        const chip = document.getElementById('sched-chip');
        if (chip) chip.textContent = schedules.length ? `${schedules.length} schedule${schedules.length === 1 ? '' : 's'}${c.n ? ' · ' + c.n + ' to post' : ''}` : 'None yet';
        const apx = document.getElementById('sched-auto'); if (apx) apx.checked = autoPostSchedules;
        const pa = document.getElementById('sched-postall');
        if (pa) pa.style.display = c.n ? '' : 'none';
        updateSchedBadge();
        if (!rows.length) {
            tbody.innerHTML = `<tr class="empty-state"><td colspan="8">${schedules.length ? 'No schedules match your filter.' : 'No schedules yet. Click <b>+ Add Schedule</b> for a bill or payment you expect (rent, internet, a transfer to savings...).'}</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map(({ s, st, d }) => {
            const dest = s.kind === 'transfer' ? accounts.find(a => a.id === s.toAccount) : null;
            const acct = s.kind === 'transfer' ? `${esc(acctName)} → ${esc(dest ? dest.name : '(deleted account)')}` : esc(acctName);
            const sign = s.kind === 'in' ? 'text-success' : s.kind === 'transfer' ? 'sched-amt-xfer' : 'text-danger';
            const cov = schedCoveredBy(s);
            const badge = cov
                ? `<span class="sch-badge covered" title="${esc('A matching line is already in Transactions (' + (cov.desc || '') + ', ' + cov.date + ', ' + (String(cov.paid || '').toLowerCase() === 'yes' ? 'Paid' : 'Pending') + '). Nothing will be added twice; the schedule moves on by itself.')}">✓ Already in Transactions</span>`
                : `<span class="sch-badge ${st.key}">${st.key === 'missed' ? '⛔ ' : st.key === 'due' ? '⚠ ' : ''}${st.label}</span>`;
            return `<tr class="${st.key === 'paused' ? 'sub-row-paused' : ''}" data-sid="${esc(s.id)}">
                <td style="font-weight:600;">${esc(s.name)}</td>
                <td>${s.payee ? esc(s.payee) : '<span class="sched-none">None</span>'}</td>
                <td>${acct}</td>
                <td>${d ? esc(toAUFormat(s.nextDate)) : '--'}</td>
                <td>${badge}</td>
                <td class="col-num ${sign}">${fmt(s.amount)}</td>
                <td style="text-align:center;">${s.cycle && s.cycle !== 'once' ? '<span class="sched-tick" title="' + esc(SCHED_CYCLES[s.cycle] || '') + '">✓</span>' : ''}</td>
                <td class="col-action"><button type="button" class="sched-more" aria-label="More" data-id="${esc(s.id)}" onclick="openSchedMenu(this.dataset.id, this)">⋯</button></td>
            </tr>`;
        }).join('');
    }

    function closeSchedMenu() { const m = document.getElementById('sched-menu'); if (m) m.remove(); }
    function openSchedMenu(id, btn) {
        const wasOpen = document.getElementById('sched-menu') && document.getElementById('sched-menu').dataset.id === id;
        closeSchedMenu();
        if (wasOpen) return;
        const s = schedules.find(x => x.id === id);
        if (!s) return;
        const m = document.createElement('div');
        m.id = 'sched-menu'; m.className = 'sched-menu'; m.dataset.id = id;
        const item = (label, fn, cls) => `<button type="button" class="${cls || ''}" onclick="closeSchedMenu(); ${fn}">${label}</button>`;
        m.innerHTML = (s.active === false ? '' :
            item('Post transaction', `postSchedule('${id}', true)`) +
            item('Post as pending', `postSchedule('${id}', false)`) +
            item('Skip this date', `skipSchedule('${id}')`)) +
            item(s.active === false ? 'Resume' : 'Pause', `toggleSchedule('${id}')`) +
            item('Edit', `openScheduleModal('${id}')`) +
            item('Delete', `deleteSchedule('${id}')`, 'danger');
        document.body.appendChild(m);
        const r = btn.getBoundingClientRect();
        const w = m.offsetWidth, h = m.offsetHeight;
        let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w));
        let top = r.bottom + 4 + window.scrollY;
        if (r.bottom + h + 8 > window.innerHeight && r.top > h + 8) top = r.top - h - 4 + window.scrollY;
        m.style.left = (left + window.scrollX) + 'px'; m.style.top = top + 'px';
    }
    document.addEventListener('click', e => { if (!e.target.closest('#sched-menu') && !e.target.closest('.sched-more')) closeSchedMenu(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSchedMenu(); });

    function onSchedKindChange() {
        const kind = document.getElementById('sm-kind').value;
        if (kind === 'transfer' && !transferTargets().length) {
            document.getElementById('sm-kind').value = 'out';
            showToast('Add a second account first (Account menu at the top > New account)', true);
        }
        fillSchedCategories(document.getElementById('sm-kind').value);
    }
    function fillSchedCategories(kind, keep) {
        const isTr = kind === 'transfer';
        document.getElementById('sm-cat-wrap').style.display = isTr ? 'none' : '';
        document.getElementById('sm-dest-wrap').style.display = isTr ? '' : 'none';
        if (isTr) document.getElementById('sm-dest').innerHTML = transferTargets().map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
        const list = kind === 'in' ? creditCategories : categories;
        const sel = document.getElementById('sm-cat');
        sel.innerHTML = '<option value="">-- None --</option>' + [...list].sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        if (keep && [...sel.options].some(o => o.value === keep)) sel.value = keep;
    }
    function openScheduleModal(id) {
        const s = id ? schedules.find(x => x.id === id) : null;
        editingSchedId = s ? s.id : null;
        schedFromTx = null;
        const onceOpt = document.querySelector('#sm-cycle option[value="once"]'); if (onceOpt) onceOpt.disabled = false;
        const fromNote = document.getElementById('sm-fromtx-note'); if (fromNote) fromNote.style.display = 'none';
        document.getElementById('sched-modal-title').textContent = s ? 'Edit Schedule' : 'New Schedule';
        document.getElementById('sm-save').textContent = s ? 'Save changes' : 'Save Schedule';
        document.getElementById('sm-name').value = s ? s.name : '';
        document.getElementById('sm-payee').value = s ? (s.payee || '') : '';
        document.getElementById('sm-amount').value = s ? s.amount : '';
        document.getElementById('sm-kind').value = s ? (s.kind || 'out') : 'out';
        fillSchedCategories(document.getElementById('sm-kind').value, s ? s.category : '');
        if (s && s.kind === 'transfer') document.getElementById('sm-dest').value = s.toAccount;
        document.getElementById('sm-date').value = s ? s.nextDate : isoDate(startOfToday());
        document.getElementById('sm-cycle').value = s ? (s.cycle || 'once') : 'monthly';
        document.getElementById('sched-modal').style.display = 'flex';
        setTimeout(() => document.getElementById('sm-name').focus(), 50);
    }
    function closeScheduleModal() { const m = document.getElementById('sched-modal'); if (m) m.style.display = 'none'; editingSchedId = null; schedFromTx = null; }

    // ---- "Repeat this line": turn a transaction that is already in the ledger into a schedule ----
    let schedFromTx = null;   // { iso, dateTouched } while the Schedule window was opened from a ledger line
    function schedKindOfTx(tx) {
        if (tx.xfer && tx.xfer.to) return 'transfer';
        return (parseFloat(tx.debit) || 0) > 0 ? 'out' : 'in';
    }
    function findScheduleForTx(tx) {
        if (!tx) return null;
        const name = String(tx.desc || '').trim().toLowerCase(), kind = schedKindOfTx(tx);
        if (!name) return null;
        return schedules.find(s => {
            const names = [s.name, s.payee].map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
            return names.includes(name) && s.kind === kind;
        }) || null;
    }
    // the first repeat AFTER this line's own date, so the line you already have is never added a second time
    function schedFirstDateAfter(iso, cycle) {
        const d = parseIso(iso);
        if (!d) return iso;
        const nx = schedNextDate({ nextDate: iso, cycle: cycle, anchor: d.getDate() });
        return nx ? isoDate(nx) : iso;
    }
    function openScheduleFromTx(index) {
        const tx = datasets[activeMonthKey] && datasets[activeMonthKey].data[index];
        if (!tx || isRolloverTx(tx)) return;
        const existing = findScheduleForTx(tx);
        if (existing) { openScheduleModal(existing.id); showToast('This one is already in Schedules - opened it for you'); return; }
        const kind = schedKindOfTx(tx);
        if (kind === 'transfer' && !accounts.some(a => a.id === tx.xfer.to && a.id !== activeAccountId)) { showToast('The account this transfer goes to no longer exists', true); return; }
        const d = parseTxDate(tx.date);
        const iso = isoDate(d || startOfToday());
        openScheduleModal();
        schedFromTx = { iso, dateTouched: false };
        const amt = kind === 'in' ? (parseFloat(tx.credit) || 0) : (parseFloat(tx.debit) || 0);
        document.getElementById('sched-modal-title').textContent = 'Repeat this transaction';
        document.getElementById('sm-save').textContent = 'Add to Schedules';
        document.getElementById('sm-name').value = tx.desc || '';
        document.getElementById('sm-amount').value = amt;
        document.getElementById('sm-kind').value = kind;
        fillSchedCategories(kind, kind === 'in' ? (tx.creditCat || '') : (tx.cost || ''));
        if (kind === 'transfer') document.getElementById('sm-dest').value = tx.xfer.to;
        document.getElementById('sm-cycle').value = 'monthly';
        const once = document.querySelector('#sm-cycle option[value="once"]'); if (once) once.disabled = true;
        document.getElementById('sm-date').value = schedFirstDateAfter(iso, 'monthly');
        const note = document.getElementById('sm-fromtx-note');
        if (note) { note.style.display = ''; note.textContent = 'This line stays in your ledger as it is. The schedule starts from the next one, so nothing is added twice.'; }
    }
    function onSchedCycleChange() {
        if (!schedFromTx || schedFromTx.dateTouched) return;
        document.getElementById('sm-date').value = schedFirstDateAfter(schedFromTx.iso, document.getElementById('sm-cycle').value);
    }
    function saveSchedule() {
        const name = document.getElementById('sm-name').value.trim();
        const payee = document.getElementById('sm-payee').value.trim();
        const amount = parseFloat(document.getElementById('sm-amount').value);
        const kind = document.getElementById('sm-kind').value;
        const date = document.getElementById('sm-date').value;
        const cycle = document.getElementById('sm-cycle').value;
        if (!name) { showToast('Add a name', true); document.getElementById('sm-name').focus(); return; }
        if (!(amount > 0)) { showToast('Enter an amount above $0', true); document.getElementById('sm-amount').focus(); return; }
        const d = parseIso(date);
        if (!d) { showToast('Pick the next date', true); return; }
        if (!SCHED_CYCLES[cycle]) { showToast('Pick how often it repeats', true); return; }
        let toAccount = '';
        if (kind === 'transfer') {
            toAccount = document.getElementById('sm-dest').value;
            if (!accounts.some(a => a.id === toAccount && a.id !== activeAccountId)) { showToast('Pick the account to send the money to', true); return; }
        }
        /* keep the original day of the month: a date clamped to the 28th must not turn a month-end schedule into a 28th schedule */
        let anchor = d.getDate();
        const dimOf = x => new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
        const prevS = editingSchedId ? schedules.find(x => x.id === editingSchedId) : null;
        if (prevS && prevS.anchor > anchor && anchor === Math.min(prevS.anchor, dimOf(d))) anchor = prevS.anchor;
        else if (!editingSchedId && schedFromTx && !schedFromTx.dateTouched) { const sd = parseIso(schedFromTx.iso); if (sd) anchor = sd.getDate(); }
        const rec = { name, payee, amount, kind, cycle, nextDate: date, anchor, category: kind === 'transfer' ? '' : document.getElementById('sm-cat').value, toAccount, active: true };
        if (editingSchedId) {
            const s = schedules.find(x => x.id === editingSchedId);
            if (s) { rec.active = s.active !== false; Object.assign(s, rec); }
        } else schedules.push(Object.assign({ id: newId() }, rec));
        const wasEdit = !!editingSchedId;
        closeScheduleModal();
        renderApp();
        saveToSupabase();
        showToast(wasEdit ? `"${name}" updated` : `"${name}" scheduled`);
    }

    // add the line to the Transactions ledger for this schedule's date, then move the schedule on
    function makeScheduleTx(s, paid) {
        const d = parseIso(s.nextDate);
        if (!d) return null;
        const yr = String(d.getFullYear());
        if (!allYears.includes(yr)) { showToast(`${yr} is outside the years this dashboard covers`, true); return null; }
        ensureYearDatasetsExist(yr);
        const key = rawMonthNames[d.getMonth()] + yr;
        const out = s.kind !== 'in';
        const isTr = s.kind === 'transfer';
        let dest = null;
        if (isTr) {
            dest = accounts.find(a => a.id === s.toAccount && a.id !== activeAccountId);
            if (!dest) { showToast(`"${s.name}": the account to send to no longer exists. Edit the schedule.`, true); return null; }
            if (!categories.includes('Transfer Out')) categories.push('Transfer Out');
        }
        const tx = {
            date: toAUFormat(s.nextDate), desc: s.payee || s.name,
            cost: isTr ? 'Transfer Out' : (out ? (s.category || '') : ''), creditCat: out ? '' : (s.category || ''),
            type: out ? 'Fixed' : '',
            credit: out ? 0 : s.amount, debit: out ? s.amount : 0,
            method: isTr ? 'Transfer' : (out ? 'Debit' : 'Credit'), paid: paid ? 'Yes' : 'NO'
        };
        datasets[key].data.push(tx);
        datasets[key].data.sort((a, b) => parseDateString(a.date) - parseDateString(b.date));
        if (isTr) { tx.xfer = { to: dest.id, id: newLinkId() }; reconcileTransfers(); }
        return tx;
    }
    function postSchedule(id, paid) {
        const s = schedules.find(x => x.id === id);
        if (!s) return;
        const occurrenceDate = s.nextDate;
        const occurrence = parseIso(occurrenceDate);
        if (occurrence && ledgerHasScheduleOccurrence(s, occurrence)) {
            const r = schedMoveOn(s);
            renderApp();
            saveToSupabase();
            showToast(`"${s.name}" is already in Transactions for ${toAUFormat(occurrenceDate)}; the schedule was moved on` + (r === 'done' ? '' : ` · next ${toAUFormat(s.nextDate)}`));
            return;
        }
        const tx = makeScheduleTx(s, paid);
        if (!tx) return;
        const r = schedMoveOn(s);
        syncRolloverBalances(String(occurrence.getFullYear()));
        sortTransactions();
        renderApp();
        saveToSupabase();
        showToast(`"${s.name}" added to Transactions as ${paid ? 'Paid' : 'Pending'}` + (r === 'done' ? ' (one-off schedule finished)' : ` · next ${toAUFormat(s.nextDate)}`));
        if (s.kind === 'out' && paid) offerTransferLink(tx);
    }
    function skipSchedule(id) {
        const s = schedules.find(x => x.id === id);
        if (!s) return;
        const was = toAUFormat(s.nextDate);
        const r = schedMoveOn(s);
        renderApp();
        saveToSupabase();
        showToast(r === 'done' ? `"${s.name}" skipped and removed (it was a one-off)` : `"${s.name}" skipped ${was} · next ${toAUFormat(s.nextDate)}`);
    }
    function postAllDueSchedules() {
        const today = startOfToday();
        let posted = 0;
        schedules.slice().forEach(s => {
            for (let guard = 0; guard < 60 && schedules.includes(s); guard++) {
                const k = schedStatus(s, today).key;
                if (k !== 'missed' && k !== 'due') break;
                const occurrence = parseIso(s.nextDate);
                if (occurrence && ledgerHasScheduleOccurrence(s, occurrence)) { schedMoveOn(s); continue; }
                if (!makeScheduleTx(s, false)) break;
                posted++;
                schedMoveOn(s);
            }
        });
        sortTransactions();
        renderApp();
        saveToSupabase();
        showToast(posted ? `${posted} line${posted === 1 ? '' : 's'} added to Transactions as Pending` : 'Nothing to post');
    }
    // true when the ledger month of this schedule's date already holds a line with the same name and amount
    function ledgerAlreadyHasScheduleLine(s) {
        const d = parseIso(s.nextDate);
        if (!d) return false;
        return ledgerHasScheduleOccurrence(s, d);
    }
    // Quietly add every schedule whose date has arrived to the ledger as Pending, then move it on. Returns how many lines were added.
    function autoPostSchedulesDue() {
        if (!autoPostSchedules || acctSwapDepth > 0 || !schedules.length) return 0;
        const today = startOfToday();
        let posted = 0;
        schedules.slice().forEach(s => {
            for (let guard = 0; guard < 60 && schedules.includes(s); guard++) {
                const k = schedStatus(s, today).key;
                if (k !== 'missed' && k !== 'due') break;
                if (ledgerAlreadyHasScheduleLine(s)) { schedMoveOn(s); continue; }   // you already added this one yourself
                if (!makeScheduleTx(s, false)) break;
                posted++;
                schedMoveOn(s);
            }
        });
        if (posted) { sortTransactions(); saveToSupabase(); }
        return posted;
    }
    function toggleAutoPostSchedules(checked) {
        autoPostSchedules = !!checked;
        saveToSupabase();
        if (autoPostSchedules) {
            const n = autoPostSchedulesDue();
            if (n) { renderApp(); showToast(`Auto-add is on · ${n} due line${n === 1 ? '' : 's'} added as Pending`); return; }
        }
        showToast(autoPostSchedules ? 'Due schedules will be added automatically when you open the app' : 'Auto-add turned off. Use Post on the Schedules page.');
    }
    function toggleSchedule(id) {
        const s = schedules.find(x => x.id === id);
        if (!s) return;
        s.active = s.active === false;
        renderApp();
        saveToSupabase();
        showToast(s.active ? `"${s.name}" resumed` : `"${s.name}" paused`);
    }
    async function deleteSchedule(id) {
        const s = schedules.find(x => x.id === id);
        if (!s || !await uiConfirm(`Delete the schedule "${s.name}"?\n\nTransactions it already added stay in your ledger.`, { title: 'Delete schedule', okText: 'Delete', danger: true })) return;
        schedules = schedules.filter(x => x.id !== id);
        renderApp();
        saveToSupabase();
    }

    // a transaction saved with "Repeats" creates (or updates) the matching schedule for its next date
    function scheduleFromTransaction(o) {
        const d = parseIso(o.iso);
        if (!d || !SCHED_CYCLES[o.cycle] || o.cycle === 'once') return '';
        const nx = schedNextDate({ nextDate: o.iso, cycle: o.cycle, anchor: d.getDate() });
        if (!nx) return '';
        const rec = { name: o.desc, payee: '', amount: o.amount, kind: o.kind, cycle: o.cycle, nextDate: isoDate(nx), anchor: d.getDate(), category: o.cat || '', toAccount: o.toAccount || '', active: true };
        const same = schedules.find(s => String(s.name).trim().toLowerCase() === o.desc.trim().toLowerCase() && s.kind === o.kind);
        if (same) {
            /* updating must not resume a paused schedule or move its next date backwards (that could post old months again) */
            const keepActive = same.active !== false, keepNext = same.nextDate && same.nextDate > rec.nextDate ? same.nextDate : rec.nextDate;
            Object.assign(same, rec, { id: same.id, name: same.name, payee: same.payee || '', active: keepActive, nextDate: keepNext });
        }
        else schedules.push(Object.assign({ id: newId() }, rec));
        return `${same ? 'Schedule updated' : 'Added to Schedules'}: "${o.desc}" repeats ${SCHED_CYCLES[o.cycle].toLowerCase()}, next ${toAUFormat(rec.nextDate)}`;
    }
