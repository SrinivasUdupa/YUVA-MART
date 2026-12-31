import { supabase } from './supabase';

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

function resolveApiEndpoint(action) {
  const edgeBase = String(import.meta.env.VITE_RAZORPAY_API_BASE || '').trim().replace(/\/+$/, '');
  if (edgeBase) {
    return {
      url: `${edgeBase}/razorpay-${action}`,
      isEdge: true,
      anonKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    };
  }
  return { url: `/api/razorpay/${action}`, isEdge: false, anonKey: '' };
}

let scriptPromise = null;

export function loadRazorpayCheckoutSdk() {
  if (typeof window !== 'undefined' && typeof window.Razorpay === 'function') {
    return Promise.resolve(window.Razorpay);
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay));
      existing.addEventListener('error', () => {
        scriptPromise = null;
        reject(new Error('Failed to load Razorpay Checkout SDK. Check your internet connection.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (typeof window.Razorpay === 'function') {
        resolve(window.Razorpay);
      } else {
        scriptPromise = null;
        reject(new Error('Razorpay Checkout SDK loaded but window.Razorpay is unavailable.'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Unable to load Razorpay Checkout SDK. Please check your network and retry.'));
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}

function formatApiErrorMessage(status, serverMessage, fallback) {
  if (serverMessage) return serverMessage;
  if (status === 404) {
    return 'Payment API endpoint (/api/razorpay/create-order) was not found (404). Ensure backend API routes are deployed to Vercel or running locally.';
  }
  if (status === 401) return 'Authentication required to process payment (401). Please sign in and retry.';
  if (status === 403) return 'Permission denied while accessing payment order (403).';
  if (status === 503) return 'Payment gateway is not configured on the server yet (503).';
  if (status >= 500) return `Payment server error (${status}). Please try again shortly.`;
  return `${fallback} (${status}).`;
}

export async function createBackendRazorpayOrder(orderId, orderNumber = '') {
  let accessToken = '';
  try {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      accessToken = data?.session?.access_token || '';
    }
  } catch {
    accessToken = '';
  }

  let res;
  try {
    const endpoint = resolveApiEndpoint('create-order');
    const headers = { 'Content-Type': 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (endpoint.isEdge && endpoint.anonKey) headers.apikey = endpoint.anonKey;
    res = await fetch(endpoint.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ orderId, orderNumber }),
    });
  } catch {
    throw new Error('Network error while connecting to payment server. Please check your connection and retry.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatApiErrorMessage(res.status, data?.error, 'Failed to create Razorpay order'));
  }
  return data;
}

export async function adminFetchGatewayStatus(accessToken) {
  const endpoint = resolveApiEndpoint('status');
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (endpoint.isEdge && endpoint.anonKey) headers.apikey = endpoint.anonKey;
  const res = await fetch(endpoint.url, {
    method: 'GET',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Gateway status check failed (${res.status}).`);
  return data;
}

export async function adminReconcileRazorpayOrder({ orderId, accessToken }) {
  const endpoint = resolveApiEndpoint('reconcile');
  const headers = {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(endpoint.isEdge && endpoint.anonKey ? { apikey: endpoint.anonKey } : {}),
  };
  const res = await fetch(endpoint.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ orderId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Reconciliation failed (${res.status}).`);
  return data;
}

export async function adminInitiateRazorpayRefund({ orderId, amountInr, reason, accessToken }) {
  const endpoint = resolveApiEndpoint('refund');
  const headers = {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(endpoint.isEdge && endpoint.anonKey ? { apikey: endpoint.anonKey } : {}),
  };
  const res = await fetch(endpoint.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ orderId, amountInr, reason }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Refund failed (${res.status}).`);
  return data;
}

export async function verifyBackendRazorpayPayment({
  orderId,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
}) {
  let res;
  try {
    const endpoint = resolveApiEndpoint('verify-payment');
    const headers = {
      'Content-Type': 'application/json',
      ...(endpoint.isEdge && endpoint.anonKey ? { apikey: endpoint.anonKey } : {}),
    };
    res = await fetch(endpoint.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        orderId,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      }),
    });
  } catch {
    throw new Error('Network interruption while verifying payment. Please check your order status before retrying.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.verified) {
    throw new Error(formatApiErrorMessage(res.status, data?.error, 'Payment signature verification failed'));
  }
  return data;
}

export async function openOfficialRazorpayCheckout({
  orderId,
  orderNumber = '',
  customerName,
  customerEmail,
  customerPhone,
  onVerified,
  onFailed,
  onCancelled,
}) {
  const [RazorpayCtor, orderSession] = await Promise.all([
    loadRazorpayCheckoutSdk(),
    createBackendRazorpayOrder(orderId, orderNumber),
  ]);

  let settled = false;

  const rzp = new RazorpayCtor({
    key: orderSession.keyId,
    amount: orderSession.amountPaise,
    currency: orderSession.currency || 'INR',
    name: orderSession.merchantName || 'YUVA MART',
    description: `Order ${orderSession.orderNumber} (Test Mode)`,
    order_id: orderSession.razorpayOrderId,
    prefill: {
      name: customerName || '',
      email: customerEmail || '',
      contact: customerPhone || '',
    },
    notes: {
      order_id: orderSession.orderId,
      order_number: orderSession.orderNumber,
      mode: 'test',
    },
    theme: {
      color: '#FF6500',
    },
    modal: {
      ondismiss: () => {
        if (!settled && typeof onCancelled === 'function') {
          settled = true;
          onCancelled({
            orderId: orderSession.orderId,
            orderNumber: orderSession.orderNumber,
            reason: 'cancelled',
            message: 'Payment was cancelled before completion.',
          });
        }
      },
    },
    handler: async (response) => {
      if (settled) return;
      settled = true;
      try {
        const verified = await verifyBackendRazorpayPayment({
          orderId: orderSession.orderId,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
        if (typeof onVerified === 'function') {
          await onVerified(verified);
        }
      } catch (err) {
        if (typeof onFailed === 'function') {
          onFailed({
            orderId: orderSession.orderId,
            orderNumber: orderSession.orderNumber,
            reason: 'verification_failed',
            message: err?.message || 'Payment verification failed on server.',
          });
        }
      }
    },
  });

  if (typeof rzp.on === 'function') {
    rzp.on('payment.failed', (resp) => {
      if (settled) return;
      settled = true;
      if (typeof onFailed === 'function') {
        onFailed({
          orderId: orderSession.orderId,
          orderNumber: orderSession.orderNumber,
          reason: 'failed',
          message:
            resp?.error?.description ||
            resp?.error?.reason ||
            'Payment failed in Razorpay Checkout.',
        });
      }
    });
  }

  rzp.open();
  return orderSession;
}
