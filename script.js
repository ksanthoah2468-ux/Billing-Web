'use strict';
/* ---------- Helpers ---------- */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const localDate = (d = new Date()) =>
  new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let toastTimer;
function toast(message, isError = false) {
  const t = $('#toast');
  t.textContent = message;
  t.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ''), 3500);
}

/* ---------- Storage ---------- */
const Store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem('mart.' + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('mart.' + key, JSON.stringify(value));
      return true;
    } catch {
      toast('Browser storage is full or blocked. Nothing was saved.', true);
      return false;
    }
  },
};

/* ---------- Money: all arithmetic is in integer paise ---------- */
const round = (x) => Math.round(Number(x.toFixed(6)));
const num = (v, max = Infinity) => Math.min(Math.max(Number(v) || 0, 0), max);
const money = (paise, symbol) =>
  (paise < 0 ? '-' : '') +
  symbol +
  ' ' +
  (Math.abs(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const rateOf = (inv, item) => num(inv.taxMode === 'flat' ? inv.flatRate : item.tax, 100);

function calcLine(inv, item) {
  const gross = round(num(item.qty) * num(item.rate) * 100);
  const discount = round((gross * num(item.discount, 100)) / 100);
  const tax = round(((gross - discount) * rateOf(inv, item)) / 100);
  return { gross, discount, tax, total: gross - discount + tax };
}

function calcTotals(inv) {
  const t = { subtotal: 0, discount: 0, tax: 0 };
  inv.items.forEach((item) => {
    const line = calcLine(inv, item);
    t.subtotal += line.gross;
    t.discount += line.discount;
    t.tax += line.tax;
  });
  const exact = t.subtotal - t.discount + t.tax;
  t.grand = Math.round(exact / 100) * 100; // round off to a whole unit
  t.roundOff = t.grand - exact;
  t.cgst = Math.round(t.tax / 2);
  t.sgst = t.tax - t.cgst;
  t.paid =
    inv.status === 'Paid' ? t.grand : inv.status === 'Partial' ? round(num(inv.paid) * 100) : 0;
  t.balance = t.grand - t.paid;
  return t;
}

/* ---------- State ---------- */
let invoice;
let dirty = false;
function nextPid(list) {
  const used = list.map((p) => Number(/^P(\d+)$/i.exec(p.pid || '')?.[1] || 0));
  return 'P' + String(Math.max(0, ...used) + 1).padStart(3, '0');
}
/* Saved products. Any saved before IDs existed get one now. */
function productList() {
  const list = Store.get('products', []);
  const missing = list.filter((p) => !p.pid);
  missing.reverse().forEach((p) => (p.pid = nextPid(list)));
  if (missing.length) Store.set('products', list);
  return list;
}
function fillProductLists() {
  const list = productList();
  $('#product-ids').replaceChildren(
    ...list.map((p) => el('option', { value: p.pid, label: p.name })),
  );
  $('#product-names').replaceChildren(
    ...list.map((p) => el('option', { value: p.name, label: p.pid })),
  );
}
const newItem = () => ({ pid: '', name: '', qty: 1, rate: 0, discount: 0, tax: 18 });
const history = () => Store.get('invoices', []);

function nextNumber(date) {
  const year = date.slice(0, 4);
  const used = history()
    .map((i) => i.number.match(new RegExp(`^INV-${year}-(\\d+)$`)))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  const last = Math.max(Store.get('counter.' + year, 0), ...used);
  return `INV-${year}-${String(last + 1).padStart(3, '0')}`;
}

function blankInvoice() {
  const today = localDate();
  const due = new Date();
  due.setDate(due.getDate() + 15);
  return {
    id: uid(),
    number: nextNumber(today),
    date: today,
    due: localDate(due),
    status: 'Unpaid',
    paid: '',
    notes: 'Thank you for your business.',
    symbol: Store.get('symbol', '₹'),
    taxMode: 'gst',
    flatRate: 18,
    seller: Store.get('seller', {}),
    customer: {},
    items: [newItem()],
  };
}

/* ---------- Editor rendering ---------- */
function fillForm() {
  $$('[data-s]').forEach((f) => (f.value = invoice.seller[f.dataset.s] ?? ''));
  $$('[data-c]').forEach((f) => (f.value = invoice.customer[f.dataset.c] ?? ''));
  $$('[data-m]').forEach((f) => (f.value = invoice[f.dataset.m] ?? ''));
  $('#symbol').value = invoice.symbol;
  $$('.invalid').forEach((f) => f.classList.remove('invalid'));
  renderRows();
  update();
}

function renderRows() {
  const columns = [
    ['pid', 'Product ID'],
    ['name', 'Item'],
    ['qty', 'Qty'],
    ['rate', 'Rate'],
    ['discount', 'Disc %'],
    ['tax', 'Tax %'],
  ];
  $('#rows').replaceChildren(
    ...invoice.items.map((item, index) => {
      const row = el('tr');
      row.dataset.index = index;
      columns.forEach(([key, label]) => {
        const isText = key === 'pid' || key === 'name';
        const input = isText
          ? el('input', { placeholder: key === 'pid' ? 'ID' : 'Item name', autocomplete: 'off' })
          : el('input', { type: 'number', min: 0, step: 'any' });
        if (isText) input.setAttribute('list', key === 'pid' ? 'product-ids' : 'product-names');
        if (key === 'discount' || key === 'tax') input.max = 100;
        input.dataset.key = key;
        input.ariaLabel = label;
        const flat = key === 'tax' && invoice.taxMode === 'flat';
        input.disabled = flat;
        input.value = flat ? invoice.flatRate : (item[key] ?? '');
        const cell = el('td', {}, input);
        cell.dataset.label = label;
        row.append(cell);
      });
      const total = el('td', { className: 'total' });
      total.dataset.label = 'Total';
      const remove = el('button', {
        type: 'button',
        className: 'danger',
        textContent: '×',
        ariaLabel: 'Remove item',
      });
      remove.dataset.remove = index;
      row.append(total, el('td', { className: 'no-print' }, remove));
      return row;
    }),
  );
  fillProductLists();
}

/* Recalculate everything that is derived from the invoice. */
function update() {
  const t = calcTotals(invoice);
  const show = (paise) => money(paise, invoice.symbol);
  $$('#rows tr').forEach(
    (row, i) => ($('.total', row).textContent = show(calcLine(invoice, invoice.items[i]).total)),
  );

  const lines = [
    ['Subtotal', t.subtotal],
    ['Total discount', -t.discount],
    ...(invoice.taxMode === 'gst'
      ? [
          ['CGST', t.cgst],
          ['SGST', t.sgst],
        ]
      : []),
    ['Total tax', t.tax],
    ['Round-off', t.roundOff],
    ['Grand total', t.grand],
    ['Amount paid', t.paid],
    ['Balance due', t.balance],
  ];
  $('#totals').replaceChildren(
    ...lines.flatMap(([label, value]) => {
      const className = label === 'Grand total' ? 'grand' : '';
      return [
        el('dt', { className, textContent: label }),
        el('dd', { className, textContent: show(value) }),
      ];
    }),
  );

  $('#flatBox').hidden = invoice.taxMode !== 'flat';
  $('#paidBox').hidden = invoice.status !== 'Partial';
  $('#paidBox').classList.toggle('empty', invoice.status !== 'Partial');
  syncPrintMirrors();
}

/* Textareas clip when printed, so print a plain copy. Also hide empty fields. */
function syncPrintMirrors() {
  $$('textarea, #rows [data-key="name"]').forEach((area) => {
    if (!area.nextElementSibling?.classList.contains('mirror'))
      area.after(el('div', { className: 'mirror' }));
    area.nextElementSibling.textContent = area.value;
  });
  $$('fieldset label:not(#paidBox), .notes').forEach((label) =>
    label.classList.toggle('empty', !$('input, textarea, select', label).value),
  );
}

/* ---------- Validation ---------- */
function validate() {
  $$('.invalid').forEach((f) => f.classList.remove('invalid'));
  let message = '';
  const fail = (field, text) => {
    field.classList.add('invalid');
    message ||= text;
  };
  const meta = (key) => $(`[data-m="${key}"]`);

  if (!invoice.customer.name?.trim()) fail($('[data-c="name"]'), 'Enter the customer name.');
  ['[data-s="email"]', '[data-c="email"]'].forEach((sel) => {
    if (!$(sel).checkValidity()) fail($(sel), 'Enter a valid email address.');
  });
  ['number', 'date', 'due'].forEach((key) => {
    if (!invoice[key].trim()) fail(meta(key), 'Fill in the invoice number and both dates.');
  });
  if (invoice.due < invoice.date) fail(meta('due'), 'Due date cannot be before the invoice date.');
  if (!invoice.items.length) message ||= 'Add at least one item.';
  $$('#rows tr').forEach((row) =>
    $$('[data-key]', row).forEach((input) => {
      const key = input.dataset.key;
      if (key === 'pid') return;
      if (
        key === 'name'
          ? !input.value.trim()
          : !input.disabled && (input.value === '' || !input.checkValidity())
      )
        fail(
          input,
          'Each item needs a name and valid, non-negative numbers (percentages up to 100).',
        );
      if (key === 'qty' && Number(input.value) <= 0) fail(input, 'Quantity must be above zero.');
    }),
  );
  if (invoice.taxMode === 'flat' && !meta('flatRate').checkValidity())
    fail(meta('flatRate'), 'Tax rate must be 0 to 100.');
  const t = calcTotals(invoice);
  if (invoice.status === 'Partial' && (t.paid <= 0 || t.paid >= t.grand))
    fail(meta('paid'), 'A partial payment must be above zero and below the grand total.');
  if (message) toast(message, true);
  return !message;
}

/* ---------- Invoice actions ---------- */
function save() {
  if (!validate()) return;
  const list = history();
  if (list.some((i) => i.number === invoice.number && i.id !== invoice.id))
    return toast('That invoice number is already used. Choose another.', true);
  const copy = structuredClone(invoice);
  const at = list.findIndex((i) => i.id === copy.id);
  if (at < 0) list.unshift(copy);
  else list[at] = copy;
  if (!Store.set('invoices', list)) return;
  const match = copy.number.match(/^INV-(\d{4})-(\d+)$/);
  if (match)
    Store.set(
      'counter.' + match[1],
      Math.max(Number(match[2]), Store.get('counter.' + match[1], 0)),
    );
  dirty = false;
  toast('Saved ' + copy.number);
}

const canDiscard = () => !dirty || confirm('Discard unsaved changes to the current bill?');

function open(next, unsaved = false) {
  invoice = structuredClone(next);
  dirty = unsaved;
  fillForm();
  showTab('editor');
}

function historyAction(action, id) {
  const list = history();
  const found = list.find((i) => i.id === id);
  if (!found) return;
  if (action === 'Open' && canDiscard()) open(found);
  if (action === 'Duplicate' && canDiscard()) {
    const fresh = blankInvoice();
    open(
      {
        ...found,
        id: fresh.id,
        number: fresh.number,
        date: fresh.date,
        due: fresh.due,
        status: 'Unpaid',
        paid: '',
      },
      true,
    );
    toast('Duplicated. Save to keep it.');
  }
  if (action === 'Mark paid') {
    found.status = 'Paid';
    if (!Store.set('invoices', list)) return;
    if (invoice.id === id) {
      invoice.status = 'Paid';
      fillForm();
    }
    renderHistory();
    toast('Marked as paid');
  }
  if (action === 'Delete' && confirm(`Delete ${found.number}? This cannot be undone.`)) {
    if (
      !Store.set(
        'invoices',
        list.filter((i) => i.id !== id),
      )
    )
      return;
    if (invoice.id === id) dirty = true;
    renderHistory();
    toast('Deleted ' + found.number);
  }
}

function renderHistory() {
  const query = $('#search').value.trim().toLowerCase();
  const status = $('#filter').value;
  const matches = history().filter(
    (i) =>
      (!status || i.status === status) &&
      `${i.number} ${i.customer.name}`.toLowerCase().includes(query),
  );
  $('#list').replaceChildren(
    ...matches.map((i) => {
      const t = calcTotals(i);
      const buttons = [
        'Open',
        'Duplicate',
        ...(i.status === 'Paid' ? [] : ['Mark paid']),
        'Delete',
      ].map((action) => {
        const button = el('button', {
          textContent: action,
          className: action === 'Delete' ? 'danger' : '',
        });
        button.onclick = () => historyAction(action, i.id);
        return button;
      });
      return el(
        'li',
        { className: i.status },
        el(
          'div',
          {},
          el('strong', { textContent: `${i.number}, ${i.customer.name}` }),
          el('div', {
            textContent: `${i.date}. ${i.status}. Total ${money(t.grand, i.symbol)}, due ${money(t.balance, i.symbol)}`,
          }),
        ),
        el('div', { className: 'btns' }, ...buttons),
      );
    }),
  );
  if (!matches.length)
    $('#list').append(
      el('li', { textContent: 'No invoices found. Save a bill or change the search.' }),
    );
}

function showTab(name) {
  $$('main > section').forEach((s) => (s.hidden = s.id !== name));
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'history') renderHistory();
  if (name === 'editor') fillProductLists();
}

/* ---------- Export, backup, restore ---------- */
function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Exported ' + filename);
}

