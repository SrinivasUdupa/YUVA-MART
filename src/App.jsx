import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CustomerAuthProvider } from './context/CustomerAuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { RecentlyViewedProvider } from './context/RecentlyViewedContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ui/ProtectedRoute';
import { AdminLayout } from './components/ui/AdminLayout';
import { CustomerProtectedRoute } from './components/storefront/CustomerProtectedRoute';
import { StorefrontLayout } from './components/storefront/StorefrontLayout';
import { LoadingState } from './components/ui/States';

// Storefront Pages
import { HomePage } from './pages/storefront/HomePage';
import { ShopPage } from './pages/storefront/ShopPage';
import { ProductDetailPage } from './pages/storefront/ProductDetailPage';
import { CartPage } from './pages/storefront/CartPage';
import { WishlistPage } from './pages/storefront/WishlistPage';
import { CheckoutPage } from './pages/storefront/CheckoutPage';
import { PaymentSuccessPage } from './pages/storefront/PaymentSuccessPage';
import { PaymentFailurePage } from './pages/storefront/PaymentFailurePage';
import {
  AuthCallbackPage,
  CustomerLoginPage,
  ForgotPasswordPage,
  RegisterPage,
  ResetPasswordPage,
} from './pages/storefront/CustomerAuthPages';
import { AccountPage } from './pages/storefront/AccountPage';
import { CustomerOrderDetailPage } from './pages/storefront/CustomerOrderDetailPage';
import { TrackOrderPage } from './pages/storefront/TrackOrderPage';
import { PolicyPage, SupportPage } from './pages/storefront/SupportAndPolicyPages';

// Lazy-loaded Phase 1 Admin Panel (isolates admin bundle from storefront visitors)
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProductsPage = lazy(() => import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const ProductFormPage = lazy(() => import('./pages/ProductFormPage').then((m) => ({ default: m.ProductFormPage })));
const BrandsPage = lazy(() => import('./pages/BrandsPage').then((m) => ({ default: m.BrandsPage })));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const SupplierAvailabilityPage = lazy(() =>
  import('./pages/SupplierAvailabilityPage').then((m) => ({ default: m.SupplierAvailabilityPage }))
);
const PricingPage = lazy(() => import('./pages/PricingPage').then((m) => ({ default: m.PricingPage })));
const PromotionsPage = lazy(() => import('./pages/PromotionsPage').then((m) => ({ default: m.PromotionsPage })));
const OrdersPage = lazy(() => import('./pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import('./pages/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })));
const PaymentsPage = lazy(() => import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const BannersPage = lazy(() => import('./pages/BannersPage').then((m) => ({ default: m.BannersPage })));
const TaxSettingsPage = lazy(() => import('./pages/TaxSettingsPage').then((m) => ({ default: m.TaxSettingsPage })));
const ShippingSettingsPage = lazy(() =>
  import('./pages/ShippingSettingsPage').then((m) => ({ default: m.ShippingSettingsPage }))
);
const StaffAccessPage = lazy(() => import('./pages/StaffAccessPage').then((m) => ({ default: m.StaffAccessPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const AuditLogsPage = lazy(() => import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const BusinessSettingsPage = lazy(() =>
  import('./pages/BusinessSettingsPage').then((m) => ({ default: m.BusinessSettingsPage }))
);

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CustomerAuthProvider>
          <CartProvider>
            <WishlistProvider>
              <RecentlyViewedProvider>
                <BrowserRouter>
                  <Suspense
                    fallback={
                      <div className="mx-auto max-w-4xl p-10">
                        <LoadingState message="Loading Yuva Mart..." />
                      </div>
                    }
                  >
                    <Routes>
                      {/* Phase 2 Customer Storefront */}
                      <Route element={<StorefrontLayout />}>
                        <Route path="/" element={<HomePage />} />
                        <Route path="/shop" element={<ShopPage />} />
                        <Route path="/category/:slug" element={<ShopPage />} />
                        <Route path="/search" element={<ShopPage />} />
                        <Route path="/product/:slug" element={<ProductDetailPage />} />
                        <Route path="/cart" element={<CartPage />} />
                        <Route path="/wishlist" element={<WishlistPage />} />
                        <Route path="/checkout" element={<CheckoutPage />} />
                        <Route path="/payment/success" element={<PaymentSuccessPage />} />
                        <Route path="/payment/failure" element={<PaymentFailurePage />} />
                        <Route path="/login" element={<CustomerLoginPage />} />
                        <Route path="/register" element={<RegisterPage />} />
                        <Route path="/auth/callback" element={<AuthCallbackPage />} />
                        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                        <Route path="/reset-password" element={<ResetPasswordPage />} />
                        <Route path="/track-order" element={<TrackOrderPage />} />
                        <Route path="/support" element={<SupportPage />} />
                        <Route path="/policies/:type" element={<PolicyPage />} />
                        <Route
                          path="/account"
                          element={
                            <CustomerProtectedRoute>
                              <AccountPage />
                            </CustomerProtectedRoute>
                          }
                        />
                        <Route
                          path="/account/orders/:id"
                          element={
                            <CustomerProtectedRoute>
                              <CustomerOrderDetailPage />
                            </CustomerProtectedRoute>
                          }
                        />
                      </Route>

                      {/* Phase 1 Admin Panel (Preserved) */}
                      <Route path="/admin/login" element={<LoginPage />} />
                      <Route
                        path="/admin"
                        element={
                          <ProtectedRoute>
                            <AdminLayout />
                          </ProtectedRoute>
                        }
                      >
                        <Route index element={<DashboardPage />} />
                        <Route path="products" element={<ProductsPage />} />
                        <Route path="products/new" element={<ProductFormPage />} />
                        <Route path="products/:id" element={<ProductFormPage />} />
                        <Route path="brands" element={<BrandsPage />} />
                        <Route path="categories" element={<CategoriesPage />} />
                        <Route path="suppliers" element={<SuppliersPage />} />
                        <Route path="availability" element={<SupplierAvailabilityPage />} />
                        <Route path="pricing" element={<PricingPage />} />
                        <Route path="promotions" element={<PromotionsPage />} />
                        <Route path="orders" element={<OrdersPage />} />
                        <Route path="orders/:id" element={<OrderDetailPage />} />
                        <Route path="payments" element={<PaymentsPage />} />
                        <Route path="customers" element={<CustomersPage />} />
                        <Route path="banners" element={<BannersPage />} />
                        <Route path="tax-settings" element={<TaxSettingsPage />} />
                        <Route path="shipping-settings" element={<ShippingSettingsPage />} />
                        <Route path="staff-access" element={<StaffAccessPage />} />
                        <Route path="notifications" element={<NotificationsPage />} />
                        <Route path="audit-logs" element={<AuditLogsPage />} />
                        <Route path="settings" element={<BusinessSettingsPage />} />
                      </Route>

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </BrowserRouter>
              </RecentlyViewedProvider>
            </WishlistProvider>
          </CartProvider>
        </CustomerAuthProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
