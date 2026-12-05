import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, Filter, SlidersHorizontal, X } from 'lucide-react';
import { listPublicBrands, listStorefrontProducts } from '../../services/storefrontService';
import { ProductCard } from '../../components/storefront/ProductCard';
import { QuickViewModal } from '../../components/storefront/QuickViewModal';
import { EmptyState, ErrorState } from '../../components/ui/States';

export function ShopPage() {
  const { categories = [], categoriesLoaded = true } = useOutletContext() || {};
  const { slug: categorySlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const [brands, setBrands] = useState([]);
  const [products, setProducts] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const searchQ = searchParams.get('q') || '';
  const selectedBrand = searchParams.get('brand') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const minRating = searchParams.get('rating') || '';
  const availability = searchParams.get('avail') || '';
  const attrFilter = searchParams.get('attr') || '';
  const sortBy = searchParams.get('sort') || 'newest';
  const page = Number(searchParams.get('page') || 1);

  useEffect(() => {
    listPublicBrands().then(setBrands).catch(() => {});
  }, []);

  const currentCategory = useMemo(
    () => categories.find((c) => c.slug === categorySlug) || null,
    [categories, categorySlug]
  );

  const parentCategory = useMemo(
    () =>
      currentCategory?.parent_id
        ? categories.find((c) => c.id === currentCategory.parent_id) || null
        : null,
    [categories, currentCategory]
  );

  const subcategories = useMemo(() => {
    if (!currentCategory) return categories.filter((c) => !c.parent_id);
    if (!currentCategory.parent_id) {
      return categories.filter((c) => c.parent_id === currentCategory.id);
    }
    return categories.filter((c) => c.parent_id === currentCategory.parent_id);
  }, [categories, currentCategory]);

  const categoryIds = useMemo(() => {
    if (!currentCategory) return [];
    const childIds = categories.filter((c) => c.parent_id === currentCategory.id).map((c) => c.id);
    return [currentCategory.id, ...childIds];
  }, [categories, currentCategory]);

  const loadProducts = useCallback(async () => {
    if (categorySlug && !categoriesLoaded) {
      return;
    }
    if (categorySlug && categoriesLoaded && !currentCategory) {
      setProducts([]);
      setTotalCount(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await listStorefrontProducts({
        search: searchQ,
        categoryIds,
        brandIds: selectedBrand ? [selectedBrand] : [],
        minPrice,
        maxPrice,
        minRating,
        availability,
        attributeFilter: attrFilter,
        sortBy,
        page,
        pageSize: 20,
      });
      setProducts(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [
    categorySlug,
    categoriesLoaded,
    currentCategory,
    searchQ,
    categoryIds,
    selectedBrand,
    minPrice,
    maxPrice,
    minRating,
    availability,
    attrFilter,
    sortBy,
    page,
  ]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const updateParam = (key, val) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set(key, val);
    else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearchParams({});
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / 20));

  const FilterPanel = (
    <div className="space-y-5 text-sm">
      <div>
        <h3 className="font-bold text-[#222222]">
          {currentCategory ? 'Subcategories' : 'Categories'}
        </h3>
        <ul className="mt-2 space-y-1.5 text-xs">
          {currentCategory && (
            <li>
              <Link to="/shop" className="font-medium text-slate-500 hover:text-[#FF6500]">
                ← All Categories
              </Link>
            </li>
          )}
          {subcategories.map((sc) => (
            <li key={sc.id}>
              <Link
                to={`/category/${sc.slug}`}
                onClick={() => setMobileFiltersOpen(false)}
                className={`block rounded-lg px-2.5 py-1.5 ${
                  sc.slug === categorySlug
                    ? 'bg-[#FFF3EB] font-bold text-[#FF6500]'
                    : 'text-slate-700 hover:bg-[#F7F7F7]'
                }`}
              >
                {sc.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="font-bold text-[#222222]">Price Range (INR)</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input
            type="number"
            min="0"
            aria-label="Minimum price"
            placeholder="Min ₹"
            value={minPrice}
            onChange={(e) => updateParam('minPrice', e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="number"
            min="0"
            aria-label="Maximum price"
            placeholder="Max ₹"
            value={maxPrice}
            onChange={(e) => updateParam('maxPrice', e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      <div>
        <h3 className="font-bold text-[#222222]">Brand</h3>
        <select
          aria-label="Filter by brand"
          value={selectedBrand}
          onChange={(e) => updateParam('brand', e.target.value)}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <h3 className="font-bold text-[#222222]">Variant / Attribute (Color, Size, etc.)</h3>
        <input
          type="text"
          aria-label="Filter by colour, size, or attribute"
          value={attrFilter}
          onChange={(e) => updateParam('attr', e.target.value)}
          placeholder="e.g., Black, UK 9, XL, 128GB"
          className="mt-2 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
        />
      </div>

      <div>
        <h3 className="font-bold text-[#222222]">Customer Rating</h3>
        <select
          aria-label="Filter by minimum rating"
          value={minRating}
          onChange={(e) => updateParam('rating', e.target.value)}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
        >
          <option value="">All Ratings</option>
          <option value="4">4★ &amp; above</option>
          <option value="3">3★ &amp; above</option>
        </select>
      </div>

      <div>
        <label className="flex items-center gap-2 text-xs font-medium text-[#222222]">
          <input
            type="checkbox"
            checked={availability === 'in_stock'}
            onChange={(e) => updateParam('avail', e.target.checked ? 'in_stock' : '')}
            className="h-4 w-4 rounded border-slate-300 text-[#FF6500]"
          />
          In Stock / Purchasable Only
        </label>
      </div>

      <button
        type="button"
        onClick={resetFilters}
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
      >
        Clear All Filters
      </button>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link to="/" className="hover:text-[#FF6500]">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link to="/shop" className="hover:text-[#FF6500]">Shop</Link>
        {parentCategory && (
          <>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link to={`/category/${parentCategory.slug}`} className="hover:text-[#FF6500]">
              {parentCategory.name}
            </Link>
          </>
        )}
        {currentCategory && (
          <>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-semibold text-[#222222]">{currentCategory.name}</span>
          </>
        )}
      </nav>

      {/* Title & Sort Bar */}
      <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#222222]">
            {searchQ
              ? `Search results for "${searchQ}"`
              : currentCategory
                ? currentCategory.name
                : 'All Products'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Showing {products.length} of {totalCount} active products
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#222222] lg:hidden"
          >
            <Filter className="h-4 w-4 text-[#FF6500]" aria-hidden="true" />
            Filters
          </button>

          <div className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => updateParam('sort', e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#222222]"
            >
              <option value="newest">Newest First</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="discount">Highest Discount</option>
              <option value="popularity">Popularity</option>
              <option value="rating">Customer Rating</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">{FilterPanel}</div>
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-[#F7F7F7]" />
              ))}
            </div>
          ) : error ? (
            <ErrorState message={error} onRetry={loadProducts} />
          ) : products.length === 0 ? (
            <EmptyState
              title="No matching active products found"
              description="Try clearing filters or browsing another category. Note: draft products remain hidden until published in Admin."
              action={
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-xl bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
                >
                  Reset Filters
                </button>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} onQuickView={setQuickViewProduct} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-3 text-xs">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParam('page', String(page - 1))}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 font-semibold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="font-semibold text-[#222222]">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => updateParam('page', String(page + 1))}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 font-semibold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Product filters">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileFiltersOpen(false)} />
          <div className="relative z-10 flex w-80 max-w-[85vw] flex-col bg-white p-5 shadow-xl overflow-y-auto">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold">Filters</h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
                className="rounded p-1 text-slate-500"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {FilterPanel}
          </div>
        </div>
      )}

      <QuickViewModal product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
    </div>
  );
}