function exportCsv() {
  const list = history();
  if (!list.length) return toast('There are no saved invoices to export.', true);
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text) && isNaN(text)) text = "'" + text; // block spreadsheet formulas
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = [
    [
      'Invoice',
      'Date',
      'Due',
      'Customer',
      'Phone',
      'Status',
      'Currency',
      'Subtotal',
      'Discount',
      'Tax',
      'Round-off',
      'Total',
      'Paid',
      'Balance',
    ],
  ];
  list.forEach((i) => {
    const t = calcTotals(i);
    rows.push([
      i.number,
      i.date,
      i.due,
      i.customer.name,
      i.customer.phone,
      i.status,
      i.symbol,
      ...['subtotal', 'discount', 'tax', 'roundOff', 'grand', 'paid', 'balance'].map((k) =>
        (t[k] / 100).toFixed(2),
      ),
    ]);
  });
  download(
    'invoices.csv',
    '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n'),
    'text/csv',
  );
}

const isInvoice = (i) =>
  i &&
  ['id', 'number', 'date', 'due', 'status', 'symbol'].every((k) => typeof i[k] === 'string') &&
  ['Paid', 'Unpaid', 'Partial'].includes(i.status) &&
  i.seller &&
  typeof i.customer?.name === 'string' &&
  Array.isArray(i.items) &&
  i.items.every((x) => x && typeof x === 'object');

