import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Headphones,
  Heart,
  LayoutDashboard,
  Mail,
  MapPin,
  Menu,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Truck,
  User,
  X,
} from 'lucide-react';
import { BRAND } from '../../lib/constants';
import { formatINR } from '../../lib/formatters';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  getPublicStoreConfig,
  listPublicCategories,
  searchProductSuggestions,
  subscribeNewsletter,
} from '../../services/storefrontService';
import { useAuth } from '../../context/AuthContext';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useToast } from '../../context/ToastContext';
import { CartDrawer } from './CartDrawer';
import { ProductImage } from './ProductImage';

export function StorefrontLayout() {
  const { isAuthorizedAdmin, loading: adminLoading } = useAuth();
  const { isAuthenticated, customerProfile } = useCustomerAuth();
  const { totalCount: cartCount, setDrawerOpen } = useCart();
  const { count: wishlistCount } = useWishlist();
  const toast = useToast();
  const navigate = useNavigate();

  const showAdminButton = Boolean(isAuthenticated && !adminLoading && isAuthorizedAdmin);

  const [storeConfig, setStoreConfig] = useState(null);
  const [categories, setCategories] = useState([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(!isSupabaseConfigured);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const searchBoxRef = useRef(null);

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setCategoriesLoaded(true);
      return;
    }
    Promise.all([getPublicStoreConfig(), listPublicCategories()])
      .then(([cfg, cats]) => {
        setStoreConfig(cfg);
        setCategories(cats);
      })
      .catch(() => {})
      .finally(() => {
        setCategoriesLoaded(true);
      });
  }, []);

  useEffect(() => {
    const q = searchTerm.trim();
    if (q.length < 2) {
      setSuggestions(null);
      return;
    }
    const timer = setTimeout(() => {
      searchProductSuggestions(q)
        .then((res) => {
          setSuggestions(res);
          setSuggestionsOpen(true);
        })
        .catch(() => {});
    }, 240);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSuggestionsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setSuggestionsOpen(false);
        setCatMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const mainCategories = categories.filter((c) => !c.parent_id);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSuggestionsOpen(false);
    const q = searchTerm.trim();
    if (q) {
      navigate(`/search?q=${encodeURIComponent(q)}`);
    } else {
      navigate('/shop');
    }
  };

  const handleNewsletter = async (e) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || !newsletterEmail.includes('@')) {
      toast.error('Invalid email', 'Enter a valid email address.');
      return;
    }
    setSubscribing(true);
    try {
      await subscribeNewsletter(newsletterEmail);
      toast.success('Subscribed!', 'You are subscribed to Yuva Mart updates.');
      setNewsletterEmail('');
    } catch (err) {
      toast.error('Subscription failed', err?.message);
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#222222]">
      {/* Announcement Bar */}
      <div className="bg-[#222222] px-4 py-2 text-xs text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-medium">
            <MapPin className="h-3.5 w-3.5 text-[#FF6500]" aria-hidden="true" />
            <span>
              Serving Karnataka (Udupi, Manipal, Mangaluru, Bengaluru & serviceable PINs) · INR (₹)
            </span>
          </p>
          <div className="hidden items-center gap-5 sm:flex">
            <span className="inline-flex items-center gap-1.5 text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FF6500]" aria-hidden="true" />
              Verified Multi-Brand Store
            </span>
            <Link to="/track-order" className="font-medium text-white hover:text-[#FF6500]">
              Track Order
            </Link>
            <Link to="/support" className="font-medium text-white hover:text-[#FF6500]">
              Customer Support
            </Link>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-slate-200 p-2 text-[#222222] hover:border-[#FF6500] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <Link to="/" className="flex shrink-0 items-center gap-2">
              <img
                src="/yuva-mart-logo.png"
                alt="Yuva Mart — Shop Smart. Live Better."
                className="h-10 w-auto object-contain sm:h-11"
              />
            </Link>
          </div>

          {/* Desktop Navigation */}
          <nav aria-label="Main navigation" className="hidden items-center gap-6 lg:flex">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `text-sm font-semibold transition-colors ${
                  isActive ? 'text-[#FF6500]' : 'text-[#222222] hover:text-[#FF6500]'
                }`
              }
            >
              Home
            </NavLink>
            <NavLink
              to="/shop"
              className={({ isActive }) =>
                `text-sm font-semibold transition-colors ${
                  isActive ? 'text-[#FF6500]' : 'text-[#222222] hover:text-[#FF6500]'
                }`
              }
            >
              Shop
            </NavLink>
            <div className="relative">
              <button
                type="button"
                aria-expanded={catMenuOpen}
                onClick={() => setCatMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1 text-sm font-semibold text-[#222222] hover:text-[#FF6500]"
              >
                <span>Categories</span>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              {catMenuOpen && (
                <div className="absolute left-0 top-full z-50 mt-3 w-[600px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
                  <div className="grid grid-cols-2 gap-4">
                    {mainCategories.map((mc) => {
                      const subs = categories.filter((c) => c.parent_id === mc.id);
                      return (
                        <div key={mc.id} className="space-y-1">
                          <Link
                            to={`/category/${mc.slug}`}
                            onClick={() => setCatMenuOpen(false)}
                            className="text-sm font-bold text-[#222222] hover:text-[#FF6500]"
                          >
                            {mc.name}
                          </Link>
                          {subs.length > 0 && (
                            <ul className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-slate-600">
                              {subs.map((sub) => (
                                <li key={sub.id}>
                                  <Link
                                    to={`/category/${sub.slug}`}
                                    onClick={() => setCatMenuOpen(false)}
                                    className="hover:text-[#FF6500]"
                                  >
                                    {sub.name}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <NavLink
              to="/track-order"
              className={({ isActive }) =>
                `text-sm font-semibold transition-colors ${
                  isActive ? 'text-[#FF6500]' : 'text-[#222222] hover:text-[#FF6500]'
                }`
              }
            >
              Track Order
            </NavLink>
            <NavLink
              to="/support"
              className={({ isActive }) =>
                `text-sm font-semibold transition-colors ${
                  isActive ? 'text-[#FF6500]' : 'text-[#222222] hover:text-[#FF6500]'
                }`
              }
            >
              Support
            </NavLink>
          </nav>

          {/* Search Bar */}
          <div ref={searchBoxRef} className="relative hidden flex-1 max-w-md md:block">
            <form onSubmit={handleSearchSubmit} role="search">
              <label htmlFor="storefront-search" className="sr-only">
                Search products, brands, and categories
              </label>
              <input
                id="storefront-search"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onFocus={() => suggestions && setSuggestionsOpen(true)}
                placeholder="Search mobiles, kurtis, shoes, brands..."
                className="w-full rounded-xl border border-slate-300 bg-[#F7F7F7] py-2 pl-4 pr-10 text-sm text-[#222222] placeholder:text-slate-500 focus:border-[#FF6500] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#FF6500]"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            {suggestionsOpen && suggestions && (
              <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                {suggestions.products.length === 0 &&
                suggestions.brands.length === 0 &&
                suggestions.categories.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    No active matching results for &ldquo;{searchTerm}&rdquo;.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {suggestions.products.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 font-semibold uppercase text-slate-400">Products</p>
                        {suggestions.products.map((p) => {
                          const img = p.images?.find((i) => i.is_primary) || p.images?.[0];
                          return (
                            <Link
                              key={p.id}
                              to={`/product/${p.slug}`}
                              onClick={() => setSuggestionsOpen(false)}
                              className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-[#F7F7F7]"
                            >
                              <div className="h-9 w-9 shrink-0 overflow-hidden rounded bg-[#F7F7F7]">
                                <ProductImage storagePath={img?.storage_path} alt="" placeholderText="" />
                              </div>
                              <span className="flex-1 truncate font-medium text-[#222222]">{p.name}</span>
                              <span className="font-semibold text-[#FF6500]">
                                {formatINR(p.promo_price || p.selling_price)}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                    {suggestions.categories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 p-3">
                        {suggestions.categories.map((c) => (
                          <Link
                            key={c.id}
                            to={`/category/${c.slug}`}
                            onClick={() => setSuggestionsOpen(false)}
                            className="rounded-full bg-[#F7F7F7] px-2.5 py-1 font-medium text-slate-700 hover:bg-[#FFF3EB] hover:text-[#FF6500]"
                          >
                            {c.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {showAdminButton && (
              <Link
                to="/admin"
                aria-label="Admin Panel"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6500] px-2.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#E05600] sm:px-3"
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Admin Panel</span>
                <span className="sm:hidden">Admin</span>
              </Link>
            )}

            <Link
              to={isAuthenticated ? '/account' : '/login'}
              aria-label={isAuthenticated ? 'Customer Account' : 'Sign in'}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#222222] hover:bg-[#F7F7F7] hover:text-[#FF6500]"
            >
              <User className="h-5 w-5" aria-hidden="true" />
              <span className="hidden xl:inline">
                {isAuthenticated ? customerProfile?.full_name?.split(' ')[0] || 'Account' : 'Sign In'}
              </span>
            </Link>

            <Link
              to="/wishlist"
              aria-label={`Wishlist (${wishlistCount} items)`}
              className="relative inline-flex items-center rounded-xl p-2 text-[#222222] hover:bg-[#F7F7F7] hover:text-[#FF6500]"
            >
              <Heart className="h-5 w-5" aria-hidden="true" />
              {wishlistCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#222222] px-1 text-[10px] font-bold text-white">
                  {wishlistCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Shopping cart (${cartCount} items)`}
              className="relative inline-flex items-center gap-1.5 rounded-xl bg-[#FF6500] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Cart</span>
              <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] font-bold">
                {cartCount}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Search Row */}
        <div className="border-t border-slate-100 px-4 py-2 md:hidden">
          <form onSubmit={handleSearchSubmit} className="relative" role="search">
            <input
              type="search"
              aria-label="Search products"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Yuva Mart products..."
              className="w-full rounded-lg border border-slate-300 bg-[#F7F7F7] py-1.5 pl-3 pr-9 text-sm focus:border-[#FF6500] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </header>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile menu">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 flex w-80 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <img src="/yuva-mart-logo.png" alt="Yuva Mart" className="h-8 w-auto" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-slate-500"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="space-y-1">
                {showAdminButton && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="mb-2 flex items-center gap-2 rounded-xl bg-[#FF6500] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600]"
                  >
                    <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                    <span>Admin Panel</span>
                  </Link>
                )}
                <Link to="/" onClick={() => setMobileMenuOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#F7F7F7]">Home</Link>
                <Link to="/shop" onClick={() => setMobileMenuOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#F7F7F7]">All Products</Link>
                <Link to="/track-order" onClick={() => setMobileMenuOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#F7F7F7]">Track Order</Link>
                <Link to="/support" onClick={() => setMobileMenuOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#F7F7F7]">Customer Support</Link>
              </div>
              <div className="border-t border-slate-200 pt-3">
                <p className="px-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Categories</p>
                <ul className="mt-2 space-y-1">
                  {mainCategories.map((mc) => (
                    <li key={mc.id}>
                      <Link
                        to={`/category/${mc.slug}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block rounded-lg px-3 py-2 text-sm font-medium text-[#222222] hover:bg-[#FFF3EB] hover:text-[#FF6500]"
                      >
                        {mc.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <Outlet context={{ storeConfig, categories, categoriesLoaded }} />
      </main>

      {/* Customer Trust Strip */}
      <section className="border-t border-slate-200 bg-[#F7F7F7] py-10">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 lg:grid-cols-4 sm:px-6">
          {[
            {
              icon: Truck,
              title: 'Karnataka Delivery Network',
              desc: 'Serving Udupi, Manipal, Mangaluru, Bengaluru & serviceable PIN codes.',
            },
            {
              icon: ShieldCheck,
              title: 'Multi-Brand Authenticity',
              desc: 'Sourced directly through verified suppliers and brand partners.',
            },
            {
              icon: RotateCcw,
              title: 'Support & Returns Help',
              desc: 'Clear order status tracking and post-purchase request support.',
            },
            {
              icon: Headphones,
              title: 'Dedicated Customer Care',
              desc: 'Reach our support team easily for order and product assistance.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex items-start gap-3.5 rounded-xl bg-white p-4 shadow-xs">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FFF3EB] text-[#FF6500]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#222222]">{item.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-600">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Newsletter Panel */}
      <section className="bg-white py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-[#222222] p-6 text-white sm:p-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#FF6500]">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                Yuva Mart Updates
              </span>
              <h2 className="mt-2 text-xl font-bold sm:text-2xl">
                Get updates on new arrivals & seasonal offers
              </h2>
              <p className="mt-1 text-xs text-slate-300">
                By subscribing, you agree to receive store updates from Yuva Mart.
              </p>
            </div>
            <form onSubmit={handleNewsletter} className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
              <label htmlFor="newsletter-email" className="sr-only">Email address</label>
              <input
                id="newsletter-email"
                type="email"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="Enter your email address"
                className="flex-1 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-slate-400 focus:border-[#FF6500] focus:outline-none"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
              >
                {subscribing ? 'Subscribing...' : 'Subscribe'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#222222] text-slate-300">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4 sm:px-6">
          <div>
            <div className="inline-flex rounded-xl bg-white px-3 py-1.5">
              <img src="/yuva-mart-logo.png" alt="Yuva Mart" className="h-9 w-auto" />
            </div>
            <p className="mt-3 text-sm font-semibold text-white">{BRAND.tagline}</p>
            <p className="mt-1.5 text-xs text-slate-400">
              Multi-brand retail storefront serving Karnataka, India in INR (₹).
            </p>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white">Shop Categories</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {mainCategories.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <Link to={`/category/${c.slug}`} className="hover:text-[#FF6500]">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white">Customer Care</h3>
            <ul className="mt-3 space-y-2 text-xs">
              <li><Link to="/account" className="hover:text-[#FF6500]">My Account</Link></li>
              <li><Link to="/track-order" className="hover:text-[#FF6500]">Track Order</Link></li>
              <li><Link to="/wishlist" className="hover:text-[#FF6500]">Wishlist</Link></li>
              <li><Link to="/support" className="hover:text-[#FF6500]">Contact Support</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white">Policies & Contact</h3>
            <ul className="mt-3 space-y-2 text-xs">
              <li><Link to="/policies/shipping" className="hover:text-[#FF6500]">Shipping Policy</Link></li>
              <li><Link to="/policies/returns" className="hover:text-[#FF6500]">Cancellation & Returns</Link></li>
              <li><Link to="/policies/privacy" className="hover:text-[#FF6500]">Privacy Policy</Link></li>
              <li><Link to="/policies/terms" className="hover:text-[#FF6500]">Terms of Use</Link></li>
              {storeConfig?.support_email && (
                <li className="pt-1 text-slate-400">Email: {storeConfig.support_email}</li>
              )}
              {storeConfig?.support_phone && (
                <li className="text-slate-400">Phone: {storeConfig.support_phone}</li>
              )}
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-slate-400">
          © {new Date().getFullYear()} Yuva Mart. All rights reserved. Prices in INR (₹).
        </div>
      </footer>

      <CartDrawer />
    </div>
  );
}
