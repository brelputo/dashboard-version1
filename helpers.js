window.__build = window.__build || {}; window.__build['helpers.js'] = '2026-12-15-password-lab2';
/* HELPERS: small tools used everywhere (money format, dates, toast messages, theme and glass switch).
   Part of the Financial Movement Dashboard. Plain script (not a module): functions here are shared with the other js files. */

    // ==========================================
    // POP!_OS FROST GLASS EFFECTS & PRESETS: remembered in this browser
    // ==========================================
    const FX_PRESETS = {
        popos:   { preset: 'popos',   blur: 24, alpha: 62, sat: 128, grain: 40, radius: 18, shine: true,  lift: true,  drift: true, accent: '#6d4aff' },
        cosmic:  { preset: 'cosmic',  blur: 32, alpha: 78, sat: 118, grain: 55, radius: 16, shine: true,  lift: true,  drift: false },
        crystal: { preset: 'crystal', blur: 16, alpha: 44, sat: 150, grain: 20, radius: 22, shine: true,  lift: true,  drift: true },
        liquid:  { preset: 'liquid',  blur: 28, alpha: 68, sat: 175, grain: 0,  radius: 20, shine: true,  lift: true,  drift: true },
        off:     { preset: 'off',     blur: 0,  alpha: 94, sat: 100, grain: 0,  radius: 16, shine: false, lift: false, drift: false }
    };
    const FX_CFG_KEY = 'dashboard_fx_cfg';

    function getFxConfig() {
        try {
            const raw = localStorage.getItem(FX_CFG_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') return Object.assign({}, FX_PRESETS.popos, parsed);
            }
            if (localStorage.getItem('dashboard_fx') === 'off') return Object.assign({}, FX_PRESETS.off);
        } catch (_) { /* storage unavailable */ }
        return Object.assign({}, FX_PRESETS.popos);
    }

    function saveFxConfig(cfg) {
        try {
            localStorage.setItem(FX_CFG_KEY, JSON.stringify(cfg));
            localStorage.setItem('dashboard_fx', cfg.preset === 'off' ? 'off' : 'on');
        } catch (_) { /* storage unavailable */ }
    }

    function applyFxConfig(cfg) {
        const c = Object.assign({}, FX_PRESETS.popos, cfg || {});
        const r = document.documentElement;
        const isOff = c.preset === 'off';
        r.classList.toggle('fx-off', isOff);
        r.classList.toggle('fx-no-shine', c.shine === false);
        r.classList.toggle('fx-no-lift', c.lift === false);
        r.classList.toggle('fx-no-drift', c.drift === false);
        r.setAttribute('data-fx-preset', c.preset || 'custom');
        if (r.style && typeof r.style.setProperty === 'function') {
            r.style.setProperty('--fx-blur', Number(c.blur) + 'px');
            r.style.setProperty('--fx-alpha', (Number(c.alpha) / 100).toFixed(2));
            r.style.setProperty('--fx-sat', (Number(c.sat) / 100).toFixed(2));
            r.style.setProperty('--fx-grain-op', (Number(c.grain) / 1000).toFixed(3));
            r.style.setProperty('--radius', Number(c.radius) + 'px');
            applyFxAccent(c.accent || '#6d4aff');
        }
        const t = document.getElementById('fx-toggle');
        if (t) t.checked = !isOff;
        syncFxModalUi(c);
        return c;
    }

    function syncFxModalUi(c) {
        const setVal = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
        const setInp = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };
        setInp('fx-sl-blur', c.blur);     setVal('fx-val-blur', c.blur + 'px');
        setInp('fx-sl-alpha', c.alpha);   setVal('fx-val-alpha', c.alpha + '%');
        setInp('fx-sl-sat', c.sat);       setVal('fx-val-sat', c.sat + '%');
        setInp('fx-sl-grain', c.grain);   setVal('fx-val-grain', c.grain + '%');
        setInp('fx-sl-radius', c.radius); setVal('fx-val-radius', c.radius + 'px');
        setChk('fx-chk-shine', c.shine !== false);
        setChk('fx-chk-lift', c.lift !== false);
        setChk('fx-chk-drift', c.drift !== false);
        document.querySelectorAll('#fx-presets .fx-preset-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.preset === c.preset);
        });
        const acc = String(c.accent || '#6d4aff').toLowerCase();
        document.querySelectorAll('#fx-accents .fx-acc-dot').forEach(b => {
            b.classList.toggle('active', String(b.dataset.accent || '').toLowerCase() === acc);
        });
        const cust = document.getElementById('fx-accent-custom');
        if (cust && /^#[0-9a-f]{6}$/i.test(acc)) cust.value = acc;
    }

    function applyFxAccent(hex) {
        const clean = /^#[0-9a-f]{6}$/i.test(String(hex || '')) ? String(hex).toLowerCase() : '#6d4aff';
        const h = clean.slice(1);
        const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
        const hx = n => ('0' + Math.max(0, Math.min(255, Math.round(n))).toString(16)).slice(-2);
        const hov = '#' + hx(r * 0.84) + hx(g * 0.84) + hx(b * 0.84);
        const a2 = '#' + hx(r + (255 - r) * 0.24) + hx(g + (255 - g) * 0.24) + hx(b + (255 - b) * 0.24);
        const st = document.documentElement.style;
        if (st && typeof st.setProperty === 'function') {
            st.setProperty('--accent', clean);
            st.setProperty('--accent-hover', hov);
            st.setProperty('--accent-2', a2);
            st.setProperty('--accent-grad', `linear-gradient(135deg, ${a2}, ${clean} 58%, ${hov})`);
            st.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, 0.38)`);
            st.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
            st.setProperty('--border-focus', clean);
        }
    }

    function setFxAccent(hex) {
        const clean = /^#[0-9a-f]{6}$/i.test(String(hex || '')) ? String(hex).toLowerCase() : '#6d4aff';
        const cur = getFxConfig();
        cur.accent = clean;
        applyFxConfig(cur);
        saveFxConfig(cur);
    }

    function applyFx(on) {
        if (!on) {
            applyFxConfig(FX_PRESETS.off);
        } else {
            const cur = getFxConfig();
            applyFxConfig(cur.preset === 'off' ? FX_PRESETS.popos : cur);
        }
    }

    function setFx(on) {
        let cfg;
        if (!on) {
            const prev = getFxConfig();
            if (prev.preset !== 'off') {
                try { localStorage.setItem('dashboard_fx_last_on', JSON.stringify(prev)); } catch (_) { }
            }
            cfg = Object.assign({}, FX_PRESETS.off);
        } else {
            try {
                const last = JSON.parse(localStorage.getItem('dashboard_fx_last_on') || 'null');
                cfg = (last && last.preset !== 'off') ? last : Object.assign({}, FX_PRESETS.popos);
            } catch (_) { cfg = Object.assign({}, FX_PRESETS.popos); }
        }
        applyFxConfig(cfg);
        saveFxConfig(cfg);
        showToast(on ? 'Effects on' : 'Effects off · lighter and faster');
    }

    function selectFxPreset(key) {
        const base = FX_PRESETS[key] || FX_PRESETS.popos;
        const cur = getFxConfig();
        const cfg = Object.assign({}, base, key === 'popos' ? {} : { accent: cur.accent || '#6d4aff' });
        applyFxConfig(cfg);
        saveFxConfig(cfg);
        if (key !== 'off') {
            try { localStorage.setItem('dashboard_fx_last_on', JSON.stringify(cfg)); } catch (_) { }
        }
        const names = { popos: 'Pop!_OS Frost', cosmic: 'COSMIC Midnight', crystal: 'Clear Crystal', liquid: 'Liquid Aura', off: 'Minimal (Off)' };
        showToast(`Effect preset: ${names[key] || key}`);
    }

    function updateFxSlider(prop, val) {
        const cur = getFxConfig();
        if (cur.preset === 'off') Object.assign(cur, FX_PRESETS.popos);
        cur.preset = 'custom';
        cur[prop] = Number(val);
        applyFxConfig(cur);
        saveFxConfig(cur);
    }

    function updateFxSwitch(prop, checked) {
        const cur = getFxConfig();
        if (cur.preset === 'off') Object.assign(cur, FX_PRESETS.popos);
        cur.preset = 'custom';
        cur[prop] = !!checked;
        applyFxConfig(cur);
        saveFxConfig(cur);
    }

    function switchSettingsTab(tab) {
        const key = tab || 'appearance';
        document.querySelectorAll('.settings-tab').forEach(btn => {
            const on = btn.dataset.settingsTab === key;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        document.querySelectorAll('.settings-panel').forEach(p => {
            p.classList.toggle('active', p.id === 'settings-panel-' + key);
        });
    }

    function openSettingsModal(tab) {
        syncFxModalUi(getFxConfig());
        if (typeof syncDueDaysLabel === 'function') syncDueDaysLabel();
        updateThemeToggleButton(document.documentElement.getAttribute('data-theme') || 'dark');
        switchSettingsTab(tab || 'appearance');
        const m = document.getElementById('settings-modal');
        if (m) m.style.display = 'flex';
        document.documentElement.classList.add('modal-open');
        if (document.body) document.body.classList.add('modal-open');
    }

    function closeSettingsModal() {
        const m = document.getElementById('settings-modal');
        if (m) m.style.display = 'none';
        document.documentElement.classList.remove('modal-open');
        if (document.body) document.body.classList.remove('modal-open');
    }

    function openFxModal() { openSettingsModal('appearance'); }
    function closeFxModal() { closeSettingsModal(); }


    /* ===== In-page windows that replace the browser's own pop-up boxes (alert / confirm / prompt) ===== */
    let uiDlgCur = null, uiDlgQueue = [], uiDlgSeq = 0, uiDlgReturnFocus = null;
    function uiDialog(opts) {
        return new Promise(resolve => { uiDlgQueue.push({ opts, resolve }); if (!uiDlgCur) uiDlgNext(); });
    }
    function uiDlgNext() {
        const el = document.getElementById('ui-dialog');
        const item = uiDlgQueue.shift();
        if (!el || !item) { if (item) item.resolve(item.opts.fallback === undefined ? null : item.opts.fallback); return; }
        const o = item.opts;
        uiDlgCur = item;
        uiDlgReturnFocus = document.activeElement;
        document.getElementById('ui-dlg-title').textContent = o.title || 'Please confirm';
        document.getElementById('ui-dlg-msg').textContent = o.message || '';
        const field = document.getElementById('ui-dlg-field'), inp = document.getElementById('ui-dlg-input');
        field.hidden = !o.input;
        if (o.input) {
            document.getElementById('ui-dlg-label').textContent = o.input.label || '';
            inp.value = o.input.value == null ? '' : String(o.input.value);
            inp.placeholder = o.input.placeholder || '';
            inp.setAttribute('inputmode', o.input.inputmode || 'text');
            inp.setAttribute('type', o.input.type === 'password' ? 'password' : 'text');
        }
        const box = document.getElementById('ui-dlg-actions'); box.textContent = '';
        (o.buttons || [{ text: 'OK', value: true, kind: 'primary' }]).forEach((b, i) => {
            const btn = document.createElement('button');
            btn.type = 'button'; btn.textContent = b.text; btn.dataset.value = String(b.value);
            btn.className = b.kind === 'secondary' ? 'btn-secondary' : (b.kind === 'danger' ? 'btn ui-dlg-danger' : 'btn');
            btn.onclick = () => uiDlgClose(b.value);
            btn.dataset.primary = b.primary ? '1' : ''; btn.dataset.focus = b.focus ? '1' : '';
            box.appendChild(btn);
        });
        const x = document.getElementById('ui-dlg-x'); x.hidden = o.dismiss === undefined;
        el.dataset.kind = o.kind || 'confirm'; el.dataset.seq = String(++uiDlgSeq);
        el.dataset.msg = o.message || ''; el.style.display = 'flex';
        setTimeout(() => {
            if (uiDlgCur !== item) return;
            const target = o.input ? inp : (box.querySelector('[data-focus="1"]') || box.querySelector('[data-primary="1"]') || box.lastElementChild);
            if (target) { target.focus(); if (o.input && inp.select) inp.select(); }
        }, 30);
    }
    function uiDlgClose(value) {
        const item = uiDlgCur; if (!item) return;
        const o = item.opts;
        if (o.input && value === true) value = document.getElementById('ui-dlg-input').value;
        else if (o.input && value !== true) value = null;
        uiDlgCur = null;
        document.getElementById('ui-dialog').style.display = 'none';
        try { if (uiDlgReturnFocus && uiDlgReturnFocus.focus && document.contains(uiDlgReturnFocus)) uiDlgReturnFocus.focus(); } catch (_) { }
        item.resolve(value);
        if (uiDlgQueue.length) setTimeout(uiDlgNext, 0);
    }
    function uiCloseAll() {   // used when the vault locks: every open question is answered with "no answer"
        const pending = uiDlgQueue.splice(0);
        pending.forEach(p => p.resolve(null));
        if (uiDlgCur) { const item = uiDlgCur; uiDlgCur = null; document.getElementById('ui-dialog').style.display = 'none'; item.resolve(null); }
    }
    function uiAlert(message, title) {
        return uiDialog({ kind: 'alert', title: title || 'Notice', message, buttons: [{ text: 'OK', value: true }], dismiss: true, fallback: true }).then(() => undefined);
    }
    function uiConfirm(message, o) {
        o = o || {};
        const ok = { text: o.okText || 'OK', value: true, kind: o.danger ? 'danger' : 'primary' };
        const cancel = { text: o.cancelText || 'Cancel', value: false, kind: 'secondary' };
        if (o.danger) cancel.focus = true;
        return uiDialog({ kind: 'confirm', title: o.title || 'Please confirm', message, buttons: [cancel, ok], dismiss: false, fallback: false }).then(v => v === true);
    }
    function uiPrompt(message, o) {
        o = o || {};
        return uiDialog({ kind: 'prompt', title: o.title || 'Enter a value', message, input: { label: o.label || '', value: o.value, placeholder: o.placeholder, inputmode: o.inputmode, type: o.type },
            buttons: [{ text: o.cancelText || 'Cancel', value: false, kind: 'secondary' }, { text: o.okText || 'OK', value: true }], dismiss: null, fallback: null });
    }
    /* uiChoice: several named buttons. Returns the chosen value, or null when closed without choosing (Esc, backdrop, lock). o.locked = Esc/backdrop do nothing. */
    function uiChoice(message, buttons, o) {
        o = o || {};
        return uiDialog({ kind: 'choice', title: o.title || 'Choose', message, buttons, dismiss: o.locked ? undefined : null, fallback: null });
    }
    document.addEventListener('keydown', e => {
        const el = document.getElementById('ui-dialog');
        if (!uiDlgCur || !el || el.style.display === 'none') return;
        if (e.key === 'Escape') {
            e.preventDefault(); e.stopPropagation();
            if (uiDlgCur.opts.dismiss !== undefined) uiDlgClose(uiDlgCur.opts.dismiss);
        } else if (e.key === 'Enter' && uiDlgCur.opts.input && e.target && e.target.id === 'ui-dlg-input') {
            e.preventDefault(); e.stopPropagation(); uiDlgClose(true);
        } else if (e.key === 'Tab') {
            const f = [...el.querySelectorAll('input:not([hidden]), button:not([hidden])')].filter(n => n.offsetParent);
            if (!f.length) return;
            const i = f.indexOf(document.activeElement);
            if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
        }
    }, true);
    function uiBackdrop(e) { if (e.target === e.currentTarget && uiDlgCur && uiDlgCur.opts.dismiss !== undefined) uiDlgClose(uiDlgCur.opts.dismiss); }

    function setTheme(theme) {   // used by the Light / Dark switch on the sign-in screen
        if (theme !== 'light' && theme !== 'dark') return;
        document.documentElement.setAttribute('data-theme', theme);
        try { localStorage.setItem('dashboard_theme', theme); } catch (_) { }
        updateThemeToggleButton(theme);
    }
    function toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', newTheme);
        try { localStorage.setItem('dashboard_theme', newTheme); } catch (_) { }
        updateThemeToggleButton(newTheme);
        showToast(`Switched to ${newTheme} mode`);
    }

    function updateThemeToggleButton(theme) {
        const btn = document.getElementById('theme-toggle-btn');
        if (btn) {
            btn.innerHTML = theme === 'dark' ? '☀️' : '🌙';
            btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
        }
        const sbtn = document.getElementById('settings-theme-btn');
        if (sbtn) {
            sbtn.textContent = theme === 'dark' ? '☀️ Switch to Light Mode' : '🌙 Switch to Dark Mode';
        }
    }

    function getMonthKeysOrderForYear(yr) {
        return rawMonthNames.map(m => m + yr);
    }

    function ensureYearDatasetsExist(yr) {
        rawMonthNames.forEach((m, idx) => {
            let mKey = m + yr;
            if (!datasets[mKey]) {
                let fullMonthTitle = m.charAt(0).toUpperCase() + m.slice(1) + " " + yr;
                let monthNumStr = String(idx + 1).padStart(2, '0');
                datasets[mKey] = {
                    title: fullMonthTitle,
                    data: [{ date: `01/${monthNumStr}/${yr}`, desc: idx === 0 ? "Starting Balance" : "Previous Period Balance", cost: "", creditCat: "Starting Balance", type: "", credit: 0, debit: 0, method: "Previous Balance", paid: "YES" }]
                };
            }
        });
    }

    // Canonical money/status helpers. Accumulate monetary totals in integer cents.
    function moneyCents(value) { const n = Number(typeof value === 'string' ? value.replace(/[$,\s]/g, '') : value); return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) : 0; }
    function centsMoney(cents) { return (Number(cents) || 0) / 100; }
    function txIsPaid(tx) { return String(tx && tx.paid != null ? tx.paid : 'NO').trim().toLowerCase() === 'yes'; }
    function txAmountCents(tx, field) { return moneyCents(tx && tx[field]); }
    function yearHasFinancialActivity(year) {
        return getMonthKeysOrderForYear(String(year)).some(k => (datasets[k] && datasets[k].data || []).some(t => isRolloverTx(t) ? !!t.manual : (txAmountCents(t, 'credit') !== 0 || txAmountCents(t, 'debit') !== 0)));
    }
    // Net of the still-unpaid lines in one month (income minus expenses, in cents). Opening rows are ignored.
    function monthPendingNetCents(monthKey) {
        const ds = datasets && datasets[monthKey];
        if (!ds || !Array.isArray(ds.data)) return 0;
        let net = 0;
        ds.data.forEach(tx => { if (!isRolloverTx(tx) && !txIsPaid(tx)) net += txAmountCents(tx, 'credit') - txAmountCents(tx, 'debit'); });
        return net;
    }
    // Unpaid lines from EARLIER months. Each month opens with only the money that has really cleared,
    // so anything still unpaid in an earlier month is carried here so the projected balance does not forget it.
    function carriedPendingCents(monthKey) {
        const m = /^([a-z]+)(\d{4})$/.exec(String(monthKey || ''));
        if (!m) return 0;
        let idx = rawMonthNames.indexOf(m[1]), yr = Number(m[2]), total = 0;
        if (idx < 0) return 0;
        for (let guard = 0; guard < 240; guard++) {
            if (idx === 0) { if (!earlierYearsHaveActivity(yr)) break; idx = 11; yr -= 1; } else idx -= 1;
            const k = rawMonthNames[idx] + yr;
            if (!datasets[k]) break;
            total += monthPendingNetCents(k);
        }
        return total;
    }
    // True when this year or any year before it holds real entries, so a balance has to be carried into it even if the year just before is empty.
    function earlierYearsHaveActivity(year) {
        return (typeof allYears !== 'undefined' ? allYears : []).some(y => Number(y) < Number(year) && yearHasFinancialActivity(y));
    }
    function getMonthFinancials(monthKey) {
        const ds = datasets && datasets[monthKey], rows = ds && Array.isArray(ds.data) ? ds.data : [];
        const carried = carriedPendingCents(monthKey);
        let opening = 0, paidIncome = 0, paidExpense = 0, pendingIncome = 0, pendingExpense = 0, allIncome = 0, allExpense = 0, reportIncome = 0, reportExpense = 0;
        rows.forEach(tx => {
            const c = txAmountCents(tx, 'credit'), d = txAmountCents(tx, 'debit');
            if (isRolloverTx(tx)) { opening += c - d; return; }
            allIncome += c; allExpense += d;
            if (isReportableTx(tx)) { reportIncome += c; reportExpense += d; }
            if (txIsPaid(tx)) { paidIncome += c; paidExpense += d; } else { pendingIncome += c; pendingExpense += d; }
        });
        const cleared = opening + paidIncome - paidExpense;
        return { opening:centsMoney(opening), paidIncome:centsMoney(paidIncome), paidExpense:centsMoney(paidExpense), pendingIncome:centsMoney(pendingIncome), pendingExpense:centsMoney(pendingExpense), allIncome:centsMoney(allIncome), allExpense:centsMoney(allExpense), reportIncome:centsMoney(reportIncome), reportExpense:centsMoney(reportExpense), currentBalance:centsMoney(cleared), carriedPending:centsMoney(carried), projectedBalance:centsMoney(cleared + carried + pendingIncome - pendingExpense), netMovement:centsMoney(reportIncome - reportExpense) };
    }

    function fmt(n) { return moneyFmt.format(Number(n) || 0); }

    function esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function isInternalTransferTx(t) { return !!(t && (t.xfer || t.xferFrom)); }
    function isReportableTx(t) { return !!t && !isRolloverTx(t) && !isInternalTransferTx(t); }
    function isRolloverTx(t) {
        if (t.xfer || t.xferFrom) return false;   // a linked transfer is never an opening-balance row, whatever its description says
        const d = (t.desc || '').toLowerCase();
        return d.includes('previous period') || d.includes('starting balance') ||
            (d.trim() === 'opening balance' && String(t.method || '').trim().toLowerCase() === 'transfer') ||
            String(t.method || '').trim() === 'Previous Balance';
    }

    function startOfToday() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
    function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
    function daysBetween(a, b) { return Math.round((b - a) / 86400000); }
    function monthKeyOfDate(d) { return rawMonthNames[d.getMonth()] + d.getFullYear(); }
    function parseTxDate(str) {
        const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(str || '').trim());
        if (!m) return null;
        const day = +m[1], month = +m[2], year = +m[3];
        const d = new Date(year, month - 1, day);
        return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day ? d : null;
    }
    function parseIso(str) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
        if (!m) return null;
        const year = +m[1], month = +m[2], day = +m[3];
        const d = new Date(year, month - 1, day);
        return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day ? d : null;
    }
    function isoDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function fmtDay(d) { return d.getDate() + ' ' + SHORT_MONTHS[d.getMonth()]; }
    function fmtDayLong(d) { return SHORT_DAYS[d.getDay()] + ' ' + fmtDay(d); }
    function relDays(n) { return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`; }
    function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function signedMoney(v) { return (v < 0 ? '−' : '+') + fmt(Math.abs(v)); }

    function median(arr) {
        const a = [...arr].sort((x, y) => x - y);
        const m = Math.floor(a.length / 2);
        return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    }

    function ovParseKey(key) {
        const m = /^([a-z]+)(\d{4})$/.exec(key || '');
        if (!m) return null;
        const idx = rawMonthNames.indexOf(m[1]);
        return idx < 0 ? null : { idx, year: parseInt(m[2], 10) };
    }
    function ovShiftKey(key, delta) {
        const p = ovParseKey(key);
        if (!p) return null;
        const total = p.year * 12 + p.idx + delta;
        return rawMonthNames[((total % 12) + 12) % 12] + Math.floor(total / 12);
    }
    function ovMonthTotals(key) {
        const ds = datasets[key];
        if (!ds || !Array.isArray(ds.data)) return null;
        let income = 0, expenses = 0;
        ds.data.forEach(t => {
            const c = parseFloat(t.credit) || 0, d = parseFloat(t.debit) || 0;
            if (!isReportableTx(t)) return;
            if (c > 0) income += c;
            if (d > 0) expenses += d;
        });
        return { income, expenses };
    }
    function ovNiceMax(v) {
        if (!(v > 0)) return 100;
        const p = Math.pow(10, Math.floor(Math.log10(v)));
        const n = v / p;
        const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
        return m * p;
    }
    function ovPct(cur, prev) { return prev ? ((cur - prev) / Math.abs(prev)) * 100 : null; }
    function ovFmtPct(p) { return (p >= 0 ? '+' : '') + p.toFixed(1) + '%'; }
    function monthLabelOfKey(key) {
        const p = ovParseKey(key);
        return p ? rawMonthNames[p.idx].charAt(0).toUpperCase() + rawMonthNames[p.idx].slice(1) + ' ' + p.year : '';
    }
    function toastHasAction() {
        const t = document.getElementById('toast');
        return !!t && String(t.className).includes('has-action');
    }
    // Ledger money boxes: the $ appears automatically as you type, and only numbers are kept
    function parseMoney(s) { return parseFloat(String(s == null ? '' : s).replace(/[^0-9.]/g, '')) || 0; }
    function moneyInput(el) {
        let v = String(el.value).replace(/[^0-9.]/g, '');
        const i = v.indexOf('.');
        if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 2);
        const out = v ? '$' + v : '';
        if (el.value !== out) el.value = out;
    }
    function moneyBlur(el) {
        const n = parseMoney(el.value);
        el.value = n > 0 ? '$' + n.toFixed(2) : '';
    }
    function closeOptionsDropdown() {
        const d = document.getElementById('options-dropdown');
        if (d) d.classList.remove('show');
        closeSettingsModal();
    }
    function toggleDropdown(event) {
        event.stopPropagation();
        document.getElementById('options-dropdown').classList.toggle('show');
    }
    function setSyncStatus(state) {
        const dot = document.getElementById('sync-status');
        if (!dot) return;
        dot.className = 'sync-status' + (state ? ' ' + state : '');
        const btn = document.getElementById('sync-btn');
        if (btn) btn.title = state === 'saving' ? 'Saving…' : state === 'error' ? 'Save failed — click to retry sync' : 'Synced';
        clearTimeout(quietSaveTimer);
        if (state === 'saving') return;
        if (state === 'error') quietSaveTimer = setTimeout(() => setSyncStatus(''), 8000);
        else quietSaveTimer = setTimeout(() => setSyncStatus(''), 15000);
    }


    /* ---------- activity log: what happened and where, for troubleshooting ----------
       Keeps the last 400 events in this browser only (localStorage). It never stores passwords, passphrases,
       e-mail addresses, amounts or transaction text: only event names, times, the page you were on and error messages. */
    const APPLOG_KEY = 'dashboard_applog', APPLOG_MAX = 400;
    let appLogBuf = null, appLogTimer = null;
    function appLogEntries() {
        if (appLogBuf) return appLogBuf;
        try { appLogBuf = JSON.parse(localStorage.getItem(APPLOG_KEY) || '[]'); } catch (_) { appLogBuf = []; }
        if (!Array.isArray(appLogBuf)) appLogBuf = [];
        appLogBuf = appLogBuf.filter(e => e && typeof e === 'object' && typeof e.t === 'number').slice(-APPLOG_MAX);
        return appLogBuf;
    }
    function appLogClean(s, max) {
        return String(s == null ? '' : s)
            .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g, '[token]')
            .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
            .replace(/[A-Za-z0-9+\/=_-]{40,}/g, '[long-text]')
            .replace(/\s+/g, ' ').trim().slice(0, max || 300);
    }
    function appLogSave() {
        clearTimeout(appLogTimer); appLogTimer = null;
        try { localStorage.setItem(APPLOG_KEY, JSON.stringify(appLogEntries())); } catch (_) { /* storage full or blocked: the log still works for this visit */ }
    }
    /* level: 'info' | 'warn' | 'error'. mergeKey: repeated events with the same key are folded into one line with a count. */
    function appLog(level, where, msg, mergeKey) {
        try {
            const buf = appLogEntries(), now = Date.now();
            const lvl = level === 'error' || level === 'warn' ? level : 'info';
            const last = buf[buf.length - 1];
            if (mergeKey && last && last.k === mergeKey && last.l === lvl && now - last.t < 600000) {
                last.n = (last.n || 1) + 1; last.t = now; last.m = appLogClean(msg);
            } else {
                buf.push({ t: now, l: lvl, w: appLogClean(where, 40), m: appLogClean(msg), v: (typeof currentView === 'string' ? currentView : ''), n: 1, k: mergeKey || '' });
                if (buf.length > APPLOG_MAX) buf.splice(0, buf.length - APPLOG_MAX);
            }
            if (!appLogTimer) appLogTimer = setTimeout(appLogSave, 500);
            if (typeof activityLogRefresh === 'function') activityLogRefresh();
        } catch (_) { /* logging must never break the app */ }
    }
    /* a plain-language message for "the cloud could not be reached" errors; any other message is returned unchanged */
    function friendlyNetMsg(m) {
        const s = String((m && m.message) || m || '');
        if (/failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network|err_name_not_resolved|timed? ?out|retryable/i.test(s)) {
            const off = (typeof navigator !== 'undefined' && navigator.onLine === false);
            return off ? 'You appear to be offline. Check your internet connection and try again. Your data is safe.'
                : "Can't reach the cloud right now. Check your internet connection (and any VPN or blocker), then try again in a minute. Your data is safe.";
        }
        return s;
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('error', e => { appLog('error', 'script error', (e.message || 'Unknown error') + (e.filename ? ' @ ' + String(e.filename).split('/').pop() + ':' + (e.lineno || '?') : '')); });
        window.addEventListener('unhandledrejection', e => { const r = e && e.reason; appLog('error', 'unhandled promise', (r && (r.message || r)) || 'Unknown error'); });
        window.addEventListener('offline', () => appLog('warn', 'network', 'The browser went offline'));
        window.addEventListener('online', () => appLog('info', 'network', 'The browser is back online'));
        window.addEventListener('pagehide', () => { if (appLogTimer) appLogSave(); });
    }


    /* ---------- "Clear this device": erase everything this browser remembers about the dashboard ---------- */
    const DEVICE_WIPE = /^(dashboard_|hc_|mt_|nw_)/;
    const DEVICE_KEEP = ['dashboard_theme', 'dashboard_fx', 'dashboard_fx_cfg', 'dashboard_fx_last_on', 'dashboard_due_days', 'dashboard_clean_on_lock'];   // looks only, nothing private
    function deviceCleanOnLock() { try { return localStorage.getItem('dashboard_clean_on_lock') === '1'; } catch (_) { return false; } }
    function setDeviceCleanOnLock(on) { try { if (on) localStorage.setItem('dashboard_clean_on_lock', '1'); else localStorage.removeItem('dashboard_clean_on_lock'); } catch (_) { } }
    function wipeDeviceTraces() {
        let n = 0;
        try { appLogBuf = []; } catch (_) { }
        try {
            Object.keys(localStorage).filter(k => DEVICE_WIPE.test(k) && !DEVICE_KEEP.includes(k)).forEach(k => { localStorage.removeItem(k); n++; });
        } catch (_) { }
        try { sessionStorage.clear(); } catch (_) { }
        return n;
    }
    /* Private mode: while on, the browser forgets everything about the dashboard when you lock, sign out or close the tab */
    function syncPrivateToggles() {
        const on = deviceCleanOnLock();
        document.querySelectorAll('.private-toggle').forEach(el => { el.checked = on; });
    }
    function setPrivateMode(on) {
        setDeviceCleanOnLock(!!on);
        syncPrivateToggles();
        appLog('info', 'private mode', on ? 'Private mode turned on' : 'Private mode turned off');
        showToast(on ? 'Private mode is ON: this browser will forget everything when you lock or close the tab' : 'Private mode is OFF');
    }
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('pagehide', () => { if (deviceCleanOnLock()) wipeDeviceTraces(); });
    }
    async function clearThisDevice() {
        const signedIn = typeof masterKey !== 'undefined' && !!masterKey;
        if (!await uiConfirm((signedIn ? 'This will lock the vault, then erase' : 'This will erase') + ' everything this browser remembers about the dashboard: safety copies, the activity log, the remembered e-mail, reminders and "fine" marks.\n\nYour cloud data is not touched, and you can sign in again any time.\n\nFiles you downloaded (backups, archives, CSV) stay in your Downloads folder. Delete those yourself.', { title: 'Clear this device', okText: signedIn ? 'Lock and clear' : 'Clear', danger: true })) return;
        if (signedIn) await lockVault();
        wipeDeviceTraces();
        setTimeout(() => location.reload(), 100);
    }

    function dismissToast() { clearTimeout(toastTimer); const t = document.getElementById('toast'); if (t) t.className = ''; }
    function showToast(message, isError = false, action = null) {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        if (action) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'toast-action';
            btn.textContent = action.label;
            btn.onclick = () => { clearTimeout(toastTimer); toast.className = ''; action.fn(); };
            toast.appendChild(btn);
        }
        toast.style.background = isError ? 'var(--danger)' : '#10b981';
        toast.className = 'show' + (action ? ' has-action' : '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.className = ''; }, action ? 8000 : (isError ? 4500 : 2000));
    }

    function togglePasswordVisibility(inputId) {
        const pwdInput = document.getElementById(inputId || 'master-pwd');
        const eyeIcon = pwdInput.parentElement.querySelector('svg');
        if (pwdInput.type === 'password') {
            pwdInput.type = 'text';
            if (eyeIcon) eyeIcon.innerHTML = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>';
        } else {
            pwdInput.type = 'password';
            if (eyeIcon) eyeIcon.innerHTML = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
        }
    }

    function getCurrentYearString() {
        const y = new Date().getFullYear().toString();
        return allYears.includes(y) ? y : "2026";
    }

    function toISOFormat(dateStr) {
        if (!dateStr) return '';
        const parts = dateStr.split('/');
        if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
        return dateStr;
    }

    function toAUFormat(isoDateStr) {
        if (!isoDateStr) return '';
        const parts = isoDateStr.split('-');
        if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
        return isoDateStr;
    }

    function getDefaultDateString(monthKey) {
        const now = new Date();
        const todayDay = String(now.getDate()).padStart(2, '0');
        const todayMonth = String(now.getMonth() + 1).padStart(2, '0');
        const todayYear = now.getFullYear().toString();
        let monthKeys = getMonthKeysOrderForYear(selectedYear);
        const currentActiveMonthNum = String(monthKeys.indexOf(monthKey) + 1).padStart(2, '0');
        if (todayYear === selectedYear && todayMonth === currentActiveMonthNum) {
            return `${todayDay}/${todayMonth}/${todayYear}`;
        }
        return `01/${currentActiveMonthNum}/${selectedYear}`;
    }

    function parseDateString(dateStr) {
        if (!dateStr) return new Date(0);
        const parts = dateStr.split('/');
        if (parts.length === 3) {
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const year = parseInt(parts[2], 10);
            return new Date(year, month, day);
        }
        const parsed = Date.parse(dateStr);
        return isNaN(parsed) ? new Date(0) : new Date(parsed);
    }