async function restore(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.invoices) || !data.invoices.every(isInvoice)) throw new Error();
    if (!confirm(`Replace all saved invoices with ${data.invoices.length} from this backup?`))
      return;
    if (!Store.set('invoices', data.invoices)) return;
    Store.set('seller', data.seller || {});
    EXTRA.forEach((k) =>
      Store.set(
        k,
        Array.isArray(data.extra?.[k])
          ? data.extra[k].filter((x) => x && typeof x.id === 'string')
          : [],
      ),
    );
    Object.entries(data.counters || {}).forEach(([year, n]) => Store.set('counter.' + year, n));
    open(blankInvoice());
    showTab('history');
    toast('Backup restored');
  } catch {
    toast('This file is not a valid Mart Billing backup.', true);
  } finally {
    event.target.value = '';
  }
}

function backup() {
  const counters = {};
  history().forEach((i) => {
    const year = i.date.slice(0, 4);
    counters[year] = Store.get('counter.' + year, 0);
  });
  download(
    `billing-backup-${localDate()}.json`,
    JSON.stringify(
      {
        seller: Store.get('seller', {}),
        extra: Object.fromEntries(EXTRA.map((k) => [k, Store.get(k, [])])),
        counters,
        invoices: history(),
      },
      null,
      2,
    ),
    'application/json',
  );
}

