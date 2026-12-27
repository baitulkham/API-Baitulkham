import type { Prisma } from '../generated/prisma/client.js';
import { badRequest, conflict, notFound } from './errors.js';
import { newId } from './ids.js';
import { num, pkr } from './num.js';
import { prisma } from './prisma.js';

type Tx = Prisma.TransactionClient;

export type LineInput = { productId: string; qty: number; unitPrice: number; discount?: number };
export type PaymentInput = { accountId: string; amount: number };

const SALESMAN_DISCOUNT_MAX = 100;

function lineGross(line: { qty: number; unitPrice: number }) {
  return pkr(line.qty, line.unitPrice);
}

function saleLineNets(
  lines: { productId: string; qty: unknown; unitPrice: number; discount?: number }[],
  billDiscount: number,
) {
  const nets = lines.map((line) => {
    const gross = pkr(num(line.qty), line.unitPrice);
    return Math.max(0, gross - Math.max(0, line.discount ?? 0));
  });
  const subtotal = nets.reduce((sum, value) => sum + value, 0);
  const discount = Math.min(Math.max(0, billDiscount), subtotal);
  return lines.map((line, i) => {
    const share = subtotal > 0 ? Math.round((discount * nets[i]) / subtotal) : 0;
    return {
      productId: line.productId,
      qty: num(line.qty),
      net: Math.max(0, nets[i] - share),
    };
  });
}

async function lockRow(
  tx: Tx,
  table: 'products' | 'vendors' | 'customers' | 'accounts',
  id: string,
) {
  if (table === 'products') {
    await tx.$queryRaw`select 1 from products where id = ${id} for update`;
    return;
  }
  if (table === 'vendors') {
    await tx.$queryRaw`select 1 from vendors where id = ${id} for update`;
    return;
  }
  if (table === 'customers') {
    await tx.$queryRaw`select 1 from customers where id = ${id} for update`;
    return;
  }
  await tx.$queryRaw`select 1 from accounts where id = ${id} for update`;
}

async function refreshProduct(tx: Tx, productId: string) {
  const batches = await tx.inventoryBatch.findMany({
    where: { productId, qtyRemaining: { gt: 0 } },
  });
  const qty = batches.reduce((sum, b) => sum + num(b.qtyRemaining), 0);
  const value = batches.reduce((sum, b) => sum + num(b.qtyRemaining) * b.unitCost, 0);
  const cost = qty > 0 ? Math.round(value / qty) : 0;
  await tx.product.update({
    where: { id: productId },
    data: { qtyOnHand: qty, costPrice: cost },
  });
}

async function consumeFifo(
  tx: Tx,
  productId: string,
  qty: number,
  reason: 'SALE' | 'PRODUCTION' | 'PURCHASE_RETURN' | 'ADJUSTMENT',
  refId: string,
  purchaseId?: string,
) {
  const batches = await tx.inventoryBatch.findMany({
    where: {
      productId,
      qtyRemaining: { gt: 0 },
      ...(purchaseId ? { purchaseId } : {}),
    },
    orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
  });

  let left = qty;
  let cost = 0;
  for (const batch of batches) {
    if (left <= 0) break;
    const available = num(batch.qtyRemaining);
    const take = Math.min(available, left);
    if (take <= 0) continue;
    await tx.inventoryBatch.update({
      where: { id: batch.id },
      data: { qtyRemaining: available - take },
    });
    await tx.batchMove.create({
      data: {
        id: newId('bm'),
        batchId: batch.id,
        productId,
        direction: 'OUT',
        qty: take,
        reason,
        refId,
      },
    });
    cost += take * batch.unitCost;
    left = Math.round((left - take) * 1000) / 1000;
  }
  if (left > 0.0001) {
    const product = await tx.product.findUnique({ where: { id: productId } });
    throw conflict(`${product?.name ?? productId}: need ${qty}, short ${left}`);
  }
  await refreshProduct(tx, productId);
  return Math.round(cost);
}

async function addBatch(
  tx: Tx,
  input: {
    productId: string;
    qty: number;
    unitCost: number;
    source: 'OPENING' | 'PURCHASE' | 'PRODUCTION' | 'SALE_RETURN' | 'ADJUSTMENT';
    reason: 'PURCHASE' | 'PRODUCTION' | 'SALE_RETURN' | 'ADJUSTMENT';
    refId: string;
    vendorId?: string | null;
    purchaseId?: string | null;
    purchaseLineId?: string | null;
    transactionId?: string | null;
  },
) {
  const id = newId('bat');
  await tx.inventoryBatch.create({
    data: {
      id,
      productId: input.productId,
      vendorId: input.vendorId ?? null,
      purchaseId: input.purchaseId ?? null,
      purchaseLineId: input.purchaseLineId ?? null,
      transactionId: input.transactionId ?? null,
      source: input.source,
      qtyReceived: input.qty,
      qtyRemaining: input.qty,
      unitCost: input.unitCost,
    },
  });
  await tx.batchMove.create({
    data: {
      id: newId('bm'),
      batchId: id,
      productId: input.productId,
      direction: 'IN',
      qty: input.qty,
      reason: input.reason,
      refId: input.refId,
    },
  });
  await refreshProduct(tx, input.productId);
  return id;
}

async function defaultAccountId(tx: Tx, accountId?: string | null) {
  if (accountId) {
    const account = await tx.account.findUnique({ where: { id: accountId } });
    if (!account || !account.active) throw notFound('Account not found');
    return account.id;
  }
  const fallback = await tx.account.findFirst({
    where: { isDefault: true, active: true },
  });
  if (!fallback) throw badRequest('Create a cash account first');
  return fallback.id;
}

