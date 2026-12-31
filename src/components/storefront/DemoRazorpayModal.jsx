import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CreditCard,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { formatINR } from '../../lib/formatters';
import { generateDemoTransactionRef, PAYMENT_METHODS } from '../../lib/paymentConfig';

const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM UPI'];
const BANKS = ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra Bank'];

const METHODS = [
  { id: PAYMENT_METHODS.UPI, label: 'UPI', icon: Smartphone, subtitle: 'GPay, PhonePe, Paytm' },
  { id: PAYMENT_METHODS.QR, label: 'QR Code', icon: QrCode, subtitle: 'Non-payable Demo QR' },
  { id: PAYMENT_METHODS.CARD, label: 'Card', icon: CreditCard, subtitle: 'Test Visa / Mastercard' },
  { id: PAYMENT_METHODS.NETBANKING, label: 'Net Banking', icon: Building2, subtitle: 'Indian Banks (Demo)' },
];

function DemoQrGraphic() {
  // Deterministic non-payable SVG pattern purely for visual demonstration
  const cells = [
    [1, 1, 1, 0, 1, 0, 1, 1, 1],
    [1, 0, 1, 0, 0, 1, 1, 0, 1],
    [1, 1, 1, 0, 1, 0, 1, 1, 1],
    [0, 0, 0, 1, 0, 1, 0, 0, 0],
    [1, 0, 1, 1, 1, 0, 1, 0, 1],
    [0, 1, 0, 0, 1, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 0, 1, 0, 1, 0],
    [1, 1, 1, 0, 1, 1, 1, 0, 1],
  ];

  return (
    <div className="inline-flex flex-col items-center rounded-xl border-2 border-dashed border-amber-400 bg-white p-4">
      <svg
        width="136"
        height="136"
        viewBox="0 0 90 90"
        role="img"
        aria-label="Non-payable Demo QR Code"
        className="rounded bg-white"
      >
        {cells.map((row, rIdx) =>
          row.map((val, cIdx) =>
            val ? (
              <rect
                key={`${rIdx}-${cIdx}`}
                x={cIdx * 10 + 1}
                y={rIdx * 10 + 1}
                width="8"
                height="8"
                rx="1.2"
                fill="#111827"
              />
            ) : null
          )
        )}
      </svg>
      <span className="mt-2 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-900">
        DEMO QR — NO REAL PAYMENT
      </span>
    </div>
  );
}