/* ---------- Events ---------- */
$('#editor').addEventListener('input', ({ target }) => {
  const { s, c, m, key } = target.dataset;
  if (s) {
    invoice.seller[s] = target.value;
    Store.set('seller', invoice.seller);
  } else if (c) invoice.customer[c] = target.value;
  else if (m) invoice[m] = target.value;
  else if (key) invoice.items[target.closest('tr').dataset.index][key] = target.value;
  else if (target.id === 'symbol') {
    invoice.symbol = target.value;
    Store.set('symbol', target.value);
  }
  dirty = true;
  target.classList.toggle('invalid', !target.checkValidity());
  if (m === 'taxMode' || m === 'flatRate') renderRows();
  update();
});

$('#add').onclick = () => {
  invoice.items.push(newItem());
  dirty = true;
  renderRows();
  update();
  $('#rows tr:last-child [data-key="pid"]').focus();
};
$('#rows').addEventListener('click', ({ target }) => {
  if (target.dataset.remove === undefined) return;
  if (invoice.items.length === 1) return toast('A bill needs at least one item.', true);
  invoice.items.splice(Number(target.dataset.remove), 1);
  dirty = true;
  renderRows();
  update();
});
$('#new').onclick = () => canDiscard() && open(blankInvoice());
$('#save').onclick = save;
$('#print').onclick = () => validate() && window.print();
$$('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$('#search').oninput = renderHistory;
$('#filter').onchange = renderHistory;
$('#csv').onclick = exportCsv;
$('#backup').onclick = backup;
$('#restore').onchange = restore;
window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

open(blankInvoice());

/* ---------- Dashboard and business records ---------- */
const EXTRA = ['products', 'purchases', 'expenses'];
const cur = () => Store.get('symbol', '₹');
const rs = (p) => money(p, cur());
const paise = (v) => round(num(v) * 100);
const COLORS = ['#1b7f4b', '#f2b705', '#e8590c', '#b3261e', '#3b5bdb', '#7048a8'];
/* The financial year runs April to March, worked out from the browser's date. */
const fyStart = (d = new Date()) => d.getFullYear() - (d.getMonth() < 3 ? 1 : 0);
let pickedYear = null; // null means follow the current year
const session = () => pickedYear ?? fyStart();
const monthName = (m, options) =>
  new Date(m + '-01T00:00').toLocaleDateString('en-IN', options);
const months = () =>
  Array.from({ length: 12 }, (_, i) => localDate(new Date(session(), 3 + i, 1)).slice(0, 7));
const saleDocs = () =>
  history()
    .filter((i) => i.symbol === cur())
    .map((i) => {
      const t = calcTotals(i);
      return {
        id: i.id,
        label: i.number,
        party: i.customer.name,
        date: i.date,
        due: i.due,
        total: t.grand,
        tax: t.tax,
        paid: t.paid,
      };
    });
const buyDocs = () =>
  Store.get('purchases', []).map((p) => {
    const tax = round((paise(p.amount) * num(p.gst, 100)) / 100);
    return {
      id: p.id,
      label: p.bill,
      party: p.supplier,
      date: p.date,
      due: p.due || p.date,
      total: paise(p.amount) + tax,
      tax,
      paid: paise(p.paid),
    };
  });
const books = (kind) =>
  Store.get('expenses', [])
    .filter((e) => e.type === kind)
    .map((e) => ({ ...e, total: paise(e.amount) }));
const sum = (list, f = (x) => x.total) => list.reduce((n, x) => n + f(x), 0);
const inMonth = (list, m) => list.filter((x) => x.date.startsWith(m));
const card = (title, ...kids) =>
  el('div', { className: 'card' }, el('h3', { textContent: title }), ...kids);
const text = (t, className = '') => el('div', { textContent: t, className });
const table = (heads, rows) =>
  el(
    'div',
    { className: 'scroll' },
    el(
      'table',
      { className: 'data' },
      el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { textContent: h })))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c))))),
    ),
  );

