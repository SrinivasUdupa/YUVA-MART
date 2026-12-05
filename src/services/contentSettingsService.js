import { requireSupabase } from '../lib/supabase';
import { logAuditEvent } from '../lib/audit';

/* ======================== BANNERS ======================== */
export async function listBanners() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('banners')
    .select('*')
    .order('slot', { ascending: true })
    .order('display_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveBanner(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    slot: payload.slot || 'homepage_hero',
    title: payload.title.trim(),
    subtitle: payload.subtitle?.trim() || null,
    image_path: payload.image_path?.trim() || null,
    cta_label: payload.cta_label?.trim() || null,
    cta_url: payload.cta_url?.trim() || null,
    display_order: Number(payload.display_order || 0),
    starts_at: payload.starts_at || null,
    ends_at: payload.ends_at || null,
    is_active: Boolean(payload.is_active),
  };

  const res = isUpdate
    ? await sb.from('banners').update(body).eq('id', payload.id).select().single()
    : await sb.from('banners').insert(body).select().single();
  if (res.error) throw res.error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'banner.update' : 'banner.create',
    entityTable: 'banners',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} banner "${res.data.title}"`,
  });
  return res.data;
}

export async function deleteBanner(banner, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('banners').delete().eq('id', banner.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'banner.delete',
    entityTable: 'banners',
    entityId: banner.id,
    summary: `Deleted banner "${banner.title}"`,
  });
}

/* ======================== STORE, TAX, INVOICE & SHIPPING SETTINGS ======================== */
export async function getStoreAndInvoiceSettings() {
  const sb = requireSupabase();
  const [storeRes, invRes] = await Promise.all([
    sb.from('store_settings').select('*').limit(1).maybeSingle(),
    sb.from('invoice_settings').select('*').limit(1).maybeSingle(),
  ]);
  if (storeRes.error) throw storeRes.error;
  if (invRes.error) throw invRes.error;
  return { store: storeRes.data, invoice: invRes.data };
}

export async function updateStoreSettings(id, payload, actor) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('store_settings')
    .update({
      store_name: payload.store_name.trim(),
      tagline: payload.tagline.trim(),
      support_email: payload.support_email?.trim() || null,
      support_phone: payload.support_phone?.trim() || null,
      business_address: payload.business_address?.trim() || null,
      timezone: payload.timezone?.trim() || null,
      updated_by: actor?.id || null,
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'store_settings.update',
    entityTable: 'store_settings',
    entityId: id,
    summary: 'Updated store settings',
  });
  return data;
}

export async function getTaxFoundationData() {
  const sb = requireSupabase();
  const [settingsRes, catsRes, ratesRes] = await Promise.all([
    sb.from('tax_settings').select('*').limit(1).maybeSingle(),
    sb.from('tax_categories').select('*').order('name'),
    sb.from('tax_rates').select('*, category:tax_categories(name)').order('effective_from', { ascending: false }),
  ]);
  if (settingsRes.error) throw settingsRes.error;
  if (catsRes.error) throw catsRes.error;
  if (ratesRes.error) throw ratesRes.error;
  return {
    settings: settingsRes.data,
    categories: catsRes.data || [],
    rates: ratesRes.data || [],
  };
}

export async function updateTaxSettings(id, payload, actor) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('tax_settings')
    .update({
      registration_status: payload.registration_status,
      legal_business_name: payload.legal_business_name?.trim() || null,
      trade_name: payload.trade_name?.trim() || null,
      gstin: payload.gstin?.trim() || null,
      business_state: payload.business_state?.trim() || null,
      business_state_code: payload.business_state_code?.trim() || null,
      tax_professional_verified: Boolean(payload.tax_professional_verified),
      is_tax_configured: Boolean(payload.is_tax_configured),
      notes: payload.notes?.trim() || null,
      updated_by: actor?.id || null,
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'tax_settings.update',
    entityTable: 'tax_settings',
    entityId: id,
    summary: `Updated tax settings (${data.registration_status})`,
  });
  return data;
}

export async function getShippingFoundationData() {
  const sb = requireSupabase();
  const [settingsRes, pinsRes] = await Promise.all([
    sb.from('shipping_settings').select('*').limit(1).maybeSingle(),
    sb.from('serviceable_pincodes').select('*').order('pincode', { ascending: true }).limit(100),
  ]);
  if (settingsRes.error) throw settingsRes.error;
  if (pinsRes.error) throw pinsRes.error;
  return {
    settings: settingsRes.data,
    pincodes: pinsRes.data || [],
  };
}

export async function saveServiceablePincode(payload, actor) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('serviceable_pincodes')
    .insert({
      pincode: payload.pincode.trim(),
      area_name: payload.area_name?.trim() || null,
      city: payload.city?.trim() || null,
      district: payload.district?.trim() || null,
      state: payload.state?.trim() || 'Karnataka',
      delivery_charge_override:
        payload.delivery_charge_override === '' || payload.delivery_charge_override === null
          ? null
          : Number(payload.delivery_charge_override),
      estimated_days_label: payload.estimated_days_label?.trim() || null,
      is_serviceable: Boolean(payload.is_serviceable),
      notes: payload.notes?.trim() || null,
    })
    .select()
    .single();
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'pincode.create',
    entityTable: 'serviceable_pincodes',
    entityId: data.id,
    summary: `Added PIN code ${data.pincode} (${data.city || 'Karnataka'})`,
  });
  return data;
}

export async function deleteServiceablePincode(pin, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('serviceable_pincodes').delete().eq('id', pin.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'pincode.delete',
    entityTable: 'serviceable_pincodes',
    entityId: pin.id,
    summary: `Removed PIN code ${pin.pincode}`,
  });
}

/* ======================== LOGS & STAFF FOUNDATION ======================== */
export async function listNotificationLogs({ page = 1, pageSize = 25 } = {}) {
  const sb = requireSupabase();
  const from = (page - 1) * pageSize;
  const { data, count, error } = await sb
    .from('notification_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function listAuditLogs({ search = '', entityTable = '', page = 1, pageSize = 25 } = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (search) query = query.or(`summary.ilike.%${search}%,action.ilike.%${search}%,actor_email.ilike.%${search}%`);
  if (entityTable) query = query.eq('entity_table', entityTable);
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function listRolesAndAdmins() {
  const sb = requireSupabase();
  const [rolesRes, adminsRes] = await Promise.all([
    sb
      .from('roles')
      .select('*, role_permissions(permission:permissions(code, module, description))')
      .order('is_active', { ascending: false })
      .order('name'),
    sb
      .from('admin_profiles')
      .select('id, email, full_name, is_active, created_at, user_roles!user_roles_user_id_fkey(is_active, role:roles(code, name))')
      .order('created_at', { ascending: true }),
  ]);
  if (rolesRes.error) throw rolesRes.error;
  if (adminsRes.error) throw adminsRes.error;
  return { roles: rolesRes.data || [], admins: adminsRes.data || [] };
}
