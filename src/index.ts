import 'dotenv/config';
import { createApp } from './app.js';
import { env } from './config/env.js';

const app = createApp();

if (!env.isVercel) {
  app.listen(env.port, () => {
    console.info(`Bait ul Hamd API listening on :${env.port}`);
  });
}

export default app;
