import { requireSupabase } from '../lib/supabase';
import { logAuditEvent } from '../lib/audit';
import { STORAGE_BUCKET_PRODUCT_IMAGES } from '../lib/constants';

/* ======================== BRANDS ======================== */
export async function listBrands({ search = '', status = '', page = 1, pageSize = 20 } = {}) {
  const sb = requireSupabase();
  let query = sb.from('brands').select('*', { count: 'exact' }).order('name', { ascending: true });
  if (search) query = query.or(`name.ilike.%${search}%,slug.ilike.%${search}%`);
  if (status) query = query.eq('status', status);
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function listActiveBrands() {
  const sb = requireSupabase();
  const { data, error } = await sb.from('brands').select('id, name, slug').order('name');
  if (error) throw error;
  return data || [];
}

export async function saveBrand(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    name: payload.name.trim(),
    slug: payload.slug.trim(),
    description: payload.description?.trim() || null,
    website_url: payload.website_url?.trim() || null,
    logo_path: payload.logo_path?.trim() || null,
    status: payload.status || 'active',
  };

  const res = isUpdate
    ? await sb.from('brands').update(body).eq('id', payload.id).select().single()
    : await sb.from('brands').insert(body).select().single();

  if (res.error) throw res.error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'brand.update' : 'brand.create',
    entityTable: 'brands',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} brand "${res.data.name}"`,
  });
  return res.data;
}

export async function deleteBrand(brand, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('brands').delete().eq('id', brand.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'brand.delete',
    entityTable: 'brands',
    entityId: brand.id,
    summary: `Deleted brand "${brand.name}"`,
  });
}

/* ======================== CATEGORIES ======================== */
export async function listAllCategories() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('categories')
    .select('*')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveCategory(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    parent_id: payload.parent_id || null,
    name: payload.name.trim(),
    slug: payload.slug.trim(),
    description: payload.description?.trim() || null,
    image_path: payload.image_path?.trim() || null,
    display_order: Number(payload.display_order || 0),
    status: payload.status || 'active',
  };

  const res = isUpdate
    ? await sb.from('categories').update(body).eq('id', payload.id).select().single()
    : await sb.from('categories').insert(body).select().single();

  if (res.error) throw res.error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'category.update' : 'category.create',
    entityTable: 'categories',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} category "${res.data.name}"`,
  });
  return res.data;
}

export async function deleteCategory(cat, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('categories').delete().eq('id', cat.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'category.delete',
    entityTable: 'categories',
    entityId: cat.id,
    summary: `Deleted category "${cat.name}"`,
  });
}

/* ======================== PRODUCTS ======================== */
export async function listProducts({
  search = '',
  status = '',
  categoryId = '',
  brandId = '',
  page = 1,
  pageSize = 20,
  sortBy = 'created_at',
  sortDir = 'desc',
} = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('products')
    .select(
      `
      *,
      brand:brands(id, name),
      category:categories(id, name, parent_id),
      images:product_images(id, storage_path, is_primary),
      variants:product_variants(id, sku, selling_price, status)
    `,
      { count: 'exact' }
    )
    .order(sortBy, { ascending: sortDir === 'asc' });

  if (search) query = query.or(`name.ilike.%${search}%,sku.ilike.%${search}%,slug.ilike.%${search}%`);
  if (status) query = query.eq('status', status);
  if (categoryId) query = query.eq('category_id', categoryId);
  if (brandId) query = query.eq('brand_id', brandId);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function getProductDetail(id) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('products')
    .select(
      `
      *,
      brand:brands(id, name),
      category:categories(id, name, parent_id),
      images:product_images(*),
      options:product_options(
        *,
        values:product_option_values(*)
      ),
      variants:product_variants(
        *,
        option_links:variant_option_values(option_value_id)
      )
    `
    )
    .eq('id', id)
    .single();

  if (error) throw error;
  if (data?.images) {
    data.images.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }
  return data;
}

