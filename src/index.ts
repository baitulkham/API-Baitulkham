import 'dotenv/config';
import express from 'express';
import { createApp } from './create-app.js';
import { env } from './config/env.js';

const app = createApp();
if (typeof express !== 'function') {
  throw new Error('Express failed to load');
}

if (!env.isVercel) {
  app.listen(env.port, () => {
    console.info(`Bait ul Hamd API listening on :${env.port}`);
  });
}

export default app;
