const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');

function riceLine(price, qty) {
  return {
    id: 1,
    sku: 'RICE-001',
    name: 'Rice',
    hsn: '1006',
    price: price,
    qty: qty
  };
}

function billedOrder(items, coupon) {
  const totals = pricing.computeTotals(items, coupon);
  return {
    items: items,
    coupon: coupon,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('order pricing uses the HSN slab and applies SAVE10 before GST', function () {
  const totals = pricing.computeTotals([riceLine(600, 1)], 'SAVE10');

  assert.equal(totals.subtotal, 600);
  assert.equal(totals.discount, 60);
  assert.equal(totals.tax, 27);
  assert.equal(totals.cgst, 13.5);
  assert.equal(totals.sgst, 13.5);
  assert.equal(totals.total, 567);
});

test('invoice matches the billed GST, discount, and total for an HSN-based order', function () {
  const order = billedOrder([riceLine(640, 1)], 'SAVE10');
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, order.subtotal);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.cgst, 14.4);
  assert.equal(figures.sgst, 14.4);
  assert.equal(figures.total, order.total);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 28.8);
});

test('invoice uses HSN figures when stored order totals are absent', function () {
  const figures = invoice.computeInvoiceFigures({
    items: [riceLine(600, 1)],
    coupon: ''
  });

  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, 30);
  assert.equal(figures.cgst, 15);
  assert.equal(figures.sgst, 15);
  assert.equal(figures.total, 630);
});

test('invoice applies a percentage coupon to the pre-tax subtotal', function () {
  const order = billedOrder([riceLine(600, 1)], 'SAVE10');
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, 60);
  assert.equal(figures.tax, 27);
  assert.equal(figures.total, 567);
  assert.equal(figures.rows[0].lineTax, 27);
});

test('invoice respects the coupon minimum order', function () {
  const order = billedOrder([riceLine(100, 1)], 'SAVE10');
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, 0);
  assert.equal(figures.tax, 5);
  assert.equal(figures.total, 105);
});

test('invoice respects the WHOLESALE15 max discount', function () {
  const order = billedOrder([riceLine(4000, 1)], 'WHOLESALE15');
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, 400);
  assert.equal(figures.tax, 180);
  assert.equal(figures.total, 3780);
});

test('rendered invoice shows billed GST and total without a false mismatch warning', function () {
  const order = Object.assign({
    id: 42,
    date: '05/12/2026',
    status: 'completed',
    customer: 'Walk-in',
    paymentMode: 'cash'
  }, billedOrder([riceLine(640, 1)], 'SAVE10'));
  const html = invoice.render(order);

  assert.match(html, /<td class="r">5%<\/td>/);
  assert.match(html, /<td class="r">₹28\.80<\/td>/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹604\.80<\/td>/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