export async function postSale(input: {
  customerId: string;
  customerName: string;
  accountId?: string | null;
  lines: LineInput[];
  paid: number;
  discount?: number;
  payments?: PaymentInput[];
  allowFullDiscount?: boolean;
  wholesale?: boolean;
  note: string;
  soldByUserId: string;
}) {
  if (!input.lines.length) throw badRequest('lines are required');
  return prisma().$transaction(async (tx) => {
    const productIds = [...new Set(input.lines.map((l) => l.productId))].sort();
    for (const id of productIds) await lockRow(tx, 'products', id);
    if (input.customerId) await lockRow(tx, 'customers', input.customerId);

    const wholesale = Boolean(input.wholesale);
    const priced = [];
    for (const line of input.lines) {
      const product = await tx.product.findUnique({ where: { id: line.productId } });
      if (!product) throw notFound(`Product ${line.productId}`);
      const unitPrice =
        wholesale && product.wholesalePrice > 0 ? product.wholesalePrice : product.salePrice;
      if (product.type === 'RAW_MATERIAL' || unitPrice <= 0) {
        throw badRequest(`${product.name} is not sellable`);
      }
      if (num(product.qtyOnHand) < line.qty) {
        throw conflict(`${product.name}: need ${line.qty}, have ${num(product.qtyOnHand)}`);
      }
      const pricedLine = { ...line, unitPrice };
      const gross = lineGross(pricedLine);
      const discount = Math.max(0, Math.round(line.discount ?? 0));
      if (discount > gross) throw badRequest('Item discount cannot exceed the line total');
      priced.push({ ...pricedLine, discount, gross, net: gross - discount });
    }

    const subtotal = priced.reduce((sum, line) => sum + line.net, 0);
    const billDiscount = Math.max(0, Math.round(input.discount ?? 0));
    if (billDiscount > subtotal) throw badRequest('Bill discount cannot exceed the bill');
    const totalDiscount = priced.reduce((sum, line) => sum + line.discount, 0) + billDiscount;
    if (!input.allowFullDiscount && totalDiscount > SALESMAN_DISCOUNT_MAX) {
      throw badRequest(`Salesman discount cannot exceed Rs. ${SALESMAN_DISCOUNT_MAX}`);
    }
    const total = subtotal - billDiscount;

    const rawPays = (input.payments ?? []).filter((row) => row.amount > 0);
    const payments =
      rawPays.length > 0
        ? rawPays.map((row) => ({ accountId: row.accountId, amount: Math.round(row.amount) }))
        : input.paid > 0
          ? [{ accountId: (await defaultAccountId(tx, input.accountId)) ?? '', amount: Math.round(input.paid) }]
          : [];
    if (payments.some((row) => !row.accountId)) throw badRequest('Payment account is required');
    const paid = Math.min(
      payments.reduce((sum, row) => sum + row.amount, 0),
      total,
    );
    if (payments.reduce((sum, row) => sum + row.amount, 0) > total) {
      throw badRequest('Paid amount cannot exceed the bill');
    }
    const remaining = total - paid;
    const accountIds = [...new Set(payments.map((row) => row.accountId))].sort();
    for (const id of accountIds) await lockRow(tx, 'accounts', id);
    const accountId = payments[0]?.accountId ?? input.accountId ?? null;

    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) throw notFound('Customer not found');
    if (customer.id === 'c1' && remaining > 0) {
      throw badRequest('Walk-in sale must be paid in full');
    }
    if (remaining > 0 && customer.creditLimit > 0 && customer.balance + remaining > customer.creditLimit) {
      throw badRequest('Customer credit limit exceeded');
    }

    const setting = await tx.shopSetting.upsert({
      where: { id: 'shop' },
      update: {},
      create: { id: 'shop' },
    });
    const invoiceNo = setting.nextInvoiceNo;
    await tx.shopSetting.update({
      where: { id: 'shop' },
      data: { nextInvoiceNo: invoiceNo + 1 },
    });

    const saleId = newId('sale');
    await tx.sale.create({
      data: {
        id: saleId,
        customerId: customer.id,
        customerName: input.customerName || customer.name,
        accountId,
        total,
        paid,
        discount: billDiscount,
        wholesale,
        invoiceNo,
        note: input.note,
        soldByUserId: input.soldByUserId,
        lines: {
          create: priced.map((line) => ({
            id: newId('sl'),
            productId: line.productId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            discount: line.discount,
          })),
        },
        payments: {
          create: payments.map((row) => ({
            id: newId('sp'),
            accountId: row.accountId,
            amount: row.amount,
          })),
        },
      },
    });

    for (const line of priced) {
      await consumeFifo(tx, line.productId, line.qty, 'SALE', saleId);
      await tx.stockMove.create({
        data: {
          id: newId('mv'),
          productId: line.productId,
          direction: 'OUT',
          qty: line.qty,
          reason: 'SALE',
          refId: saleId,
        },
      });
    }

    let customerOpen = customer.balance;
    let customerClose = customer.balance;
    if (remaining > 0 && customer.id !== 'c1') {
      customerClose = customer.balance + remaining;
      await tx.customer.update({
        where: { id: customer.id },
        data: { balance: customerClose },
      });
    }

    const nets = saleLineNets(
      priced.map((line) => ({ ...line, qty: line.qty })),
      billDiscount,
    );

    for (let i = 0; i < Math.max(payments.length, 1); i += 1) {
      const pay = payments[i];
      let accountOpen: number | null = null;
      let accountClose: number | null = null;
      if (pay) {
        const account = await tx.account.findUniqueOrThrow({ where: { id: pay.accountId } });
        accountOpen = account.balance;
        accountClose = account.balance + pay.amount;
        await tx.account.update({ where: { id: pay.accountId }, data: { balance: accountClose } });
      }
      const first = i === 0;
      await tx.shopTransaction.create({
        data: {
          id: newId('txn'),
          type: 'SALE',
          customerId: customer.id,
          accountId: pay?.accountId ?? null,
          amount: first ? total : 0,
          paid: first ? paid : pay?.amount ?? 0,
          remaining: first ? remaining : 0,
          customerOpeningBalance: first ? customerOpen : customerClose,
          customerClosingBalance: customerClose,
          accountOpeningBalance: accountOpen,
          accountClosingBalance: accountClose,
          refType: 'sale',
          refId: saleId,
          note: input.note,
          createdByUserId: input.soldByUserId,
          lines: first
            ? {
                create: priced.map((line, idx) => ({
                  id: newId('tl'),
                  productId: line.productId,
                  qty: line.qty,
                  unitPrice: line.unitPrice,
                  lineTotal: nets[idx]?.net ?? line.net,
                })),
              }
            : undefined,
        },
      });
    }

    return { id: saleId, total, paid, invoiceNo, wholesale };
  });
}

function roundQty(value: number) {
  return Math.round(value * 1000) / 1000;
}

