import { getRedis } from './redis.js';

const PREFIX = 'buk:';

export const CacheKeys = {
  gen: (name: string) => `${PREFIX}gen:${name}`,
  catalog: (name: string, gen: number) => `${PREFIX}cat:${name}:${gen}`,
  dashboard: (gen: number, role: string, userId: string, day: string) =>
    `${PREFIX}dash:${gen}:${role}:${userId}:${day}`,
  user: (id: string) => `${PREFIX}user:${id}`,
  loginUsers: (gen: number) => `${PREFIX}login-users:${gen}`,
  rate: (bucket: string) => `${PREFIX}rl:${bucket}`,
};

function ttlWithJitter(seconds: number): number {
  const jitter = Math.floor(seconds * 0.1 * Math.random());
  return seconds + jitter;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const value = await redis.get<T>(key);
    return value ?? null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(key, value, { ex: ttlWithJitter(ttlSeconds) });
  } catch {
    // Cache is optional; origin remains source of truth.
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  const redis = getRedis();
  if (!redis || keys.length === 0) return;
  try {
    await redis.unlink(...keys);
  } catch {
    // ignore
  }
}

export async function currentGen(name: string): Promise<number> {
  const redis = getRedis();
  if (!redis) return 0;
  try {
    const value = await redis.get<number>(CacheKeys.gen(name));
    return typeof value === 'number' ? value : Number(value ?? 0) || 0;
  } catch {
    return 0;
  }
}

export async function bumpGen(...names: string[]): Promise<void> {
  const redis = getRedis();
  if (!redis || names.length === 0) return;
  try {
    await Promise.all(names.map((name) => redis.incr(CacheKeys.gen(name))));
  } catch {
    // ignore
  }
}

export async function cached<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;
  const fresh = await loader();
  await cacheSet(key, fresh, ttlSeconds);
  return fresh;
}

export async function rateLimit(
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return true;
  const key = CacheKeys.rate(bucket);
  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSeconds);
    return count <= limit;
  } catch {
    return true;
  }
}

export async function invalidateCatalogs(
  ...names: Array<
    'products' | 'customers' | 'vendors' | 'accounts' | 'recipes' | 'users' | 'dash'
  >
): Promise<void> {
  await bumpGen(...names);
}
