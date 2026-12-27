import { prisma } from './prisma.js';

const SETTING_ID = 'shop';

export function mapSettings(row: {
  shopName: string;
  shopNameUr: string;
  phone: string;
  address: string;
  logoUrl: string;
  invoiceFooter: string;
  invoiceFooterUr: string;
  nextInvoiceNo: number;
  disabledAccountIds: string;
  defaultLowStockAt: number;
}) {
  let disabledAccountIds: string[] = [];
  try {
    const parsed = JSON.parse(row.disabledAccountIds) as unknown;
    if (Array.isArray(parsed)) disabledAccountIds = parsed.filter((id) => typeof id === 'string');
  } catch {
    disabledAccountIds = [];
  }
  return {
    shopName: row.shopName,
    shopNameUr: row.shopNameUr,
    phone: row.phone,
    address: row.address,
    logoUrl: row.logoUrl,
    invoiceFooter: row.invoiceFooter,
    invoiceFooterUr: row.invoiceFooterUr,
    nextInvoiceNo: row.nextInvoiceNo,
    disabledAccountIds,
    defaultLowStockAt: row.defaultLowStockAt,
  };
}

export async function loadSettings() {
  const row = await prisma().shopSetting.upsert({
    where: { id: SETTING_ID },
    create: { id: SETTING_ID },
    update: {},
  });
  return mapSettings(row);
}

export async function saveSettings(input: {
  shopName: string;
  shopNameUr: string;
  phone: string;
  address: string;
  logoUrl: string;
  invoiceFooter: string;
  invoiceFooterUr: string;
  nextInvoiceNo: number;
  disabledAccountIds: string[];
  defaultLowStockAt: number;
}) {
  const row = await prisma().shopSetting.upsert({
    where: { id: SETTING_ID },
    create: {
      id: SETTING_ID,
      ...input,
      disabledAccountIds: JSON.stringify(input.disabledAccountIds),
    },
    update: {
      shopName: input.shopName,
      shopNameUr: input.shopNameUr,
      phone: input.phone,
      address: input.address,
      logoUrl: input.logoUrl,
      invoiceFooter: input.invoiceFooter,
      invoiceFooterUr: input.invoiceFooterUr,
      nextInvoiceNo: input.nextInvoiceNo,
      disabledAccountIds: JSON.stringify(input.disabledAccountIds),
      defaultLowStockAt: input.defaultLowStockAt,
    },
  });
  return mapSettings(row);
}