/* ---------- PRIVACY MODE: the eye button blurs every amount and percentage on screen ---------- */
    const PV_RE = /[−+\-]?\$\s?\d[\d,]*(?:\.\d+)?|[−+\-]?\d[\d,]*\.\d+%?|[−+\-]?\d+(?:\.\d+)?%/g;
    const PV_TEST = /[−+\-]?\$\s?\d|[−+\-]?\d[\d,]*\.\d+|\d%/;
    let privacyOn = false, pvObserver = null, pvBusy = false;
    function pvWrapText(n) {
        const p = n.parentNode;
        if (!p || !PV_TEST.test(n.nodeValue)) return;
        if (/^(SCRIPT|STYLE|TEXTAREA|OPTION|SELECT|TITLE|NOSCRIPT)$/i.test(p.nodeName)) return;
        if (p.closest && p.closest('.pv, svg, #privacy-btn')) return;
        const txt = n.nodeValue, frag = document.createDocumentFragment();
        let last = 0, hit = false;
        txt.replace(PV_RE, (m, off) => {
            hit = true;
            if (off > last) frag.appendChild(document.createTextNode(txt.slice(last, off)));
            const s = document.createElement('span'); s.className = 'pv'; s.textContent = m; frag.appendChild(s);
            last = off + m.length; return m;
        });
        if (!hit) return;
        if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
        p.replaceChild(frag, n);
    }
    function pvWrapTree(root) {
        if (root.nodeType === 3) { pvWrapText(root); return; }
        if (root.nodeType !== 1) return;
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
        while (w.nextNode()) list.push(w.currentNode);
        list.forEach(pvWrapText);
    }
    function pvUnwrapAll() {
        document.querySelectorAll('span.pv').forEach(s => { s.replaceWith(document.createTextNode(s.textContent)); });
    }
    function applyPrivacy(on, quiet) {
        privacyOn = !!on;
        document.body.classList.toggle('privacy', privacyOn);
        const btn = document.getElementById('privacy-btn');
        if (btn) {
            btn.classList.toggle('on', privacyOn);
            btn.setAttribute('aria-pressed', privacyOn ? 'true' : 'false');
            btn.setAttribute('aria-label', privacyOn ? 'Disable privacy mode' : 'Enable privacy mode');
        }
        if (pvObserver) { pvObserver.disconnect(); pvObserver = null; }
        if (privacyOn) {
            pvBusy = true; try { pvWrapTree(document.body); } finally { pvBusy = false; }
            pvObserver = new MutationObserver(muts => {
                if (pvBusy) return;
                pvBusy = true;
                try {
                    muts.forEach(m => {
                        if (m.type === 'characterData') pvWrapText(m.target);
                        else m.addedNodes.forEach(n => pvWrapTree(n));
                    });
                } finally { pvBusy = false; }
            });
            pvObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
        } else pvUnwrapAll();
        try { localStorage.setItem('dashboard_privacy', privacyOn ? '1' : '0'); } catch (_) { }
        if (!quiet) showToast(privacyOn ? 'Privacy mode on: amounts are hidden' : 'Privacy mode off');
    }
    function togglePrivacy() { applyPrivacy(!privacyOn); }
    function initPrivacy() {
        let on = false;
        try { on = localStorage.getItem('dashboard_privacy') === '1'; } catch (_) { }
        if (on) applyPrivacy(true, true);
    }
