import { badRequest, forbidden, notFound } from './errors.js';
import { newId } from './ids.js';
import { prisma } from './prisma.js';
import { hasPermission, type AuthUser } from '../types/domain.js';

export interface HoldLine {
  productId: string;
  qty: number;
  unitPrice: number;
  discount: number;
}

export interface HoldPayment {
  accountId: string;
  amount: number;
}

function parseLines(raw: string): HoldLine[] {
  const value = JSON.parse(raw) as unknown;
  return Array.isArray(value) ? (value as HoldLine[]) : [];
}

function parsePayments(raw: string): HoldPayment[] {
  const value = JSON.parse(raw) as unknown;
  return Array.isArray(value) ? (value as HoldPayment[]) : [];
}

function mapHold(row: {
  id: string;
  heldAt: Date;
  customerId: string | null;
  customerName: string;
  discount: number;
  wholesale?: boolean;
  note: string;
  linesJson: string;
  paymentsJson: string;
  heldByUserId: string | null;
}) {
  return {
    id: row.id,
    heldAt: row.heldAt.toISOString(),
    customerId: row.customerId,
    customerName: row.customerName,
    discount: row.discount,
    wholesale: row.wholesale ?? false,
    note: row.note,
    lines: parseLines(row.linesJson),
    payments: parsePayments(row.paymentsJson),
    heldByUserId: row.heldByUserId,
  };
}

export async function listSaleHolds(user: AuthUser) {
  const rows = await prisma().saleHold.findMany({
    where: hasPermission(user, 'sales.view_all') ? {} : { heldByUserId: user.id },
    orderBy: { heldAt: 'desc' },
    take: 40,
  });
  return rows.map(mapHold);
}

export async function createSaleHold(
  user: AuthUser,
  input: {
    customerId: string | null;
    customerName: string;
    discount: number;
    wholesale?: boolean;
    note: string;
    lines: HoldLine[];
    payments: HoldPayment[];
  },
) {
  if (input.lines.length === 0) throw badRequest('Hold needs at least one item');
  const row = await prisma().saleHold.create({
    data: {
      id: newId('hold'),
      customerId: input.customerId,
      customerName: input.customerName,
      discount: input.discount,
      wholesale: Boolean(input.wholesale),
      note: input.note,
      linesJson: JSON.stringify(input.lines),
      paymentsJson: JSON.stringify(input.payments),
      heldByUserId: user.id,
    },
  });
  return mapHold(row);
}

export async function deleteSaleHold(user: AuthUser, id: string) {
  const row = await prisma().saleHold.findUnique({ where: { id } });
  if (!row) throw notFound('Held sale not found');
  if (!hasPermission(user, 'sales.view_all') && row.heldByUserId !== user.id) {
    throw forbidden('You can only resume your own held sales');
  }
  await prisma().saleHold.delete({ where: { id } });
}
