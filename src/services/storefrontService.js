import { requireSupabase } from '../lib/supabase';

export function getEffectivePrice(item) {
  if (!item) return 0;
  const now = Date.now();
  const hasPromo =
    item.promo_price !== null &&
    item.promo_price !== undefined &&
    (!item.promo_start_at || new Date(item.promo_start_at).getTime() <= now) &&
    (!item.promo_end_at || new Date(item.promo_end_at).getTime() >= now);
  return Number(hasPromo ? item.promo_price : item.selling_price ?? 0);
}

export function getDisplayPricing(product) {
  if (!product) return { price: 0, mrp: null, discountPct: 0, discountAmount: 0 };
  const activeVariants = (product.variants || []).filter((v) => v.status === 'active');
  const source = product.has_variants && activeVariants.length > 0 ? activeVariants[0] : product;
  const price = getEffectivePrice(source);
  const mrp = source.mrp ? Number(source.mrp) : null;
  const discountAmount = mrp && mrp > price ? Number((mrp - price).toFixed(2)) : 0;
  const discountPct = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return { price, mrp, discountPct, discountAmount };
}

export async function getPublicStoreConfig() {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('get_public_store_config');
  if (error) throw error;
  return data || { store_name: 'Yuva Mart', tagline: 'Shop Smart. Live Better.', currency_symbol: '₹' };
}

export async function listPublicCategories() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('categories')
    .select('id, parent_id, name, slug, description, image_path, display_order')
    .eq('status', 'active')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listPublicBrands() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('brands')
    .select('id, name, slug, logo_path, description')
    .eq('status', 'active')
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listActiveBanners() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('banners')
    .select('*')
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listActivePromotionsAndCoupons() {
  const sb = requireSupabase();
  const [promosRes, couponsRes] = await Promise.all([
    sb.from('promotions').select('*').eq('status', 'active').order('created_at', { ascending: false }),
    sb.rpc('get_public_active_coupons'),
  ]);
  if (promosRes.error) throw promosRes.error;
  if (couponsRes.error) throw couponsRes.error;
  return {
    promotions: promosRes.data || [],
    coupons: couponsRes.data || [],
  };
}

export async function enrichProductsWithPublicMeta(products) {
  if (!products || products.length === 0) return [];
  const sb = requireSupabase();
  const ids = products.map((p) => p.id);

  const [availRes, ratingRes] = await Promise.all([
    sb.rpc('get_public_product_availability', { p_product_ids: ids }),
    sb.rpc('get_public_product_ratings', { p_product_ids: ids }),
  ]);

  const availMap = new Map();
  for (const row of availRes.data || []) {
    if (!availMap.has(row.product_id)) availMap.set(row.product_id, []);
    availMap.get(row.product_id).push(row);
  }

  const ratingMap = new Map((ratingRes.data || []).map((r) => [r.product_id, r]));

  return products.map((p) => {
    const availRows = availMap.get(p.id) || [];
    const anyPurchasable = availRows.some((r) => r.is_purchasable);
    const primaryAvail =
      availRows.find((r) => r.availability_status === 'in_stock')?.availability_status ||
      availRows.find((r) => r.availability_status === 'low_stock')?.availability_status ||
      availRows[0]?.availability_status ||
      'unverified';
    const ratingInfo = ratingMap.get(p.id);
    return {
      ...p,
      availability_status: primaryAvail,
      is_purchasable: anyPurchasable,
      availability_rows: availRows,
      average_rating: ratingInfo ? Number(ratingInfo.average_rating) : null,
      review_count: ratingInfo ? Number(ratingInfo.review_count) : 0,
    };
  });
}