function svg(series, line) {
  const max = Math.max(1, ...series.flat());
  const box = el('div');
  box.innerHTML =
    '<svg viewBox="0 0 240 100" preserveAspectRatio="none" role="img" aria-label="Monthly chart, April to March">' +
    series
      .map((values, s) =>
        line
          ? `<polyline pathLength="1" fill="none" stroke="${COLORS[s * 2]}" stroke-width="2" points="${values.map((v, i) => `${i * 20 + 10},${98 - (v / max) * 94}`).join(' ')}"/>`
          : values
              .map(
                (v, i) =>
                  `<rect x="${i * 20 + 3}" y="${100 - (v / max) * 96}" width="14" height="${(v / max) * 96}" fill="${COLORS[s]}"/>`,
              )
              .join(''),
      )
      .join('') +
    '</svg><div class="months">' +
    months()
      .map((m) => `<span>${monthName(m, { month: 'short' })}\n${m.slice(2, 4)}</span>`)
      .join('') +
    '</div>';
  return box;
}
const legend = (items) =>
  el(
    'div',
    { className: 'key' },
    ...items.map(([label, color]) =>
      el('span', {}, el('i', { style: `background:${color}` }), label),
    ),
  );

function outstanding(title, docs) {
  const buckets = [0, 0, 0, 0];
  const today = Date.parse(localDate());
  docs.forEach((d) => {
    const late = (today - Date.parse(d.due)) / 864e5;
    buckets[late <= 0 ? 0 : late <= 15 ? 1 : late <= 30 ? 2 : 3] += Math.max(d.total - d.paid, 0);
  });
  const total = buckets.reduce((a, b) => a + b, 0);
  return card(
    title,
    text(rs(total), 'kpi'),
    el(
      'div',
      { className: 'stack' },
      ...buckets.map((v, i) =>
        el('span', { style: `width:${total ? (v / total) * 100 : 0}%;background:${COLORS[i]}` }),
      ),
    ),
    legend(
      ['Current', '1-15 days', '16-30 days', '30+ days'].map((n, i) => [
        `${n}: ${rs(buckets[i])}`,
        COLORS[i],
      ]),
    ),
  );
}

