import { describe, expect, it } from 'vitest';
import {
  buildOptionSignature,
  calculateGrossMarginPercent,
  calculateMarkupPercent,
  computeSellingPriceFromMargin,
  computeSellingPriceFromMarkup,
  formatINR,
  slugify,
  validatePricingFields,
} from './formatters';

describe('Pricing & Margin Helpers', () => {
  it('computes Markup % accurately when cost > 0', () => {
    expect(calculateMarkupPercent(150, 100)).toBe(50);
    expect(calculateMarkupPercent(120, 0)).toBeNull();
  });

  it('computes Gross Margin % accurately when selling price > 0', () => {
    expect(calculateGrossMarginPercent(200, 150)).toBe(25);
    expect(calculateGrossMarginPercent(0, 100)).toBeNull();
  });

  it('computes selling price from markup % and gross margin %', () => {
    expect(computeSellingPriceFromMarkup(100, 25)).toBe(125);
    expect(computeSellingPriceFromMargin(75, 25)).toBe(100);
    expect(computeSellingPriceFromMargin(100, 100)).toBeNull();
  });

  it('validates non-negative prices and MRP/promo relationships', () => {
    expect(validatePricingFields({ mrp: 500, sellingPrice: 400, promoPrice: 350 })).toEqual([]);
    expect(validatePricingFields({ mrp: 300, sellingPrice: 400, promoPrice: '' })).toContain(
      'Selling price cannot exceed MRP.'
    );
    expect(validatePricingFields({ mrp: 500, sellingPrice: 400, promoPrice: 450 })).toContain(
      'Promotional price cannot exceed selling price.'
    );
    expect(validatePricingFields({ mrp: '', sellingPrice: -10, promoPrice: '' })).toContain(
      'Selling price must be a non-negative number.'
    );
  });

  it('formats INR and slugs cleanly', () => {
    expect(formatINR(1299)).toContain('1,299.00');
    expect(slugify("Men's Wear & Footwear")).toBe('mens-wear-footwear');
  });

  it('builds deterministic option signatures regardless of selection order', () => {
    const sigA = buildOptionSignature([
      { optionName: 'Size', value: 'M' },
      { optionName: 'Color', value: 'Orange' },
    ]);
    const sigB = buildOptionSignature([
      { optionName: 'Color', value: 'Orange' },
      { optionName: 'Size', value: 'M' },
    ]);
    expect(sigA).toBe(sigB);
    expect(sigA).toBe('color:orange|size:m');
  });
});
