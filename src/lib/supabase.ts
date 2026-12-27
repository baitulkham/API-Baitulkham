import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import { AppError, badRequest, conflict, notFound } from './errors.js';

let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: { 'X-Client-Info': 'baitulkham-api' },
      },
    });
  }
  return client;
}

export function throwIfDbError(
  error: { message: string; code?: string } | null,
  fallback = 'Database error',
): void {
  if (!error) return;
  const msg = error.message || fallback;
  const clean = msg.replace(/^.*?(?:BAD_REQUEST|NOT_FOUND|INSUFFICIENT_STOCK|FORBIDDEN):\s*/s, '');
  if (msg.includes('INSUFFICIENT_STOCK')) throw conflict(clean);
  if (msg.includes('NOT_FOUND')) throw notFound(clean);
  if (msg.includes('BAD_REQUEST')) throw badRequest(clean);
  if (error.code === '23505') throw conflict('Duplicate record');
  if (error.code === '23503') throw conflict('Record is in use');
  throw new AppError(500, fallback, 'DB_ERROR');
}
