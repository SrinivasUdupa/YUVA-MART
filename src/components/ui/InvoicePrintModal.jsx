import { Printer, X } from 'lucide-react';
import { formatDateTime, formatINR } from '../../lib/formatters';

export function InvoicePrintModal({ invoice, order, onClose }) {
  if (!invoice) return null;

  const buyerAddr = invoice.buyer_address_snapshot || order?.shipping_address_snapshot || {};
  const isTaxInvoice = Boolean(invoice.is_tax_invoice && invoice.seller_gstin_snapshot);
  const docTitle = invoice.is_credit_note
    ? 'CREDIT NOTE'
    : isTaxInvoice
    ? 'TAX INVOICE'
    : 'ORDER RECEIPT';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-w-none print:border-0 print:shadow-none">
        {/* Toolbar (hidden when printing) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 print:hidden">
          <h2 id="invoice-modal-title" className="text-sm font-bold text-[#222222]">
            {isTaxInvoice ? 'GST Tax Invoice' : 'Order Receipt'} — {invoice.invoice_number}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document */}
        <div className="space-y-6 p-6 text-xs text-[#222222] sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-lg font-extrabold tracking-tight text-[#FF6500]">YUVA MART</p>
              <p className="font-semibold">{invoice.seller_legal_name_snapshot || 'Yuva Mart'}</p>
              {invoice.seller_address_snapshot && (
                <p className="mt-0.5 max-w-xs text-slate-600">{invoice.seller_address_snapshot}</p>
              )}
              {isTaxInvoice ? (
                <p className="mt-1 font-mono font-semibold text-slate-800">
                  GSTIN: {invoice.seller_gstin_snapshot}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">
                  Non-GST Order Receipt (GST registration unconfirmed/inactive)
                </p>
              )}
            </div>

            <div className="text-right">
              <p className="text-sm font-extrabold uppercase tracking-wide">{docTitle}</p>
              <p className="mt-1">
                Invoice #: <strong>{invoice.invoice_number}</strong>
              </p>
              <p>
                Issue Date: <strong>{invoice.issue_date}</strong>
              </p>
              {invoice.place_of_supply && (
                <p>
                  Place of Supply: <strong>{invoice.place_of_supply}</strong>
                </p>
              )}
              {order?.order_number && (
                <p>
                  Order #: <strong>{order.order_number}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl bg-[#F7F7F7] p-4 sm:grid-cols-2">
            <div>
              <p className="font-bold text-slate-500 uppercase">Bill / Ship To</p>
              <p className="mt-1 font-bold">{invoice.buyer_name_snapshot}</p>
              <p className="text-slate-600">
                {[buyerAddr.address_line1, buyerAddr.address_line2, buyerAddr.city, buyerAddr.state, buyerAddr.pincode]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              {buyerAddr.phone && <p className="text-slate-600">Phone: {buyerAddr.phone}</p>}
            </div>
            <div className="sm:text-right">
              <p className="font-bold text-slate-500 uppercase">Payment Details</p>
              <p className="mt-1">
                Method: <strong className="uppercase">{order?.payment_method || 'Online'}</strong>
              </p>
              <p>
                Status: <strong className="uppercase">{order?.payment_status || 'pending'}</strong>
              </p>
              {order?.razorpay_payment_id && (
                <p className="font-mono text-[11px]">Ref: {order.razorpay_payment_id}</p>
              )}
              {order?.placed_at && (
                <p className="text-slate-500">Order Date: {formatDateTime(order.placed_at)}</p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 border border-slate-200 text-left">
              <thead className="bg-[#F7F7F7] text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">HSN/SAC</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Rate</th>
                  <th className="px-3 py-2 text-right">Taxable</th>
                  <th className="px-3 py-2 text-right">GST</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(invoice.items || []).map((item) => {
                  const itemGst =
                    Number(item.cgst_amount || 0) +
                    Number(item.sgst_amount || 0) +
                    Number(item.igst_amount || 0);
                  return (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium">{item.description_snapshot}</td>
                      <td className="px-3 py-2 font-mono">{item.hsn_sac_snapshot || '—'}</td>
                      <td className="px-3 py-2 text-right">{item.quantity}</td>
                      <td className="px-3 py-2 text-right">{formatINR(item.unit_price_snapshot)}</td>
                      <td className="px-3 py-2 text-right">{formatINR(item.taxable_amount)}</td>
                      <td className="px-3 py-2 text-right">{formatINR(itemGst)}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {formatINR(item.line_total_amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <dl className="w-full max-w-xs space-y-1.5 border-t border-slate-200 pt-3">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd>{formatINR(invoice.subtotal_amount)}</dd>
              </div>
              {Number(invoice.discount_amount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Discount</dt>
                  <dd>-{formatINR(invoice.discount_amount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-600">Taxable Value</dt>
                <dd>{formatINR(invoice.taxable_amount)}</dd>
              </div>
              {Number(invoice.cgst_amount || 0) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-600">CGST</dt>
                  <dd>{formatINR(invoice.cgst_amount)}</dd>
                </div>
              )}
              {Number(invoice.sgst_amount || 0) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-600">SGST</dt>
                  <dd>{formatINR(invoice.sgst_amount)}</dd>
                </div>
              )}
              {Number(invoice.igst_amount || 0) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-600">IGST</dt>
                  <dd>{formatINR(invoice.igst_amount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-600">Shipping</dt>
                <dd>{formatINR(invoice.shipping_amount || 0)}</dd>
              </div>
              {Number(invoice.cod_charge_amount || 0) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-600">COD Handling Fee</dt>
                  <dd>{formatINR(invoice.cod_charge_amount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-extrabold">
                <dt>Grand Total (INR)</dt>
                <dd>{formatINR(invoice.grand_total_amount)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
