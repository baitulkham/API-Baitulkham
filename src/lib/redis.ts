import { Redis } from '@upstash/redis';
import { env, hasRedis } from '../config/env.js';

let redis: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  if (!hasRedis()) {
    redis = null;
    return redis;
  }
  redis = new Redis({
    url: env.redisUrl!,
    token: env.redisToken!,
    enableAutoPipelining: true,
  });
  return redis;
}
