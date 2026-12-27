import { env } from '../config/env.js';

export function defer(task: Promise<unknown>): void {
  const safe = task.catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'background task failed';
    console.error('[defer]', message);
  });

  if (!env.isVercel) {
    void safe;
    return;
  }

  void import('@vercel/functions')
    .then(({ waitUntil }) => {
      waitUntil(safe);
    })
    .catch(() => {
      void safe;
    });
}
