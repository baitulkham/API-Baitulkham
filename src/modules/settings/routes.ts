import { Router } from 'express';
import { asyncHandler } from '../../lib/http.js';
import { loadSettings, saveSettings } from '../../lib/settings.js';
import { asRecord, int, optionalStr, str } from '../../lib/validate.js';
import { requireFeature } from '../../middleware/auth.js';

export const settingsRouter = Router();
settingsRouter.use(requireFeature('settings'));

settingsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ settings: await loadSettings() });
  }),
);

settingsRouter.put(
  '/',
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const disabled = Array.isArray(body.disabledAccountIds)
      ? body.disabledAccountIds.filter((id): id is string => typeof id === 'string')
      : [];
    const settings = await saveSettings({
      shopName: str(body.shopName, 'shopName', { max: 120 }),
      shopNameUr: optionalStr(body.shopNameUr, 'shopNameUr', 120),
      phone: optionalStr(body.phone, 'phone', 30),
      address: optionalStr(body.address, 'address', 200),
      logoUrl: optionalStr(body.logoUrl, 'logoUrl', 300),
      invoiceFooter: optionalStr(body.invoiceFooter, 'invoiceFooter', 200),
      invoiceFooterUr: optionalStr(body.invoiceFooterUr, 'invoiceFooterUr', 200),
      nextInvoiceNo: int(body.nextInvoiceNo ?? 1, 'nextInvoiceNo', { min: 1 }),
      disabledAccountIds: disabled,
      defaultLowStockAt: int(body.defaultLowStockAt ?? 2, 'defaultLowStockAt', { min: 0 }),
    });
    res.json({ settings });
  }),
);
