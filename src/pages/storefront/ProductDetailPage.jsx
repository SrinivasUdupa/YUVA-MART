import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { CheckCircle2, ChevronRight, Heart, MapPin, ShieldCheck, ShoppingCart, Star, Truck, ZoomIn } from 'lucide-react';
import {
  checkPincodeServiceability,
  getEffectivePrice,
  getStorefrontProductBySlug,
  submitProductReview,
} from '../../services/storefrontService';
import { formatDate, formatINR } from '../../lib/formatters';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useRecentlyViewed, useRecentlyViewedProducts } from '../../context/RecentlyViewedContext';
import { useToast } from '../../context/ToastContext';
import { ProductCard } from '../../components/storefront/ProductCard';
import { ProductImage } from '../../components/storefront/ProductImage';
import { ErrorState, LoadingState } from '../../components/ui/States';

export function ProductDetailPage() {
  const { slug } = useParams();
  const { storeConfig, categories = [] } = useOutletContext() || {};
  const { addItem } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const { isAuthenticated } = useCustomerAuth();
  const { recordViewed } = useRecentlyViewed();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedOptionValues, setSelectedOptionValues] = useState({});
  const [activeImageId, setActiveImageId] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [quantity, setQuantity] = useState(1);

  const [pincode, setPincode] = useState('');
  const [pinResult, setPinResult] = useState(null);
  const [checkingPin, setCheckingPin] = useState(false);

  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', comment: '' });
  const [submittingReview, setSubmittingReview] = useState(false);

  const recentlyViewed = useRecentlyViewedProducts(product?.id);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getStorefrontProductBySlug(slug);
      setProduct(data.product);
      setReviews(data.reviews);
      setRelated(data.relatedProducts);
      recordViewed(data.product.id);

      // Default option selection to first active variant
      const firstVariant = data.product.variants?.[0];
      if (firstVariant && firstVariant.option_links?.length > 0 && data.product.options?.length > 0) {
        const initSel = {};
        const linkIds = new Set(firstVariant.option_links.map((l) => l.option_value_id));
        for (const opt of data.product.options) {
          const matchedVal = (opt.values || []).find((v) => linkIds.has(v.id));
          if (matchedVal) initSel[opt.id] = matchedVal.id;
        }
        setSelectedOptionValues(initSel);
      } else {
        setSelectedOptionValues({});
      }

      const primary =
        data.product.images?.find((i) => i.is_primary) || data.product.images?.[0] || null;
      setActiveImageId(primary?.id || null);
    } catch (err) {
      setError(err?.message || 'Product not found or currently inactive.');
    } finally {
      setLoading(false);
    }
  }, [slug, recordViewed]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  const selectedVariant = useMemo(() => {
    if (!product?.has_variants || !product.variants?.length) return null;
    const chosenIds = Object.values(selectedOptionValues).filter(Boolean);
    if (product.options?.length > 0 && chosenIds.length === product.options.length) {
      return (
        product.variants.find((v) => {
          const vIds = new Set((v.option_links || []).map((l) => l.option_value_id));
          return chosenIds.every((id) => vIds.has(id));
        }) || null
      );
    }
    return product.variants[0] || null;
  }, [product, selectedOptionValues]);

  // Switch image if the selected variant has variant-specific image(s)
  useEffect(() => {
    if (!product || !selectedVariant) return;
    const variantImg = product.images?.find((i) => i.variant_id === selectedVariant.id);
    if (variantImg) {
      setActiveImageId(variantImg.id);
    }
  }, [product, selectedVariant]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <LoadingState message="Loading product details..." />
      </div>
    );
  }
  if (error || !product) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <ErrorState title="Product unavailable" message={error} onRetry={loadProduct} />
      </div>
    );
  }

  const parentCat = product.category?.parent_id
    ? categories.find((c) => c.id === product.category.parent_id)
    : null;

  const activeSource = selectedVariant || product;
  const displayPrice = getEffectivePrice(activeSource);
  const displayMrp = activeSource.mrp ? Number(activeSource.mrp) : null;
  const discountPct =
    displayMrp && displayMrp > displayPrice
      ? Math.round(((displayMrp - displayPrice) / displayMrp) * 100)
      : 0;
  const displaySku = selectedVariant?.sku || product.sku;

  const variantAvailRow = selectedVariant
    ? product.availability_rows?.find((r) => r.variant_id === selectedVariant.id) ||
      product.availability_rows?.find((r) => !r.variant_id)
    : product.availability_rows?.[0];

  const availStatus = variantAvailRow?.availability_status || product.availability_status || 'unverified';
  const isPurchasable = Boolean(variantAvailRow?.is_purchasable ?? product.is_purchasable);

  const displayedImage =
    product.images?.find((i) => i.id === activeImageId) ||
    product.images?.find((i) => i.is_primary) ||
    product.images?.[0];
  const wishlisted = isInWishlist(product.id, selectedVariant?.id || null);

  const handlePinCheck = async (e) => {
    e.preventDefault();
    setCheckingPin(true);
    try {
      const res = await checkPincodeServiceability(pincode);
      setPinResult(res);
    } catch (err) {
      toast.error('PIN check failed', err?.message);
    } finally {
      setCheckingPin(false);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      await submitProductReview({
        productId: product.id,
        rating: reviewForm.rating,
        title: reviewForm.title,
        comment: reviewForm.comment,
      });
      toast.success('Review submitted', 'Your review is pending moderation approval.');
      setReviewForm({ rating: 5, title: '', comment: '' });
      loadProduct();
    } catch (err) {
      toast.error('Could not submit review', err?.message);
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link to="/" className="hover:text-[#FF6500]">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        {parentCat && (
          <>
            <Link to={`/category/${parentCat.slug}`} className="hover:text-[#FF6500]">
              {parentCat.name}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </>
        )}
        {product.category && (
          <>
            <Link to={`/category/${product.category.slug}`} className="hover:text-[#FF6500]">
              {product.category.name}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </>
        )}
        <span className="font-semibold text-[#222222]">{product.name}</span>
      </nav>

      {/* Main Product Grid */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Gallery */}
        <div className="space-y-4 lg:col-span-6">
          <div className="relative aspect-square overflow-hidden rounded-3xl border border-slate-200 bg-[#F7F7F7]">
            <div
              onClick={() => displayedImage?.storage_path && setZoomed((z) => !z)}
              className={`h-full w-full transition-transform duration-300 ${
                displayedImage?.storage_path
                  ? zoomed
                    ? 'scale-150 cursor-zoom-out'
                    : 'scale-100 cursor-zoom-in'
                  : ''
              }`}
            >
              <ProductImage
                storagePath={displayedImage?.storage_path}
                alt={displayedImage?.alt_text || product.name}
                loading="eager"
                className="h-full w-full object-contain p-6"
              />
            </div>
            {displayedImage?.storage_path && (
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Zoom out image' : 'Zoom in image'}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-[#222222] shadow"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                {zoomed ? 'Reset Zoom' : 'Zoom'}
              </button>
            )}
          </div>

          {product.images?.length > 1 && (
            <div className="flex flex-wrap gap-3">
              {product.images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    setActiveImageId(img.id);
                    setZoomed(false);
                  }}
                  className={`h-20 w-20 overflow-hidden rounded-xl border-2 bg-[#F7F7F7] p-1 ${
                    img.id === displayedImage?.id ? 'border-[#FF6500]' : 'border-slate-200'
                  }`}
                >
                  <ProductImage storagePath={img.storage_path} alt={img.alt_text || ''} placeholderText="" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Purchase Details */}
        <div className="space-y-6 lg:col-span-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#FF6500]">
              {product.brand?.name || 'Yuva Mart'}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-[#222222] sm:text-3xl">
              {product.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span>SKU: <strong>{displaySku}</strong></span>
              {product.review_count > 0 && product.average_rating !== null ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <Star className="h-3.5 w-3.5 fill-emerald-700" aria-hidden="true" />
                  {product.average_rating.toFixed(1)} ({product.review_count} reviews)
                </span>
              ) : (
                <span>No reviews yet</span>
              )}
            </div>
          </div>

          {/* Pricing & GST */}
          <div className="rounded-2xl border border-slate-200 bg-[#F7F7F7] p-4">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-extrabold text-[#222222]">
                {formatINR(displayPrice)}
              </span>
              {displayMrp && displayMrp > displayPrice && (
                <>
                  <span className="text-base text-slate-400 line-through">
                    {formatINR(displayMrp)}
                  </span>
                  <span className="rounded-full bg-[#FF6500] px-2.5 py-0.5 text-xs font-bold text-white">
                    {discountPct}% OFF
                  </span>
                </>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              {storeConfig?.is_tax_configured
                ? 'Applicable GST details calculated accurately at checkout.'
                : 'GST configuration pending final registration setup (no assumed tax added).'}
            </p>
          </div>

          {/* Variant Selectors */}
          {product.has_variants && product.options?.length > 0 && (
            <div className="space-y-4">
              {product.options.map((opt) => (
                <div key={opt.id}>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#222222]">
                    {opt.name}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(opt.values || []).map((val) => {
                      const active = selectedOptionValues[opt.id] === val.id;
                      return (
                        <button
                          key={val.id}
                          type="button"
                          onClick={() =>
                            setSelectedOptionValues((prev) => ({ ...prev, [opt.id]: val.id }))
                          }
                          className={`rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#FF6500] bg-[#FFF3EB] text-[#FF6500]'
                              : 'border-slate-300 bg-white text-[#222222] hover:border-[#FF6500]'
                          }`}
                        >
                          {val.value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Availability */}
          <div className="flex items-center gap-2 text-sm font-semibold">
            {isPurchasable ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {availStatus === 'low_stock' ? 'Limited Stock (Supplier Reported)' : 'In Stock (Supplier Reported)'}
              </span>
            ) : (
              <span className="text-amber-700">
                {availStatus === 'out_of_stock'
                  ? 'Currently Out of Stock'
                  : 'Availability unverified — cannot be ordered until supplier confirms stock'}
              </span>
            )}
          </div>

          {/* Quantity & Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3.5 py-2.5 text-sm font-bold hover:text-[#FF6500]"
              >
                −
              </button>
              <span className="px-3 text-sm font-bold">{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                className="px-3.5 py-2.5 text-sm font-bold hover:text-[#FF6500]"
              >
                +
              </button>
            </div>

            <button
              type="button"
              disabled={!isPurchasable}
              onClick={async () => {
                try {
                  await addItem({
                    productId: product.id,
                    variantId: selectedVariant?.id || null,
                    quantity,
                    openDrawer: true,
                  });
                  toast.success('Added to cart', product.name);
                } catch (err) {
                  toast.error('Could not add to cart', err?.message);
                }
              }}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF6500] px-6 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              {isPurchasable ? 'Add to Cart' : 'Currently Unavailable'}
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  const added = await toggleWishlist(product.id, selectedVariant?.id || null);
                  toast.info(added ? 'Saved to wishlist' : 'Removed from wishlist');
                } catch (err) {
                  toast.error('Wishlist update failed', err?.message);
                }
              }}
              aria-label="Toggle wishlist"
              className={`rounded-xl border p-3 ${
                wishlisted
                  ? 'border-[#FF6500] bg-[#FFF3EB] text-[#FF6500]'
                  : 'border-slate-300 bg-white text-slate-600 hover:border-[#FF6500]'
              }`}
            >
              <Heart className={`h-5 w-5 ${wishlisted ? 'fill-[#FF6500]' : ''}`} aria-hidden="true" />
            </button>
          </div>

          {/* Delivery PIN Code Checker */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#222222]">
              <MapPin className="h-4 w-4 text-[#FF6500]" aria-hidden="true" />
              Check Delivery Serviceability (Karnataka PIN Code)
            </p>
            <form onSubmit={handlePinCheck} className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                aria-label="Enter 6-digit PIN code"
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g., 576101 or 560001"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#FF6500] focus:outline-none"
              />
              <button
                type="submit"
                disabled={checkingPin}
                className="rounded-xl bg-[#222222] px-4 py-2 text-xs font-semibold text-white hover:bg-black"
              >
                {checkingPin ? 'Checking...' : 'Check'}
              </button>
            </form>
            {pinResult && (
              <p
                className={`mt-2 text-xs font-medium ${
                  pinResult.status === 'available'
                    ? 'text-emerald-700'
                    : pinResult.status === 'unavailable' || pinResult.status === 'invalid'
                      ? 'text-red-700'
                      : 'text-amber-700'
                }`}
              >
                {pinResult.message}
                {pinResult.estimated_days_label ? ` Est: ${pinResult.estimated_days_label}.` : ''}
              </p>
            )}
          </div>

          {/* Warranty, Returns & Specs */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-700">
            <h2 className="text-sm font-bold text-[#222222]">Product Details & Specifications</h2>
            <p className="leading-relaxed text-slate-600">
              {product.description || product.short_description || 'No additional description provided.'}
            </p>
            <dl className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
              {product.warranty_info && (
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 text-[#FF6500]" aria-hidden="true" />
                  <div>
                    <dt className="font-semibold text-[#222222]">Warranty</dt>
                    <dd>{product.warranty_info}</dd>
                  </div>
                </div>
              )}
              {product.return_info && (
                <div className="flex items-start gap-2">
                  <Truck className="mt-0.5 h-4 w-4 text-[#FF6500]" aria-hidden="true" />
                  <div>
                    <dt className="font-semibold text-[#222222]">Returns</dt>
                    <dd>{product.return_info}</dd>
                  </div>
                </div>
              )}
              {product.weight_grams && (
                <div>
                  <dt className="font-semibold text-[#222222]">Weight</dt>
                  <dd>{product.weight_grams} g</dd>
                </div>
              )}
              {(product.length_cm || product.width_cm || product.height_cm) && (
                <div>
                  <dt className="font-semibold text-[#222222]">Dimensions (L × W × H)</dt>
                  <dd>
                    {product.length_cm || '—'} × {product.width_cm || '—'} × {product.height_cm || '—'} cm
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </div>

      {/* Ratings & Reviews */}
      <section className="mt-14 border-t border-slate-200 pt-10">
        <h2 className="text-xl font-bold text-[#222222]">Customer Ratings &amp; Reviews</h2>
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {reviews.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 bg-[#F7F7F7] p-6 text-sm text-slate-600">
                No approved reviews yet for this product.
              </p>
            ) : (
              reviews.map((rev) => (
                <article key={rev.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">
                        {rev.rating} <Star className="h-3 w-3 fill-white" aria-hidden="true" />
                      </span>
                      {rev.is_verified_purchase && (
                        <span className="rounded bg-[#FFF3EB] px-2 py-0.5 text-[11px] font-semibold text-[#FF6500]">
                          Verified Purchase
                        </span>
                      )}
                      {rev.moderation_status !== 'approved' && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {rev.moderation_status}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400">{formatDate(rev.created_at)}</span>
                  </div>
                  {rev.title && <h3 className="mt-2 text-sm font-bold text-[#222222]">{rev.title}</h3>}
                  {rev.comment && <p className="mt-1 text-xs text-slate-600">{rev.comment}</p>}
                </article>
              ))
            )}
          </div>

          <div className="lg:col-span-5">
            <form onSubmit={handleReviewSubmit} className="space-y-3 rounded-2xl border border-slate-200 bg-[#F7F7F7] p-5">
              <h3 className="text-sm font-bold text-[#222222]">Write a Review</h3>
              <p className="text-xs text-slate-500">
                Only verified purchasers can submit reviews. Submitted reviews go through moderation.
              </p>
              {!isAuthenticated ? (
                <Link
                  to="/login"
                  className="inline-block rounded-xl bg-[#222222] px-4 py-2 text-xs font-semibold text-white"
                >
                  Sign in to Review
                </Link>
              ) : (
                <>
                  <div>
                    <label htmlFor="rev-rating" className="block text-xs font-semibold text-[#222222]">
                      Rating
                    </label>
                    <select
                      id="rev-rating"
                      value={reviewForm.rating}
                      onChange={(e) => setReviewForm((f) => ({ ...f, rating: Number(e.target.value) }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {[5, 4, 3, 2, 1].map((r) => (
                        <option key={r} value={r}>{r} Star{r > 1 ? 's' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rev-title" className="block text-xs font-semibold text-[#222222]">
                      Title (Optional)
                    </label>
                    <input
                      id="rev-title"
                      type="text"
                      value={reviewForm.title}
                      onChange={(e) => setReviewForm((f) => ({ ...f, title: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="rev-comment" className="block text-xs font-semibold text-[#222222]">
                      Comment
                    </label>
                    <textarea
                      id="rev-comment"
                      rows={3}
                      value={reviewForm.comment}
                      onChange={(e) => setReviewForm((f) => ({ ...f, comment: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="w-full rounded-xl bg-[#FF6500] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
                  >
                    {submittingReview ? 'Submitting...' : 'Submit Review'}
                  </button>
                </>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* Related & Recently Viewed */}
      {related.length > 0 && (
        <section className="mt-14 border-t border-slate-200 pt-10">
          <h2 className="mb-5 text-xl font-bold text-[#222222]">Related Products</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {recentlyViewed.length > 0 && (
        <section className="mt-14 border-t border-slate-200 pt-10">
          <h2 className="mb-5 text-xl font-bold text-[#222222]">Recently Viewed</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {recentlyViewed.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
