export const PAYMENT_MODES = {
  DEMO: 'DEMO',
  RAZORPAY_TEST: 'RAZORPAY_TEST',
  RAZORPAY_LIVE: 'RAZORPAY_LIVE',
};

export const PAYMENT_METHODS = {
  UPI: 'UPI',
  QR: 'QR',
  CARD: 'CARD',
  NETBANKING: 'NETBANKING',
};

export function getPaymentMode() {
  const raw = String(import.meta.env.VITE_PAYMENT_MODE || PAYMENT_MODES.DEMO).trim().toUpperCase();
  if (raw === PAYMENT_MODES.RAZORPAY_TEST && import.meta.env.VITE_RAZORPAY_KEY_ID) {
    return PAYMENT_MODES.RAZORPAY_TEST;
  }
  if (
    raw === PAYMENT_MODES.RAZORPAY_LIVE &&
    import.meta.env.VITE_RAZORPAY_KEY_ID &&
    import.meta.env.VITE_RAZORPAY_LIVE_ENABLED === 'true'
  ) {
    return PAYMENT_MODES.RAZORPAY_LIVE;
  }
  return PAYMENT_MODES.DEMO;
}

export function isDemoPaymentMode(mode = getPaymentMode()) {
  return mode === PAYMENT_MODES.DEMO;
}

export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ym_${crypto.randomUUID()}`;
  }
  return `ym_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateDemoTransactionRef(method = 'DEMO') {
  const cleanMethod = String(method || 'DEMO').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `DEMO-RZP-${cleanMethod}-${rand}`;
}
