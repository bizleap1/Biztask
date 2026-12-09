import { useEffect, useState, type FormEvent } from 'react';
import { financeService } from '../services/financeService';
import api from '../services/api';
import { openInvoicePrintWindow, type InvoiceData } from '../utils/invoiceTemplate';
import { FileText, Plus, Trash2, Eye, Printer, AlertCircle, X } from 'lucide-react';

interface LineItemForm {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
}

export default function Finance() {
  const [invoices, setInvoices] = useState<InvoiceData[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceData | null>(null);
  const [receiptFor, setReceiptFor] = useState<InvoiceData | null>(null);
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptMethod, setReceiptMethod] = useState('Bank');
  const [receiptRef, setReceiptRef] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    clientId: '',
    dueDate: '',
    items: [{ description: '', quantity: 1, unitPrice: 0, taxRate: 18 }] as LineItemForm[]
  });

  const load = async () => {
    try {
      setError('');
      setInvoices(await financeService.getInvoices());
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to load invoices.');
    }
  };

  useEffect(() => {
    void load();
    api.get('/clients').then(response => setClients(Array.isArray(response.data) ? response.data : [])).catch(console.error);
  }, []);

  const addItemRow = () => {
    setForm(prev => ({
      ...prev,
      items: [...prev.items, { description: '', quantity: 1, unitPrice: 0, taxRate: 18 }]
    }));
  };

  const removeItemRow = (index: number) => {
    setForm(prev => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index)
    }));
  };

  const updateItemRow = (index: number, patch: Partial<LineItemForm>) => {
    setForm(prev => ({
      ...prev,
      items: prev.items.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    }));
  };

  const previewSubtotal = form.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const previewTax = form.items.reduce(
    (sum, item) => sum + (item.quantity * item.unitPrice * item.taxRate) / 100,
    0
  );

  const createInvoice = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await financeService.createInvoice({
        clientId: Number(form.clientId),
        dueDate: new Date(form.dueDate).toISOString(),
        items: form.items
      });
      setShowCreate(false);
      setForm({ clientId: '', dueDate: '', items: [{ description: '', quantity: 1, unitPrice: 0, taxRate: 18 }] });
      await load();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create invoice.');
    }
  };

  const saveReceipt = async () => {
    if (!receiptFor) return;
    setError('');
    try {
      await financeService.addReceipt(receiptFor.id, {
        amount: Number(receiptAmount),
        method: receiptMethod,
        reference: receiptRef || undefined
      });
      setReceiptFor(null);
      setReceiptAmount('');
      setReceiptRef('');
      await load();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to record receipt.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Invoices & Finance</h1>
          <p className="text-gray-500 text-sm">GST invoices, tax breakdowns, receipts, and printable PDF templates.</p>
        </div>
        <button
          type="button"
          onClick={() => { setError(''); setShowCreate(true); }}
          className="w-full sm:w-auto justify-center inline-flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-800 transition"
        >
          <Plus size={16} /> New Invoice
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {invoices.length === 0 ? (
          <div className="p-8 text-center text-gray-500 text-sm">
            No invoices yet. Click &quot;New Invoice&quot; to create one.
          </div>
        ) : (
        <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[680px]">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="p-3 text-left">Invoice #</th>
              <th className="p-3 text-left">Client</th>
              <th className="p-3 text-left">Due Date</th>
              <th className="p-3 text-left">Total</th>
              <th className="p-3 text-left">Paid</th>
              <th className="p-3 text-left">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {invoices.map(invoice => (
                <tr key={invoice.id} className="hover:bg-gray-50/50">
                  <td className="p-3 font-medium text-gray-900">{invoice.invoiceNumber}</td>
                  <td className="p-3">{invoice.client?.companyName || invoice.client?.name}</td>
                  <td className="p-3 text-gray-500">{new Date(invoice.dueDate).toLocaleDateString('en-IN')}</td>
                  <td className="p-3 font-medium">₹{Number(invoice.totalAmount).toLocaleString('en-IN')}</td>
                  <td className="p-3">₹{Number(invoice.amountPaid).toLocaleString('en-IN')}</td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        invoice.status === 'Paid'
                          ? 'bg-green-100 text-green-700'
                          : invoice.status === 'Overdue'
                          ? 'bg-red-100 text-red-700'
                          : invoice.status === 'PartiallyPaid'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {invoice.status}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-3 items-center">
                      {invoice.status === 'Draft' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await financeService.issueInvoice(invoice.id);
                            await load();
                          }}
                          className="text-indigo-600 font-medium hover:underline"
                        >
                          Issue
                        </button>
                      )}
                      {['Issued', 'PartiallyPaid', 'Overdue'].includes(invoice.status) && (
                        <button type="button" onClick={() => setReceiptFor(invoice)} className="text-green-600 font-medium hover:underline">
                          Record Receipt
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(invoice)}
                        className="inline-flex items-center gap-1 text-gray-700 hover:text-black"
                      >
                        <Eye size={14} /> Template
                      </button>
                      <button
                        type="button"
                        onClick={() => openInvoicePrintWindow(invoice)}
                        className="inline-flex items-center gap-1 text-gray-700 hover:text-black"
                      >
                        <Printer size={14} /> PDF / Print
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        </div>
        )}
      </div>

      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-gray-900">
                <FileText size={18} /> Tax Invoice {previewInvoice.invoiceNumber}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openInvoicePrintWindow(previewInvoice)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black text-white rounded-lg text-xs font-medium"
                >
                  <Printer size={14} /> Print / Save PDF
                </button>
                <button type="button" onClick={() => setPreviewInvoice(null)} className="p-1 text-gray-500 hover:text-gray-800">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-y-auto flex-1 space-y-5 text-sm">
              <div className="flex justify-between items-start border-b pb-4">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">BizLeap Digital Solutions</h2>
                  <p className="text-xs text-gray-500">Technology, Growth & Media Agency · Mumbai, India</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-gray-900">TAX INVOICE</p>
                  <p className="text-xs text-gray-600">{previewInvoice.invoiceNumber}</p>
                  <p className="text-xs text-gray-500">Due: {new Date(previewInvoice.dueDate).toLocaleDateString('en-IN')}</p>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-lg border">
                <div>
                  <p className="text-xs uppercase text-gray-500 font-semibold">Bill To</p>
                  <p className="font-bold text-gray-900">{previewInvoice.client?.companyName || previewInvoice.client?.name}</p>
                  {previewInvoice.client?.email && <p className="text-xs text-gray-600">{previewInvoice.client.email}</p>}
                  {previewInvoice.client?.phone && <p className="text-xs text-gray-600">{previewInvoice.client.phone}</p>}
                </div>
                <div className="sm:text-right">
                  <p className="text-xs uppercase text-gray-500 font-semibold">Payment Summary</p>
                  <p className="text-xs text-gray-600">Status: <strong>{previewInvoice.status}</strong></p>
                  <p className="text-xs text-gray-600">Paid: ₹{Number(previewInvoice.amountPaid).toLocaleString('en-IN')}</p>
                  <p className="text-sm font-bold text-red-600">
                    Outstanding: ₹{Math.max(0, Number(previewInvoice.totalAmount) - Number(previewInvoice.amountPaid)).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-900 text-white">
                    <th className="p-2 text-left">Description</th>
                    <th className="p-2 text-right">Qty</th>
                    <th className="p-2 text-right">Rate</th>
                    <th className="p-2 text-right">GST %</th>
                    <th className="p-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(previewInvoice.items || []).map((item, idx) => (
                    <tr key={idx}>
                      <td className="p-2">{item.description}</td>
                      <td className="p-2 text-right">{Number(item.quantity)}</td>
                      <td className="p-2 text-right">₹{Number(item.unitPrice).toLocaleString('en-IN')}</td>
                      <td className="p-2 text-right">{Number(item.taxRate)}%</td>
                      <td className="p-2 text-right font-medium">₹{Number(item.lineTotal).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-end">
                <div className="w-64 space-y-1 text-xs">
                  <div className="flex justify-between"><span>Subtotal</span><span>₹{Number(previewInvoice.subtotal).toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between"><span>CGST</span><span>₹{Number(previewInvoice.cgstAmount).toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between"><span>SGST</span><span>₹{Number(previewInvoice.sgstAmount).toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between font-bold text-sm border-t pt-1">
                    <span>Grand Total</span>
                    <span>₹{Number(previewInvoice.totalAmount).toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {receiptFor && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white p-6 rounded-xl w-full max-w-sm space-y-3">
            <h2 className="font-bold">Record Receipt - {receiptFor.invoiceNumber}</h2>
            <p className="text-sm text-gray-500">
              Outstanding: ₹{(Number(receiptFor.totalAmount) - Number(receiptFor.amountPaid)).toLocaleString('en-IN')}
            </p>
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              className="w-full border p-2 rounded"
              placeholder="Amount"
              value={receiptAmount}
              onChange={event => setReceiptAmount(event.target.value)}
            />
            <select
              className="w-full border p-2 rounded bg-white text-sm"
              value={receiptMethod}
              onChange={e => setReceiptMethod(e.target.value)}
            >
              <option value="Bank">Bank Transfer (NEFT/RTGS/IMPS)</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Cash">Cash</option>
            </select>
            <input
              className="w-full border p-2 rounded text-sm"
              placeholder="Transaction reference (optional)"
              value={receiptRef}
              onChange={e => setReceiptRef(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setReceiptFor(null); setReceiptAmount(''); setReceiptRef(''); }}
                className="flex-1 border p-2 rounded"
              >
                Cancel
              </button>
              <button type="button" onClick={saveReceipt} className="flex-1 bg-green-600 text-white p-2 rounded">
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="p-5 border-b flex justify-between items-center shrink-0">
              <h2 className="font-bold text-lg">Create GST Invoice</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={createInvoice} className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Client *</label>
                  <select
                    required
                    className="w-full border p-2 rounded-lg text-sm bg-white"
                    value={form.clientId}
                    onChange={event => setForm({ ...form, clientId: event.target.value })}
                  >
                    <option value="">Select Client...</option>
                    {clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Due Date *</label>
                  <input
                    required
                    type="datetime-local"
                    className="w-full border p-2 rounded-lg text-sm"
                    value={form.dueDate}
                    onChange={event => setForm({ ...form, dueDate: event.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-medium text-gray-700">Line Items *</label>
                  <button type="button" onClick={addItemRow} className="text-xs text-indigo-600 font-medium hover:underline">
                    + Add Line Item
                  </button>
                </div>
                {form.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-3 sm:grid-cols-12 gap-2 items-center bg-gray-50 p-2 rounded-lg border">
                    <input
                      required
                      placeholder="Service / deliverable description"
                      className="col-span-3 sm:col-span-5 border p-2 rounded text-xs bg-white"
                      value={item.description}
                      onChange={e => updateItemRow(idx, { description: e.target.value })}
                    />
                    <input
                      type="number"
                      min="1"
                      className="col-span-1 sm:col-span-2 border p-2 rounded text-xs bg-white"
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={e => updateItemRow(idx, { quantity: Number(e.target.value) })}
                    />
                    <input
                      type="number"
                      min="0"
                      className="col-span-1 sm:col-span-2 border p-2 rounded text-xs bg-white"
                      placeholder="Rate"
                      value={item.unitPrice}
                      onChange={e => updateItemRow(idx, { unitPrice: Number(e.target.value) })}
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      className="col-span-1 sm:col-span-2 border p-2 rounded text-xs bg-white"
                      placeholder="GST %"
                      value={item.taxRate}
                      onChange={e => updateItemRow(idx, { taxRate: Number(e.target.value) })}
                    />
                    <button
                      type="button"
                      disabled={form.items.length === 1}
                      onClick={() => removeItemRow(idx)}
                      className="col-span-1 flex justify-center text-gray-400 hover:text-red-600 disabled:opacity-30"
                      title="Remove item"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="bg-gray-50 p-3 rounded-lg border text-xs space-y-1">
                <div className="flex justify-between"><span>Subtotal:</span><span>₹{previewSubtotal.toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between"><span>CGST + SGST:</span><span>₹{previewTax.toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between font-bold text-sm pt-1 border-t">
                  <span>Estimated Total:</span>
                  <span>₹{(previewSubtotal + previewTax).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="flex-1 border p-2 rounded-lg text-sm">Cancel</button>
                <button type="submit" className="flex-1 bg-indigo-600 text-white p-2 rounded-lg text-sm font-medium">Create Invoice</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
