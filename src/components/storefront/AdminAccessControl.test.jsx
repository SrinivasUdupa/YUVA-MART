import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { authState, mockSupabase } = vi.hoisted(() => {
  const state = {
    session: null,
    adminProfile: null,
    userRoles: [],
    customerProfile: null,
    listeners: new Set(),
  };

  function makeBuilder(table) {
    const query = {
      select() { return query; },
      eq() { return query; },
      is() { return query; },
      order() { return query; },
      limit() { return query; },
      insert(payload) {
        if (table === 'customers') {
          state.customerProfile = { id: 'cust-1', ...payload };
        }
        return query;
      },
      update() { return query; },
      upsert() { return query; },
      delete() { return query; },
      maybeSingle: async () => {
        if (table === 'admin_profiles') return { data: state.adminProfile, error: null };
        if (table === 'customers') return { data: state.customerProfile, error: null };
        return { data: null, error: null };
      },
      single: async () => {
        if (table === 'customers') return { data: state.customerProfile, error: null };
        return { data: null, error: null };
      },
      then(resolve) {
        if (table === 'user_roles') {
          return Promise.resolve({ data: state.userRoles, error: null }).then(resolve);
        }
        return Promise.resolve({ data: [], error: null }).then(resolve);
      },
    };
    return query;
  }

  const supabaseClient = {
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: null }),
      onAuthStateChange: (cb) => {
        state.listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => state.listeners.delete(cb) } } };
      },
      signInWithPassword: async ({ email }) => {
        const normalized = email.trim().toLowerCase();
        if (normalized === 'snivasa61@gmail.com') {
          state.session = { user: { id: 'admin-uuid-1', email: 'snivasa61@gmail.com' } };
          state.adminProfile = { id: 'admin-uuid-1', email: 'snivasa61@gmail.com', full_name: 'Yuva Mart Owner', is_active: true };
          state.userRoles = [
            {
              id: 'ur-1',
              is_active: true,
              role: {
                id: 'role-owner',
                code: 'owner_admin',
                name: 'Owner / Super Admin',
                is_active: true,
                role_permissions: [{ permission: { code: 'dashboard.view' } }],
              },
            },
          ];
          state.customerProfile = { id: 'cust-admin', auth_user_id: 'admin-uuid-1', full_name: 'Yuva Mart Owner', email: 'snivasa61@gmail.com', status: 'active' };
        } else {
          state.session = { user: { id: 'cust-uuid-2', email: normalized } };
          state.adminProfile = null;
          state.userRoles = [];
          state.customerProfile = { id: 'cust-2', auth_user_id: 'cust-uuid-2', full_name: 'Normal Customer', email: normalized, status: 'active' };
        }
        for (const cb of state.listeners) cb('SIGNED_IN', state.session);
        return { data: { session: state.session, user: state.session.user }, error: null };
      },
      signOut: async () => {
        state.session = null;
        state.adminProfile = null;
        state.userRoles = [];
        state.customerProfile = null;
        for (const cb of state.listeners) cb('SIGNED_OUT', null);
        return { error: null };
      },
    },
    from: (table) => makeBuilder(table),
    rpc: async () => ({ data: null, error: null }),
    storage: {
      from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }),
    },
  };

  return { authState: state, mockSupabase: supabaseClient };
});

vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: mockSupabase,
  requireSupabase: () => mockSupabase,
  getPublicProductImageUrl: () => null,
  safeSupabaseSignOut: () => mockSupabase.auth.signOut(),
}));

import { AuthProvider } from '../../context/AuthContext';
import { CustomerAuthProvider } from '../../context/CustomerAuthContext';
import { CartProvider } from '../../context/CartContext';
import { WishlistProvider } from '../../context/WishlistContext';
import { ToastProvider } from '../../context/ToastContext';
import { StorefrontLayout } from './StorefrontLayout';
import { ProtectedRoute } from '../ui/ProtectedRoute';
import { CustomerLoginPage } from '../../pages/storefront/CustomerAuthPages';
import { useAuth } from '../../context/AuthContext';

function AdminPanelStub() {
  const { signOut } = useAuth();
  return (
    <div>
      <h1>Existing Admin Dashboard</h1>
      <button type="button" onClick={() => signOut()}>
        Admin Sign Out
      </button>
    </div>
  );
}

