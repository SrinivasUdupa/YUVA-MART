import { requireSupabase } from '../lib/supabase';

export async function listCustomers({ search = '', status = '', page = 1, pageSize = 20 } = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('customers')
    .select('id, full_name, email, phone, status, created_at', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (search) {
    query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%`);
  }
  if (status) query = query.eq('status', status);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function getCustomerDetail(customerId) {
  const sb = requireSupabase();
  const [custRes, ordersRes] = await Promise.all([
    sb
      .from('customers')
      .select('id, full_name, email, phone, status, notes, created_at, addresses:customer_addresses(*)')
      .eq('id', customerId)
      .single(),
    sb
      .from('orders')
      .select('id, order_number, order_status, payment_status, grand_total_amount, placed_at')
      .eq('customer_id', customerId)
      .order('placed_at', { ascending: false })
      .limit(20),
  ]);
  if (custRes.error) throw custRes.error;
  if (ordersRes.error) throw ordersRes.error;
  return { customer: custRes.data, orders: ordersRes.data || [] };
}