async function restoreSoldQty(
  tx: Tx,
  saleId: string,
  productId: string,
  qty: number,
  transactionId: string,
) {
  const sold = await tx.batchMove.findMany({
    where: { refId: saleId, productId, reason: 'SALE', direction: 'OUT' },
    orderBy: [{ movedAt: 'asc' }, { id: 'asc' }],
    include: { batch: true },
  });
  const already = await tx.batchMove.findMany({
    where: { refId: saleId, productId, reason: 'SALE_RETURN', direction: 'IN' },
  });
  let skip = already.reduce((sum, move) => sum + num(move.qty), 0);
  let left = qty;
  for (const move of sold) {
    if (left <= 0) break;
    let available = num(move.qty);
    if (skip > 0) {
      const used = Math.min(skip, available);
      skip = roundQty(skip - used);
      available = roundQty(available - used);
    }
    if (available <= 0) continue;
    const take = Math.min(available, left);
    await addBatch(tx, {
      productId,
      qty: take,
      unitCost: move.batch.unitCost,
      source: 'SALE_RETURN',
      reason: 'SALE_RETURN',
      refId: saleId,
      transactionId,
    });
    left = roundQty(left - take);
  }
  if (left > 0.0001) {
    const product = await tx.product.findUnique({ where: { id: productId } });
    await addBatch(tx, {
      productId,
      qty: left,
      unitCost: product?.costPrice ?? 0,
      source: 'SALE_RETURN',
      reason: 'SALE_RETURN',
      refId: saleId,
      transactionId,
    });
  }
  await tx.stockMove.create({
    data: {
      id: newId('mv'),
      productId,
      direction: 'IN',
      qty,
      reason: 'SALE_RETURN',
      refId: saleId,
    },
  });
}

type ReturnLine = { productId: string; qty: number };

async function priorSaleReturns(tx: Tx, saleId: string) {
  const priorReturns = await tx.shopTransaction.findMany({
    where: { type: 'SALE_RETURN', status: 'POSTED', refType: 'sale', refId: saleId },
    include: { lines: true },
  });
  const returnedQty = new Map<string, number>();
  let priorCredit = 0;
  for (const txn of priorReturns) {
    priorCredit += txn.remaining;
    for (const line of txn.lines) {
      returnedQty.set(line.productId, (returnedQty.get(line.productId) ?? 0) + num(line.qty));
    }
  }
  return { returnedQty, priorCredit };
}

async function applySaleReturnStock(
  tx: Tx,
  sale: {
    id: string;
    discount?: number;
    lines: { productId: string; qty: unknown; unitPrice: number; discount?: number }[];
  },
  lines: ReturnLine[],
  transactionId: string,
) {
  const { returnedQty, priorCredit } = await priorSaleReturns(tx, sale.id);
  const nets = saleLineNets(sale.lines, sale.discount ?? 0);
  let total = 0;
  const priced: { productId: string; qty: number; unitPrice: number; lineTotal: number }[] = [];
  for (const line of lines) {
    const original = sale.lines.find((row) => row.productId === line.productId);
    if (!original) throw badRequest('Product was not on this sale');
    const already = returnedQty.get(line.productId) ?? 0;
    const soldQty = num(original.qty);
    const left = soldQty - already;
    if (line.qty > left + 0.0001) {
      throw conflict(`Return qty cannot exceed remaining ${left}`);
    }
    const net = nets.find((row) => row.productId === line.productId)?.net ?? pkr(soldQty, original.unitPrice);
    const lineTotal = soldQty > 0 ? Math.round((net * line.qty) / soldQty) : 0;
    total += lineTotal;
    priced.push({
      productId: line.productId,
      qty: line.qty,
      unitPrice: original.unitPrice,
      lineTotal,
    });
    await lockRow(tx, 'products', line.productId);
    await restoreSoldQty(tx, sale.id, line.productId, line.qty, transactionId);
  }
  return { total, priced, priorCredit };
}

export async function postSaleReturn(input: {
  saleId: string;
  accountId?: string | null;
  lines: ReturnLine[];
  refundCash: boolean;
  note: string;
  userId: string;
}) {
  if (!input.lines.length) throw badRequest('lines are required');
  return prisma().$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: input.saleId },
      include: { lines: true },
    });
    if (!sale) throw notFound('Sale not found');
    if (!sale.customerId) throw badRequest('Sale has no customer');
    await lockRow(tx, 'customers', sale.customerId);
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: sale.customerId } });

    const merged = new Map<string, number>();
    for (const line of input.lines) {
      merged.set(line.productId, roundQty((merged.get(line.productId) ?? 0) + line.qty));
    }
    const lines = [...merged.entries()].map(([productId, qty]) => ({ productId, qty }));

    const txnId = newId('txn');
    const { total, priced, priorCredit } = await applySaleReturnStock(
      tx,
      sale,
      lines,
      txnId,
    );

    const walkIn = customer.id === 'c1';
    const refundCash = input.refundCash || walkIn;
    const unpaid = Math.max(0, sale.total - sale.paid - priorCredit);
    const creditCut = refundCash ? 0 : Math.min(total, Math.max(0, customer.balance), unpaid || total);
    const cashBack = total - creditCut;
    const accountId = cashBack > 0 ? await defaultAccountId(tx, input.accountId) : null;
    if (accountId) await lockRow(tx, 'accounts', accountId);

    const customerClose = customer.balance - creditCut;
    if (creditCut > 0) {
      await tx.customer.update({
        where: { id: customer.id },
        data: { balance: customerClose },
      });
    }

    let accountOpen: number | null = null;
    let accountClose: number | null = null;
    if (cashBack > 0 && accountId) {
      const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
      if (cashBack > account.balance) {
        throw conflict(`Account ${account.name} has only Rs. ${account.balance}`);
      }
      accountOpen = account.balance;
      accountClose = account.balance - cashBack;
      await tx.account.update({ where: { id: accountId }, data: { balance: accountClose } });
    }

    await tx.shopTransaction.create({
      data: {
        id: txnId,
        type: 'SALE_RETURN',
        customerId: customer.id,
        accountId,
        amount: total,
        paid: cashBack,
        remaining: creditCut,
        customerOpeningBalance: customer.balance,
        customerClosingBalance: creditCut > 0 ? customerClose : customer.balance,
        accountOpeningBalance: accountOpen,
        accountClosingBalance: accountClose,
        refType: 'sale',
        refId: sale.id,
        note: input.note,
        createdByUserId: input.userId,
        lines: {
          create: priced.map((line) => ({
            id: newId('tl'),
            productId: line.productId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
          })),
        },
      },
    });

    return { id: txnId, total, paid: cashBack };
  });
}

