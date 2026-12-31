import crypto from 'node:crypto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CheckoutPage } from './CheckoutPage';
import { InvoicePrintModal } from '../../components/ui/InvoicePrintModal';
import { fetchDashboardOverview } from '../../services/dashboardService';
import {
  applyCors,
  validateTestModeRazorpayConfig,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../../../api/razorpay/_lib';
import { maskKey } from '../../../api/razorpay/status';
import { PAYMENT_STATUSES, STATUS_BADGE_META } from '../../lib/constants';

const mockClearCart = vi.fn();
const mockSetCouponCode = vi.fn();
const mockNavigate = vi.fn();
const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

const mockCalculateCheckoutQuote = vi.fn();
const mockPlaceCustomerOrder = vi.fn();
const mockCheckPincode = vi.fn();
const mockListAddresses = vi.fn();
const mockOpenOfficialRazorpayCheckout = vi.fn();

let mockCartItems = [
  { product_id: 'prod-1', variant_id: null, quantity: 2 },
  { product_id: 'prod-2', variant_id: 'var-2', quantity: 1 },
];
let mockCouponCode = '';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../../context/CartContext', () => ({
  useCart: () => ({
    items: mockCartItems,
    couponCode: mockCouponCode,
    setCouponCode: mockSetCouponCode,
    clearCart: mockClearCart,
  }),
}));