export function DemoRazorpayModal({
  isOpen,
  amount,
  sessionRef,
  customerName,
  customerEmail,
  onClose,
  onConfirmDemoPayment,
  processingDelayMs = 850,
}) {
  const [selectedMethod, setSelectedMethod] = useState(PAYMENT_METHODS.UPI);
  const [upiApp, setUpiApp] = useState(UPI_APPS[0]);
  const [upiId, setUpiId] = useState('customer@okdemo');
  const [selectedBank, setSelectedBank] = useState(BANKS[0]);
  const [cardNumber, setCardNumber] = useState('4111 1111 1111 1111');
  const [cardExpiry, setCardExpiry] = useState('12/29');
  const [cardName, setCardName] = useState(customerName || 'Demo Customer');
  const [cardCvv, setCardCvv] = useState('');
  const [simulateFailure, setSimulateFailure] = useState(false);

  const [step, setStep] = useState('select'); // 'select' | 'processing' | 'failed'
  const [errorMsg, setErrorMsg] = useState('');
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setStep('select');
      setErrorMsg('');
      setCardCvv('');
      setSimulateFailure(false);
      inFlightRef.current = false;
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const getMethodLabel = () => {
    if (selectedMethod === PAYMENT_METHODS.UPI) return `UPI (${upiApp})`;
    if (selectedMethod === PAYMENT_METHODS.QR) return 'Demo QR Code';
    if (selectedMethod === PAYMENT_METHODS.CARD) return 'Test Card';
    return `Net Banking (${selectedBank})`;
  };

  const handlePayNow = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setErrorMsg('');
    setStep('processing');

    try {
      if (processingDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, processingDelayMs));
      }

      if (simulateFailure) {
        setStep('failed');
        setErrorMsg('Simulated payment decline. No real money was charged and your cart is intact.');
        inFlightRef.current = false;
        return;
      }

      const methodLabel = getMethodLabel();
      const txnRef = generateDemoTransactionRef(selectedMethod);
      // Note: Card number & CVV are intentionally NEVER passed or stored anywhere.
      await onConfirmDemoPayment({
        paymentMethod: methodLabel,
        transactionRef: txnRef,
        demoStatus: 'demo_success',
      });
    } catch (err) {
      setStep('failed');
      setErrorMsg(err?.message || 'Unable to complete demo payment. Please try again.');
      inFlightRef.current = false;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-rzp-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Razorpay-inspired Header */}
        <div className="bg-[#0B1F3A] px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#FF6500] px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase">
                  DEMO PAYMENT
                </span>
                <span className="text-xs text-slate-300">Ref: {sessionRef}</span>
              </div>
              <h2 id="demo-rzp-title" className="mt-1.5 text-lg font-extrabold tracking-tight">
                Yuva Mart Checkout
              </h2>
              <p className="text-xs text-slate-300">
                {customerName || 'Customer'} {customerEmail ? `(${customerEmail})` : ''}
              </p>
            </div>
            <div className="flex items-start gap-3">
              <div className="text-right">
                <p className="text-[11px] text-slate-300">Payable Amount</p>
                <p className="text-xl font-extrabold text-white">{formatINR(amount)}</p>
              </div>
              {step !== 'processing' && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close payment modal"
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
          <p className="mt-2 rounded-lg bg-amber-400/15 px-3 py-1.5 text-[11px] font-medium text-amber-200">
            Simulation Only: No real money will be charged or transferred.
          </p>
        </div>

        {/* Body */}
        {step === 'processing' && (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Loader2 className="h-12 w-12 animate-spin text-[#FF6500]" aria-hidden="true" />
            <h3 className="mt-4 text-base font-bold text-[#222222]">Processing your payment...</h3>
            <p className="mt-1 text-xs text-slate-500">
              Verifying {getMethodLabel()} in Demo Mode. Please wait...
            </p>
          </div>
        )}

        {step === 'failed' && (
          <div className="space-y-4 px-6 py-10 text-center">
            <AlertTriangle className="mx-auto h-12 w-12 text-red-600" aria-hidden="true" />
            <div>
              <span className="inline-block rounded-full bg-red-100 px-3 py-0.5 text-[11px] font-bold text-red-800">
                DEMO PAYMENT FAILED
              </span>
              <h3 className="mt-2 text-lg font-extrabold text-[#222222]">Payment Could Not Be Completed</h3>
              <p className="mt-1 text-xs text-slate-600">{errorMsg}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSimulateFailure(false);
                  setStep('select');
                }}
                className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#E05600]"
              >
                Retry / Choose Another Method
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Return to Checkout
              </button>
            </div>
          </div>
        )}

        {step === 'select' && (
          <div className="grid grid-cols-1 sm:grid-cols-12">
            {/* Left Method List */}
            <div className="border-b border-slate-200 bg-[#F7F7F7] p-3 sm:col-span-4 sm:border-r sm:border-b-0">
              <p className="px-2 pb-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Payment Options
              </p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-1">
                {METHODS.map((m) => {
                  const Icon = m.icon;
                  const active = selectedMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMethod(m.id)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                        active
                          ? 'border-[#FF6500] bg-white text-[#222222] shadow-xs'
                          : 'border-transparent text-slate-600 hover:bg-white/70'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${active ? 'text-[#FF6500]' : 'text-slate-500'}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold">{m.label}</p>
                        <p className="truncate text-[10px] text-slate-500">{m.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Method Details */}
            <div className="flex flex-col justify-between p-5 sm:col-span-8">
              <div>
                {selectedMethod === PAYMENT_METHODS.UPI && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-[#222222]">Pay via Demo UPI</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {UPI_APPS.map((app) => (
                        <button
                          key={app}
                          type="button"
                          onClick={() => setUpiApp(app)}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                            upiApp === app
                              ? 'border-[#FF6500] bg-[#FFF3EB] text-[#FF6500]'
                              : 'border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {app}
                        </button>
                      ))}
                    </div>
                    <div>
                      <label htmlFor="demo-upi-id" className="block text-xs font-medium text-slate-700">
                        Demo UPI ID
                      </label>
                      <input
                        id="demo-upi-id"
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="yourname@okdemo"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                {selectedMethod === PAYMENT_METHODS.QR && (
                  <div className="space-y-3 text-center">
                    <h3 className="text-sm font-bold text-[#222222]">Scan Demo QR Code</h3>
                    <DemoQrGraphic />
                    <p className="text-[11px] text-slate-500">
                      This is a simulated non-payable QR code for demonstration only. Click below to simulate a scan.
                    </p>
                  </div>
                )}

                {selectedMethod === PAYMENT_METHODS.CARD && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#222222]">Demo Test Card</h3>
                      <span className="text-[10px] font-semibold text-slate-500">Not saved or transmitted</span>
                    </div>
                    <div>
                      <label htmlFor="demo-card-num" className="block text-xs font-medium text-slate-700">
                        Test Card Number
                      </label>
                      <input
                        id="demo-card-num"
                        type="text"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="demo-card-exp" className="block text-xs font-medium text-slate-700">
                          Expiry (MM/YY)
                        </label>
                        <input
                          id="demo-card-exp"
                          type="text"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="demo-card-cvv" className="block text-xs font-medium text-slate-700">
                          Test CVV
                        </label>
                        <input
                          id="demo-card-cvv"
                          type="password"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                          placeholder="123"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="demo-card-name" className="block text-xs font-medium text-slate-700">
                        Cardholder Name
                      </label>
                      <input
                        id="demo-card-name"
                        type="text"
                        value={cardName}
                        onChange={(e) => setCardName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                {selectedMethod === PAYMENT_METHODS.NETBANKING && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-[#222222]">Select Demo Bank</h3>
                    <div className="space-y-1.5">
                      {BANKS.map((bank) => (
                        <label
                          key={bank}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                            selectedBank === bank
                              ? 'border-[#FF6500] bg-[#FFF3EB] text-[#222222]'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          <input
                            type="radio"
                            name="demo-bank"
                            checked={selectedBank === bank}
                            onChange={() => setSelectedBank(bank)}
                            className="accent-[#FF6500]"
                          />
                          <span>{bank}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* QA Simulation Toggle */}
                <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={simulateFailure}
                    onChange={(e) => setSimulateFailure(e.target.checked)}
                    className="accent-red-600"
                  />
                  <span>Simulate Payment Failure (QA test mode)</span>
                </label>
              </div>

              <div className="mt-5 space-y-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={handlePayNow}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-bold text-white hover:bg-[#E05600]"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Pay {formatINR(amount)} (Demo)
                </button>
                <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Razorpay-style Demo Interface • Zero Real Money Charged</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
