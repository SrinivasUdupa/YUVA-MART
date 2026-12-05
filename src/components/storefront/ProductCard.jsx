import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, ShoppingCart, Star } from 'lucide-react';
import { formatINR } from '../../lib/formatters';
import { getDisplayPricing } from '../../services/storefrontService';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useToast } from '../../context/ToastContext';
import { ProductImage } from './ProductImage';

export function ProductCard({ product, onQuickView }) {
  const { addItem } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const toast = useToast();
  const [adding, setAdding] = useState(false);

  const primaryImg =
    product.images?.find((i) => i.is_primary) || product.images?.[0] || null;
  const { price, mrp, discountPct } = getDisplayPricing(product);
  const activeVariants = (product.variants || []).filter((v) => v.status === 'active');
  const defaultVariantId = product.has_variants && activeVariants.length > 0 ? activeVariants[0].id : null;
  const wishlisted = isInWishlist(product.id);

  const handleAddToCart = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!product.is_purchasable) {
      toast.info('Check product page', 'Availability for this item is currently unverified or out of stock.');
      return;
    }
    setAdding(true);
    try {
      await addItem({
        productId: product.id,
        variantId: defaultVariantId,
        quantity: 1,
        openDrawer: true,
      });
      toast.success('Added to cart', product.name);
    } catch (err) {
      toast.error('Could not add to cart', err?.message);
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const added = await toggleWishlist(product.id, defaultVariantId);
      toast.info(added ? 'Saved to wishlist' : 'Removed from wishlist', product.name);
    } catch (err) {
      toast.error('Wishlist update failed', err?.message);
    }
  };

  const availLabel =
    product.availability_status === 'in_stock'
      ? { text: 'In Stock', cls: 'text-emerald-700' }
      : product.availability_status === 'low_stock'
        ? { text: 'Limited Stock', cls: 'text-amber-700' }
        : product.availability_status === 'out_of_stock'
          ? { text: 'Out of Stock', cls: 'text-red-700' }
          : { text: 'Availability Pending', cls: 'text-slate-500' };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow duration-200 hover:shadow-md">
      <div className="relative aspect-square overflow-hidden bg-[#F7F7F7]">
        <Link to={`/product/${product.slug}`} className="block h-full w-full">
          <ProductImage
            storagePath={primaryImg?.storage_path}
            alt={primaryImg?.alt_text || product.name}
            className="h-full w-full object-contain p-3 transition-transform duration-200 group-hover:scale-[1.03]"
          />
        </Link>

        {discountPct > 0 && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-[#FF6500] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
            {discountPct}% OFF
          </span>
        )}

        <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleWishlist}
            aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            className={`flex h-9 w-9 items-center justify-center rounded-full border bg-white/95 shadow-xs transition-colors ${
              wishlisted
                ? 'border-[#FF6500] text-[#FF6500]'
                : 'border-slate-200 text-slate-600 hover:border-[#FF6500] hover:text-[#FF6500]'
            }`}
          >
            <Heart className={`h-4 w-4 ${wishlisted ? 'fill-[#FF6500]' : ''}`} aria-hidden="true" />
          </button>
          {onQuickView && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onQuickView(product);
              }}
              aria-label={`Quick view ${product.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 shadow-xs transition-colors hover:border-[#FF6500] hover:text-[#FF6500]"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate font-semibold uppercase tracking-wide text-slate-500">
            {product.brand?.name || 'Yuva Mart'}
          </span>
          <span className={`shrink-0 font-medium ${availLabel.cls}`}>{availLabel.text}</span>
        </div>

        <Link
          to={`/product/${product.slug}`}
          className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-[#222222] hover:text-[#FF6500]"
        >
          {product.name}
        </Link>

        {product.review_count > 0 && product.average_rating !== null ? (
          <div className="mt-1.5 flex items-center gap-1 text-xs">
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1.5 py-0.5 font-semibold text-white">
              {product.average_rating.toFixed(1)}
              <Star className="h-3 w-3 fill-white" aria-hidden="true" />
            </span>
            <span className="text-slate-500">({product.review_count})</span>
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-slate-400">No reviews yet</p>
        )}

        <div className="mt-2 flex flex-wrap items-baseline gap-2">
          <span className="text-base font-bold text-[#222222]">{formatINR(price)}</span>
          {mrp && mrp > price && (
            <span className="text-xs text-slate-400 line-through">{formatINR(mrp)}</span>
          )}
        </div>

        <div className="mt-auto pt-3">
          {product.has_variants && activeVariants.length > 1 ? (
            <Link
              to={`/product/${product.slug}`}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF6500] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#E05600]"
            >
              Select Options
            </Link>
          ) : (
            <button
              type="button"
              disabled={adding || !product.is_purchasable}
              onClick={handleAddToCart}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF6500] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#E05600] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              {!product.is_purchasable
                ? product.availability_status === 'out_of_stock'
                  ? 'Out of Stock'
                  : 'Check Product'
                : adding
                  ? 'Adding...'
                  : 'Add to Cart'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
