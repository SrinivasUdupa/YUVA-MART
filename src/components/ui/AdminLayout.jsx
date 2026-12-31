import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BadgePercent,
  Bell,
  Boxes,
  CreditCard,
  FolderTree,
  Image,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PlusSquare,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BRAND } from '../../lib/constants';

const NAV_SECTIONS = [
  {
    heading: 'Overview',
    items: [{ label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true }],
  },
  {
    heading: 'Catalogue',
    items: [
      { label: 'Products', to: '/admin/products', icon: Package },
      { label: 'Add Product', to: '/admin/products/new', icon: PlusSquare },
      { label: 'Brands', to: '/admin/brands', icon: Award },
      { label: 'Categories', to: '/admin/categories', icon: FolderTree },
    ],
  },
  {
    heading: 'Supply & Pricing',
    items: [
      { label: 'Suppliers / Dealers', to: '/admin/suppliers', icon: Warehouse },
      { label: 'Supplier Availability', to: '/admin/availability', icon: Boxes },
      { label: 'Pricing', to: '/admin/pricing', icon: IndianRupee },
      { label: 'Promotions & Coupons', to: '/admin/promotions', icon: BadgePercent },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { label: 'Orders', to: '/admin/orders', icon: ShoppingBag },
      { label: 'Payments', to: '/admin/payments', icon: CreditCard },
      { label: 'Customers', to: '/admin/customers', icon: Users },
      { label: 'Banners & Content', to: '/admin/banners', icon: Image },
    ],
  },
  {
    heading: 'Configuration & Logs',
    items: [
      { label: 'Tax & GST Settings', to: '/admin/tax-settings', icon: ReceiptIndianRupee },
      { label: 'Shipping Settings', to: '/admin/shipping-settings', icon: Truck },
      { label: 'Staff & Access', to: '/admin/staff-access', icon: ShieldCheck },
      { label: 'Notifications', to: '/admin/notifications', icon: Bell },
      { label: 'Audit Logs', to: '/admin/audit-logs', icon: Activity },
      { label: 'Business Settings', to: '/admin/settings', icon: Settings },
    ],
  },
];

function SidebarNav({ onNavigate }) {
  return (
    <nav aria-label="Admin navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV_SECTIONS.map((group) => (
        <div key={group.heading}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {group.heading}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#FF6500] text-white shadow-xs'
                          : 'text-slate-200 hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AdminLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { adminProfile, roles, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error('Sign out failed', err?.message || 'Unable to end admin session.');
    }
  };

  const roleLabel = roles.map((r) => r.name).join(', ') || 'Owner Admin';

  return (
    <div className="flex min-h-screen bg-[#F7F7F7] text-[#222222]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-[#222222] text-white lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
          <div className="flex h-10 w-24 items-center justify-center rounded-lg bg-white px-2 py-1">
            <img
              src="/yuva-mart-logo.png"
              alt="Yuva Mart"
              className="max-h-8 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#FF6500]">Admin Panel</p>
            <p className="truncate text-[11px] text-slate-400">Phase 1 · INR</p>
          </div>
        </div>
        <SidebarNav />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#222222] text-white shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex h-9 w-24 items-center justify-center rounded-lg bg-white px-2 py-1">
                <img
                  src="/yuva-mart-logo.png"
                  alt="Yuva Mart"
                  className="max-h-7 w-auto object-contain"
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-[#222222] hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-slate-500">
                {BRAND.name} · <span className="text-[#FF6500]">{BRAND.tagline}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
            >
              View Storefront
            </Link>
            <div className="text-right">
              <p className="text-sm font-semibold text-[#222222]">
                {adminProfile?.full_name || adminProfile?.email || 'Admin'}
              </p>
              <p className="text-xs text-slate-500">{roleLabel}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
