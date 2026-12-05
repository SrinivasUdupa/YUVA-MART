import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { fetchCartHydratedProducts, getEffectivePrice } from '../../services/storefrontService';
import { formatINR } from '../../lib/formatters';
import { ProductImage } from './ProductImage';

export function CartDrawer() {
  const { items, drawerOpen, setDrawerOpen, updateQuantity, removeItem } = useCart();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawerOpen]);

  useEffect(() => {
    if (!drawerOpen || items.length === 0) {
      if (items.length === 0) setProducts([]);
      return;
    }
    let active = true;
    setLoading(true);
    fetchCartHydratedProducts(items)
      .then((res) => {
        if (active) setProducts(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [drawerOpen, items]);

  if (!drawerOpen) return null;

  const productMap = new Map(products.map((p) => [p.id, p]));
  let subtotal = 0;

  const enrichedLines = items.map((line) => {
    const prod = productMap.get(line.product_id);
    const variant = prod?.variants?.find((v) => v.id === line.variant_id) || null;
    const unitPrice = prod ? getEffectivePrice(variant || prod) : 0;
    subtotal += unitPrice * line.quantity;
    const imgObj =
      (variant && prod?.images?.find((i) => i.variant_id === variant.id)) ||
      prod?.images?.find((i) => i.is_primary) ||
      prod?.images?.[0];
    return {
      ...line,
      prod,
      variant,
      unitPrice,
      storagePath: imgObj?.storage_path || null,
    };
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart drawer"
      onClick={() => setDrawerOpen(false)}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-[#FF6500]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#222222]">Shopping Cart</h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close cart drawer"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingBag className="h-12 w-12 text-slate-300" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-[#222222]">Your cart is empty</p>
              <p className="mt-1 text-xs text-slate-500">
                Browse categories to add products to your bag.
              </p>
              <Link
                to="/shop"
                onClick={() => setDrawerOpen(false)}
                className="mt-5 rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600]"
              >
                Start Shopping
              </Link>
            </div>
          ) : loading && products.length === 0 ? (
            <p className="text-sm text-slate-500">Loading cart items...</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {enrichedLines.map((line) => (
                <li
                  key={`${line.product_id}-${line.variant_id || 'base'}`}
                  className="flex gap-3.5 py-4"
                >
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-[#F7F7F7]">
                    <ProductImage
                      storagePath={line.storagePath}
                      alt={line.prod?.name || ''}
                      placeholderText=""
                      className="h-full w-full object-contain p-1.5"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={line.prod ? `/product/${line.prod.slug}` : '/cart'}
                      onClick={() => setDrawerOpen(false)}
                      className="line-clamp-2 text-sm font-semibold text-[#222222] hover:text-[#FF6500]"
                    >
                      {line.prod?.name || 'Product unavailable'}
                    </Link>
                    {line.variant && (
                      <p className="mt-0.5 text-xs text-slate-500">{line.variant.title}</p>
                    )}
                    <p className="mt-1 text-sm font-bold text-[#222222]">
                      {formatINR(line.unitPrice)}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-slate-300">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() =>
                            updateQuantity(line.product_id, line.variant_id, line.quantity - 1)
                          }
                          className="p-1.5 text-slate-600 hover:text-[#FF6500]"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="px-2.5 text-xs font-semibold">{line.quantity}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() =>
                            updateQuantity(line.product_id, line.variant_id, line.quantity + 1)
                          }
                          className="p-1.5 text-slate-600 hover:text-[#FF6500]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove item"
                        onClick={() => removeItem(line.product_id, line.variant_id)}
                        className="rounded p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-[#F7F7F7] p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Estimated Subtotal</span>
              <span className="text-lg font-bold text-[#222222]">{formatINR(subtotal)}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Final taxes, shipping, and coupons are validated at checkout.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link
                to="/cart"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500]"
              >
                View Cart
              </Link>
              <Link
                to="/checkout"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center justify-center rounded-xl bg-[#FF6500] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600]"
              >
                Checkout
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