export async function postSaleExchange(input: {
  saleId: string;
  accountId?: string | null;
  returnLines: ReturnLine[];
  newLines: LineInput[];
  paid: number;
  refundCash: boolean;
  note: string;
  userId: string;
}) {
  if (!input.returnLines.length) throw badRequest('return lines are required');
  if (!input.newLines.length) throw badRequest('new lines are required');
  return prisma().$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: input.saleId },
      include: { lines: true },
    });
    if (!sale) throw notFound('Sale not found');
    if (!sale.customerId) throw badRequest('Sale has no customer');
    await lockRow(tx, 'customers', sale.customerId);
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: sale.customerId } });

    const merged = new Map<string, number>();
    for (const line of input.returnLines) {
      merged.set(line.productId, roundQty((merged.get(line.productId) ?? 0) + line.qty));
    }
    const returnLines = [...merged.entries()].map(([productId, qty]) => ({ productId, qty }));

    const returnTxnId = newId('txn');
    const saleTxnId = newId('txn');
    const { total: returnTotal, priced, priorCredit } = await applySaleReturnStock(
      tx,
      sale,
      returnLines,
      returnTxnId,
    );

    const productIds = [...new Set(input.newLines.map((line) => line.productId))].sort();
    for (const id of productIds) await lockRow(tx, 'products', id);

    let newTotal = 0;
    for (const line of input.newLines) {
      const product = await tx.product.findUnique({ where: { id: line.productId } });
      if (!product) throw notFound(`Product ${line.productId}`);
      if (product.type === 'RAW_MATERIAL' || product.salePrice <= 0) {
        throw badRequest(`${product.name} is not sellable`);
      }
      if (num(product.qtyOnHand) < line.qty) {
        throw conflict(`${product.name}: need ${line.qty}, have ${num(product.qtyOnHand)}`);
      }
      newTotal += pkr(line.qty, line.unitPrice);
    }

    const walkIn = customer.id === 'c1';
    const refundCash = input.refundCash || walkIn;
    const unpaid = Math.max(0, sale.total - sale.paid - priorCredit);
    const creditCut = refundCash ? 0 : Math.min(returnTotal, Math.max(0, customer.balance), unpaid || returnTotal);
    const cashBack = returnTotal - creditCut;
    const newPaid = Math.min(Math.max(0, input.paid), newTotal);
    const newRemaining = newTotal - newPaid;
    if (walkIn && newRemaining > 0) {
      throw badRequest('Walk-in sale must be paid in full');
    }

    const accountNeeded = cashBack > 0 || newPaid > 0;
    const accountId = accountNeeded ? await defaultAccountId(tx, input.accountId) : input.accountId ?? null;
    if (accountId) await lockRow(tx, 'accounts', accountId);

    let customerOpen = customer.balance;
    let customerMid = customer.balance;
    if (creditCut > 0) {
      customerMid = customer.balance - creditCut;
    }
    let customerClose = customerMid;
    if (newRemaining > 0) {
      customerClose = customerMid + newRemaining;
    }
    if (customerClose !== customer.balance) {
      await tx.customer.update({
        where: { id: customer.id },
        data: { balance: customerClose },
      });
    }

    let accountOpen: number | null = null;
    let accountMid: number | null = null;
    let accountClose: number | null = null;
    if (accountId && accountNeeded) {
      const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
      accountOpen = account.balance;
      const afterPaid = account.balance + newPaid;
      if (cashBack > afterPaid) {
        throw conflict(`Account ${account.name} has only Rs. ${afterPaid}`);
      }
      accountMid = afterPaid;
      accountClose = afterPaid - cashBack;
      await tx.account.update({ where: { id: accountId }, data: { balance: accountClose } });
    }

    await tx.shopTransaction.create({
      data: {
        id: returnTxnId,
        type: 'SALE_RETURN',
        customerId: customer.id,
        accountId: cashBack > 0 ? accountId : null,
        amount: returnTotal,
        paid: cashBack,
        remaining: creditCut,
        customerOpeningBalance: customerOpen,
        customerClosingBalance: customerMid,
        accountOpeningBalance: cashBack > 0 ? accountMid : null,
        accountClosingBalance: cashBack > 0 ? accountClose : null,
        refType: 'sale',
        refId: sale.id,
        note: input.note,
        createdByUserId: input.userId,
        lines: {
          create: priced.map((line) => ({
            id: newId('tl'),
            productId: line.productId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
          })),
        },
      },
    });

    const newSaleId = newId('sale');
    await tx.sale.create({
      data: {
        id: newSaleId,
        customerId: customer.id,
        customerName: sale.customerName || customer.name,
        accountId,
        total: newTotal,
        paid: newPaid,
        note: input.note,
        soldByUserId: input.userId,
        lines: {
          create: input.newLines.map((line) => ({
            id: newId('sl'),
            productId: line.productId,
            qty: line.qty,
            unitPrice: line.unitPrice,
          })),
        },
      },
    });

    for (const line of input.newLines) {
      await consumeFifo(tx, line.productId, line.qty, 'SALE', newSaleId);
      await tx.stockMove.create({
        data: {
          id: newId('mv'),
          productId: line.productId,
          direction: 'OUT',
          qty: line.qty,
          reason: 'SALE',
          refId: newSaleId,
        },
      });
    }

    await tx.shopTransaction.create({
      data: {
        id: saleTxnId,
        type: 'SALE',
        customerId: customer.id,
        accountId: newPaid > 0 ? accountId : null,
        amount: newTotal,
        paid: newPaid,
        remaining: newRemaining,
        customerOpeningBalance: customerMid,
        customerClosingBalance: customerClose,
        accountOpeningBalance: newPaid > 0 ? accountOpen : null,
        accountClosingBalance: newPaid > 0 ? accountMid : null,
        refType: 'sale',
        refId: newSaleId,
        note: input.note,
        createdByUserId: input.userId,
        lines: {
          create: input.newLines.map((line) => ({
            id: newId('tl'),
            productId: line.productId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            lineTotal: pkr(line.qty, line.unitPrice),
          })),
        },
      },
    });

    return { returnId: returnTxnId, saleId: newSaleId, returnTotal, newTotal, paid: newPaid };
  });
}