function renderDash() {
  const sales = saleDocs(),
    buys = buyDocs(),
    spend = books('Expense');
  const now = localDate().slice(0, 7);
  const monthly = (list, f) => months().map((m) => sum(inMonth(list, m), f));
  const pick = el(
    'select',
    { ariaLabel: 'Financial year' },
    ...[0, 1, 2, 3].map((k) => {
      const y = fyStart() - k;
      return el('option', { value: y, textContent: `${y}-${y + 1}` });
    }),
  );
  pick.value = session();
  pick.onchange = () => {
    pickedYear = Number(pick.value) === fyStart() ? null : Number(pick.value);
    renderDash();
  };
  const refresh = el('button', { textContent: 'Refresh' });
  refresh.onclick = () => {
    renderDash();
    toast('Dashboard refreshed');
  };
  const kpi = (title, list) =>
    card(
      `${title} this month`,
      text(rs(sum(inMonth(list, now))), 'kpi'),
      text(`Includes GST ${rs(sum(inMonth(list, now), (x) => x.tax))}`),
      svg([monthly(list)]),
    );
  const cats = {};
  inMonth(spend, now).forEach((e) => (cats[e.category] = (cats[e.category] || 0) + e.total));
  const entries = Object.entries(cats),
    all = sum(inMonth(spend, now));
  let at = 0;
  const stops = entries.map(
    ([, v], i) => `${COLORS[i % 6]} ${(at / all) * 100}% ${((at += v) / all) * 100}%`,
  );
  const donut = el('div', {
    className: 'donut',
    style: `background:${all ? `conic-gradient(${stops})` : 'var(--line)'}`,
  });
  $('#dash').replaceChildren(
    el(
      'div',
      { className: 'actions' },
      el('strong', { textContent: `Welcome, ${Store.get('seller', {}).name || 'shop owner'}, year ${session()}-${session() + 1}` }),
      pick,
      refresh,
    ),
    el(
      'div',
      { className: 'grid' },
      kpi('Sales', sales),
      kpi('Purchases', buys),
      card(
        'Expenses this month',
        text(rs(all), 'kpi'),
        donut,
        legend(entries.map(([n, v], i) => [`${n}: ${rs(v)}`, COLORS[i % 6]])),
      ),
    ),
    el(
      'div',
      { className: 'grid' },
      outstanding('Sales outstanding', sales),
      outstanding('Purchase outstanding', buys),
    ),
    el(
      'div',
      { className: 'grid' },
      card('Sale invoice count', svg([months().map((m) => inMonth(sales, m).length)])),
      card(
        'Sales and purchase amount',
        svg([monthly(sales), monthly(buys)], true),
        legend([
          ['Sales', COLORS[0]],
          ['Purchases', COLORS[2]],
        ]),
      ),
    ),
  );
}

/* One form-and-table manager drives products, purchases and expenses. */
const FORMS = {
  products: [
    ['pid', 'Product ID'],
    ['name', 'Product name'],
    ['rate', 'Rate', 'number'],
    ['tax', 'GST %', 'number'],
  ],
  purchases: [
    ['supplier', 'Supplier'],
    ['bill', 'Bill number'],
    ['date', 'Date', 'date'],
    ['due', 'Due date', 'date'],
    ['amount', 'Amount before GST', 'number'],
    ['gst', 'GST %', 'number'],
    ['paid', 'Amount paid', 'number'],
  ],
  expenses: [
    ['type', 'Type', ['Expense', 'Income']],
    ['category', 'Category'],
    ['date', 'Date', 'date'],
    ['amount', 'Amount', 'number'],
  ],
};
/* Returns an error message for a record, or an empty string if it is fine. */
function checkRow(key, row) {
  if (FORMS[key].some(([name, , type]) => !type && !row[name].trim()))
    return 'Text fields cannot be blank.';
  if (Number(row.tax) > 100 || Number(row.gst) > 100) return 'GST cannot be more than 100%.';
  if (
    key === 'products' &&
    productList().some(
      (p) => p.id !== row.id && p.pid.toLowerCase() === row.pid.trim().toLowerCase(),
    )
  )
    return 'That product ID is already used. Choose another.';
  if (key !== 'purchases') return '';
  if (row.due < row.date) return 'Due date cannot be before the purchase date.';
  const total = paise(row.amount) + round((paise(row.amount) * num(row.gst, 100)) / 100);
  return paise(row.paid) > total ? 'Amount paid cannot be more than the bill total.' : '';
}

