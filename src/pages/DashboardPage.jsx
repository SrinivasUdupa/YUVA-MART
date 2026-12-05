import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Boxes,
  FolderTree,
  IndianRupee,
  Package,
  RefreshCw,
  ShoppingBag,
  Users,
  Warehouse,
} from 'lucide-react';
import { fetchDashboardOverview } from '../services/dashboardService';
import { formatINR } from '../lib/formatters';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const overview = await fetchDashboardOverview();
      setData(overview);
    } catch (err) {
      setError(err?.message || 'Failed to load dashboard counts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader
        title="Overview Dashboard"
        description="Live database-derived metrics only. Zero fabricated orders, stock, or revenue figures."
        breadcrumbs={[{ label: 'Dashboard' }]}
        actions={
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        }
      />

      {loading ? (
        <LoadingState message="Querying database counts..." />
      ) : error ? (
        <ErrorState title="Unable to load dashboard" message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="dash-catalogue-heading">
            <h2 id="dash-catalogue-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600">
              Catalogue & Sourcing Summary
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Total Products"
                value={data.products.total}
                hint={`${data.products.active} active · ${data.products.draft} draft · ${data.products.inactive} inactive`}
                icon={Package}
              />
              <StatCard
                label="Brands & Categories"
                value={`${data.counts.brands} / ${data.counts.categories}`}
                hint="Brands / Categories & Subcategories"
                icon={FolderTree}
                tone="neutral"
              />
              <StatCard
                label="Suppliers"
                value={data.counts.suppliers}
                hint="Fulfilment & sourcing partners"
                icon={Warehouse}
                tone="neutral"
              />
              <StatCard
                label="Customers"
                value={data.counts.customers}
                hint="Admin-visible customer records"
                icon={Users}
                tone="neutral"
              />
            </div>
          </section>

          <section aria-labelledby="dash-availability-heading">
            <h2 id="dash-availability-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600">
              Supplier Availability Attention (Not Owned Stock)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                label="Stale Supplier Checks (>7d)"
                value={data.availability.stale}
                hint="Active supplier mappings needing re-verification"
                icon={AlertTriangle}
                tone={data.availability.stale > 0 ? 'warning' : 'success'}
              />
              <StatCard
                label="Unverified Availability"
                value={data.availability.unverified}
                hint="Supplier mappings marked unverified"
                icon={Boxes}
                tone={data.availability.unverified > 0 ? 'warning' : 'neutral'}
              />
              <StatCard
                label="Supplier Out of Stock"
                value={data.availability.outOfStock}
                hint="Reported out of stock by suppliers"
                icon={Award}
                tone="neutral"
              />
            </div>
          </section>

          <section aria-labelledby="dash-orders-heading">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="dash-orders-heading" className="text-sm font-semibold uppercase tracking-wide text-slate-600">
                Orders by Status
              </h2>
              <Link to="/admin/orders" className="text-xs font-semibold text-[#FF6500] hover:underline">
                View Orders →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {[
                { label: 'Total', value: data.orders.total },
                { label: 'Pending Review', value: data.orders.pending_review },
                { label: 'Confirmed', value: data.orders.confirmed },
                { label: 'Forwarded', value: data.orders.forwarded_to_supplier },
                { label: 'Dispatched', value: data.orders.dispatched },
                { label: 'Delivered', value: data.orders.delivered },
                { label: 'Cancelled', value: data.orders.cancelled },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <p className="text-xs font-medium text-slate-500">{item.label}</p>
                  <p className="mt-1 text-xl font-bold text-[#222222]">{item.value}</p>
                </div>
              ))}
            </div>
            {data.orders.total === 0 && (
              <p className="mt-2 text-xs text-slate-500">
                No orders exist yet. Orders will appear here once recorded or placed in later phases.
              </p>
            )}
          </section>

          <section aria-labelledby="dash-finance-heading" className="space-y-3">
            <h2 id="dash-finance-heading" className="text-sm font-semibold uppercase tracking-wide text-slate-600">
              Financial Metrics (INR)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Gross Sales (Paid Orders)"
                value={data.financials.hasPaidOrders ? formatINR(data.financials.grossSales) : 'No paid orders'}
                hint="Grand total of paid/partially refunded orders"
                icon={ShoppingBag}
              />
              <StatCard
                label="Net Product Revenue (Excl. Tax/Shipping)"
                value={data.financials.hasPaidOrders ? formatINR(data.financials.revenueExclTax) : 'No paid orders'}
                hint="Subtotal minus discounts (not net profit)"
                icon={IndianRupee}
                tone="neutral"
              />
              <StatCard
                label="Gross Margin (Item Snapshot)"
                value={
                  data.financials.grossMargin !== null
                    ? formatINR(data.financials.grossMargin)
                    : 'No costed items'
                }
                hint="Line revenue minus supplier cost snapshot (not net profit)"
                icon={IndianRupee}
                tone="neutral"
              />
              <StatCard
                label="Recorded Refunds"
                value={data.financials.refundsTotal !== null ? formatINR(data.financials.refundsTotal) : '₹0.00 (None)'}
                hint="Sum of recorded refund entries"
                icon={IndianRupee}
                tone="neutral"
              />
            </div>

            <UnconfiguredNotice
              title="Net Profit & Expense Reporting Pending Definition"
              message="Selling price minus supplier cost is Gross Margin, NOT Net Profit. Payment gateway fees, shipping costs, GST/taxes, discounts, refunds, and operational expenses affect actual net profit. Expense tracking awaits owner approval of expense categories."
            />
          </section>
        </div>
      )}
    </div>
  );
}