export async function postPurchase(input: {
  vendorId: string;
  accountId?: string | null;
  lines: LineInput[];
  paid: number;
  note: string;
  userId: string;
}) {
  if (!input.lines.length) throw badRequest('lines are required');
  return prisma().$transaction(async (tx) => {
    await lockRow(tx, 'vendors', input.vendorId);
    const vendor = await tx.vendor.findUnique({ where: { id: input.vendorId } });
    if (!vendor || !vendor.active) throw notFound('Vendor not found');

    const productIds = [...new Set(input.lines.map((l) => l.productId))].sort();
    for (const id of productIds) await lockRow(tx, 'products', id);

    let total = 0;
    for (const line of input.lines) {
      const product = await tx.product.findUnique({ where: { id: line.productId } });
      if (!product) throw notFound(`Product ${line.productId}`);
      if (product.type === 'FINISHED') {
        throw badRequest('Finished goods are produced, not purchased');
      }
      total += pkr(line.qty, line.unitPrice);
    }

    const paid = Math.min(Math.max(0, input.paid), total);
    const remaining = total - paid;
    const accountId = await defaultAccountId(tx, input.accountId);
    await lockRow(tx, 'accounts', accountId);
    const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
    if (paid > account.balance) {
      throw conflict(`Account ${account.name} has only Rs. ${account.balance}`);
    }

    const purchaseId = newId('pur');
    const txnId = newId('txn');
    await tx.purchase.create({
      data: {
        id: purchaseId,
        vendorId: vendor.id,
        accountId,
        total,
        paid,
        note: input.note,
      },
    });

    await tx.shopTransaction.create({
      data: {
        id: txnId,
        type: 'PURCHASE',
        vendorId: vendor.id,
        accountId,
        amount: total,
        paid,
        remaining,
        vendorOpeningBalance: vendor.balance,
        vendorClosingBalance: vendor.balance + remaining,
        accountOpeningBalance: account.balance,
        accountClosingBalance: account.balance - paid,
        refType: 'purchase',
        refId: purchaseId,
        note: input.note,
        createdByUserId: input.userId,
      },
    });

    for (const line of input.lines) {
      const lineId = newId('pl');
      await tx.purchaseLine.create({
        data: {
          id: lineId,
          purchaseId,
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
        },
      });
      const batchId = await addBatch(tx, {
        productId: line.productId,
        qty: line.qty,
        unitCost: line.unitPrice,
        source: 'PURCHASE',
        reason: 'PURCHASE',
        refId: purchaseId,
        vendorId: vendor.id,
        purchaseId,
        purchaseLineId: lineId,
        transactionId: txnId,
      });
      await tx.transactionLine.create({
        data: {
          id: newId('tl'),
          transactionId: txnId,
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          lineTotal: pkr(line.qty, line.unitPrice),
          batchId,
        },
      });
      await tx.stockMove.create({
        data: {
          id: newId('mv'),
          productId: line.productId,
          direction: 'IN',
          qty: line.qty,
          reason: 'PURCHASE',
          refId: purchaseId,
        },
      });
    }

    if (remaining > 0) {
      await tx.vendor.update({
        where: { id: vendor.id },
        data: { balance: vendor.balance + remaining },
      });
    }
    if (paid > 0) {
      await tx.account.update({
        where: { id: accountId },
        data: { balance: account.balance - paid },
      });
    }

    return { id: purchaseId, total, paid };
  });
}

export async function postPurchaseReturn(input: {
  purchaseId: string;
  accountId?: string | null;
  lines: { productId: string; qty: number }[];
  refundCash: boolean;
  note: string;
  userId: string;
}) {
  if (!input.lines.length) throw badRequest('lines are required');
  return prisma().$transaction(async (tx) => {
    const purchase = await tx.purchase.findUnique({
      where: { id: input.purchaseId },
      include: { lines: true },
    });
    if (!purchase) throw notFound('Purchase not found');
    await lockRow(tx, 'vendors', purchase.vendorId);
    const vendor = await tx.vendor.findUniqueOrThrow({ where: { id: purchase.vendorId } });

    const priorReturns = await tx.shopTransaction.findMany({
      where: { type: 'PURCHASE_RETURN', status: 'POSTED', refType: 'purchase', refId: purchase.id },
      include: { lines: true },
    });
    const returnedQty = new Map<string, number>();
    let priorCredit = 0;
    for (const txn of priorReturns) {
      priorCredit += txn.remaining;
      for (const line of txn.lines) {
        returnedQty.set(line.productId, (returnedQty.get(line.productId) ?? 0) + num(line.qty));
      }
    }

    let total = 0;
    for (const line of input.lines) {
      const original = purchase.lines.find((l) => l.productId === line.productId);
      if (!original) throw badRequest('Product was not on this purchase');
      const already = returnedQty.get(line.productId) ?? 0;
      const left = num(original.qty) - already;
      if (line.qty > left + 0.0001) {
        throw conflict(`Return qty cannot exceed remaining ${left}`);
      }
      total += pkr(line.qty, original.unitPrice);
      await lockRow(tx, 'products', line.productId);
      await consumeFifo(
        tx,
        line.productId,
        line.qty,
        'PURCHASE_RETURN',
        purchase.id,
        purchase.id,
      );
      await tx.stockMove.create({
        data: {
          id: newId('mv'),
          productId: line.productId,
          direction: 'OUT',
          qty: line.qty,
          reason: 'PURCHASE_RETURN',
          refId: purchase.id,
        },
      });
    }

    const unpaid = Math.max(0, purchase.total - purchase.paid - priorCredit);
    const creditCut = input.refundCash ? 0 : Math.min(total, vendor.balance, unpaid || total);
    const cashBack = input.refundCash ? total : Math.max(0, total - creditCut);
    const accountId = cashBack > 0 ? await defaultAccountId(tx, input.accountId) : null;
    if (accountId) await lockRow(tx, 'accounts', accountId);

    const vendorClose = vendor.balance - creditCut;
    await tx.vendor.update({ where: { id: vendor.id }, data: { balance: vendorClose } });

    let accountOpen: number | null = null;
    let accountClose: number | null = null;
    if (cashBack > 0 && accountId) {
      const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
      accountOpen = account.balance;
      accountClose = account.balance + cashBack;
      await tx.account.update({ where: { id: accountId }, data: { balance: accountClose } });
    }

    const txnId = newId('txn');
    await tx.shopTransaction.create({
      data: {
        id: txnId,
        type: 'PURCHASE_RETURN',
        vendorId: vendor.id,
        accountId,
        amount: total,
        paid: cashBack,
        remaining: creditCut,
        vendorOpeningBalance: vendor.balance,
        vendorClosingBalance: vendorClose,
        accountOpeningBalance: accountOpen,
        accountClosingBalance: accountClose,
        refType: 'purchase',
        refId: purchase.id,
        note: input.note,
        createdByUserId: input.userId,
        lines: {
          create: input.lines.map((line) => {
            const original = purchase.lines.find((l) => l.productId === line.productId)!;
            return {
              id: newId('tl'),
              productId: line.productId,
              qty: line.qty,
              unitPrice: original.unitPrice,
              lineTotal: pkr(line.qty, original.unitPrice),
            };
          }),
        },
      },
    });

    return { id: txnId, total, paid: cashBack };
  });
}

