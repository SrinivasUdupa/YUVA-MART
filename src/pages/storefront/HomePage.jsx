import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, Sparkles, Tag } from 'lucide-react';
import {
  listActiveBanners,
  listActivePromotionsAndCoupons,
  listPublicBrands,
  listStorefrontProducts,
} from '../../services/storefrontService';
import { getPublicProductImageUrl } from '../../lib/supabase';
import { useRecentlyViewedProducts } from '../../context/RecentlyViewedContext';
import { ProductCard } from '../../components/storefront/ProductCard';
import { ProductImage } from '../../components/storefront/ProductImage';
import { QuickViewModal } from '../../components/storefront/QuickViewModal';
import { EmptyState, ErrorState } from '../../components/ui/States';

function ProductSection({ title, subtitle, viewAllTo, products, loading, onQuickView, emptyNote }) {
  return (
    <section className="py-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-[#222222] sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>}
        </div>
        {viewAllTo && (
          <Link
            to={viewAllTo}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF6500] hover:underline"
          >
            View All
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-[#F7F7F7]" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          title={emptyNote || 'No active products published yet'}
          description="Products appear here automatically once marked Active in the Yuva Mart Admin Panel."
          action={
            <Link
              to="/shop"
              className="rounded-xl bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              Browse Catalogue
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} onQuickView={onQuickView} />
          ))}
        </div>
      )}
    </section>
  );
}

