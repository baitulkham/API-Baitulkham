import { badRequest } from './errors.js';
import {
  PRODUCT_TYPES,
  SEGMENTS,
  type ProductType,
  type Segment,
} from '../types/domain.js';

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest('JSON object body required');
  }
  return value as Record<string, unknown>;
}

export function str(
  value: unknown,
  field: string,
  opts: { min?: number; max?: number; optional?: boolean } = {},
): string {
  if (value == null || value === '') {
    if (opts.optional) return '';
    throw badRequest(`${field} is required`);
  }
  if (typeof value !== 'string') throw badRequest(`${field} must be a string`);
  const trimmed = value.trim();
  const min = opts.min ?? 1;
  const max = opts.max ?? 200;
  if (trimmed.length < min) throw badRequest(`${field} is required`);
  if (trimmed.length > max) throw badRequest(`${field} is too long`);
  return trimmed;
}

export function optionalStr(value: unknown, field: string, max = 500): string {
  if (value == null || value === '') return '';
  return str(value, field, { min: 0, max, optional: true });
}

export function int(
  value: unknown,
  field: string,
  opts: { min?: number; max?: number } = {},
): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw badRequest(`${field} must be an integer`);
  }
  const min = opts.min ?? 0;
  const max = opts.max ?? 1_000_000_000;
  if (n < min || n > max) throw badRequest(`${field} is out of range`);
  return n;
}

export function qty(value: unknown, field: string): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) throw badRequest(`${field} must be > 0`);
  if (n > 1_000_000) throw badRequest(`${field} is out of range`);
  return Math.round(n * 1000) / 1000;
}

export function qtyNonNeg(value: unknown, field: string): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) throw badRequest(`${field} must be >= 0`);
  if (n > 1_000_000) throw badRequest(`${field} is out of range`);
  return Math.round(n * 1000) / 1000;
}

export function bool(value: unknown, field: string, fallback?: boolean): boolean {
  if (value == null && fallback !== undefined) return fallback;
  if (typeof value !== 'boolean') throw badRequest(`${field} must be a boolean`);
  return value;
}

export function oneOf<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw badRequest(`${field} is invalid`);
  }
  return value as T;
}

export function segment(value: unknown): Segment {
  return oneOf(value, 'segment', SEGMENTS);
}

export function productType(value: unknown): ProductType {
  return oneOf(value, 'type', PRODUCT_TYPES);
}

export function pin(value: unknown): string {
  const raw = str(value, 'pin', { min: 4, max: 8 });
  if (!/^\d{4,8}$/.test(raw)) throw badRequest('pin must be 4-8 digits');
  return raw;
}

export function idParam(value: unknown, field = 'id'): string {
  return str(value, field, { min: 1, max: 80 });
}

export function linesOf(
  value: unknown,
): { productId: string; qty: number; unitPrice: number; discount: number }[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest('lines are required');
  }
  if (value.length > 50) throw badRequest('too many lines');
  return value.map((row, i) => {
    const rec = asRecord(row);
    return {
      productId: idParam(rec.productId, `lines[${i}].productId`),
      qty: qty(rec.qty, `lines[${i}].qty`),
      unitPrice: int(rec.unitPrice, `lines[${i}].unitPrice`, { min: 0 }),
      discount: rec.discount == null || rec.discount === '' ? 0 : int(rec.discount, `lines[${i}].discount`, { min: 0 }),
    };
  });
}

export function paymentsOf(value: unknown): { accountId: string; amount: number }[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw badRequest('payments must be a list');
  if (value.length > 8) throw badRequest('too many payments');
  return value.map((row, i) => {
    const rec = asRecord(row);
    return {
      accountId: idParam(rec.accountId, `payments[${i}].accountId`),
      amount: int(rec.amount, `payments[${i}].amount`, { min: 1 }),
    };
  });
}
