import { describe, expect, it } from 'vitest';
import { getDisplayPricing, getEffectivePrice } from './storefrontService';

describe('Storefront Pricing Helpers', () => {
  it('uses active promotional price when within schedule', () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    const future = new Date(Date.now() + 86400000).toISOString();
    expect(
      getEffectivePrice({
        selling_price: 1000,
        promo_price: 799,
        promo_start_at: past,
        promo_end_at: future,
      })
    ).toBe(799);
  });

  it('ignores expired promotional price and falls back to selling price', () => {
    const pastStart = new Date(Date.now() - 172800000).toISOString();
    const pastEnd = new Date(Date.now() - 86400000).toISOString();
    expect(
      getEffectivePrice({
        selling_price: 1000,
        promo_price: 799,
        promo_start_at: pastStart,
        promo_end_at: pastEnd,
      })
    ).toBe(1000);
  });

  it('calculates real MRP discount percentage and amount accurately', () => {
    const info = getDisplayPricing({
      has_variants: true,
      variants: [
        { status: 'active', mrp: 2000, selling_price: 1500, promo_price: 1200 },
      ],
    });
    expect(info.price).toBe(1200);
    expect(info.mrp).toBe(2000);
    expect(info.discountAmount).toBe(800);
    expect(info.discountPct).toBe(40);
  });
});