export async function listStorefrontProducts({
  search = '',
  categoryIds = [],
  brandIds = [],
  minPrice = '',
  maxPrice = '',
  minRating = '',
  availability = '',
  attributeFilter = '',
  sortBy = 'newest',
  page = 1,
  pageSize = 20,
} = {}) {
  const sb = requireSupabase();
  const safeSearch = search.trim().replace(/[(),%]/g, ' ').trim();
  let searchBrandIds = [];
  if (safeSearch) {
    const { data: matchedBrands } = await sb
      .from('brands')
      .select('id')
      .eq('status', 'active')
      .ilike('name', `%${safeSearch}%`)
      .limit(25);
    searchBrandIds = (matchedBrands || []).map((b) => b.id);
  }

  let query = sb
    .from('products')
    .select(
      `
      id, name, slug, sku, short_description, mrp, selling_price, promo_price, promo_start_at, promo_end_at, has_variants, created_at,
      brand:brands(id, name, slug),
      category:categories(id, name, slug, parent_id),
      images:product_images(id, variant_id, storage_path, alt_text, is_primary, sort_order),
      variants:product_variants(id, title, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, status)
    `,
      { count: 'exact' }
    )
    .eq('status', 'active');

  if (safeSearch) {
    const orClauses = [
      `name.ilike.%${safeSearch}%`,
      `short_description.ilike.%${safeSearch}%`,
      `description.ilike.%${safeSearch}%`,
      `sku.ilike.%${safeSearch}%`,
    ];
    if (searchBrandIds.length > 0) {
      orClauses.push(`brand_id.in.(${searchBrandIds.join(',')})`);
    }
    query = query.or(orClauses.join(','));
  }
  if (categoryIds.length > 0) {
    query = query.in('category_id', categoryIds);
  }
  if (brandIds.length > 0) {
    query = query.in('brand_id', brandIds);
  }
  if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
    query = query.gte('selling_price', Number(minPrice));
  }
  if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
    query = query.lte('selling_price', Number(maxPrice));
  }

  if (sortBy === 'price_asc') {
    query = query.order('selling_price', { ascending: true, nullsFirst: false });
  } else if (sortBy === 'price_desc') {
    query = query.order('selling_price', { ascending: false, nullsFirst: false });
  } else {
    query = query.order('created_at', { ascending: false });
  }

  const needsPostFiltering = Boolean(
    attributeFilter.trim() ||
      availability === 'in_stock' ||
      (minRating !== '' && !Number.isNaN(Number(minRating))) ||
      sortBy === 'discount' ||
      sortBy === 'rating' ||
      sortBy === 'popularity'
  );

  const from = (page - 1) * pageSize;
  const { data, count, error } = needsPostFiltering
    ? await query.range(0, 499)
    : await query.range(from, from + pageSize - 1);
  if (error) throw error;

  let enriched = await enrichProductsWithPublicMeta(data || []);

  if (attributeFilter.trim()) {
    const attrLower = attributeFilter.trim().toLowerCase();
    enriched = enriched.filter((p) =>
      (p.variants || []).some((v) => String(v.title || '').toLowerCase().includes(attrLower))
    );
  }
  if (availability === 'in_stock') {
    enriched = enriched.filter((p) => p.is_purchasable);
  }
  if (minRating !== '' && !Number.isNaN(Number(minRating))) {
    enriched = enriched.filter((p) => p.average_rating !== null && p.average_rating >= Number(minRating));
  }

  if (sortBy === 'discount') {
    enriched.sort((a, b) => getDisplayPricing(b).discountPct - getDisplayPricing(a).discountPct);
  } else if (sortBy === 'rating') {
    enriched.sort((a, b) => (b.average_rating || 0) - (a.average_rating || 0));
  } else if (sortBy === 'popularity') {
    enriched.sort((a, b) => (b.review_count || 0) - (a.review_count || 0));
  }

  if (needsPostFiltering) {
    const totalFiltered = enriched.length;
    return { rows: enriched.slice(from, from + pageSize), count: totalFiltered };
  }

  return { rows: enriched, count: count || 0 };
}

export async function searchProductSuggestions(term) {
  const q = term.trim();
  if (q.length < 2) return { products: [], brands: [], categories: [] };
  const sb = requireSupabase();

  const [prodRes, brandRes, catRes] = await Promise.all([
    sb
      .from('products')
      .select('id, name, slug, selling_price, promo_price, images:product_images(storage_path, is_primary)')
      .eq('status', 'active')
      .ilike('name', `%${q}%`)
      .limit(6),
    sb.from('brands').select('id, name, slug').eq('status', 'active').ilike('name', `%${q}%`).limit(4),
    sb.from('categories').select('id, name, slug').eq('status', 'active').ilike('name', `%${q}%`).limit(4),
  ]);

  return {
    products: prodRes.data || [],
    brands: brandRes.data || [],
    categories: catRes.data || [],
  };
}

