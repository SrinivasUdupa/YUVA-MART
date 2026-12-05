import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, X } from 'lucide-react';
import { formatINR } from '../../lib/formatters';
import { getDisplayPricing } from '../../services/storefrontService';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { ProductImage } from './ProductImage';

export function QuickViewModal({ product, onClose }) {
  const { addItem } = useCart();
  const toast = useToast();

  useEffect(() => {
    if (!product) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [product, onClose]);

  if (!product) return null;

  const primaryImg = product.images?.find((i) => i.is_primary) || product.images?.[0];
  const { price, mrp, discountPct } = getDisplayPricing(product);
  const activeVariants = (product.variants || []).filter((v) => v.status === 'active');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-3 top-3 z-10 rounded-full bg-white p-2 text-slate-500 shadow hover:text-[#222222]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="aspect-square bg-[#F7F7F7] p-6">
            <ProductImage storagePath={primaryImg?.storage_path} alt={product.name} loading="eager" />
          </div>
          <div className="flex flex-col p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#FF6500]">
              {product.brand?.name || 'Yuva Mart'} · {product.category?.name || ''}
            </p>
            <h2 id="quick-view-title" className="mt-1 text-lg font-bold text-[#222222]">
              {product.name}
            </h2>
            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <span className="text-xl font-bold text-[#222222]">{formatINR(price)}</span>
              {mrp && mrp > price && (
                <span className="text-sm text-slate-400 line-through">{formatINR(mrp)}</span>
              )}
              {discountPct > 0 && (
                <span className="rounded bg-[#FFF3EB] px-2 py-0.5 text-xs font-semibold text-[#FF6500]">
                  Save {discountPct}%
                </span>
              )}
            </div>
            <p className="mt-3 text-sm text-slate-600">
              {product.short_description || 'View full details for specifications and delivery checks.'}
            </p>

            {activeVariants.length > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                Available options: {activeVariants.map((v) => v.title).join(', ')}
              </p>
            )}

            <div className="mt-auto flex flex-col gap-2.5 pt-6">
              {product.is_purchasable && (!product.has_variants || activeVariants.length <= 1) && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await addItem({
                        productId: product.id,
                        variantId: activeVariants[0]?.id || null,
                        quantity: 1,
                        openDrawer: true,
                      });
                      toast.success('Added to cart', product.name);
                      onClose();
                    } catch (err) {
                      toast.error('Could not add to cart', err?.message);
                    }
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6500] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600]"
                >
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                  Add to Cart
                </button>
              )}
              <Link
                to={`/product/${product.slug}`}
                onClick={onClose}
                className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
              >
                View Full Product Details
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
