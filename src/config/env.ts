function read(name: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

function required(name: string): string {
  const value = read(name);
  if (!value) {
    throw new Error(`Missing env ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isVercel: Boolean(process.env.VERCEL),
  port: Number(process.env.PORT ?? 5000),
  shopTz: read('SHOP_TZ') ?? 'Asia/Karachi',
  corsOrigins: (read('CORS_ORIGINS') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtTtlSeconds: Number(process.env.JWT_TTL_SECONDS ?? 43200),
  get jwtSecret() {
    return required('JWT_SECRET');
  },
  get databaseUrl() {
    return required('DATABASE_URL');
  },
  get supabaseUrl() {
    return required('SUPABASE_URL');
  },
  get supabaseServiceRoleKey() {
    return required('SUPABASE_SERVICE_ROLE_KEY');
  },
  get supabaseAnonKey() {
    return read('SUPABASE_ANON_KEY');
  },
  get redisUrl() {
    return read('UPSTASH_REDIS_REST_URL') ?? read('KV_REST_API_URL');
  },
  get redisToken() {
    return read('UPSTASH_REDIS_REST_TOKEN') ?? read('KV_REST_API_TOKEN');
  },
  firebase: {
    projectId: read('FIREBASE_PROJECT_ID'),
    clientEmail: read('FIREBASE_CLIENT_EMAIL'),
    privateKey: read('FIREBASE_PRIVATE_KEY')?.replace(/\\n/g, '\n'),
  },
  cronSecret: read('CRON_SECRET'),
};

export function isConfigured(): boolean {
  return Boolean(read('JWT_SECRET') && read('DATABASE_URL'));
}

export function hasRedis(): boolean {
  return Boolean(env.redisUrl && env.redisToken);
}

export function hasFirebase(): boolean {
  return Boolean(
    env.firebase.projectId &&
      env.firebase.clientEmail &&
      env.firebase.privateKey,
  );
}
