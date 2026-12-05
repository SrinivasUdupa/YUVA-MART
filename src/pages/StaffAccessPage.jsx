import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { listRolesAndAdmins } from '../services/contentSettingsService';
import { formatDateTime } from '../lib/formatters';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';

export function StaffAccessPage() {
  const [data, setData] = useState({ roles: [], admins: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listRolesAndAdmins();
      setData(res);
    } catch (err) {
      setError(err?.message || 'Failed to load access control records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & Access Control"
        description="Owner-only access overview. Database RBAC foundation is active for owner_admin; staff account management remains pending owner role-matrix approval."
        breadcrumbs={[{ label: 'Configuration & Logs' }, { label: 'Staff & Access' }]}
      />

      <UnconfiguredNotice
        title="Staff Accounts & Role Matrix Pending Approval (Phase 4 / Future Scope)"
        message="Per PROJECT_OVERVIEW.md, the owner/admin manages the store initially and separate staff accounts are deferred until the final role permission matrix and trusted invitation workflow are approved. Public registration and client-side role assignment are disabled."
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#FF6500]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#222222]">Authorized Admin Accounts</h2>
            </div>
            <ul className="divide-y divide-slate-100 text-xs">
              {data.admins.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-semibold text-[#222222]">{a.full_name || a.email}</p>
                    <p className="text-slate-500">{a.email}</p>
                    <p className="text-slate-400">Added: {formatDateTime(a.created_at)}</p>
                  </div>
                  <div className="text-right space-y-1">
                    <StatusBadge status={a.is_active ? 'active' : 'inactive'} />
                    <p className="text-[11px] font-medium text-slate-600">
                      {(a.user_roles || [])
                        .filter((ur) => ur.is_active && ur.role)
                        .map((ur) => ur.role.name)
                        .join(', ') || 'No active role'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-semibold text-[#222222]">Database Roles Foundation</h2>
            <ul className="space-y-3 text-xs">
              {data.roles.map((r) => (
                <li key={r.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#222222]">
                      {r.name} <code className="text-slate-500">({r.code})</code>
                    </span>
                    <StatusBadge status={r.is_active ? 'active' : 'inactive'} label={r.is_active ? 'Active' : 'Inactive (Pending)'} />
                  </div>
                  {r.description && <p className="mt-1 text-slate-600">{r.description}</p>}
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Permissions:{' '}
                    {(r.role_permissions || []).length > 0
                      ? r.role_permissions.map((rp) => rp.permission?.code).filter(Boolean).join(', ')
                      : 'None assigned (inactive placeholder)'}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
