import { requireSupabase } from '../lib/supabase';
import { logAuditEvent } from '../lib/audit';

export async function listPromotions() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('promotions')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function savePromotion(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    name: payload.name.trim(),
    slug: payload.slug.trim(),
    promotion_type: payload.promotion_type || 'campaign',
    description: payload.description?.trim() || null,
    discount_type: payload.discount_type || null,
    discount_value:
      payload.discount_value === '' || payload.discount_value === null
        ? null
        : Number(payload.discount_value),
    starts_at: payload.starts_at || null,
    ends_at: payload.ends_at || null,
    status: payload.status || 'draft',
  };

  const res = isUpdate
    ? await sb.from('promotions').update(body).eq('id', payload.id).select().single()
    : await sb.from('promotions').insert(body).select().single();

  if (res.error) throw res.error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'promotion.update' : 'promotion.create',
    entityTable: 'promotions',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} promotion "${res.data.name}"`,
  });
  return res.data;
}

export async function deletePromotion(promo, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('promotions').delete().eq('id', promo.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'promotion.delete',
    entityTable: 'promotions',
    entityId: promo.id,
    summary: `Deleted promotion "${promo.name}"`,
  });
}

export async function listCoupons() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('coupons')
    .select(
      `
      *,
      promotion:promotions(id, name),
      eligibilities:coupon_eligibilities(
        id,
        product:products(id, name),
        category:categories(id, name),
        brand:brands(id, name)
      )
    `
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveCoupon(payload, eligibilityTarget, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    promotion_id: payload.promotion_id || null,
    code: payload.code.trim().toUpperCase(),
    description: payload.description?.trim() || null,
    discount_type: payload.discount_type,
    discount_value: Number(payload.discount_value),
    min_order_amount:
      payload.min_order_amount === '' || payload.min_order_amount === null
        ? null
        : Number(payload.min_order_amount),
    max_discount_amount:
      payload.max_discount_amount === '' || payload.max_discount_amount === null
        ? null
        : Number(payload.max_discount_amount),
    usage_limit:
      payload.usage_limit === '' || payload.usage_limit === null
        ? null
        : Number(payload.usage_limit),
    per_customer_limit:
      payload.per_customer_limit === '' || payload.per_customer_limit === null
        ? null
        : Number(payload.per_customer_limit),
    starts_at: payload.starts_at || null,
    ends_at: payload.ends_at || null,
    status: payload.status || 'draft',
  };

  const res = isUpdate
    ? await sb.from('coupons').update(body).eq('id', payload.id).select().single()
    : await sb.from('coupons').insert(body).select().single();

  if (res.error) throw res.error;

  if (eligibilityTarget?.type && eligibilityTarget?.targetId) {
    const eligPayload = {
      coupon_id: res.data.id,
      product_id: eligibilityTarget.type === 'product' ? eligibilityTarget.targetId : null,
      category_id: eligibilityTarget.type === 'category' ? eligibilityTarget.targetId : null,
      brand_id: eligibilityTarget.type === 'brand' ? eligibilityTarget.targetId : null,
    };
    await sb.from('coupon_eligibilities').insert(eligPayload);
  }

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'coupon.update' : 'coupon.create',
    entityTable: 'coupons',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} coupon "${res.data.code}"`,
  });
  return res.data;
}

export async function removeCouponEligibility(eligId) {
  const sb = requireSupabase();
  const { error } = await sb.from('coupon_eligibilities').delete().eq('id', eligId);
  if (error) throw error;
}

export async function deleteCoupon(coupon, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('coupons').delete().eq('id', coupon.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'coupon.delete',
    entityTable: 'coupons',
    entityId: coupon.id,
    summary: `Deleted coupon "${coupon.code}"`,
  });
}
