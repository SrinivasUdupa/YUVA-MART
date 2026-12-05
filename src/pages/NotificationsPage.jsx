import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { listNotificationLogs } from '../services/contentSettingsService';
import { formatDateTime } from '../lib/formatters';
import { PageHeader } from '../components/ui/PageHeader';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';

export function NotificationsPage() {
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listNotificationLogs({ page, pageSize: 25 });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load notification logs.');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Logs"
        description="Event log foundation for future email/SMS/WhatsApp order notifications."
        breadcrumbs={[{ label: 'Configuration & Logs' }, { label: 'Notifications' }]}
      />

      <UnconfiguredNotice
        title="No External Messaging Provider Integrated"
        message="Email, SMS, and WhatsApp notification providers are not integrated in Phase 1. Records below only reflect logged notification events—do not assume external messages were delivered."
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable
          rows={rows}
          page={page}
          pageSize={25}
          totalCount={totalCount}
          onPageChange={setPage}
          emptyState={
            <EmptyState
              icon={Bell}
              title="No notification logs yet"
              description="Notification events will appear here once order or system notification triggers are activated."
            />
          }
          columns={[
            { key: 'event_type', header: 'Event', render: (r) => <strong>{r.event_type}</strong> },
            { key: 'channel', header: 'Channel' },
            { key: 'recipient_type', header: 'Recipient Type' },
            { key: 'subject', header: 'Subject', render: (r) => r.subject || '—' },
            { key: 'status', header: 'Log Status', render: (r) => <StatusBadge status={r.status} /> },
            {
              key: 'created_at',
              header: 'Timestamp',
              render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.created_at)}</span>,
            },
          ]}
        />
      )}
    </div>
  );
}