export async function postVendorPayment(input: {
  vendorId: string;
  accountId?: string | null;
  amount: number;
  note: string;
  userId: string;
}) {
  if (input.amount <= 0) throw badRequest('amount must be > 0');
  return prisma().$transaction(async (tx) => {
    await lockRow(tx, 'vendors', input.vendorId);
    const vendor = await tx.vendor.findUnique({ where: { id: input.vendorId } });
    if (!vendor) throw notFound('Vendor not found');
    if (input.amount > vendor.balance) {
      throw conflict('Payment cannot exceed vendor payable');
    }
    const accountId = await defaultAccountId(tx, input.accountId);
    await lockRow(tx, 'accounts', accountId);
    const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
    if (input.amount > account.balance) {
      throw conflict(`Account ${account.name} has only Rs. ${account.balance}`);
    }

    const vendorClose = vendor.balance - input.amount;
    const accountClose = account.balance - input.amount;
    await tx.vendor.update({ where: { id: vendor.id }, data: { balance: vendorClose } });
    await tx.account.update({ where: { id: accountId }, data: { balance: accountClose } });

    const txnId = newId('txn');
    await tx.shopTransaction.create({
      data: {
        id: txnId,
        type: 'VENDOR_PAYMENT',
        vendorId: vendor.id,
        accountId,
        amount: input.amount,
        paid: input.amount,
        remaining: 0,
        vendorOpeningBalance: vendor.balance,
        vendorClosingBalance: vendorClose,
        accountOpeningBalance: account.balance,
        accountClosingBalance: accountClose,
        refType: 'vendor',
        refId: vendor.id,
        note: input.note,
        createdByUserId: input.userId,
      },
    });
    return { id: txnId, amount: input.amount };
  });
}

export async function postExpense(input: {
  category: string;
  amount: number;
  note: string;
  accountId?: string | null;
  date?: string;
  userId: string;
}) {
  if (input.amount <= 0) throw badRequest('amount must be > 0');
  return prisma().$transaction(async (tx) => {
    const accountId = await defaultAccountId(tx, input.accountId);
    await lockRow(tx, 'accounts', accountId);
    const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });
    if (input.amount > account.balance) {
      throw conflict(`Account ${account.name} has only Rs. ${account.balance}`);
    }
    const expenseId = newId('exp');
    await tx.expense.create({
      data: {
        id: expenseId,
        category: input.category,
        amount: input.amount,
        note: input.note,
        accountId,
        spentAt: input.date ? new Date(input.date) : new Date(),
      },
    });
    const close = account.balance - input.amount;
    await tx.account.update({ where: { id: accountId }, data: { balance: close } });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'EXPENSE',
        accountId,
        amount: input.amount,
        paid: input.amount,
        remaining: 0,
        accountOpeningBalance: account.balance,
        accountClosingBalance: close,
        refType: 'expense',
        refId: expenseId,
        note: [input.category, input.note].filter(Boolean).join(' · '),
        createdByUserId: input.userId,
      },
    });
    return { id: expenseId };
  });
}

export async function postProduction(input: {
  recipeId: string;
  qty: number;
  userId: string;
}) {
  if (input.qty <= 0) throw badRequest('qty must be > 0');
  return prisma().$transaction(async (tx) => {
    const recipe = await tx.recipe.findUnique({
      where: { id: input.recipeId },
      include: { ingredients: true },
    });
    if (!recipe) throw notFound('Recipe not found');
    if (!recipe.ingredients.length) throw badRequest('Recipe has no ingredients');

    const ids = [...recipe.ingredients.map((i) => i.productId), recipe.finishedProductId].sort();
    for (const id of ids) await lockRow(tx, 'products', id);

    let totalRawCost = 0;
    for (const ing of recipe.ingredients) {
      const need = num(ing.qtyPerUnit) * input.qty;
      const raw = await tx.product.findUnique({ where: { id: ing.productId } });
      if (!raw || num(raw.qtyOnHand) < need) {
        throw conflict(
          `${raw?.name ?? ing.productId}: need ${need}, have ${raw ? num(raw.qtyOnHand) : 0}`,
        );
      }
    }

    const runId = newId('prd');
    for (const ing of recipe.ingredients) {
      const need = num(ing.qtyPerUnit) * input.qty;
      totalRawCost += await consumeFifo(tx, ing.productId, need, 'PRODUCTION', runId);
      await tx.stockMove.create({
        data: {
          id: newId('mv'),
          productId: ing.productId,
          direction: 'OUT',
          qty: need,
          reason: 'PRODUCTION',
          refId: runId,
        },
      });
    }

    const unitCost = Math.round(totalRawCost / input.qty);
    const batchId = await addBatch(tx, {
      productId: recipe.finishedProductId,
      qty: input.qty,
      unitCost,
      source: 'PRODUCTION',
      reason: 'PRODUCTION',
      refId: runId,
    });
    await tx.stockMove.create({
      data: {
        id: newId('mv'),
        productId: recipe.finishedProductId,
        direction: 'IN',
        qty: input.qty,
        reason: 'PRODUCTION',
        refId: runId,
      },
    });
    await tx.productionRun.create({
      data: {
        id: runId,
        recipeId: recipe.id,
        qtyProduced: input.qty,
        totalRawCost,
      },
    });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'PRODUCTION',
        amount: totalRawCost,
        paid: 0,
        remaining: 0,
        refType: 'production',
        refId: runId,
        createdByUserId: input.userId,
      },
    });
    return { id: runId, totalRawCost, batchId, qtyProduced: input.qty, recipeId: recipe.id };
  });
}

