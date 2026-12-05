import { requireSupabase } from '../lib/supabase';
import { logAuditEvent } from '../lib/audit';

export async function listPricingItems({ search = '', page = 1, pageSize = 20 } = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('products')
    .select(
      `
      id, name, sku, status, has_variants, mrp, selling_price, promo_price, promo_start_at, promo_end_at,
      brand:brands(name),
      variants:product_variants(id, sku, title, mrp, selling_price, promo_price, promo_start_at, promo_end_at, status),
      supplier_links:supplier_products(id, wholesale_cost, availability_status, supplier:suppliers(display_name), variant_id)
    `,
      { count: 'exact' }
    )
    .neq('status', 'archived')
    .order('updated_at', { ascending: false });

  if (search) query = query.or(`name.ilike.%${search}%,sku.ilike.%${search}%`);
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function updateProductOrVariantPricing({
  targetType, // 'product' | 'variant'
  productId,
  variantId = null,
  previous,
  next,
  reason,
  actor,
}) {
  const sb = requireSupabase();
  const table = targetType === 'variant' ? 'product_variants' : 'products';
  const id = targetType === 'variant' ? variantId : productId;

  const updateBody = {
    mrp: next.mrp === '' || next.mrp === null ? null : Number(next.mrp),
    selling_price: Number(next.selling_price),
    promo_price: next.promo_price === '' || next.promo_price === null ? null : Number(next.promo_price),
    promo_start_at: next.promo_start_at || null,
    promo_end_at: next.promo_end_at || null,
  };

  const { data, error } = await sb.from(table).update(updateBody).eq('id', id).select().single();
  if (error) throw error;

  await sb.from('price_history').insert({
    product_id: productId,
    variant_id: variantId,
    old_mrp: previous.mrp ?? null,
    new_mrp: updateBody.mrp,
    old_selling_price: previous.selling_price ?? null,
    new_selling_price: updateBody.selling_price,
    old_promo_price: previous.promo_price ?? null,
    new_promo_price: updateBody.promo_price,
    currency: 'INR',
    reason: reason?.trim() || 'Admin pricing update',
    changed_by: actor?.id || null,
  });

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'pricing.update',
    entityTable: table,
    entityId: id,
    summary: `Updated pricing to INR ${updateBody.selling_price}`,
    metadata: { reason: reason || null },
  });

  return data;
}

export async function listPriceHistory(limit = 30) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('price_history')
    .select(
      `
      *,
      product:products(name, sku),
      variant:product_variants(title, sku),
      actor:admin_profiles(email, full_name)
    `
    )
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}