export function HomePage() {
  const { categories = [] } = useOutletContext() || {};
  const recentlyViewed = useRecentlyViewedProducts();

  const [banners, setBanners] = useState([]);
  const [brands, setBrands] = useState([]);
  const [offers, setOffers] = useState({ promotions: [], coupons: [] });
  const [newArrivals, setNewArrivals] = useState([]);
  const [bestSellers, setBestSellers] = useState([]);
  const [trending, setTrending] = useState([]);
  const [recommended, setRecommended] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quickViewProduct, setQuickViewProduct] = useState(null);

  const loadHomepage = async () => {
    setLoading(true);
    setError('');
    try {
      const [bannerList, brandList, offerData, newestRes, popularRes, discountRes] = await Promise.all([
        listActiveBanners(),
        listPublicBrands(),
        listActivePromotionsAndCoupons(),
        listStorefrontProducts({ sortBy: 'newest', page: 1, pageSize: 8 }),
        listStorefrontProducts({ sortBy: 'popularity', page: 1, pageSize: 4 }),
        listStorefrontProducts({ sortBy: 'discount', page: 1, pageSize: 4 }),
      ]);
      setBanners(bannerList);
      setBrands(brandList);
      setOffers(offerData);
      setNewArrivals(newestRes.rows.slice(0, 4));
      setBestSellers(popularRes.rows.slice(0, 4));
      setTrending(discountRes.rows.slice(0, 4));
      setRecommended(newestRes.rows.slice(4, 8).length > 0 ? newestRes.rows.slice(4, 8) : newestRes.rows.slice(0, 4));
    } catch (err) {
      setError(err?.message || 'Unable to load storefront data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomepage();
  }, []);

  const heroBanner = banners.find((b) => b.slot === 'homepage_hero') || null;
  const campaignBanner = banners.find((b) => b.slot === 'campaign_banner') || null;
  const mainCategories = categories.filter((c) => !c.parent_id);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 sm:px-6">
      {error && <ErrorState title="Storefront loading issue" message={error} onRetry={loadHomepage} />}

      {/* Hero Section */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#FFF3EB] via-white to-[#F7F7F7] border border-orange-100 p-6 sm:p-10 lg:p-12">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6500]/10 px-3 py-1 text-xs font-semibold text-[#FF6500]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Yuva Mart · Shop Smart. Live Better.
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#222222] sm:text-4xl lg:text-5xl">
              {heroBanner?.title || (
                <>
                  Everyday Essentials &amp; <span className="text-[#FF6500]">Multi-Brand Finds</span>
                </>
              )}
            </h1>
            <p className="mt-3 max-w-xl text-sm text-slate-600 sm:text-base">
              {heroBanner?.subtitle ||
                'Explore electronics, fashion, home & kitchen, beauty, fitness, and daily essentials curated for Karnataka shoppers in INR.'}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to={heroBanner?.cta_url || '/shop'}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FF6500] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#E05600]"
              >
                {heroBanner?.cta_label || 'Shop Now'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/shop?sort=discount"
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
              >
                Explore Categories
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            {heroBanner?.image_path ? (
              <img
                src={getPublicProductImageUrl(heroBanner.image_path) || heroBanner.image_path}
                alt={heroBanner.title}
                className="mx-auto max-h-72 w-auto rounded-2xl object-contain"
              />
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {newArrivals.slice(0, 4).map((p) => {
                  const img = p.images?.find((i) => i.is_primary) || p.images?.[0];
                  return (
                    <Link
                      key={p.id}
                      to={`/product/${p.slug}`}
                      className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-xs transition-transform hover:-translate-y-0.5"
                    >
                      <ProductImage storagePath={img?.storage_path} alt={p.name} placeholderText={p.name} />
                    </Link>
                  );
                })}
                {newArrivals.length === 0 && (
                  <div className="col-span-2 flex h-56 items-center justify-center rounded-2xl border border-dashed border-orange-200 bg-white/80 p-6 text-center text-xs text-slate-500">
                    Publish active products or hero banners in the Admin Panel to showcase them here.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Active Offers / Coupons Strip (only when active in DB) */}
      {(offers.coupons.length > 0 || offers.promotions.length > 0) && (
        <section className="mt-6 rounded-2xl border border-orange-200 bg-[#FFF3EB] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#FF6500]">
              <Tag className="h-4 w-4" aria-hidden="true" />
              Active Offers:
            </span>
            {offers.coupons.map((c) => (
              <span
                key={c.id}
                className="rounded-lg border border-orange-300 bg-white px-3 py-1 text-xs font-semibold text-[#222222]"
              >
                Use <code className="font-bold text-[#FF6500]">{c.code}</code> —{' '}
                {c.description ||
                  (c.discount_type === 'percentage'
                    ? `${c.discount_value}% OFF`
                    : `₹${c.discount_value} OFF`)}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Shop by Category */}
      <section className="py-10">
        <div className="mb-5 flex items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-[#222222] sm:text-2xl">Shop by Category</h2>
            <p className="mt-0.5 text-xs text-slate-600">Browse all active Yuva Mart departments</p>
          </div>
          <Link to="/shop" className="text-xs font-semibold text-[#FF6500] hover:underline">
            All Products →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          {mainCategories.map((cat) => {
            const subCount = categories.filter((c) => c.parent_id === cat.id).length;
            return (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#F7F7F7] p-4 transition-all hover:border-[#FF6500] hover:bg-[#FFF3EB]"
              >
                <div>
                  <h3 className="text-sm font-bold text-[#222222] group-hover:text-[#FF6500]">
                    {cat.name}
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {subCount > 0 ? `${subCount} subcategories` : 'Explore products'}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#FF6500]">
                  Browse
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Best Sellers */}
      <ProductSection
        title="Best Sellers"
        subtitle="Top reviewed & customer-favorite listings"
        viewAllTo="/shop?sort=popularity"
        products={bestSellers}
        loading={loading}
        onQuickView={setQuickViewProduct}
      />

      {/* Campaign Banner (only rendered from DB or clean neutral store banner) */}
      {campaignBanner ? (
        <section className="my-6 overflow-hidden rounded-3xl bg-[#222222] p-6 text-white sm:p-10">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-bold sm:text-3xl">{campaignBanner.title}</h2>
              {campaignBanner.subtitle && (
                <p className="mt-2 max-w-xl text-sm text-slate-300">{campaignBanner.subtitle}</p>
              )}
              {campaignBanner.cta_label && (
                <Link
                  to={campaignBanner.cta_url || '/shop'}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#FF6500] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600]"
                >
                  {campaignBanner.cta_label}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
            {campaignBanner.image_path && (
              <img
                src={getPublicProductImageUrl(campaignBanner.image_path) || campaignBanner.image_path}
                alt={campaignBanner.title}
                className="max-h-48 w-auto rounded-2xl object-contain"
              />
            )}
          </div>
        </section>
      ) : null}

      {/* Trending & Deals */}
      <ProductSection
        title="Trending Offers"
        subtitle="Products with real calculated savings from MRP"
        viewAllTo="/shop?sort=discount"
        products={trending}
        loading={loading}
        onQuickView={setQuickViewProduct}
      />

      {/* New Arrivals */}
      <ProductSection
        title="New Arrivals"
        subtitle="Latest additions to the Yuva Mart catalogue"
        viewAllTo="/shop?sort=newest"
        products={newArrivals}
        loading={loading}
        onQuickView={setQuickViewProduct}
      />

      {/* Recommended Products */}
      <ProductSection
        title="Recommended for You"
        subtitle="Curated multi-category picks"
        viewAllTo="/shop"
        products={recommended}
        loading={loading}
        onQuickView={setQuickViewProduct}
      />

      {/* Featured Brands */}
      {brands.length > 0 && (
        <section className="py-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-[#222222]">Featured Brands</h2>
            <Link to="/shop" className="text-xs font-semibold text-[#FF6500] hover:underline">
              Explore All Brands →
            </Link>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {brands.slice(0, 18).map((b) => (
              <Link
                key={b.id}
                to={`/shop?brand=${b.id}`}
                className="rounded-xl border border-slate-200 bg-[#F7F7F7] px-4 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500] hover:bg-[#FFF3EB] hover:text-[#FF6500]"
              >
                {b.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed Products */}
      {recentlyViewed.length > 0 && (
        <ProductSection
          title="Recently Viewed"
          subtitle="Pick up right where you left off"
          products={recentlyViewed.slice(0, 4)}
          loading={false}
          onQuickView={setQuickViewProduct}
        />
      )}

      <QuickViewModal product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
    </div>
  );
}