export async function postCustomerPayment(input: {
  customerId: string;
  accountId?: string | null;
  amount: number;
  note: string;
  userId: string;
}) {
  if (input.amount <= 0) throw badRequest('amount must be > 0');
  if (input.customerId === 'c1') throw badRequest('Walk-in has no receivable to collect');
  return prisma().$transaction(async (tx) => {
    await lockRow(tx, 'customers', input.customerId);
    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) throw notFound('Customer not found');
    if (input.amount > customer.balance) {
      throw conflict('Collection cannot exceed customer receivable');
    }
    const accountId = await defaultAccountId(tx, input.accountId);
    await lockRow(tx, 'accounts', accountId);
    const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } });

    const customerClose = customer.balance - input.amount;
    const accountClose = account.balance + input.amount;
    await tx.customer.update({ where: { id: customer.id }, data: { balance: customerClose } });
    await tx.account.update({ where: { id: accountId }, data: { balance: accountClose } });

    const txnId = newId('txn');
    await tx.shopTransaction.create({
      data: {
        id: txnId,
        type: 'CUSTOMER_PAYMENT',
        customerId: customer.id,
        accountId,
        amount: input.amount,
        paid: input.amount,
        remaining: 0,
        customerOpeningBalance: customer.balance,
        customerClosingBalance: customerClose,
        accountOpeningBalance: account.balance,
        accountClosingBalance: accountClose,
        refType: 'customer',
        refId: customer.id,
        note: input.note,
        createdByUserId: input.userId,
      },
    });
    return { id: txnId, amount: input.amount };
  });
}

export async function createVendorOpening(input: {
  name: string;
  phone: string;
  city: string;
  openingBalance: number;
  userId: string;
}) {
  return prisma().$transaction(async (tx) => {
    const id = newId('v');
    const vendor = await tx.vendor.create({
      data: {
        id,
        name: input.name,
        phone: input.phone,
        city: input.city,
        openingBalance: input.openingBalance,
        balance: input.openingBalance,
      },
    });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'VENDOR_OPENING',
        vendorId: id,
        amount: input.openingBalance,
        remaining: input.openingBalance,
        vendorOpeningBalance: 0,
        vendorClosingBalance: input.openingBalance,
        refType: 'vendor',
        refId: id,
        note: 'Opening balance',
        createdByUserId: input.userId,
      },
    });
    return vendor;
  });
}

export async function createCustomerOpening(input: {
  name: string;
  phone: string;
  openingBalance: number;
  creditLimit?: number;
  dueDate?: string;
  userId: string;
}) {
  return prisma().$transaction(async (tx) => {
    const id = newId('c');
    const customer = await tx.customer.create({
      data: {
        id,
        name: input.name,
        phone: input.phone,
        openingBalance: input.openingBalance,
        balance: input.openingBalance,
        creditLimit: input.creditLimit ?? 0,
        dueDate: input.dueDate ?? '',
      },
    });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'CUSTOMER_OPENING',
        customerId: id,
        amount: input.openingBalance,
        remaining: input.openingBalance,
        customerOpeningBalance: 0,
        customerClosingBalance: input.openingBalance,
        refType: 'customer',
        refId: id,
        note: 'Opening balance',
        createdByUserId: input.userId,
      },
    });
    return customer;
  });
}

export async function createAccountOpening(input: {
  name: string;
  nameUr: string;
  type: 'CASH' | 'BANK' | 'WALLET';
  openingBalance: number;
  userId: string;
}) {
  return prisma().$transaction(async (tx) => {
    const id = newId('acc');
    const account = await tx.account.create({
      data: {
        id,
        name: input.name,
        nameUr: input.nameUr,
        type: input.type,
        openingBalance: input.openingBalance,
        balance: input.openingBalance,
      },
    });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'ACCOUNT_OPENING',
        accountId: id,
        amount: input.openingBalance,
        paid: input.openingBalance,
        accountOpeningBalance: 0,
        accountClosingBalance: input.openingBalance,
        refType: 'account',
        refId: id,
        note: 'Opening balance',
        createdByUserId: input.userId,
      },
    });
    return account;
  });
}

export async function postAccountDeposit(input: {
  accountId: string;
  amount: number;
  note: string;
  userId: string;
}) {
  if (input.amount <= 0) throw badRequest('amount must be > 0');
  return prisma().$transaction(async (tx) => {
    await lockRow(tx, 'accounts', input.accountId);
    const account = await tx.account.findUnique({ where: { id: input.accountId } });
    if (!account || !account.active) throw notFound('Account not found');
    const closing = account.balance + input.amount;
    await tx.account.update({
      where: { id: account.id },
      data: { balance: closing },
    });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'ACCOUNT_DEPOSIT',
        accountId: account.id,
        amount: input.amount,
        paid: input.amount,
        accountOpeningBalance: account.balance,
        accountClosingBalance: closing,
        refType: 'account',
        refId: account.id,
        note: input.note || 'Cash added',
        createdByUserId: input.userId,
      },
    });
    return tx.account.findUniqueOrThrow({ where: { id: account.id } });
  });
}

