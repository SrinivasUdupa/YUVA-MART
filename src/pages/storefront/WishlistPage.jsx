import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Trash2 } from 'lucide-react';
import { useWishlist } from '../../context/WishlistContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { fetchCartHydratedProducts, getDisplayPricing } from '../../services/storefrontService';
import { formatINR } from '../../lib/formatters';
import { EmptyState, LoadingState } from '../../components/ui/States';
import { ProductImage } from '../../components/storefront/ProductImage';

export function WishlistPage() {
  const { items, removeFromWishlist } = useWishlist();
  const { addItem } = useCart();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (items.length === 0) {
      setProducts([]);
      return;
    }
    setLoading(true);
    fetchCartHydratedProducts(items)
      .then(setProducts)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [items]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <LoadingState message="Loading saved items..." />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <EmptyState
          icon={Heart}
          title="Your wishlist is empty"
          description="Save products you love to compare or move them into your shopping cart anytime."
          action={
            <Link
              to="/shop"
              className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              Explore Products
            </Link>
          }
        />
      </div>
    );
  }

  const prodMap = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-extrabold text-[#222222]">My Wishlist</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((wi) => {
          const prod = prodMap.get(wi.product_id);
          if (!prod) return null;
          const img = prod.images?.find((i) => i.is_primary) || prod.images?.[0];
          const { price, mrp } = getDisplayPricing(prod);

          return (
            <div
              key={`${wi.product_id}-${wi.variant_id || 'base'}`}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <Link to={`/product/${prod.slug}`} className="aspect-square bg-[#F7F7F7] p-4">
                <ProductImage storagePath={img?.storage_path} alt={prod.name} />
              </Link>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  {prod.brand?.name || 'Yuva Mart'}
                </p>
                <Link
                  to={`/product/${prod.slug}`}
                  className="mt-1 line-clamp-2 text-sm font-bold text-[#222222] hover:text-[#FF6500]"
                >
                  {prod.name}
                </Link>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-base font-bold">{formatINR(price)}</span>
                  {mrp && mrp > price && (
                    <span className="text-xs text-slate-400 line-through">{formatINR(mrp)}</span>
                  )}
                </div>
                <div className="mt-auto flex gap-2 pt-4">
                  <button
                    type="button"
                    disabled={!prod.is_purchasable}
                    onClick={async () => {
                      try {
                        await addItem({
                          productId: prod.id,
                          variantId: wi.variant_id || prod.variants?.[0]?.id || null,
                          quantity: 1,
                          openDrawer: true,
                        });
                        await removeFromWishlist(wi.product_id, wi.variant_id);
                        toast.success('Moved to cart', prod.name);
                      } catch (err) {
                        toast.error('Could not move item to cart', err?.message);
                      }
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF6500] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E05600] disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                    {prod.is_purchasable ? 'Move to Cart' : 'Unavailable'}
                  </button>
                  <button
                    type="button"
                    aria-label="Remove from wishlist"
                    onClick={() => removeFromWishlist(wi.product_id, wi.variant_id)}
                    className="rounded-xl border border-red-200 p-2 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
