import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Banknote, CheckCircle2, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { getOrderPaymentStatus } from '../../services/storefrontService';
import { formatDateTime, formatINR } from '../../lib/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState, LoadingState } from '../../components/ui/States';

export function PaymentSuccessPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { isAuthenticated } = useCustomerAuth();

  const stateOrder = location.state?.order || null;
  const orderId = searchParams.get('orderId') || stateOrder?.orderId || stateOrder?.id || '';
  const orderNumberParam = searchParams.get('orderNumber') || stateOrder?.orderNumber || stateOrder?.order_number || '';

  const [order, setOrder] = useState(stateOrder);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!orderId) {
      setLoading(false);
      return;
    }
    let active = true;
    getOrderPaymentStatus(orderId, orderNumberParam)
      .then((res) => {
        if (!active) return;
        if (res) setOrder(res);
      })
      .catch((err) => {
        if (!active) return;
        if (!stateOrder) setError(err?.message || 'Unable to load order confirmation.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, orderNumberParam, stateOrder]);

  if (loading && !order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <LoadingState message="Loading verified payment confirmation..." />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <ErrorState
          message={error || 'Order confirmation details not found.'}
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }

  const resolvedOrderId = order.id || order.orderId;
  const resolvedOrderNumber = order.order_number || order.orderNumber;
  const paymentMethod = String(order.payment_method || order.paymentMethod || '').toLowerCase();
  const paymentMode = String(order.payment_mode || order.paymentMode || '').toLowerCase();
  const paymentStatus = String(order.payment_status || order.paymentStatus || '').toLowerCase();
  const orderStatus = order.order_status || order.orderStatus || 'confirmed';
  const amount = order.grand_total_amount ?? order.grand_total ?? order.amount ?? 0;
  const razorpayPaymentId = order.razorpay_payment_id || order.razorpayPaymentId || '';
  const paymentDate = order.placed_at || order.completedAt || new Date().toISOString();
  const isCod = paymentMethod === 'cod' || paymentMode === 'cod';

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
        <div className="mb-3 flex items-center justify-center gap-2 text-xs font-extrabold tracking-widest text-[#FF6500] uppercase">
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          <span>YUVA MART</span>
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          {isCod ? (
            <Banknote className="h-8 w-8" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          )}
        </div>

        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {isCod ? (
            <span className="rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-extrabold text-amber-900 uppercase">
              Cash on Delivery
            </span>
          ) : (
            <span className="rounded-full bg-blue-100 px-3 py-0.5 text-[11px] font-extrabold text-blue-900 uppercase">
              Razorpay TEST MODE · Verified
            </span>
          )}
        </div>

        <h1 className="mt-3 text-2xl font-extrabold text-[#222222]">
          {isCod ? 'Order Placed Successfully' : 'Payment Successful'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Order Number: <strong className="text-[#FF6500]">{resolvedOrderNumber}</strong>
        </p>

        <dl className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-[#F7F7F7] p-5 text-left text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Order Number</dt>
            <dd className="font-bold text-[#222222]">{resolvedOrderNumber}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{isCod ? 'Payable on Delivery' : 'Amount Paid'}</dt>
            <dd className="text-base font-extrabold text-[#222222]">{formatINR(amount)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Payment Method</dt>
            <dd className="font-semibold text-[#222222]">
              {isCod ? 'Cash on Delivery (COD)' : `Razorpay (${paymentMethod.replace('razorpay_', '') || 'Test Mode'})`}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Payment Date</dt>
            <dd className="font-semibold text-[#222222]">{formatDateTime(paymentDate)}</dd>
          </div>
          {!isCod && (
            <div>
              <dt className="text-slate-500">Razorpay Payment ID</dt>
              <dd className="font-mono font-bold text-[#222222]">{razorpayPaymentId || '—'}</dd>
            </div>
          )}
          <div>
            <dt className="text-slate-500">Order &amp; Payment Status</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              <StatusBadge status={orderStatus} />
              <StatusBadge status={paymentStatus || (isCod ? 'pending' : 'paid_test')} />
            </dd>
          </div>
        </dl>

        {isCod ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs text-amber-950">
            <strong>Cash on Delivery Instructions:</strong> Please keep <strong>{formatINR(amount)}</strong> ready. Payment must be made when the order is delivered. Payment status remains <code>pending</code> until collected.
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-left text-xs text-blue-950">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <span>
              <strong>Razorpay TEST MODE Transaction:</strong> This payment was verified server-side via Razorpay&apos;s HMAC-SHA256 signature check in Test Mode (<code>payment_status = paid_test</code>). No real money was charged.
            </span>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {isAuthenticated && resolvedOrderId ? (
            <Link
              to={`/account/orders/${resolvedOrderId}`}
              className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              View Order Details
            </Link>
          ) : (
            <Link
              to={`/track-order?order=${encodeURIComponent(resolvedOrderNumber)}`}
              className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              View Order Details
            </Link>
          )}
          <Link
            to="/shop"
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500]"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