export async function saveProduct(payload, actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    brand_id: payload.brand_id,
    category_id: payload.category_id,
    tax_category_id: payload.tax_category_id || null,
    name: payload.name.trim(),
    slug: payload.slug.trim(),
    sku: payload.sku.trim(),
    short_description: payload.short_description?.trim() || null,
    description: payload.description?.trim() || null,
    status: payload.status || 'draft',
    has_variants: Boolean(payload.has_variants),
    mrp: payload.mrp === '' || payload.mrp === null ? null : Number(payload.mrp),
    selling_price:
      payload.selling_price === '' || payload.selling_price === null
        ? null
        : Number(payload.selling_price),
    promo_price:
      payload.promo_price === '' || payload.promo_price === null
        ? null
        : Number(payload.promo_price),
    promo_start_at: payload.promo_start_at || null,
    promo_end_at: payload.promo_end_at || null,
    weight_grams: payload.weight_grams === '' || payload.weight_grams === null ? null : Number(payload.weight_grams),
    length_cm: payload.length_cm === '' || payload.length_cm === null ? null : Number(payload.length_cm),
    width_cm: payload.width_cm === '' || payload.width_cm === null ? null : Number(payload.width_cm),
    height_cm: payload.height_cm === '' || payload.height_cm === null ? null : Number(payload.height_cm),
    warranty_info: payload.warranty_info?.trim() || null,
    return_info: payload.return_info?.trim() || null,
    updated_by: actor?.id || null,
  };
  if (!isUpdate) body.created_by = actor?.id || null;

  const res = isUpdate
    ? await sb.from('products').update(body).eq('id', payload.id).select().single()
    : await sb.from('products').insert(body).select().single();

  if (res.error) throw res.error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'product.update' : 'product.create',
    entityTable: 'products',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} product "${res.data.name}" (${res.data.sku})`,
  });
  return res.data;
}

export async function updateProductStatus(product, nextStatus, actor) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('products')
    .update({ status: nextStatus, updated_by: actor?.id || null })
    .eq('id', product.id)
    .select()
    .single();
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: nextStatus === 'active' ? 'product.publish' : 'product.unpublish',
    entityTable: 'products',
    entityId: product.id,
    summary: `Changed status of "${product.name}" (${product.sku}) to ${nextStatus}`,
  });
  return data;
}

export async function deleteProduct(product, actor) {
  const sb = requireSupabase();
  // Collect storage paths before deleting product row
  const { data: imgs } = await sb
    .from('product_images')
    .select('storage_path')
    .eq('product_id', product.id);

  const { error } = await sb.from('products').delete().eq('id', product.id);
  if (error) throw error;

  const paths = (imgs || []).map((i) => i.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await sb.storage.from(STORAGE_BUCKET_PRODUCT_IMAGES).remove(paths);
  }

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'product.delete',
    entityTable: 'products',
    entityId: product.id,
    summary: `Deleted product "${product.name}" (${product.sku})`,
  });
}

/* ======================== PRODUCT IMAGES ======================== */
export async function addProductImage(productId, imgPayload) {
  const sb = requireSupabase();
  if (imgPayload.is_primary) {
    await sb
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', productId)
      .eq('is_primary', true);
  }
  const { data, error } = await sb
    .from('product_images')
    .insert({ product_id: productId, ...imgPayload })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setPrimaryProductImage(productId, imageId) {
  const sb = requireSupabase();
  const { error: resetErr } = await sb
    .from('product_images')
    .update({ is_primary: false })
    .eq('product_id', productId)
    .eq('is_primary', true);
  if (resetErr) throw resetErr;

  const { error } = await sb
    .from('product_images')
    .update({ is_primary: true })
    .eq('id', imageId);
  if (error) throw error;
}

export async function swapProductImageOrder(imgA, imgB) {
  const sb = requireSupabase();
  const { error: err1 } = await sb
    .from('product_images')
    .update({ sort_order: imgB.sort_order })
    .eq('id', imgA.id);
  if (err1) throw err1;
  const { error: err2 } = await sb
    .from('product_images')
    .update({ sort_order: imgA.sort_order })
    .eq('id', imgB.id);
  if (err2) throw err2;
}

export async function deleteProductImage(img) {
  const sb = requireSupabase();
  const { error } = await sb.from('product_images').delete().eq('id', img.id);
  if (error) throw error;
  if (img.storage_path) {
    await sb.storage.from(STORAGE_BUCKET_PRODUCT_IMAGES).remove([img.storage_path]);
  }
}

/* ======================== OPTIONS & VARIANTS ======================== */
export async function createProductOption(productId, name, valuesCsv) {
  const sb = requireSupabase();
  const { data: opt, error: optErr } = await sb
    .from('product_options')
    .insert({ product_id: productId, name: name.trim() })
    .select()
    .single();
  if (optErr) throw optErr;

  const values = valuesCsv
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

  if (values.length > 0) {
    const { error: valErr } = await sb.from('product_option_values').insert(
      values.map((value, idx) => ({
        option_id: opt.id,
        value,
        display_order: idx,
      }))
    );
    if (valErr) throw valErr;
  }
  return opt;
}

export async function deleteProductOption(optionId) {
  const sb = requireSupabase();
  const { error } = await sb.from('product_options').delete().eq('id', optionId);
  if (error) throw error;
}

export async function saveProductVariant(productId, payload, selectedOptionValueIds = [], actor) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    product_id: productId,
    sku: payload.sku.trim(),
    title: payload.title.trim(),
    option_signature: payload.option_signature,
    mrp: payload.mrp === '' || payload.mrp === null ? null : Number(payload.mrp),
    selling_price: Number(payload.selling_price),
    promo_price:
      payload.promo_price === '' || payload.promo_price === null ? null : Number(payload.promo_price),
    weight_grams:
      payload.weight_grams === '' || payload.weight_grams === null ? null : Number(payload.weight_grams),
    status: payload.status || 'active',
  };

  const res = isUpdate
    ? await sb.from('product_variants').update(body).eq('id', payload.id).select().single()
    : await sb.from('product_variants').insert(body).select().single();

  if (res.error) throw res.error;

  if (!isUpdate && selectedOptionValueIds.length > 0) {
    const { error: linkErr } = await sb.from('variant_option_values').insert(
      selectedOptionValueIds.map((ovId) => ({
        variant_id: res.data.id,
        option_value_id: ovId,
      }))
    );
    if (linkErr) throw linkErr;
  }

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'variant.update' : 'variant.create',
    entityTable: 'product_variants',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} variant "${res.data.title}" (${res.data.sku})`,
  });
  return res.data;
}

export async function deleteProductVariant(variant, actor) {
  const sb = requireSupabase();
  const { error } = await sb.from('product_variants').delete().eq('id', variant.id);
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'variant.delete',
    entityTable: 'product_variants',
    entityId: variant.id,
    summary: `Deleted variant "${variant.title}" (${variant.sku})`,
  });
}
