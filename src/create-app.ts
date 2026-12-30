import cors from 'cors';
import express from 'express';
import { env, isConfigured } from './config/env.js';
import { requireConfigured } from './lib/http.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/error.js';
import { accountsRouter } from './modules/accounts/routes.js';
import { closingRouter } from './modules/closing/routes.js';
import { authRouter } from './modules/auth/routes.js';
import { bootstrapRouter } from './modules/bootstrap/routes.js';
import { cronRouter } from './modules/cron/routes.js';
import { dashboardRouter } from './modules/dashboard/routes.js';
import { devicesRouter } from './modules/devices/routes.js';
import { customersRouter, vendorsRouter } from './modules/parties/routes.js';
import { onboardingRouter } from './modules/onboarding/routes.js';
import { productsRouter } from './modules/products/routes.js';
import { purchasesRouter } from './modules/purchases/routes.js';
import { reportsRouter } from './modules/reports/routes.js';
import { rolesRouter } from './modules/roles/routes.js';
import { salesRouter } from './modules/sales/routes.js';
import { settingsRouter } from './modules/settings/routes.js';
import { transactionsRouter } from './modules/transactions/routes.js';
import { usersRouter } from './modules/users/routes.js';
import {
  expensesRouter,
  inventoryRouter,
  productionRouter,
  recipesRouter,
} from './modules/ops/routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: env.corsOrigins.length > 0 ? env.corsOrigins : true,
      credentials: false,
      maxAge: 86400,
    }),
  );
  app.use(express.json({ limit: '64kb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/readyz', (_req, res) => {
    res.status(isConfigured() ? 200 : 503).json({
      status: isConfigured() ? 'ready' : 'not_configured',
    });
  });

  app.use('/v1/auth', authRouter);
  app.use('/v1/cron', cronRouter);

  app.use('/v1', (req, res, next) => {
    requireConfigured();
    void requireAuth(req, res, next);
  });

  app.use('/v1/bootstrap', bootstrapRouter);
  app.use('/v1/dashboard', dashboardRouter);
  app.use('/v1/products', productsRouter);
  app.use('/v1/onboarding', onboardingRouter);
  app.use('/v1/inventory', inventoryRouter);
  app.use('/v1/customers', customersRouter);
  app.use('/v1/vendors', vendorsRouter);
  app.use('/v1/accounts', accountsRouter);
  app.use('/v1/closing', closingRouter);
  app.use('/v1/transactions', transactionsRouter);
  app.use('/v1/sales', salesRouter);
  app.use('/v1/purchases', purchasesRouter);
  app.use('/v1/recipes', recipesRouter);
  app.use('/v1/production', productionRouter);
  app.use('/v1/expenses', expensesRouter);
  app.use('/v1/reports', reportsRouter);
  app.use('/v1/users', usersRouter);
  app.use('/v1/roles', rolesRouter);
  app.use('/v1/settings', settingsRouter);
  app.use('/v1/devices', devicesRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
  });
  app.use(errorHandler);
  return app;
}
