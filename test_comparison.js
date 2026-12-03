const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

let html = '';
const ctx = {
  window: { __build: {} },
  document: { getElementById(id) { return id === 'cmp-body' ? { set innerHTML(v) { html = v; }, get innerHTML() { return html; } } : null; } },
  rawMonthNames: ['january','february','march','april','may','june','july','august','september','october','november','december'],
  activeMonthKey: 'december2026',
  datasets: {},
  startOfToday: () => new Date(2026, 11, 2),
  monthKeyOfDate: d => ['january','february','march','april','may','june','july','august','september','october','november','december'][d.getMonth()] + d.getFullYear(),
  isReportableTx: t => !t.internal && !t.rollover,
  fmt: n => '$' + Number(n).toFixed(2),
  esc: s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  console, Date, Math, Number, String, Object, Array, Set, parseFloat, parseInt
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(require('path').join(__dirname, 'views.js'), 'utf8'), ctx);
const run = code => vm.runInContext(code, ctx);

// Current month: compare month-to-date against the same dates in the previous month.
ctx.datasets.december2026 = { data: [
  { date:'01/12/2026', debit:40, cost:'Food' },
  { date:'02/12/2026', debit:60, cost:'Bills' },
  { date:'03/12/2026', debit:900, cost:'Future entry' },
  { date:'02/12/2026', debit:500, cost:'Own transfer', internal:true }
] };
ctx.datasets.november2026 = { data: [
  { date:'01/11/2026', debit:50, cost:'Food' },
  { date:'02/11/2026', debit:50, cost:'Bills' },
  { date:'03/11/2026', debit:700, cost:'Later in month' }
] };
run('renderCategoryComparison()');
assert.ok(html.includes('Spending vs') === false); // title is supplied by the page heading
assert.ok(html.includes('$100.00'));
assert.ok(html.includes('$100.00'));
assert.ok(html.includes('December 1–2'));
assert.ok(html.includes('November 1–2'));
assert.ok(!html.includes('Future entry'));
assert.ok(!html.includes('Later in month'));
assert.ok(!html.includes('Own transfer'));

// A historical selected month compares both complete calendar months.
ctx.activeMonthKey = 'october2026';
ctx.datasets.october2026 = { data: [{date:'31/10/2026', debit:80, cost:'Food'}] };
ctx.datasets.september2026 = { data: [{date:'30/09/2026', debit:40, cost:'Food'}] };
run('renderCategoryComparison()');
assert.ok(html.includes('full October month'));
assert.ok(html.includes('full September month'));
assert.ok(html.includes('$80.00'));
assert.ok(html.includes('$40.00'));


// A 31-day current month is compared only through the last day of February.
ctx.activeMonthKey = 'march2026';
ctx.startOfToday = () => new Date(2026, 2, 31);
ctx.datasets.march2026 = { data: [{date:'31/03/2026', debit:90, cost:'Food'}] };
ctx.datasets.february2026 = { data: [
  {date:'28/02/2026', debit:30, cost:'Food'},
  {date:'29/02/2026', debit:700, cost:'Wrong month'}
] };
run('renderCategoryComparison()');
assert.ok(html.includes('March 1–31'));
assert.ok(html.includes('February 1–28'));
assert.ok(html.includes('$30.00'));
assert.ok(!html.includes('Wrong month'));

// Missing prior-month data is clearly reported, not silently treated as zero.
ctx.activeMonthKey = 'january2026';
ctx.datasets.january2026 = { data: [{date:'01/01/2026', debit:10, cost:'Food'}] };
run('renderCategoryComparison()');
assert.ok(html.includes('no saved spending data'));


// Month vs Last Month (renderMonthlyTrendView) excludes internal transfers from category breakdown too
let mvHtml = '';
ctx.document.getElementById = id => {
  if (id === 'cmp-body') return { set innerHTML(v) { html = v; }, get innerHTML() { return html; } };
  if (id === 'mv-body') return { set innerHTML(v) { mvHtml = v; }, get innerHTML() { return mvHtml; } };
  if (id === 'mv-title' || id === 'mv-sub') return { textContent: '' };
  if (id === 'mv-mode') return { style: {}, querySelectorAll() { return []; } };
  return null;
};
ctx.SHORT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
ctx.mvMode = 'same';
ctx.mvSum = (arr, upTo) => { let t = 0; for (let d = 1; d <= Math.min(upTo, arr.length - 1); d++) t += arr[d]; return t; };
ctx.mvChartState = null; ctx.mvLastWidth = 0;
ctx.isRolloverTx = t => !!t.rollover;
ctx.signedMoney = v => (v < 0 ? '−' : '+') + '$' + Math.abs(v).toFixed(2);
ctx.fmtCompact = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 1 });
ctx.startOfToday = () => new Date(2026, 9, 15);
ctx.activeMonthKey = 'october2026';
ctx.datasets.september2026 = { data: [{ date:'05/09/2026', desc:'Groceries', cost:'Supermarket', debit:100, credit:0 }] };
ctx.datasets.october2026 = { data: [
  { date:'05/10/2026', desc:'Groceries', cost:'Supermarket', debit:100, credit:0 },
  { date:'06/10/2026', desc:'To Savings', cost:'Transfer Out', debit:500, credit:0, internal:true }
] };
run('renderMonthlyTrendView()');
assert.ok(!mvHtml.includes('Transfer Out'));
console.log('PASS: previous-month comparison; matching partial periods; month-end handling; reportable spending only; historical full months; missing history message');
