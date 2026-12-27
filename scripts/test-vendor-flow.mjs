const base = 'http://localhost:5000';

async function req(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`${method} ${path} ${res.status} ${data.error || ''}`);
  }
  return data;
}

const login = await req('/v1/auth/login', {
  method: 'POST',
  body: { userId: 'u-admin', pin: '1234' },
});
const token = login.token;

const boot = await req('/v1/bootstrap', { token });
console.log('bootstrap', {
  products: boot.products?.length,
  vendors: boot.vendors?.length,
  accounts: boot.accounts?.length,
  cash: boot.accounts?.find((a) => a.id === 'acc-cash')?.balance,
});

const created = await req('/v1/vendors', {
  method: 'POST',
  token,
  body: { name: 'Test Oils', phone: '0300-0000000', city: 'Karachi', openingBalance: 1000 },
});
console.log('vendor', created.vendor.id, created.vendor.balance, created.vendor.openingBalance);

const patched = await req(`/v1/vendors/${created.vendor.id}`, {
  method: 'PATCH',
  token,
  body: { name: 'Test Oils', phone: '0300-0000000', city: 'Karachi', balance: 1 },
});
console.log('vendor after edit balance still', patched.vendor.balance);

const purchase = await req('/v1/purchases', {
  method: 'POST',
  token,
  body: {
    vendorId: created.vendor.id,
    accountId: 'acc-cash',
    paid: 200,
    note: 'batch test',
    lines: [{ productId: 'p-oil-oud', qty: 10, unitPrice: 90 }],
  },
});
console.log('purchase', purchase.purchase);

const purchase2 = await req('/v1/purchases', {
  method: 'POST',
  token,
  body: {
    vendorId: created.vendor.id,
    accountId: 'acc-cash',
    paid: 0,
    note: 'second price',
    lines: [{ productId: 'p-oil-oud', qty: 5, unitPrice: 130 }],
  },
});
console.log('purchase2', purchase2.purchase);

const product = await req('/v1/products/p-oil-oud', { token });
const newBatches = product.batches.filter((b) => b.vendorId === created.vendor.id);
console.log(
  'product qty',
  product.product.qtyOnHand,
  'new batches',
  newBatches.map((b) => ({ qty: b.qtyRemaining, cost: b.unitCost })),
);

const vendors = await req('/v1/vendors', { token });
const vendor = vendors.vendors.find((v) => v.id === created.vendor.id);
console.log('vendor payable', vendor.balance);

const accounts = await req('/v1/accounts', { token });
console.log('cash', accounts.accounts.find((a) => a.id === 'acc-cash')?.balance);

await req(`/v1/vendors/${created.vendor.id}/payments`, {
  method: 'POST',
  token,
  body: { amount: 500, accountId: 'acc-cash', note: 'partial pay' },
});
const afterPay = (await req('/v1/vendors', { token })).vendors.find((v) => v.id === created.vendor.id);
console.log('vendor after pay', afterPay.balance);

const txns = await req(`/v1/transactions?vendorId=${created.vendor.id}`, { token });
console.log(
  'txns',
  txns.transactions.map((t) => `${t.type}:${t.vendorClosingBalance}`),
);

console.log('API vendor flow ok');
