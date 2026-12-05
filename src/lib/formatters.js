import { STALE_AVAILABILITY_DAYS } from './constants';

export function formatINR(amount) {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (Number.isNaN(num)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
  }).format(date);
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Markup % = (selling price - cost) / cost * 100, when cost > 0.
 * Not net profit.
 */
export function calculateMarkupPercent(sellingPrice, cost) {
  const sp = Number(sellingPrice);
  const c = Number(cost);
  if (!Number.isFinite(sp) || !Number.isFinite(c) || c <= 0) return null;
  return Number((((sp - c) / c) * 100).toFixed(2));
}

/**
 * Gross Margin % = (selling price - cost) / selling price * 100, when selling price > 0.
 * Not net profit.
 */
export function calculateGrossMarginPercent(sellingPrice, cost) {
  const sp = Number(sellingPrice);
  const c = Number(cost);
  if (!Number.isFinite(sp) || !Number.isFinite(c) || sp <= 0) return null;
  return Number((((sp - c) / sp) * 100).toFixed(2));
}

/**
 * Compute selling price from supplier cost and desired markup % or gross margin %.
 */
export function computeSellingPriceFromMarkup(cost, markupPercent) {
  const c = Number(cost);
  const m = Number(markupPercent);
  if (!Number.isFinite(c) || c < 0 || !Number.isFinite(m) || m < 0) return null;
  return Number((c * (1 + m / 100)).toFixed(2));
}

export function computeSellingPriceFromMargin(cost, marginPercent) {
  const c = Number(cost);
  const gm = Number(marginPercent);
  if (!Number.isFinite(c) || c < 0 || !Number.isFinite(gm) || gm < 0 || gm >= 100) return null;
  return Number((c / (1 - gm / 100)).toFixed(2));
}

export function validatePricingFields({ mrp, sellingPrice, promoPrice }) {
  const errors = [];
  const mrpNum = mrp === '' || mrp === null || mrp === undefined ? null : Number(mrp);
  const spNum = sellingPrice === '' || sellingPrice === null || sellingPrice === undefined ? null : Number(sellingPrice);
  const promoNum = promoPrice === '' || promoPrice === null || promoPrice === undefined ? null : Number(promoPrice);

  if (mrpNum !== null && (!Number.isFinite(mrpNum) || mrpNum < 0)) {
    errors.push('MRP must be a non-negative number.');
  }
  if (spNum === null || !Number.isFinite(spNum) || spNum < 0) {
    errors.push('Selling price must be a non-negative number.');
  }
  if (promoNum !== null && (!Number.isFinite(promoNum) || promoNum < 0)) {
    errors.push('Promotional price must be a non-negative number.');
  }
  if (mrpNum !== null && spNum !== null && spNum > mrpNum) {
    errors.push('Selling price cannot exceed MRP.');
  }
  if (promoNum !== null && spNum !== null && promoNum > spNum) {
    errors.push('Promotional price cannot exceed selling price.');
  }
  return errors;
}

export function isAvailabilityStale(lastCheckedAt, days = STALE_AVAILABILITY_DAYS) {
  if (!lastCheckedAt) return true;
  const ts = new Date(lastCheckedAt).getTime();
  if (Number.isNaN(ts)) return true;
  const ageMs = Date.now() - ts;
  return ageMs > days * 24 * 60 * 60 * 1000;
}

export function buildOptionSignature(selectedOptionValues) {
  if (!Array.isArray(selectedOptionValues) || selectedOptionValues.length === 0) return 'default';
  return [...selectedOptionValues]
    .sort((a, b) => String(a.optionName).localeCompare(String(b.optionName)))
    .map((item) => `${String(item.optionName).trim().toLowerCase()}:${String(item.value).trim().toLowerCase()}`)
    .join('|');
}
