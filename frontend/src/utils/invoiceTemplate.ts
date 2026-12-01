export interface InvoiceLineItem {
  id?: number;
  description: string;
  quantity: number | string;
  unitPrice: number | string;
  taxRate: number | string;
  lineTotal: number | string;
}

export interface InvoiceReceipt {
  id?: number;
  receiptNumber: string;
  amount: number | string;
  receivedAt: string;
  method?: string;
  reference?: string | null;
}

export interface InvoiceData {
  id: number;
  invoiceNumber: string;
  issueDate: string;
  issuedAt?: string | null;
  dueDate: string;
  status: string;
  subtotal: number | string;
  cgstAmount: number | string;
  sgstAmount: number | string;
  igstAmount?: number | string;
  totalAmount: number | string;
  amountPaid: number | string;
  client?: {
    id?: number;
    name?: string;
    companyName?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  items?: InvoiceLineItem[];
  receipts?: InvoiceReceipt[];
}

export interface InvoiceCompanyProfile {
  companyName: string;
  tagline: string;
  address: string;
  gstin: string;
  email: string;
  phone: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  upiId: string;
  sacCode: string;
}

export const DEFAULT_COMPANY_PROFILE: InvoiceCompanyProfile = {
  companyName: 'BizLeap Digital Solutions',
  tagline: 'Technology, Growth & Media Agency',
  address: 'Mumbai, Maharashtra, India',
  gstin: '27AABCU9603R1ZM (Configure in Settings)',
  email: 'billing@bizleap.in',
  phone: '+91 00000 00000',
  bankName: 'HDFC Bank',
  accountNumber: 'XXXX-XXXX-0000',
  ifscCode: 'HDFC0000000',
  upiId: 'bizleap@hdfcbank',
  sacCode: '998314'
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInr(value: number | string | undefined): string {
  const num = Number(value || 0);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function numberToIndianWords(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded === 0) return 'Zero Rupees Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const threeDigits = (n: number): string => {
    if (n < 100) return twoDigits(n);
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`;
  };

  let n = rounded;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));

  return `Rupees ${parts.join(' ')} Only`;
}

export function renderInvoiceHtml(
  invoice: InvoiceData,
  profile: InvoiceCompanyProfile = DEFAULT_COMPANY_PROFILE
): string {
  const subtotal = Number(invoice.subtotal || 0);
  const cgst = Number(invoice.cgstAmount || 0);
  const sgst = Number(invoice.sgstAmount || 0);
  const igst = Number(invoice.igstAmount || 0);
  const total = Number(invoice.totalAmount || 0);
  const paid = Number(invoice.amountPaid || 0);
  const outstanding = Math.max(0, total - paid);
  const items = invoice.items || [];
  const receipts = invoice.receipts || [];

  const statusColor =
    invoice.status === 'Paid'
      ? '#15803d;background:#dcfce7'
      : invoice.status === 'Overdue'
      ? '#b91c1c;background:#fee2e2'
      : invoice.status === 'PartiallyPaid'
      ? '#b45309;background:#fef3c7'
      : '#1d4ed8;background:#dbeafe';

  const itemsRows = items.length
    ? items
        .map((item, idx) => {
          const qty = Number(item.quantity || 0);
          const unit = Number(item.unitPrice || 0);
          const tax = Number(item.taxRate || 0);
          const taxable = Number(item.lineTotal || qty * unit);
          const taxAmt = (taxable * tax) / 100;
          return `
            <tr>
              <td class="num">${idx + 1}</td>
              <td>${escapeHtml(item.description)}</td>
              <td class="num">${escapeHtml(profile.sacCode)}</td>
              <td class="num">${qty}</td>
              <td class="num">${formatInr(unit)}</td>
              <td class="num">${tax}% (${formatInr(taxAmt)})</td>
              <td class="num bold">${formatInr(taxable + taxAmt)}</td>
            </tr>
          `;
        })
        .join('')
    : `<tr><td colspan="7" style="text-align:center;color:#6b7280;padding:16px;">No line items</td></tr>`;

  const receiptRows = receipts.length
    ? `
      <div class="section">
        <div class="section-title">Payment Receipts</div>
        <table>
          <thead>
            <tr>
              <th>Receipt #</th>
              <th>Date</th>
              <th>Method</th>
              <th>Reference</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${receipts
              .map(
                r => `
              <tr>
                <td>${escapeHtml(r.receiptNumber)}</td>
                <td>${formatDate(r.receivedAt)}</td>
                <td>${escapeHtml(r.method || 'Bank')}</td>
                <td>${escapeHtml(r.reference || '—')}</td>
                <td class="num bold">${formatInr(r.amount)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Tax Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; margin: 0; padding: 24px; background: #f3f4f6; }
    .sheet { max-width: 820px; margin: 0 auto; background: #fff; padding: 36px; border-radius: 10px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); }
    .toolbar { max-width: 820px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 10px; }
    .btn { background: #111827; color: #fff; border: 0; padding: 9px 18px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 20px; }
    .brand h1 { margin: 0; font-size: 24px; letter-spacing: -0.5px; }
    .brand p { margin: 3px 0; font-size: 12px; color: #4b5563; }
    .inv-meta { text-align: right; }
    .inv-meta h2 { margin: 0; font-size: 20px; letter-spacing: 0.5px; color: #111827; }
    .status-pill { display: inline-block; margin-top: 6px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; color: ${statusColor}; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 22px; }
    .box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px; font-size: 12.5px; }
    .box-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.8px; color: #6b7280; font-weight: 700; margin-bottom: 6px; }
    .box strong { font-size: 14px; color: #111827; display: block; margin-bottom: 4px; }
    .section { margin-top: 24px; }
    .section-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #374151; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th { background: #111827; color: #fff; text-align: left; padding: 9px 10px; font-weight: 600; font-size: 11.5px; }
    td { padding: 9px 10px; border-bottom: 1px solid #e5e7eb; }
    .num { text-align: right; }
    .bold { font-weight: 700; }
    .totals-wrap { display: grid; grid-template-columns: 1.2fr 1fr; gap: 24px; margin-top: 20px; align-items: start; }
    .words-box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; font-size: 12px; }
    .totals-table td { padding: 6px 8px; border-bottom: 1px solid #f3f4f6; }
    .totals-table .grand td { border-top: 2px solid #111827; border-bottom: 2px solid #111827; font-size: 14px; font-weight: 700; background: #f9fafb; }
    .totals-table .due td { color: #b91c1c; font-weight: 700; font-size: 13.5px; }
    .footer { margin-top: 28px; padding-top: 16px; border-top: 1px solid #e5e7eb; display: grid; grid-template-columns: 1.2fr 1fr; gap: 24px; font-size: 11.5px; color: #4b5563; }
    .sign { text-align: right; display: flex; flex-direction: column; justify-content: space-between; }
    .sign-line { margin-top: 38px; border-top: 1px solid #9ca3af; display: inline-block; padding-top: 4px; font-weight: 600; color: #111827; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <h1>${escapeHtml(profile.companyName)}</h1>
        <p>${escapeHtml(profile.tagline)}</p>
        <p>${escapeHtml(profile.address)}</p>
        <p>GSTIN: ${escapeHtml(profile.gstin)} · ${escapeHtml(profile.email)}</p>
      </div>
      <div class="inv-meta">
        <h2>TAX INVOICE</h2>
        <div style="font-size:14px;font-weight:700;margin-top:4px;">${escapeHtml(invoice.invoiceNumber)}</div>
        <div class="status-pill">${escapeHtml(invoice.status)}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="box">
        <div class="box-label">Bill To</div>
        <strong>${escapeHtml(invoice.client?.companyName || invoice.client?.name || 'Client')}</strong>
        ${invoice.client?.companyName && invoice.client?.name ? `<div>Attn: ${escapeHtml(invoice.client.name)}</div>` : ''}
        ${invoice.client?.email ? `<div>Email: ${escapeHtml(invoice.client.email)}</div>` : ''}
        ${invoice.client?.phone ? `<div>Phone: ${escapeHtml(invoice.client.phone)}</div>` : ''}
      </div>
      <div class="box">
        <div class="box-label">Invoice Details</div>
        <div><strong>Invoice No:</strong> ${escapeHtml(invoice.invoiceNumber)}</div>
        <div><strong>Issue Date:</strong> ${formatDate(invoice.issuedAt || invoice.issueDate)}</div>
        <div><strong>Due Date:</strong> ${formatDate(invoice.dueDate)}</div>
        <div><strong>Currency:</strong> INR (₹)</div>
      </div>
    </div>

    <div class="section">
      <table>
        <thead>
          <tr>
            <th class="num" style="width:40px;">#</th>
            <th>Description</th>
            <th class="num" style="width:80px;">SAC</th>
            <th class="num" style="width:55px;">Qty</th>
            <th class="num" style="width:105px;">Rate</th>
            <th class="num" style="width:125px;">GST</th>
            <th class="num" style="width:115px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemsRows}
        </tbody>
      </table>
    </div>

    <div class="totals-wrap">
      <div class="words-box">
        <div class="box-label">Amount in Words</div>
        <div style="font-weight:600;color:#111827;">${escapeHtml(numberToIndianWords(total))}</div>
        <div class="box-label" style="margin-top:12px;">Payment & Bank Details</div>
        <div>Bank: ${escapeHtml(profile.bankName)} · A/C: ${escapeHtml(profile.accountNumber)}</div>
        <div>IFSC: ${escapeHtml(profile.ifscCode)} · UPI: ${escapeHtml(profile.upiId)}</div>
      </div>
      <table class="totals-table">
        <tr><td>Taxable Subtotal</td><td class="num">${formatInr(subtotal)}</td></tr>
        <tr><td>CGST</td><td class="num">${formatInr(cgst)}</td></tr>
        <tr><td>SGST</td><td class="num">${formatInr(sgst)}</td></tr>
        ${igst > 0 ? `<tr><td>IGST</td><td class="num">${formatInr(igst)}</td></tr>` : ''}
        <tr class="grand"><td>Grand Total</td><td class="num">${formatInr(total)}</td></tr>
        <tr><td>Amount Paid</td><td class="num">${formatInr(paid)}</td></tr>
        <tr class="due"><td>Balance Due</td><td class="num">${formatInr(outstanding)}</td></tr>
      </table>
    </div>

    ${receiptRows}

    <div class="footer">
      <div>
        <div class="box-label">Terms & Conditions</div>
        <p style="margin:4px 0;">1. Please quote invoice number <strong>${escapeHtml(invoice.invoiceNumber)}</strong> with all payments.</p>
        <p style="margin:4px 0;">2. Payment is due on or before ${formatDate(invoice.dueDate)}.</p>
        <p style="margin:4px 0;">3. This is a system-generated GST tax invoice.</p>
      </div>
      <div class="sign">
        <div>For <strong>${escapeHtml(profile.companyName)}</strong></div>
        <div><span class="sign-line">Authorized Signatory</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function openInvoicePrintWindow(
  invoice: InvoiceData,
  profile: InvoiceCompanyProfile = DEFAULT_COMPANY_PROFILE
): void {
  const printWindow = window.open('', '_blank', 'width=920,height=780');
  if (!printWindow) return;
  printWindow.document.open();
  printWindow.document.write(renderInvoiceHtml(invoice, profile));
  printWindow.document.close();
  printWindow.focus();
}
