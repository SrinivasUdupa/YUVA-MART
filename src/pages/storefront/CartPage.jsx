import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { calculateCheckoutQuote, fetchCartHydratedProducts, getEffectivePrice } from '../../services/storefrontService';
import { formatINR } from '../../lib/formatters';
import { useToast } from '../../context/ToastContext';
import { EmptyState } from '../../components/ui/States';
import { ProductImage } from '../../components/storefront/ProductImage';

export function CartPage() {
  const { items, couponCode, setCouponCode, updateQuantity, removeItem } = useCart();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [quote, setQuote] = useState(null);
  const [couponInput, setCouponInput] = useState(couponCode || '');
  const [loading, setLoading] = useState(false);

  const loadCartQuote = async (codeToTest = couponCode) => {
    if (items.length === 0) {
      setProducts([]);
      setQuote(null);
      return;
    }
    setLoading(true);
    try {
      const [prodsRes, quoteRes] = await Promise.allSettled([
        fetchCartHydratedProducts(items),
        calculateCheckoutQuote({ items, couponCode: codeToTest }),
      ]);
      const prods = prodsRes.status === 'fulfilled' ? prodsRes.value : [];
      setProducts(prods);
      if (quoteRes.status === 'fulfilled') {
        setQuote(quoteRes.value);
      } else {
        const prodMapLocal = new Map(prods.map((p) => [p.id, p]));
        let estSubtotal = 0;
        for (const line of items) {
          const prod = prodMapLocal.get(line.product_id);
          const variant = prod?.variants?.find((v) => v.id === line.variant_id) || null;
          estSubtotal += getEffectivePrice(variant || prod) * line.quantity;
        }
        setQuote({
          subtotal: estSubtotal,
          discount_amount: 0,
          shipping_amount: 0,
          tax_amount: 0,
          grand_total: estSubtotal,
          coupon_valid: false,
          coupon_message: quoteRes.reason?.message || 'Unable to validate coupon right now.',
        });
      }
    } catch (err) {
      toast.error('Cart validation notice', err?.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCartQuote(couponCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, couponCode]);

  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    setCouponCode(code);
    await loadCartQuote(code);
  };

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <EmptyState
          icon={ShoppingBag}
          title="Your shopping cart is empty"
          description="Explore categories and add products to your cart to begin checkout."
          action={
            <Link
              to="/shop"
              className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              Browse Products
            </Link>
          }
        />
      </div>
    );
  }

  const prodMap = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-extrabold text-[#222222]">Shopping Cart</h1>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {(quote?.items || items).map((line) => {
              const prod = prodMap.get(line.product_id);
              const variant = prod?.variants?.find((v) => v.id === line.variant_id);
              const imgObj =
                (variant && prod?.images?.find((i) => i.variant_id === variant.id)) ||
                prod?.images?.find((i) => i.is_primary) ||
                prod?.images?.[0];
              const title = line.name || prod?.name || 'Product';
              const variantLabel = line.variant_title || variant?.title;
              const unitPrice = line.unit_price ?? (variant?.selling_price || prod?.selling_price || 0);
              const unitMrp = line.unit_mrp ?? (variant?.mrp || prod?.mrp);

              return (
                <div
                  key={`${line.product_id}-${line.variant_id || 'base'}`}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-[#F7F7F7]">
                    <ProductImage
                      storagePath={imgObj?.storage_path}
                      alt={title}
                      placeholderText=""
                      className="h-full w-full object-contain p-2"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={prod ? `/product/${prod.slug}` : '/shop'}
                      className="text-sm font-bold text-[#222222] hover:text-[#FF6500]"
                    >
                      {title}
                    </Link>
                    {variantLabel && <p className="text-xs text-slate-500">Option: {variantLabel}</p>}
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-sm font-bold text-[#222222]">{formatINR(unitPrice)}</span>
                      {unitMrp && unitMrp > unitPrice && (
                        <span className="text-xs text-slate-400 line-through">{formatINR(unitMrp)}</span>
                      )}
                    </div>
                    {line.is_purchasable === false && (
                      <p className="mt-1 text-xs font-medium text-amber-700">
                        Availability: {line.availability_status || 'Unverified'} — supplier confirmation required before order placement.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="inline-flex items-center rounded-xl border border-slate-300">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => updateQuantity(line.product_id, line.variant_id, line.quantity - 1)}
                        className="p-2 hover:text-[#FF6500]"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="px-3 text-xs font-bold">{line.quantity}</span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => updateQuantity(line.product_id, line.variant_id, line.quantity + 1)}
                        className="p-2 hover:text-[#FF6500]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove product"
                      onClick={() => removeItem(line.product_id, line.variant_id)}
                      className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Summary & Server-Validated Coupon */}
        <aside className="space-y-4 lg:col-span-4">
          <form onSubmit={handleApplyCoupon} className="rounded-2xl border border-slate-200 bg-white p-5">
            <label htmlFor="cart-coupon" className="flex items-center gap-1.5 text-xs font-bold text-[#222222]">
              <Tag className="h-4 w-4 text-[#FF6500]" aria-hidden="true" />
              Apply Coupon Code
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="cart-coupon"
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Enter coupon code"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-[#FF6500] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-[#222222] px-4 py-2 text-xs font-semibold text-white hover:bg-black"
              >
                Apply
              </button>
            </div>
            {quote?.coupon_message && (
              <p className={`mt-2 text-xs font-medium ${quote.coupon_valid ? 'text-emerald-700' : 'text-red-700'}`}>
                {quote.coupon_message}
              </p>
            )}
          </form>

          <div className="rounded-2xl border border-slate-200 bg-[#F7F7F7] p-5">
            <h2 className="text-base font-bold text-[#222222]">Order Summary (INR)</h2>
            <dl className="mt-4 space-y-2 text-xs text-slate-700">
              <div className="flex justify-between">
                <dt>Total MRP</dt>
                <dd>{quote ? formatINR(quote.mrp_total) : 'Calculating...'}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Selling Subtotal</dt>
                <dd>{quote ? formatINR(quote.subtotal) : '—'}</dd>
              </div>
              {quote?.discount_amount > 0 && (
                <div className="flex justify-between font-semibold text-emerald-700">
                  <dt>Coupon Discount ({quote.coupon_code})</dt>
                  <dd>-{formatINR(quote.discount_amount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>GST / Tax</dt>
                <dd>
                  {quote?.is_tax_configured
                    ? formatINR(quote.tax_amount)
                    : 'Not configured (₹0.00)'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Delivery Charges</dt>
                <dd>
                  {quote?.is_shipping_configured
                    ? formatINR(quote.shipping_amount)
                    : 'Calculated/Pending setup'}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-3 text-base font-extrabold text-[#222222]">
                <dt>Estimated Total</dt>
                <dd>{quote ? formatINR(quote.grand_total) : '—'}</dd>
              </div>
            </dl>
            <Link
              to="/checkout"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6500] px-5 py-3 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