function renderStorefrontApp(initialEntries = ['/']) {
  return render(
    <ToastProvider>
      <AuthProvider>
        <CustomerAuthProvider>
          <CartProvider>
            <WishlistProvider>
              <MemoryRouter initialEntries={initialEntries}>
                <Routes>
                  <Route element={<StorefrontLayout />}>
                    <Route path="/" element={<div>Customer Homepage Content</div>} />
                    <Route path="/login" element={<CustomerLoginPage />} />
                  </Route>
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute>
                        <AdminPanelStub />
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </MemoryRouter>
            </WishlistProvider>
          </CartProvider>
        </CustomerAuthProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

describe('Admin button visibility and role-based access control', () => {
  beforeEach(() => {
    authState.session = null;
    authState.adminProfile = null;
    authState.userRoles = [];
    authState.customerProfile = null;
    authState.listeners.clear();
  });

  it('TEST 1, 2, 3: shows Admin Panel button for snivasa61@gmail.com, opens /admin on click, and removes button on logout', async () => {
    renderStorefrontApp(['/login']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign In to Yuva Mart/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /Admin Panel/i })).not.toBeInTheDocument();

    fireEvent.change(document.getElementById('cust-email'), { target: { value: 'snivasa61@gmail.com' } });
    fireEvent.change(document.getElementById('cust-pass'), { target: { value: 'test-password' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    // TEST 1: Redirects to customer homepage and displays Admin Panel button
    await waitFor(() => {
      expect(screen.getByText('Customer Homepage Content')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Admin Panel/i })).toHaveAttribute('href', '/admin');
    });

    // TEST 2: Clicking Admin Panel opens /admin
    fireEvent.click(screen.getByRole('link', { name: /Admin Panel/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Existing Admin Dashboard/i })).toBeInTheDocument();
    });

    // TEST 3: Logging out clears admin access immediately
    fireEvent.click(screen.getByRole('button', { name: /Admin Sign Out/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign In to Yuva Mart/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /Admin Panel/i })).not.toBeInTheDocument();
  });

  it('TEST 4 & 5: hides Admin Panel button and denies /admin access for normal customers', async () => {
    const firstRender = renderStorefrontApp(['/login']);

    fireEvent.change(document.getElementById('cust-email'), { target: { value: 'customer@example.com' } });
    fireEvent.change(document.getElementById('cust-pass'), { target: { value: 'cust-password' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    // TEST 4: Normal customer sees homepage without any Admin Panel button or /admin links
    await waitFor(() => {
      expect(screen.getByText('Customer Homepage Content')).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /Admin Panel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Admin Portal/i })).not.toBeInTheDocument();
    firstRender.unmount();

    // TEST 5: Manually opening /admin as a normal customer shows Access Denied (not Admin Panel)
    renderStorefrontApp(['/admin']);
    await waitFor(() => {
      expect(screen.getByText(/Admin Access Required/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: /Existing Admin Dashboard/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Return to Storefront/i })).toHaveAttribute('href', '/');
  });

  it('TEST 6: logged-out visitor opening /admin redirects to /login', async () => {
    renderStorefrontApp(['/admin']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign In to Yuva Mart/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: /Existing Admin Dashboard/i })).not.toBeInTheDocument();
  });

  it('TEST 8: session restoration on reload preserves Admin Panel button and drops stale admin on user switch', async () => {
    authState.session = { user: { id: 'admin-uuid-1', email: 'snivasa61@gmail.com' } };
    authState.adminProfile = { id: 'admin-uuid-1', email: 'snivasa61@gmail.com', full_name: 'Yuva Mart Owner', is_active: true };
    authState.userRoles = [
      {
        id: 'ur-1',
        is_active: true,
        role: { id: 'role-owner', code: 'owner_admin', name: 'Owner / Super Admin', is_active: true, role_permissions: [] },
      },
    ];
    authState.customerProfile = { id: 'cust-admin', auth_user_id: 'admin-uuid-1', full_name: 'Yuva Mart Owner', email: 'snivasa61@gmail.com', status: 'active' };

    renderStorefrontApp(['/']);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Admin Panel/i })).toHaveAttribute('href', '/admin');
    });

    // Simulate auth switch to a normal customer without reload
    await act(async () => {
      await mockSupabase.auth.signInWithPassword({ email: 'other@example.com' });
    });

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /Admin Panel/i })).not.toBeInTheDocument();
    });
  });
});