function renderForm(key, editing) {
  if (key === 'products') productList();
  const fields = FORMS[key].map(([name, label, type = 'text']) => {
    const input = Array.isArray(type)
      ? el('select', {}, ...type.map((o) => el('option', { textContent: o })))
      : el('input', { type, required: name !== 'paid' });
    if (type === 'number') Object.assign(input, { min: 0, step: 'any' });
    input.name = name;
    input.value =
      editing?.[name] ??
      (name === 'pid'
        ? nextPid(productList())
        : type === 'date'
          ? localDate()
          : Array.isArray(type)
            ? type[0]
            : '');
    return el('label', {}, label, input);
  });
  const form = el(
    'form',
    { className: 'card grid' },
    ...fields,
    el('button', { className: 'primary', textContent: editing ? 'Update' : 'Add' }),
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    const row = { ...Object.fromEntries(new FormData(form)), id: editing?.id || uid() };
    if (row.pid) row.pid = row.pid.trim();
    const problem = checkRow(key, row);
    if (problem) return toast(problem, true);
    const list = Store.get(key, []).filter((x) => x.id !== row.id);
    if (Store.set(key, [row, ...list])) {
      renderForm(key);
      toast('Saved');
    }
  };
  const rows = Store.get(key, []).map((row) => {
    const edit = el('button', { textContent: 'Edit', onclick: () => renderForm(key, row) });
    const del = el('button', { textContent: 'Delete', className: 'danger' });
    del.onclick = () => {
      if (
        confirm('Delete this entry?') &&
        Store.set(
          key,
          Store.get(key, []).filter((x) => x.id !== row.id),
        )
      ) {
        renderForm(key);
        toast('Deleted');
      }
    };
    return [...FORMS[key].map(([n]) => String(row[n] ?? '')), el('span', {}, edit, del)];
  });
  $('#' + key).replaceChildren(form, table([...FORMS[key].map((f) => f[1]), 'Actions'], rows));
}

function renderCustomers() {
  const map = new Map();
  history()
    .filter((i) => i.symbol === cur())
    .forEach((i) => {
      const t = calcTotals(i),
        k = i.customer.name.trim().toLowerCase();
      const c = map.get(k) || {
        name: i.customer.name,
        phone: i.customer.phone || '',
        count: 0,
        total: 0,
        due: 0,
      };
      c.count++;
      c.total += t.grand;
      c.due += t.balance;
      map.set(k, c);
    });
  $('#customers').replaceChildren(
    table(
      ['Customer', 'Phone', 'Invoices', 'Billed', 'Due'],
      [...map.values()].map((c) => [c.name, c.phone, String(c.count), rs(c.total), rs(c.due)]),
    ),
  );
}

function renderPayments() {
  const rows = [
    ['Receive', saleDocs()],
    ['Pay', buyDocs()],
  ].flatMap(([kind, docs]) =>
    docs
      .filter((d) => d.total > d.paid)
      .map((d) => {
        const balance = d.total - d.paid;
        const input = el('input', {
          type: 'number',
          min: 0.01,
          step: 0.01,
          value: balance / 100,
          ariaLabel: 'Payment amount',
        });
        const button = el('button', { textContent: kind });
        button.onclick = () => {
          const amount = paise(input.value);
          if (amount <= 0 || amount > balance)
            return toast('Enter an amount up to the balance.', true);
          const key = kind === 'Receive' ? 'invoices' : 'purchases';
          const list = Store.get(key, []),
            found = list.find((x) => x.id === d.id);
          found.paid = (d.paid + amount) / 100;
          if (key === 'invoices') found.status = amount === balance ? 'Paid' : 'Partial';
          if (!Store.set(key, list)) return;
          if (invoice.id === d.id)
            Object.assign(invoice, { paid: found.paid, status: found.status }), fillForm();
          renderPayments();
          toast('Payment recorded');
        };
        return [d.label, d.party, d.due, rs(balance), input, button];
      }),
  );
  $('#payments').replaceChildren(
    table(['Bill', 'Party', 'Due date', 'Balance', 'Amount', 'Action'], rows),
  );
}