export async function getStorefrontProductBySlug(slug) {
  const sb = requireSupabase();
  const { data: product, error } = await sb
    .from('products')
    .select(
      `
      *,
      brand:brands(id, name, slug, description),
      category:categories(id, name, slug, parent_id),
      images:product_images(*),
      options:product_options(*, values:product_option_values(*)),
      variants:product_variants(*, option_links:variant_option_values(option_value_id))
    `
    )
    .eq('slug', slug)
    .eq('status', 'active')
    .single();

  if (error) throw error;

  product.images = (product.images || []).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  product.variants = (product.variants || []).filter((v) => v.status === 'active');

  const [enrichedList, reviewsRes, relatedRes] = await Promise.all([
    enrichProductsWithPublicMeta([product]),
    sb
      .from('product_reviews')
      .select('id, rating, title, comment, is_verified_purchase, created_at, moderation_status')
      .eq('product_id', product.id)
      .order('created_at', { ascending: false })
      .limit(30),
    sb
      .from('products')
      .select(
        `
        id, name, slug, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, has_variants,
        brand:brands(id, name, slug),
        category:categories(id, name, slug),
        images:product_images(id, storage_path, is_primary, sort_order),
        variants:product_variants(id, title, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, status)
      `
      )
      .eq('status', 'active')
      .eq('category_id', product.category_id)
      .neq('id', product.id)
      .limit(4),
  ]);

  const relatedEnriched = await enrichProductsWithPublicMeta(relatedRes.data || []);
  return {
    product: enrichedList[0],
    reviews: reviewsRes.data || [],
    relatedProducts: relatedEnriched,
  };
}

export async function fetchCartHydratedProducts(cartItems) {
  if (!cartItems || cartItems.length === 0) return [];
  const sb = requireSupabase();
  const productIds = [...new Set(cartItems.map((i) => i.product_id))];
  const { data, error } = await sb
    .from('products')
    .select(
      `
      id, name, slug, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, has_variants, status,
      brand:brands(id, name),
      images:product_images(id, variant_id, storage_path, is_primary, sort_order),
      variants:product_variants(id, title, sku, mrp, selling_price, promo_price, promo_start_at, promo_end_at, status)
    `
    )
    .in('id', productIds)
    .eq('status', 'active');
  if (error) throw error;
  return enrichProductsWithPublicMeta(data || []);
}

export async function checkPincodeServiceability(pincode) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('check_pincode_serviceability', { p_pincode: pincode });
  if (error) throw error;
  return data;
}

export async function calculateCheckoutQuote({
  items,
  couponCode = '',
  pincode = '',
  shippingState = '',
  paymentMethod = '',
}) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('validate_coupon_and_calculate_quote', {
    p_items: items.map((i) => ({
      product_id: i.product_id,
      variant_id: i.variant_id || null,
      quantity: i.quantity,
    })),
    p_coupon_code: couponCode?.trim() || null,
    p_pincode: pincode?.trim() || null,
    p_shipping_state: shippingState?.trim() || null,
    p_payment_method: paymentMethod?.trim() || null,
  });
  if (error) throw error;
  return data;
}

export async function placeCustomerOrder({
  items,
  shippingAddress,
  customerName,
  customerEmail,
  customerPhone,
  couponCode = '',
  notes = '',
  idempotencyKey = null,
  paymentMode = 'DEMO',
  paymentMethod = null,
  demoStatus = 'demo_success',
  demoTxnRef = null,
}) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('place_customer_order', {
    p_items: items.map((i) => ({
      product_id: i.product_id,
      variant_id: i.variant_id || null,
      quantity: i.quantity,
    })),
    p_shipping_address: shippingAddress,
    p_customer_name: customerName,
    p_customer_email: customerEmail,
    p_customer_phone: customerPhone,
    p_coupon_code: couponCode?.trim() || null,
    p_notes: notes?.trim() || null,
    p_idempotency_key: idempotencyKey || null,
    p_payment_mode: paymentMode || 'DEMO',
    p_payment_method: paymentMethod || null,
    p_demo_status: demoStatus || 'demo_success',
    p_demo_txn_ref: demoTxnRef || null,
  });
  if (error) throw error;
  return data;
}

