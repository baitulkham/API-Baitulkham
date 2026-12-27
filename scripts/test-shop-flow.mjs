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
  return { ok: res.ok, status: res.status, data };
}

const admin = await req('/v1/auth/login', {
  method: 'POST',
  body: { userId: 'u-admin', pin: '1234' },
});
if (!admin.ok) throw new Error('admin login failed');
const token = admin.data.token;

const accounts = await req('/v1/accounts', { token });
console.log('accounts', accounts.data.accounts?.map((a) => `${a.name}:${a.balance}`));

const sale = await req('/v1/sales', {
  method: 'POST',
  token,
  body: {
    customerId: 'c1',
    customerName: 'Walk-in Customer',
    accountId: 'acc-cash',
    paid: 350,
    note: 'ui-flow',
    lines: [{ productId: 'p-cap-black', qty: 1, unitPrice: 350 }],
  },
});
console.log('sale', sale.status, sale.data.sale ?? sale.data.error);

const boot = await req('/v1/bootstrap', { token });
const cap = boot.data.products.find((p) => p.id === 'p-cap-black');
console.log('cap qty', cap?.qtyOnHand, 'batches', boot.data.batches?.filter((b) => b.productId === 'p-cap-black').length);

const manager = await req('/v1/auth/login', {
  method: 'POST',
  body: { userId: 'u-mgr', pin: '2222' },
});
const mgrAccounts = await req('/v1/accounts', { token: manager.data.token });
console.log('manager accounts', mgrAccounts.status);

const sales = await req('/v1/auth/login', {
  method: 'POST',
  body: { userId: 'u-sale', pin: '3333' },
});
const saleVendors = await req('/v1/vendors', { token: sales.data.token });
console.log('salesman vendors', saleVendors.status);

console.log('shop flow checks done');
