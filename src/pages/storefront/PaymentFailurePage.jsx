import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, RefreshCw, ShoppingBag } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { getOrderPaymentStatus } from '../../services/storefrontService';
import { openOfficialRazorpayCheckout } from '../../lib/razorpaySdk';
import { formatINR } from '../../lib/formatters';

const REASON_COPY = {
  cancelled: 'You closed the Razorpay Checkout window before completing payment.',
  failed: 'The test payment failed in Razorpay Checkout.',
  verification_failed: 'Server payment signature verification failed. This order has not been marked as paid.',
  network: 'A network interruption occurred while verifying your payment.',
};

export function PaymentFailurePage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { clearCart } = useCart();
  const toast = useToast();

  const orderId = searchParams.get('orderId') || location.state?.orderId || '';
  const orderNumber = searchParams.get('orderNumber') || location.state?.orderNumber || '';
  const reason = searchParams.get('reason') || location.state?.reason || 'failed';
  const detailMsg = searchParams.get('message') || location.state?.message || REASON_COPY[reason] || REASON_COPY.failed;

  const [order, setOrder] = useState(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    getOrderPaymentStatus(orderId, orderNumber)
      .then((res) => {
        if (res) setOrder(res);
      })
      .catch(() => {});
  }, [orderId, orderNumber]);

  const handleRetryPayment = async () => {
    if (!orderId || retrying) return;
    setRetrying(true);
    try {
      await openOfficialRazorpayCheckout({
        orderId,
        orderNumber: order?.order_number || orderNumber,
        customerName: order?.customer_name || '',
        customerEmail: order?.customer_email || '',
        customerPhone: order?.customer_phone || '',
        onVerified: async (verified) => {
          await clearCart().catch(() => {});
          navigate(
            `/payment/success?orderId=${encodeURIComponent(verified.orderId)}&orderNumber=${encodeURIComponent(verified.orderNumber)}`,
            { replace: true, state: { order: verified } }
          );
        },
        onFailed: (failure) => {
          toast.error('Payment failed', failure.message);
          setRetrying(false);
        },
        onCancelled: (cancelInfo) => {
          toast.info('Payment cancelled', cancelInfo.message);
          setRetrying(false);
        },
      });
    } catch (err) {
      toast.error('Unable to start Razorpay Checkout', err?.message);
      setRetrying(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <div className="mb-3 flex items-center justify-center gap-2 text-xs font-extrabold tracking-widest text-[#FF6500] uppercase">
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          <span>YUVA MART</span>
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600">
          <AlertTriangle className="h-8 w-8" aria-hidden="true" />
        </div>

        <h1 className="mt-4 text-2xl font-extrabold text-[#222222]">
          {reason === 'cancelled' ? 'Payment Cancelled' : 'Payment Failed'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">{detailMsg}</p>

        {(orderNumber || order) && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-[#F7F7F7] p-4 text-xs text-slate-700">
            <p>
              Pending Order: <strong className="text-[#222222]">{order?.order_number || orderNumber}</strong>
            </p>
            {order?.grand_total_amount !== undefined && (
              <p className="mt-1">
                Amount Due: <strong className="text-[#222222]">{formatINR(order.grand_total_amount)}</strong>
              </p>
            )}
            <p className="mt-1 text-[11px] text-slate-500">
              Your pending order has been preserved. Retrying payment will reuse this exact order without creating duplicates.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {orderId && (
            <button
              type="button"
              onClick={handleRetryPayment}
              disabled={retrying}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#E05600] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
              {retrying ? 'Opening Razorpay...' : 'Retry Payment'}
            </button>
          )}
          <Link
            to="/checkout"
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500]"
          >
            Back to Checkout
          </Link>
          <Link
            to="/cart"
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-semibold text-slate-600 hover:text-[#222222]"
          >
            Return to Cart
          </Link>
        </div>
      </div>
    </div>
  );
}