export async function listCustomerAddresses(customerId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('customer_addresses')
    .select('*')
    .eq('customer_id', customerId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveCustomerAddress(customerId, payload) {
  const sb = requireSupabase();
  if (payload.is_default) {
    await sb
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', customerId)
      .eq('is_default', true);
  }
  const body = {
    customer_id: customerId,
    label: payload.label?.trim() || 'Home',
    recipient_name: payload.recipient_name.trim(),
    phone: payload.phone.trim(),
    address_line1: payload.address_line1.trim(),
    address_line2: payload.address_line2?.trim() || null,
    city: payload.city.trim(),
    district: payload.district?.trim() || null,
    state: payload.state.trim() || 'Karnataka',
    pincode: payload.pincode.trim(),
    is_default: Boolean(payload.is_default),
  };

  const res = payload.id
    ? await sb.from('customer_addresses').update(body).eq('id', payload.id).select().single()
    : await sb.from('customer_addresses').insert(body).select().single();
  if (res.error) throw res.error;
  return res.data;
}

export async function deleteCustomerAddress(id) {
  const sb = requireSupabase();
  const { error } = await sb.from('customer_addresses').delete().eq('id', id);
  if (error) throw error;
}

export async function listCustomerOrders() {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('orders')
    .select(
      `
      id, order_number, placed_at, order_status, payment_status, payment_mode, payment_method, grand_total_amount,
      items:order_items(id, product_name_snapshot, variant_title_snapshot, quantity, line_total_amount)
    `
    )
    .order('placed_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function getCustomerOrderDetail(orderId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('orders')
    .select(
      `
      *,
      items:order_items(id, product_id, product_name_snapshot, variant_title_snapshot, brand_name_snapshot, sku_snapshot, mrp_snapshot, unit_selling_price_snapshot, tax_amount_snapshot, quantity, line_total_amount),
      status_history:order_status_history(id, previous_status, new_status, reason, created_at),
      requests:order_requests(id, request_type, status, reason, resolution_notes, created_at),
      shipments:shipments(id, courier_name, tracking_number, tracking_url, shipment_status, dispatched_at, delivered_at, events:shipment_tracking_events(id, status_label, location, description, event_at))
    `
    )
    .eq('id', orderId)
    .single();
  if (error) throw error;
  return data;
}

export async function lookupGuestOrder(orderNumber, contact) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('lookup_guest_order', {
    p_order_number: orderNumber.trim(),
    p_contact: contact.trim(),
  });
  if (error) throw error;
  return data;
}

export async function submitCustomerOrderRequest({ orderId, requestType, reason }) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('submit_customer_order_request', {
    p_order_id: orderId,
    p_request_type: requestType,
    p_reason: reason.trim(),
  });
  if (error) throw error;
  return data;
}

export async function submitProductReview({ productId, rating, title, comment }) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('submit_product_review', {
    p_product_id: productId,
    p_rating: Number(rating),
    p_title: title?.trim() || null,
    p_comment: comment?.trim() || null,
  });
  if (error) throw error;
  return data;
}

export async function listCustomerOwnReviews(customerId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('product_reviews')
    .select('*, product:products(id, name, slug)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function submitSupportRequest({ customerId = null, orderNumber = '', name, email, phone = '', subject, message }) {
  const sb = requireSupabase();
  const { error } = await sb.from('support_requests').insert({
    customer_id: customerId || null,
    order_number: orderNumber?.trim() || null,
    name: name.trim(),
    email: email.trim(),
    phone: phone?.trim() || null,
    subject: subject.trim(),
    message: message.trim(),
    status: 'open',
  });
  if (error) throw error;
}

export async function getOrderPaymentStatus(orderId, orderNumber = null) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('get_order_payment_status', {
    p_order_id: orderId,
    p_order_number: orderNumber || null,
  });
  if (error) throw error;
  return data;
}

export async function getOrderInvoice(orderId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('invoices')
    .select('*, items:invoice_items(*)')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function subscribeNewsletter(email) {
  const sb = requireSupabase();
  const { error } = await sb.from('newsletter_subscribers').insert({
    email: email.trim().toLowerCase(),
    consent_accepted: true,
    is_active: true,
  });
  if (error) {
    if (error.code === '23505') {
      throw new Error('This email is already subscribed.');
    }
    throw error;
  }
}