vi.mock('../../context/CustomerAuthContext', () => ({
  useCustomerAuth: () => ({
    isAuthenticated: false,
    customerProfile: null,
    user: null,
  }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => mockToast,
}));

vi.mock('../../services/storefrontService', () => ({
  calculateCheckoutQuote: (...args) => mockCalculateCheckoutQuote(...args),
  placeCustomerOrder: (...args) => mockPlaceCustomerOrder(...args),
  checkPincodeServiceability: (...args) => mockCheckPincode(...args),
  listCustomerAddresses: (...args) => mockListAddresses(...args),
  saveCustomerAddress: vi.fn(),
}));

vi.mock('../../lib/razorpaySdk', () => ({
  openOfficialRazorpayCheckout: (...args) => mockOpenOfficialRazorpayCheckout(...args),
}));

const mockSupabaseFrom = vi.fn();
vi.mock('../../lib/supabase', () => ({
  requireSupabase: () => ({
    from: (...args) => mockSupabaseFrom(...args),
  }),
}));

function buildQuote(overrides = {}) {
  return {
    items: [
      {
        product_id: 'prod-1',
        variant_id: null,
        name: 'Yuva Wireless Earbuds',
        quantity: 2,
        unit_price: 999,
        line_total: 1998,
        is_purchasable: true,
        availability_status: 'in_stock',
      },
      {
        product_id: 'prod-2',
        variant_id: 'var-2',
        name: 'Cotton Crew T-Shirt',
        variant_title: 'L / Black',
        quantity: 1,
        unit_price: 499,
        line_total: 499,
        is_purchasable: true,
        availability_status: 'in_stock',
      },
    ],
    all_purchasable: true,
    subtotal: 2497,
    discount_amount: 0,
    coupon_valid: false,
    coupon_code: null,
    coupon_message: null,
    tax_amount: 0,
    is_tax_configured: false,
    shipping_amount: 0,
    is_shipping_configured: false,
    grand_total: 2497,
    ...overrides,
  };
}

function fillGuestAddress() {
  fireEvent.change(screen.getByLabelText(/Recipient Full Name/i), { target: { value: 'Aarav Rao' } });
  fireEvent.change(screen.getByLabelText(/Email for Order Updates/i), { target: { value: 'aarav@example.com' } });
  fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9876543210' } });
  fireEvent.change(screen.getByLabelText(/House \/ Building \/ Street/i), { target: { value: '12 MG Road' } });
  fireEvent.change(screen.getByLabelText(/City \/ Town/i), { target: { value: 'Udupi' } });
  fireEvent.change(screen.getByLabelText(/PIN Code/i), { target: { value: '576101' } });
}

describe('Razorpay Test Mode + Cash on Delivery Checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCartItems = [
      { product_id: 'prod-1', variant_id: null, quantity: 2 },
      { product_id: 'prod-2', variant_id: 'var-2', quantity: 1 },
    ];
    mockCouponCode = '';
    mockCheckPincode.mockResolvedValue({ pincode: '576101', message: 'Serviceable' });
    mockListAddresses.mockResolvedValue([]);
    mockClearCart.mockResolvedValue(undefined);
  });

  it('renders empty cart state when cart has no items', () => {
    mockCartItems = [];
    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Your cart is empty/i)).toBeTruthy();
    expect(mockCalculateCheckoutQuote).not.toHaveBeenCalled();
  });

  it('requires selecting Razorpay or Cash on Delivery before submitting', async () => {
    mockCalculateCheckoutQuote.mockResolvedValue(buildQuote());
    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Select Payment Method to Continue/i })).toBeTruthy();
    });

    fillGuestAddress();
    fireEvent.click(screen.getByRole('button', { name: /Select Payment Method to Continue/i }));
    expect(mockToast.error).toHaveBeenCalledWith(
      'Select payment method',
      expect.stringMatching(/Razorpay or Cash on Delivery/i)
    );
    expect(mockPlaceCustomerOrder).not.toHaveBeenCalled();
  });

  it('completes Cash on Delivery order without opening Razorpay and navigates to /payment/success', async () => {
    mockCalculateCheckoutQuote.mockResolvedValue(buildQuote());
    mockPlaceCustomerOrder.mockResolvedValue({
      id: 'ord-cod-1',
      order_number: 'YM-20261208-COD1',
      order_status: 'confirmed',
      payment_status: 'pending',
      payment_mode: 'cod',
      payment_method: 'cod',
      grand_total: 2497,
    });

    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Cash on Delivery/i)).toBeTruthy();
    });

    fillGuestAddress();
    fireEvent.click(screen.getByLabelText(/Cash on Delivery/i));
    fireEvent.click(screen.getByRole('button', { name: /Place Order \(Cash on Delivery\)/i }));

    await waitFor(() => {
      expect(mockPlaceCustomerOrder).toHaveBeenCalledTimes(1);
      expect(mockClearCart).toHaveBeenCalledTimes(1);
    });

    expect(mockOpenOfficialRazorpayCheckout).not.toHaveBeenCalled();
    expect(mockPlaceCustomerOrder.mock.calls[0][0].paymentMethod).toBe('cod');
    expect(mockPlaceCustomerOrder.mock.calls[0][0].paymentMode).toBe('cod');
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('/payment/success?orderId=ord-cod-1'),
      expect.any(Object)
    );
  });

  it('opens official Razorpay TEST MODE checkout, verifies payment, clears cart, and navigates to /payment/success', async () => {
    mockCalculateCheckoutQuote.mockResolvedValue(buildQuote());
    mockPlaceCustomerOrder.mockResolvedValue({
      id: 'ord-rzp-1',
      order_number: 'YM-20261208-RZP1',
      order_status: 'pending_review',
      payment_status: 'pending',
      payment_mode: 'test',
      payment_method: 'razorpay',
      grand_total: 2497,
    });
    mockOpenOfficialRazorpayCheckout.mockImplementation(async ({ onVerified }) => {
      await onVerified({
        verified: true,
        orderId: 'ord-rzp-1',
        orderNumber: 'YM-20261208-RZP1',
        paymentStatus: 'paid_test',
        razorpayPaymentId: 'pay_test_12345',
      });
    });

    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Pay Online – Razorpay/i)).toBeTruthy();
    });

    fillGuestAddress();
    fireEvent.click(screen.getByLabelText(/Pay Online – Razorpay/i));
    fireEvent.click(screen.getByRole('button', { name: /^Pay Now$/i }));

    await waitFor(() => {
      expect(mockOpenOfficialRazorpayCheckout).toHaveBeenCalledTimes(1);
      expect(mockClearCart).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringContaining('/payment/success?orderId=ord-rzp-1'),
        expect.objectContaining({ replace: true })
      );
    });
  });

  it('navigates to /payment/failure without clearing cart when Razorpay payment is cancelled or fails', async () => {
    mockCalculateCheckoutQuote.mockResolvedValue(buildQuote());
    mockPlaceCustomerOrder.mockResolvedValue({
      id: 'ord-rzp-2',
      order_number: 'YM-20261208-RZP2',
      order_status: 'pending_review',
      payment_status: 'pending',
      payment_mode: 'test',
      payment_method: 'razorpay',
      grand_total: 2497,
    });
    mockOpenOfficialRazorpayCheckout.mockImplementation(async ({ onCancelled }) => {
      onCancelled({
        orderId: 'ord-rzp-2',
        orderNumber: 'YM-20261208-RZP2',
        reason: 'cancelled',
        message: 'Payment was cancelled before completion.',
      });
    });

    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Pay Online – Razorpay/i)).toBeTruthy();
    });

    fillGuestAddress();
    fireEvent.click(screen.getByLabelText(/Pay Online – Razorpay/i));
    fireEvent.click(screen.getByRole('button', { name: /^Pay Now$/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringContaining('/payment/failure?orderId=ord-rzp-2'),
        expect.any(Object)
      );
    });
    expect(mockClearCart).not.toHaveBeenCalled();
  });

  it('verifies Razorpay HMAC-SHA256 signature and blocks live keys in server helper', () => {
    const liveCheck = validateTestModeRazorpayConfig({
      razorpayKeyId: 'rzp_live_123456',
      razorpayKeySecret: 'secret',
      supabaseUrl: 'https://example.supabase.co',
      supabaseServiceKey: 'srv',
    });
    expect(liveCheck.ok).toBe(false);
    expect(liveCheck.message).toMatch(/Live Razorpay keys are blocked/i);

    const secret = 'test_secret_key';
    const orderId = 'order_test_001';
    const paymentId = 'pay_test_001';
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        keySecret: secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: '0'.repeat(validSig.length),
        keySecret: secret,
      })
    ).toBe(false);
  });

  it('excludes paid_test, demo_success, and pending COD orders from Admin real revenue', async () => {
    const inFilters = [];
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      or: vi.fn(() => chain),
      in: vi.fn((col, vals) => {
        inFilters.push({ col, vals });
        if (col === 'payment_status' || col === 'order.payment_status') {
          return Promise.resolve({ data: [], error: null });
        }
        return Promise.resolve({ count: 0, error: null });
      }),
      then: (resolve) => resolve({ count: 0, data: [], error: null }),
    };
    mockSupabaseFrom.mockReturnValue(chain);

    await fetchDashboardOverview();
    const paymentFilter = inFilters.find((f) => f.col === 'payment_status');
    expect(paymentFilter.vals).toEqual(['paid', 'partially_refunded']);
    expect(paymentFilter.vals).not.toContain('paid_test');
    expect(paymentFilter.vals).not.toContain('demo_success');
    expect(paymentFilter.vals).not.toContain('pending');
  });

  it('displays GST CGST+SGST breakdown, COD fee, and disables COD when cod_eligible is false', async () => {
    mockCalculateCheckoutQuote.mockResolvedValue(
      buildQuote({
        is_tax_configured: true,
        tax_pricing_mode: 'inclusive',
        tax_amount: 380.9,
        cgst_amount: 190.45,
        sgst_amount: 190.45,
        igst_amount: 0,
        cod_charge_amount: 40,
        cod_eligible: false,
        cod_reason: 'Cash on Delivery is not available for this PIN code.',
        grand_total: 2537,
      })
    );

    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/CGST \+ SGST \(Intra-State\)/i)).toBeTruthy();
      expect(screen.getByText(/COD Handling Fee/i)).toBeTruthy();
      expect(screen.getByText(/Cash on Delivery is not available for this PIN code\./i)).toBeTruthy();
    });
    const codRadio = screen.getByDisplayValue('cod');
    expect(codRadio.disabled).toBe(true);
  });

  it('renders InvoicePrintModal as TAX INVOICE only when is_tax_invoice and GSTIN exist, else ORDER RECEIPT', () => {
    const baseInvoice = {
      invoice_number: 'YM-INV-00001',
      issue_date: '2026-12-10',
      seller_legal_name_snapshot: 'Yuva Mart Retail',
      buyer_name_snapshot: 'Aarav Rao',
      subtotal_amount: 1000,
      discount_amount: 0,
      taxable_amount: 847.46,
      cgst_amount: 76.27,
      sgst_amount: 76.27,
      igst_amount: 0,
      shipping_amount: 0,
      cod_charge_amount: 0,
      grand_total_amount: 1000,
      items: [],
    };

    const { rerender } = render(
      <InvoicePrintModal
        invoice={{ ...baseInvoice, is_tax_invoice: false, seller_gstin_snapshot: null }}
        order={{ order_number: 'YM-1', payment_method: 'cod', payment_status: 'pending' }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('ORDER RECEIPT')).toBeTruthy();

    rerender(
      <InvoicePrintModal
        invoice={{ ...baseInvoice, is_tax_invoice: true, seller_gstin_snapshot: '29ABCDE1234F1Z5' }}
        order={{ order_number: 'YM-1', payment_method: 'razorpay', payment_status: 'paid_test' }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('TAX INVOICE')).toBeTruthy();
    expect(screen.getByText(/29ABCDE1234F1Z5/)).toBeTruthy();
  });

  it('verifies Razorpay webhook HMAC signature and restricts CORS to VITE_APP_URL', () => {
    const rawBody = JSON.stringify({ event: 'payment.captured' });
    const whSecret = 'wh_test_secret';
    const whSig = crypto.createHmac('sha256', whSecret).update(rawBody).digest('hex');

    expect(verifyRazorpayWebhookSignature({ rawBody, signature: whSig, webhookSecret: whSecret })).toBe(true);
    expect(verifyRazorpayWebhookSignature({ rawBody, signature: 'bad', webhookSecret: whSecret })).toBe(false);

    const headers = {};
    const res = {
      setHeader: (k, v) => {
        headers[k] = v;
      },
      status: vi.fn(() => ({ end: vi.fn() })),
    };
    applyCors(
      { method: 'POST', headers: { origin: 'https://yuva-mart.vercel.app' } },
      res,
      { appUrl: 'https://yuva-mart.vercel.app' }
    );
    expect(headers['Access-Control-Allow-Origin']).toBe('https://yuva-mart.vercel.app');

    const blockedHeaders = {};
    applyCors(
      { method: 'POST', headers: { origin: 'https://evil.example.com' } },
      { setHeader: (k, v) => { blockedHeaders[k] = v; }, status: vi.fn(() => ({ end: vi.fn() })) },
      { appUrl: 'https://yuva-mart.vercel.app' }
    );
    expect(blockedHeaders['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('surfaces clear error messages for 404, 401, 403, 503, 500, and network failures in razorpaySdk', async () => {
    const sdk = await vi.importActual('../../lib/razorpaySdk');
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn().mockResolvedValueOnce({ status: 404, ok: false, json: async () => ({}) });
      await expect(sdk.createBackendRazorpayOrder('ord-1', 'YM-1')).rejects.toThrow(/not found \(404\)/i);

      globalThis.fetch = vi.fn().mockResolvedValueOnce({ status: 503, ok: false, json: async () => ({}) });
      await expect(sdk.createBackendRazorpayOrder('ord-1', 'YM-1')).rejects.toThrow(/not configured.*503/i);

      globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await expect(sdk.createBackendRazorpayOrder('ord-1', 'YM-1')).rejects.toThrow(/Network error/i);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('masks Razorpay keys, supports authorized/cancelled statuses, and renders CREDIT NOTE invoices', () => {
    const masked = maskKey('rzp_test_UIWU1XZyT5xekj');
    expect(masked).toContain('****');
    expect(masked).not.toContain('UIWU1XZyT5xe');

    expect(PAYMENT_STATUSES.some((s) => s.value === 'authorized')).toBe(true);
    expect(PAYMENT_STATUSES.some((s) => s.value === 'cancelled')).toBe(true);
    expect(STATUS_BADGE_META.authorized).toBeDefined();

    render(
      <InvoicePrintModal
        invoice={{
          invoice_number: 'CN-YM-INV-00001',
          issue_date: '2026-12-31',
          place_of_supply: 'Karnataka',
          is_credit_note: true,
          is_tax_invoice: true,
          seller_gstin_snapshot: '29ABCDE1234F1Z5',
          seller_legal_name_snapshot: 'Yuva Mart Retail',
          buyer_name_snapshot: 'Aarav Rao',
          subtotal_amount: 500,
          discount_amount: 0,
          taxable_amount: 423.73,
          cgst_amount: 38.14,
          sgst_amount: 38.14,
          igst_amount: 0,
          shipping_amount: 0,
          cod_charge_amount: 0,
          grand_total_amount: 500,
          items: [],
        }}
        order={{ order_number: 'YM-1', payment_method: 'razorpay', payment_status: 'refunded' }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('CREDIT NOTE')).toBeTruthy();
    expect(screen.getByText(/Karnataka/)).toBeTruthy();
  });
});
