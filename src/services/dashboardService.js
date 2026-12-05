import { STALE_AVAILABILITY_DAYS } from '../lib/constants';
import { requireSupabase } from '../lib/supabase';

export async function fetchDashboardOverview() {
  const sb = requireSupabase();
  const staleCutoff = new Date(Date.now() - STALE_AVAILABILITY_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [
    productsDraft,
    productsActive,
    productsInactive,
    productsArchived,
    brandsTotal,
    categoriesTotal,
    suppliersTotal,
    staleAvailabilityCount,
    unverifiedAvailabilityCount,
    outOfStockCount,
    customersTotal,
    ordersPending,
    ordersConfirmed,
    ordersForwarded,
    ordersDispatched,
    ordersDelivered,
    ordersCancelled,
    ordersTotal,
    paidOrdersRes,
    refundRecordsRes,
    orderItemsMarginRes,
  ] = await Promise.all([
    sb.from('products').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
    sb.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    sb.from('products').select('id', { count: 'exact', head: true }).eq('status', 'inactive'),
    sb.from('products').select('id', { count: 'exact', head: true }).eq('status', 'archived'),
    sb.from('brands').select('id', { count: 'exact', head: true }),
    sb.from('categories').select('id', { count: 'exact', head: true }),
    sb.from('suppliers').select('id', { count: 'exact', head: true }),
    sb
      .from('supplier_products')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true)
      .or(`last_checked_at.is.null,last_checked_at.lt.${staleCutoff}`),
    sb
      .from('supplier_products')
      .select('id', { count: 'exact', head: true })
      .eq('availability_status', 'unverified'),
    sb
      .from('supplier_products')
      .select('id', { count: 'exact', head: true })
      .eq('availability_status', 'out_of_stock'),
    sb.from('customers').select('id', { count: 'exact', head: true }),
    sb.from('orders').select('id', { count: 'exact', head: true }).eq('order_status', 'pending_review'),
    sb.from('orders').select('id', { count: 'exact', head: true }).eq('order_status', 'confirmed'),
    sb.from('orders').select('id', { count: 'exact', head: true }).eq('order_status', 'forwarded_to_supplier'),
    sb
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('order_status', ['partially_dispatched', 'dispatched']),
    sb.from('orders').select('id', { count: 'exact', head: true }).eq('order_status', 'delivered'),
    sb.from('orders').select('id', { count: 'exact', head: true }).eq('order_status', 'cancelled'),
    sb.from('orders').select('id', { count: 'exact', head: true }),
    sb
      .from('orders')
      .select('grand_total_amount, subtotal_amount, discount_amount, tax_amount')
      .in('payment_status', ['paid', 'partially_refunded']),
    sb.from('order_payment_records').select('amount').eq('is_refund', true),
    sb
      .from('order_items')
      .select('line_total_amount, supplier_cost_snapshot, quantity, order:orders!inner(payment_status)')
      .in('order.payment_status', ['paid', 'partially_refunded']),
  ]);

  const firstErr = [
    productsDraft.error,
    brandsTotal.error,
    categoriesTotal.error,
    suppliersTotal.error,
    ordersTotal.error,
    customersTotal.error,
  ].find(Boolean);

  if (firstErr) throw firstErr;

  const paidOrders = paidOrdersRes.data || [];
  const grossSales = paidOrders.reduce((sum, o) => sum + Number(o.grand_total_amount || 0), 0);
  const netRevenueExclTax = paidOrders.reduce(
    (sum, o) => sum + (Number(o.subtotal_amount || 0) - Number(o.discount_amount || 0)),
    0
  );
  const refundsTotal = (refundRecordsRes.data || []).reduce((sum, r) => sum + Number(r.amount || 0), 0);

  let grossMarginValue = null;
  const itemsWithCost = (orderItemsMarginRes.data || []).filter(
    (item) => item.supplier_cost_snapshot !== null && item.supplier_cost_snapshot !== undefined
  );
  if (itemsWithCost.length > 0) {
    grossMarginValue = itemsWithCost.reduce((sum, item) => {
      const revenue = Number(item.line_total_amount || 0);
      const cost = Number(item.supplier_cost_snapshot || 0) * Number(item.quantity || 0);
      return sum + (revenue - cost);
    }, 0);
  }

  return {
    products: {
      draft: productsDraft.count || 0,
      active: productsActive.count || 0,
      inactive: productsInactive.count || 0,
      archived: productsArchived.count || 0,
      total:
        (productsDraft.count || 0) +
        (productsActive.count || 0) +
        (productsInactive.count || 0) +
        (productsArchived.count || 0),
    },
    counts: {
      brands: brandsTotal.count || 0,
      categories: categoriesTotal.count || 0,
      suppliers: suppliersTotal.count || 0,
      customers: customersTotal.count || 0,
    },
    availability: {
      stale: staleAvailabilityCount.count || 0,
      unverified: unverifiedAvailabilityCount.count || 0,
      outOfStock: outOfStockCount.count || 0,
    },
    orders: {
      total: ordersTotal.count || 0,
      pending_review: ordersPending.count || 0,
      confirmed: ordersConfirmed.count || 0,
      forwarded_to_supplier: ordersForwarded.count || 0,
      dispatched: ordersDispatched.count || 0,
      delivered: ordersDelivered.count || 0,
      cancelled: ordersCancelled.count || 0,
    },
    financials: {
      hasPaidOrders: paidOrders.length > 0,
      grossSales: paidOrders.length > 0 ? grossSales : null,
      revenueExclTax: paidOrders.length > 0 ? netRevenueExclTax : null,
      grossMargin: grossMarginValue,
      refundsTotal: (refundRecordsRes.data || []).length > 0 ? refundsTotal : null,
      expensesNote: 'Expense tracking table is pending owner workflow approval; net profit is not fabricated.',
    },
  };
}
