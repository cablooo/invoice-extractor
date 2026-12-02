import { AlertTriangle, CheckCircle2, Info, Sparkles, XCircle } from 'lucide-react';
import type { InvoiceDoc, InvoiceFields, Issue } from '../lib/types';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

const FIELDS: { key: keyof Omit<InvoiceFields, 'line_items'>; label: string; type?: 'date' | 'number'; wide?: boolean }[] = [
  { key: 'invoice_number', label: 'Invoice number' },
  { key: 'currency', label: 'Currency' },
  { key: 'invoice_date', label: 'Invoice date', type: 'date' },
  { key: 'due_date', label: 'Due date', type: 'date' },
  { key: 'vendor_name', label: 'Vendor', wide: true },
  { key: 'vendor_vat', label: 'Vendor VAT no.' },
  { key: 'customer_vat', label: 'Customer VAT no.' },
  { key: 'customer_name', label: 'Customer', wide: true },
  { key: 'subtotal', label: 'Subtotal', type: 'number' },
  { key: 'vat_amount', label: 'VAT', type: 'number' },
  { key: 'total', label: 'Total', type: 'number', wide: true },
];

const money = (n: number | null) => (n == null ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const ISSUE_STYLE = {
  error: { icon: XCircle, cls: 'bg-bad-wash text-bad' },
  warning: { icon: AlertTriangle, cls: 'bg-warn-wash text-warn' },
  info: { icon: Info, cls: 'bg-canvas text-muted' },
};

export function InvoiceDetail({ doc, onChange }: { doc: InvoiceDoc; onChange: (fields: InvoiceFields) => void }) {
  const r = doc.result;
  if (!r || doc.status === 'processing') return <p className="p-6 text-muted">Extracting…</p>;
  if (r.error || !r.fields) return <p className="m-6 rounded-xl bg-bad-wash p-4 text-bad">{r.error}</p>;
  const fields = r.fields;
  const issues = r.issues ?? [];
  const byField = (key: string) => issues.filter((i) => i.field === key && i.level !== 'info');

  const set = (key: keyof InvoiceFields, raw: string, type?: string) =>
    onChange({ ...fields, [key]: raw === '' ? null : type === 'number' ? Number(raw) : raw });

  const blocking = issues.filter((i) => i.level !== 'info');

  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', r.method === 'claude' ? 'bg-claret-wash text-claret' : 'bg-canvas text-ink-soft')}>
          <Sparkles className="size-3.5" /> {r.method === 'claude' ? 'Extracted by Claude' : 'Extracted by rules'}
        </span>
        {blocking.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-wash px-2.5 py-1 text-xs font-medium text-ok">
            <CheckCircle2 className="size-3.5" /> All checks passed
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-wash px-2.5 py-1 text-xs font-medium text-warn">
            <AlertTriangle className="size-3.5" /> {blocking.length} to review
          </span>
        )}
      </div>
      {r.note && <p className="rounded-xl bg-warn-wash px-3 py-2 text-sm text-warn">{r.note}</p>}

      {issues.length > 0 && (
        <ul className="space-y-1.5">
          {issues.map((i: Issue, n) => {
            const { icon: Icon, cls } = ISSUE_STYLE[i.level];
            return (
              <li key={n} className={cx('flex items-start gap-2 rounded-lg px-3 py-2 text-sm', cls)}>
                <Icon className="mt-0.5 size-4 shrink-0" /> {i.message}
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(({ key, label, type, wide }) => {
          const problems = byField(key);
          const value = fields[key];
          return (
            <label key={key} className={cx('block', wide && 'col-span-2')}>
              <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
              <input
                type={type ?? 'text'}
                step={type === 'number' ? '0.01' : undefined}
                value={value ?? ''}
                placeholder="Not found"
                onChange={(e) => set(key, e.target.value, type)}
                title={problems.map((p) => p.message).join('\n') || undefined}
                className={cx(
                  'w-full rounded-lg border bg-panel px-3 py-2 text-sm transition focus:outline-none',
                  type === 'number' && 'num text-right',
                  problems.some((p) => p.level === 'error') ? 'border-bad ring-2 ring-bad/15' : problems.length ? 'border-warn ring-2 ring-warn/15' : value == null ? 'border-dashed border-line' : 'border-line focus:border-claret',
                )}
              />
            </label>
          );
        })}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Line items ({fields.line_items.length})</h3>
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-xs text-muted">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Description</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">Unit</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {fields.line_items.map((li, i) => (
                <tr key={i}>
                  <td className="px-3 py-2">{li.description}</td>
                  <td className="num px-3 py-2 text-right">{li.quantity ?? '—'}</td>
                  <td className="num px-3 py-2 text-right">{money(li.unit_price)}</td>
                  <td className="num px-3 py-2 text-right">{money(li.amount)}</td>
                </tr>
              ))}
              {fields.line_items.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-muted">
                    No line items detected
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="border-t border-line bg-canvas/60 text-sm">
              <tr>
                <td colSpan={3} className="px-3 py-1.5 text-right text-muted">
                  Line items total
                </td>
                <td className="num px-3 py-1.5 text-right">{money(fields.line_items.reduce((s, l) => s + (l.amount ?? 0), 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
