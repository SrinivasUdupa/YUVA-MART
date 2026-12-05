import { requireSupabase } from '../lib/supabase';
import { logAuditEvent } from '../lib/audit';

export async function listSuppliers({ search = '', status = '', page = 1, pageSize = 20 } = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('suppliers')
    .select('*', { count: 'exact' })
    .order('display_name', { ascending: true });
  if (search) {
    query = query.or(
      `display_name.ilike.%${search}%,business_name.ilike.%${search}%,supplier_code.ilike.%${search}%,city.ilike.%${search}%`
    );
  }
  if (status) query = query.eq('status', status);
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function saveSupplier(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    supplier_code: payload.supplier_code.trim(),
    business_name: payload.business_name.trim(),
    display_name: payload.display_name.trim(),
    contact_person: payload.contact_person?.trim() || null,
    phone: payload.phone?.trim() || null,
    email: payload.email?.trim() || null,
    address_line1: payload.address_line1?.trim() || null,
    address_line2: payload.address_line2?.trim() || null,
    city: payload.city?.trim() || null,
    district: payload.district?.trim() || null,
    state: payload.state?.trim() || null,
    pincode: payload.pincode?.trim() || null,
    gstin: payload.gstin?.trim() || null,
    notes: payload.notes?.trim() || null,
    status: payload.status || 'active',
  };

  const res = isUpdate
    ? await sb.from('suppliers').update(body).eq('id', payload.id).select().single()
    : await sb.from('suppliers').insert(body).select().single();

  if (res.error) throw res.error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'supplier.update' : 'supplier.create',
    entityTable: 'suppliers',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} supplier "${res.data.display_name}" (${res.data.supplier_code})`,
  });
  return res.data;
}

export async function deleteSupplier(supplier, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('suppliers').delete().eq('id', supplier.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'supplier.delete',
    entityTable: 'suppliers',
    entityId: supplier.id,
    summary: `Deleted supplier "${supplier.display_name}"`,
  });
}

export async function listSupplierProducts({
  search = '',
  supplierId = '',
  availabilityStatus = '',
  page = 1,
  pageSize = 20,
} = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('supplier_products')
    .select(
      `
      *,
      supplier:suppliers(id, display_name, supplier_code),
      product:products(id, name, sku, selling_price, mrp),
      variant:product_variants(id, title, sku, selling_price, mrp)
    `,
      { count: 'exact' }
    )
    .order('updated_at', { ascending: false });

  if (supplierId) query = query.eq('supplier_id', supplierId);
  if (availabilityStatus) query = query.eq('availability_status', availabilityStatus);
  if (search) query = query.or(`supplier_sku.ilike.%${search}%,notes.ilike.%${search}%`);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function listSupplierLookupOptions() {
  const sb = requireSupabase();
  const [supRes, prodRes] = await Promise.all([
    sb.from('suppliers').select('id, display_name, supplier_code').eq('status', 'active').order('display_name'),
    sb
      .from('products')
      .select('id, name, sku, variants:product_variants(id, title, sku)')
      .neq('status', 'archived')
      .order('name'),
  ]);
  if (supRes.error) throw supRes.error;
  if (prodRes.error) throw prodRes.error;
  return { suppliers: supRes.data || [], products: prodRes.data || [] };
}

export async function saveSupplierProductMapping(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    supplier_id: payload.supplier_id,
    product_id: payload.product_id,
    variant_id: payload.variant_id || null,
    supplier_sku: payload.supplier_sku?.trim() || null,
    wholesale_cost: Number(payload.wholesale_cost),
    currency: 'INR',
    availability_status: payload.availability_status || 'unverified',
    reported_quantity:
      payload.reported_quantity === '' || payload.reported_quantity === null
        ? null
        : Number(payload.reported_quantity),
    availability_source: payload.availability_source?.trim() || 'manual_admin_entry',
    last_checked_at: payload.last_checked_at || new Date().toISOString(),
    notes: payload.notes?.trim() || null,
    is_active: payload.is_active !== false,
  };

  let previous = null;
  if (isUpdate) {
    const { data: prevData } = await sb
      .from('supplier_products')
      .select('wholesale_cost, availability_status, reported_quantity')
      .eq('id', payload.id)
      .single();
    previous = prevData;
  }

  const res = isUpdate
    ? await sb.from('supplier_products').update(body).eq('id', payload.id).select().single()
    : await sb.from('supplier_products').insert(body).select().single();

  if (res.error) throw res.error;

  // Record availability history if new or changed
  if (
    !previous ||
    previous.availability_status !== res.data.availability_status ||
    previous.reported_quantity !== res.data.reported_quantity
  ) {
    await sb.from('supplier_availability_history').insert({
      supplier_product_id: res.data.id,
      previous_status: previous?.availability_status || null,
      new_status: res.data.availability_status,
      previous_quantity: previous?.reported_quantity ?? null,
      new_quantity: res.data.reported_quantity ?? null,
      source: res.data.availability_source,
      notes: res.data.notes,
      checked_at: res.data.last_checked_at || new Date().toISOString(),
      recorded_by: actor?.id || null,
    });
  }

  // Record cost history if changed
  if (previous && Number(previous.wholesale_cost) !== Number(res.data.wholesale_cost)) {
    await sb.from('price_history').insert({
      product_id: res.data.product_id,
      variant_id: res.data.variant_id,
      supplier_product_id: res.data.id,
      old_wholesale_cost: previous.wholesale_cost,
      new_wholesale_cost: res.data.wholesale_cost,
      currency: 'INR',
      reason: 'Supplier wholesale cost updated',
      changed_by: actor?.id || null,
    });
  }

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'supplier_product.update' : 'supplier_product.create',
    entityTable: 'supplier_products',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} supplier mapping (${res.data.availability_status}, cost INR ${res.data.wholesale_cost})`,
  });

  return res.data;
}

export async function listAvailabilityHistory(supplierProductId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('supplier_availability_history')
    .select('*, recorder:admin_profiles(email, full_name)')
    .eq('supplier_product_id', supplierProductId)
    .order('checked_at', { ascending: false })
    .limit(25);
  if (error) throw error;
  return data || [];
}