function renderReport() {
  const lists = [saleDocs(), buyDocs(), books('Expense'), books('Income')];
  $('#report').replaceChildren(
    table(
      ['Month', 'Sales', 'Purchases', 'Expenses', 'Other income', 'Net'],
      months().map((m) => {
        const [s, p, e, i] = lists.map((l) => sum(inMonth(l, m)));
        return [
          monthName(m, { month: 'long', year: 'numeric' }),
          ...[s, p, e, i, s - p - e + i].map(rs),
        ];
      }),
    ),
    text(`Financial year ${session()}-${session() + 1}. Net includes GST.`),
  );
}

const VIEWS = {
  dash: renderDash,
  customers: renderCustomers,
  payments: renderPayments,
  report: renderReport,
  products: () => renderForm('products'),
  purchases: () => renderForm('purchases'),
  expenses: () => renderForm('expenses'),
};
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => VIEWS[b.dataset.tab]?.()));

/* Picking a product ID or a product name in a bill fills in the rest. */
$('#rows').addEventListener('change', ({ target }) => {
  const key = target.dataset.key;
  if (key !== 'pid' && key !== 'name') return;
  const row = target.closest('tr');
  const item = invoice.items[row.dataset.index];
  const value = target.value.trim().toLowerCase();
  const list = productList();
  const sameName = (p) => p.name.toLowerCase() === value;
  const match =
    key === 'pid'
      ? list.find((p) => p.pid.toLowerCase() === value)
      : list.find((p) => sameName(p) && p.pid === item.pid) || list.find(sameName);
  if (match) {
    Object.assign(item, { pid: match.pid, name: match.name, rate: match.rate, tax: match.tax });
    $$('[data-key]', row).forEach((input) => {
      if (input.disabled || !(input.dataset.key in match)) return;
      input.value = match[input.dataset.key];
      input.classList.remove('invalid');
    });
  } else if (key === 'name') {
    item.pid = $('[data-key="pid"]', row).value = '';
  } else if (value) toast('No product has that ID. Add it under Products.', true);
  update();
});
showTab('dash');
renderDash();

/* ---------- Easy mode ---------- */
const more = el('button', { textContent: '☰ More' });
more.onclick = () => (more.textContent = $('nav').classList.toggle('all') ? '✕ Less' : '☰ More');
$('nav').append(more);

const go = (tab) => $(`[data-tab="${tab}"]`).click();
const quick = el(
  'div',
  { className: 'quick' },
  el('button', {
    textContent: '➕ New bill',
    onclick: () => {
      if (canDiscard()) {
        open(blankInvoice());
        $('[data-c="name"]').focus();
      }
    },
  }),
  el('button', { textContent: '📁 Find a bill', onclick: () => go('history') }),
  el('button', { textContent: '💰 Take payment', onclick: () => go('payments') }),
);
$('#dash').before(quick);
const syncQuick = () => (quick.hidden = $('#dash').hidden);
new MutationObserver(syncQuick).observe($('#dash'), {
  attributes: true,
  attributeFilter: ['hidden'],
});
syncQuick();

const toggle = el('button', {
  type: 'button',
  id: 'toggle',
  className: 'no-print',
  textContent: 'Edit shop details',
});
toggle.onclick = () =>
  (toggle.textContent = $('.seller').classList.toggle('open')
    ? 'Hide shop details'
    : 'Edit shop details');
$('.seller').append(toggle);

const done = el('div', { id: 'done', textContent: '✓', className: 'no-print', ariaHidden: 'true' });
document.body.append(done);
$('#save').addEventListener('click', () => {
  if ($('.seller .invalid')) $('.seller').classList.add('open');
  if (dirty) return;
  done.classList.remove('go');
  void done.offsetWidth;
  done.classList.add('go');
});

/* Press Enter in an item row to start the next item. */
$('#rows').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    $('#add').click();
  }
});

/* Dashboard amounts count up. */
function countUp() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $$('#dash .kpi').forEach((node) => {
    const final = node.textContent,
      target = Number(final.replace(/[^\d.-]/g, ''));
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(Math.max((now - start) / 900, 0), 1);
      node.textContent = p < 1 ? money(Math.round(target * p * 100), cur()) : final;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
new MutationObserver(countUp).observe($('#dash'), { childList: true });
countUp();
