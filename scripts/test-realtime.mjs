import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error('missing supabase env');
  process.exit(1);
}

const sb = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const got = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('no realtime event in 12s')), 12000);
  const channel = sb
    .channel('test-vendors')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vendors' }, (payload) => {
      clearTimeout(timer);
      resolve(payload.eventType);
      void sb.removeChannel(channel);
    })
    .subscribe(async (status) => {
      if (status !== 'SUBSCRIBED') return;
      const login = await fetch('http://localhost:5000/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'u-admin', pin: '1234' }),
      }).then((r) => r.json());
      await fetch('http://localhost:5000/v1/vendors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${login.token}`,
        },
        body: JSON.stringify({
          name: 'Realtime Probe',
          phone: '',
          city: 'Karachi',
          openingBalance: 0,
        }),
      });
    });
});

console.log('realtime event', got);
