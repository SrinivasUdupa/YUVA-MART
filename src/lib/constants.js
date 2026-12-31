export const BRAND = {
  name: 'Yuva Mart',
  tagline: 'Shop Smart. Live Better.',
  currencyCode: 'INR',
  currencySymbol: '₹',
  language: 'English',
  colors: {
    orange: '#FF6500',
    white: '#FFFFFF',
    charcoal: '#222222',
    lightGrey: '#F7F7F7',
  },
};

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MiB
export const STORAGE_BUCKET_PRODUCT_IMAGES = 'product-images';
export const STALE_AVAILABILITY_DAYS = 7;

export const ENTITY_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
];

export const SUPPLIER_AVAILABILITY_STATUSES = [
  { value: 'in_stock', label: 'In Stock (Supplier Reported)' },
  { value: 'low_stock', label: 'Low Stock (Supplier Reported)' },
  { value: 'out_of_stock', label: 'Out of Stock (Supplier Reported)' },
  { value: 'discontinued', label: 'Discontinued' },
  { value: 'unverified', label: 'Unverified' },
];

export const ORDER_STATUSES = [
  { value: 'pending_review', label: 'Pending Review' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'forwarded_to_supplier', label: 'Forwarded to Supplier' },
  { value: 'partially_dispatched', label: 'Partially Dispatched' },
  { value: 'dispatched', label: 'Dispatched' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'return_requested', label: 'Return Requested' },
  { value: 'returned', label: 'Returned' },
  { value: 'refunded', label: 'Refunded' },
];

export const PAYMENT_STATUSES = [
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'pending', label: 'Pending' },
  { value: 'authorized', label: 'Authorized (Awaiting Capture)' },
  { value: 'paid_test', label: 'Paid (Razorpay Test Mode)' },
  { value: 'demo_success', label: 'Demo Success (No Real Money)' },
  { value: 'paid', label: 'Paid (Recorded)' },
  { value: 'partially_refunded', label: 'Partially Refunded' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const FULFILMENT_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'forwarded', label: 'Forwarded' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'packed', label: 'Packed' },
  { value: 'dispatched', label: 'Dispatched' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Failed' },
];

export const SHIPMENT_STATUSES = [
  { value: 'label_created', label: 'Label Created' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'returned', label: 'Returned' },
  { value: 'lost', label: 'Lost' },
];

export const ORDER_REQUEST_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
];

export const STATUS_BADGE_META = {
  active: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200', dot: 'bg-emerald-600' },
  in_stock: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200', dot: 'bg-emerald-600' },
  delivered: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200', dot: 'bg-emerald-600' },
  paid: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200', dot: 'bg-emerald-600' },
  paid_test: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200', dot: 'bg-blue-600' },
  authorized: { bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200', dot: 'bg-indigo-600' },
  approved: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200', dot: 'bg-emerald-600' },
  completed: { bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200', dot: 'bg-emerald-600' },

  draft: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },
  inactive: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },
  archived: { bg: 'bg-zinc-100', text: 'text-zinc-700', border: 'border-zinc-300', dot: 'bg-zinc-500' },
  unverified: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },
  unconfirmed: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },
  unpaid: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },
  logged: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },

  pending_review: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  pending: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  demo_success: { bg: 'bg-amber-50', text: 'text-amber-900', border: 'border-amber-300', dot: 'bg-[#FF6500]' },
  under_review: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  low_stock: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  partially_dispatched: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  partially_refunded: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  delayed: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
  return_requested: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },

  confirmed: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200', dot: 'bg-blue-600' },
  forwarded_to_supplier: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200', dot: 'bg-blue-600' },
  forwarded: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200', dot: 'bg-blue-600' },
  accepted: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200', dot: 'bg-blue-600' },
  packed: { bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200', dot: 'bg-indigo-600' },
  dispatched: { bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200', dot: 'bg-indigo-600' },
  in_transit: { bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200', dot: 'bg-indigo-600' },
  out_for_delivery: { bg: 'bg-orange-50', text: 'text-orange-800', border: 'border-orange-200', dot: 'bg-[#FF6500]' },
  label_created: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-500' },

  out_of_stock: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200', dot: 'bg-red-600' },
  discontinued: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200', dot: 'bg-red-600' },
  cancelled: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200', dot: 'bg-red-600' },
  failed: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200', dot: 'bg-red-600' },
  rejected: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200', dot: 'bg-red-600' },
  lost: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-200', dot: 'bg-red-600' },
  returned: { bg: 'bg-purple-50', text: 'text-purple-800', border: 'border-purple-200', dot: 'bg-purple-600' },
  refunded: { bg: 'bg-purple-50', text: 'text-purple-800', border: 'border-purple-200', dot: 'bg-purple-600' },
};