export async function postAccountTransfer(input: {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  note: string;
  userId: string;
}) {
  if (input.amount <= 0) throw badRequest('amount must be > 0');
  if (input.fromAccountId === input.toAccountId) throw badRequest('Choose two different accounts');
  return prisma().$transaction(async (tx) => {
    const ids = [input.fromAccountId, input.toAccountId].sort();
    for (const id of ids) await lockRow(tx, 'accounts', id);
    const from = await tx.account.findUnique({ where: { id: input.fromAccountId } });
    const to = await tx.account.findUnique({ where: { id: input.toAccountId } });
    if (!from || !from.active) throw notFound('From account not found');
    if (!to || !to.active) throw notFound('To account not found');
    if (from.balance < input.amount) {
      throw conflict(`Account ${from.name} has only Rs. ${from.balance}`);
    }
    const fromClose = from.balance - input.amount;
    const toClose = to.balance + input.amount;
    await tx.account.update({ where: { id: from.id }, data: { balance: fromClose } });
    await tx.account.update({ where: { id: to.id }, data: { balance: toClose } });
    const refId = newId('xfer');
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'ACCOUNT_TRANSFER',
        accountId: from.id,
        amount: input.amount,
        paid: input.amount,
        accountOpeningBalance: from.balance,
        accountClosingBalance: fromClose,
        refType: 'transfer',
        refId,
        note: input.note || `Transfer to ${to.name}`,
        createdByUserId: input.userId,
      },
    });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'ACCOUNT_TRANSFER',
        accountId: to.id,
        amount: input.amount,
        paid: input.amount,
        accountOpeningBalance: to.balance,
        accountClosingBalance: toClose,
        refType: 'transfer',
        refId,
        note: input.note || `Transfer from ${from.name}`,
        createdByUserId: input.userId,
      },
    });
    return { fromId: from.id, toId: to.id, amount: input.amount };
  });
}

export async function postOwnerDrawing(input: {
  accountId: string;
  amount: number;
  note: string;
  userId: string;
}) {
  if (input.amount <= 0) throw badRequest('amount must be > 0');
  return prisma().$transaction(async (tx) => {
    await lockRow(tx, 'accounts', input.accountId);
    const account = await tx.account.findUnique({ where: { id: input.accountId } });
    if (!account || !account.active) throw notFound('Account not found');
    if (account.balance < input.amount) {
      throw conflict(`Account ${account.name} has only Rs. ${account.balance}`);
    }
    const closing = account.balance - input.amount;
    await tx.account.update({ where: { id: account.id }, data: { balance: closing } });
    await tx.shopTransaction.create({
      data: {
        id: newId('txn'),
        type: 'OWNER_DRAWING',
        accountId: account.id,
        amount: input.amount,
        paid: input.amount,
        accountOpeningBalance: account.balance,
        accountClosingBalance: closing,
        refType: 'drawing',
        refId: account.id,
        note: input.note || 'Owner drawing',
        createdByUserId: input.userId,
      },
    });
    return tx.account.findUniqueOrThrow({ where: { id: account.id } });
  });
}

export async function postStockAdjustment(input: {
  productId: string;
  direction: 'IN' | 'OUT';
  qty: number;
  reason: string;
  note: string;
  userId: string;
}) {
  if (input.qty <= 0) throw badRequest('qty must be > 0');
  return prisma().$transaction(async (tx) => {
    await lockRow(tx, 'products', input.productId);
    const product = await tx.product.findUnique({ where: { id: input.productId } });
    if (!product) throw notFound('Product not found');

    const txnId = newId('txn');
    const note = [input.reason, input.note].filter(Boolean).join(' · ');
    if (input.direction === 'OUT' && num(product.qtyOnHand) < input.qty) {
      throw conflict(`${product.name}: need ${input.qty}, have ${num(product.qtyOnHand)}`);
    }

    await tx.shopTransaction.create({
      data: {
        id: txnId,
        type: 'STOCK_ADJUSTMENT',
        amount: 0,
        paid: 0,
        remaining: 0,
        refType: 'product',
        refId: input.productId,
        note,
        createdByUserId: input.userId,
      },
    });

    let value = 0;
    if (input.direction === 'OUT') {
      value = await consumeFifo(tx, input.productId, input.qty, 'ADJUSTMENT', txnId);
    } else {
      value = Math.round(product.costPrice * input.qty);
      await addBatch(tx, {
        productId: input.productId,
        qty: input.qty,
        unitCost: product.costPrice,
        source: 'ADJUSTMENT',
        reason: 'ADJUSTMENT',
        refId: txnId,
        transactionId: txnId,
      });
    }

    await tx.stockMove.create({
      data: {
        id: newId('mv'),
        productId: input.productId,
        direction: input.direction,
        qty: input.qty,
        reason: 'ADJUSTMENT',
        refId: txnId,
      },
    });

    await tx.shopTransaction.update({
      where: { id: txnId },
      data: {
        amount: value,
        lines: {
          create: [
            {
              id: newId('tl'),
              productId: input.productId,
              qty: input.qty,
              unitPrice: product.costPrice,
              lineTotal: value,
            },
          ],
        },
      },
    });

    const next = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });
    return { id: txnId, qtyOnHand: num(next.qtyOnHand), value };
  });
}

export async function createProductWithOpening(input: {
  name: string;
  nameUr: string;
  sku: string;
  segment: 'PERFUME' | 'RAW' | 'CAPS' | 'TASBEEH' | 'ACCESSORY';
  type: 'RAW_MATERIAL' | 'FINISHED' | 'TRADE_ITEM';
  unit: string;
  salePrice: number;
  costPrice: number;
  qtyOnHand: number;
  lowStockAt: number;
  barcode?: string | null;
  wholesalePrice?: number;
  sizeLabel?: string;
  parentId?: string | null;
}) {
  return prisma().$transaction(async (tx) => {
    const id = newId('p');
    if (input.parentId) {
      if (input.parentId === id) throw badRequest('Product cannot be its own fragrance');
      const parent = await tx.product.findUnique({ where: { id: input.parentId } });
      if (!parent) throw notFound('Fragrance not found');
    }
    const barcode = input.barcode?.trim() ? input.barcode.trim() : null;
    const product = await tx.product.create({
      data: {
        id,
        name: input.name,
        nameUr: input.nameUr,
        sku: input.sku,
        segment: input.segment,
        type: input.type,
        unit: input.unit,
        salePrice: input.salePrice,
        costPrice: input.costPrice,
        qtyOnHand: 0,
        lowStockAt: input.lowStockAt,
        barcode,
        wholesalePrice: input.wholesalePrice ?? 0,
        sizeLabel: input.sizeLabel ?? '',
        parentId: input.parentId || null,
      },
    });
    if (input.qtyOnHand > 0) {
      await addBatch(tx, {
        productId: id,
        qty: input.qtyOnHand,
        unitCost: input.costPrice,
        source: 'OPENING',
        reason: 'ADJUSTMENT',
        refId: id,
      });
    }
    return tx.product.findUniqueOrThrow({ where: { id: product.id } });
  });
}
