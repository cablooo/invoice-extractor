import { CheckCircle2, FileSpreadsheet, FileText, Loader2, Plus, Sparkles, Trash2, UploadCloud, XCircle } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { InvoiceDetail } from './components/InvoiceDetail';
import { exportExcel, extract, health, onProgress, revalidate, sampleFiles, warmUp } from './lib/api';
import type { InvoiceDoc, InvoiceFields } from './lib/types';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
let seq = 0;

export default function App() {
  const [docs, setDocs] = useState<InvoiceDoc[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<{ mode: 'claude' | 'rules'; model: string | null } | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const validateTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    warmUp();
    void health().then(setMode);
    return onProgress(setProgress);
  }, []);

  async function addFiles(files: File[]) {
    const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) return;
    const fresh: InvoiceDoc[] = pdfs.map((file) => ({ id: `d${++seq}`, file, url: URL.createObjectURL(file), status: 'processing' }));
    setDocs((d) => [...d, ...fresh]);
    setSelected((s) => s ?? fresh[0].id);
    setBusy(true);
    for (const doc of fresh) {
      try {
        const result = await extract(doc.file);
        setDocs((d) => d.map((x) => (x.id === doc.id ? { ...x, status: result.error ? 'error' : 'done', result } : x)));
      } catch (err) {
        setDocs((d) => d.map((x) => (x.id === doc.id ? { ...x, status: 'error', result: { file_name: doc.file.name, error: (err as Error).message } } : x)));
      }
    }
    setBusy(false);
    setProgress(null);
  }

  function updateFields(id: string, fields: InvoiceFields) {
    setDocs((d) => d.map((x) => (x.id === id && x.result ? { ...x, result: { ...x.result, fields } } : x)));
    window.clearTimeout(validateTimer.current);
    validateTimer.current = window.setTimeout(async () => {
      const issues = await revalidate(fields);
      setDocs((d) => d.map((x) => (x.id === id && x.result ? { ...x, result: { ...x.result, issues } } : x)));
    }, 400);
  }

  async function download() {
    const ready = docs.filter((d) => d.status === 'done' && d.result?.fields);
    if (!ready.length) return;
    setExporting(true);
    try {
      const blob = await exportExcel(ready.map((d) => ({ file_name: d.file.name, method: d.result!.method ?? 'rules', fields: d.result!.fields! })));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'invoices.xlsx';
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setExporting(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void addFiles([...e.dataTransfer.files]);
  }

  const current = docs.find((d) => d.id === selected);
  const doneCount = docs.filter((d) => d.status === 'done').length;

  return (
    <div className="flex min-h-dvh flex-col" onDragOver={(e) => (e.preventDefault(), setDragging(true))} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      {__DEMO__ && (
        <div className="bg-ink px-4 py-1.5 text-center text-xs text-white/80">
          Live demo · the Python extraction code runs in your browser via Pyodide — your PDFs never leave your device
        </div>
      )}
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-4 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-claret text-white">
              <FileText className="size-5" />
            </span>
            <div className="leading-tight">
              <p className="font-semibold">Ledgerly</p>
              <p className="text-xs text-muted">PDF invoices → structured data</p>
            </div>
          </div>
          {mode && (
            <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs', mode.mode === 'claude' ? 'bg-claret-wash text-claret' : 'bg-canvas text-ink-soft')}>
              <Sparkles className="size-3.5" /> {mode.mode === 'claude' ? `Claude · ${mode.model}` : 'Rule-based extraction'}
            </span>
          )}
          <div className="ms-auto flex items-center gap-2">
            {busy && (
              <span className="inline-flex items-center gap-2 text-sm text-muted">
                <Loader2 className="size-4 animate-spin" /> {progress ?? 'Extracting…'}
              </span>
            )}
            {docs.length > 0 && (
              <button onClick={() => input.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm hover:border-ink">
                <Plus className="size-4" /> Add PDFs
              </button>
            )}
            <button
              onClick={download}
              disabled={!doneCount || exporting}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-claret px-4 text-sm font-medium text-white transition hover:bg-claret-deep disabled:opacity-40"
            >
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} Export to Excel {doneCount > 0 && `(${doneCount})`}
            </button>
          </div>
        </div>
      </header>
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => (void addFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />

      {docs.length === 0 ? (
        <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-12">
          <h1 className="max-w-2xl text-5xl leading-[1.05] font-semibold tracking-tight">
            Turn PDF invoices into a <span className="text-claret">clean spreadsheet</span>.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-ink-soft">
            Drop in invoices from any supplier. Ledgerly pulls out numbers, dates, VAT details and line items, checks the maths, and exports everything to Excel.
          </p>
          <div className={cx('ledger mt-10 flex min-h-72 flex-col items-center justify-center gap-5 rounded-3xl border-2 border-dashed px-6 py-12 text-center transition', dragging ? 'border-claret' : 'border-line')}>
            {busy ? (
              <>
                <Loader2 className="size-9 animate-spin text-claret" />
                <p className="text-ink-soft">{progress ?? 'Extracting…'}</p>
                {__DEMO__ && <p className="max-w-sm text-xs text-muted">The first run downloads Python, pypdf and openpyxl (WebAssembly) — about 20 seconds, then cached.</p>}
              </>
            ) : (
              <>
                <UploadCloud className="size-10 text-claret" />
                <p className="text-xl font-medium">Drag PDF invoices here</p>
                <div className="flex flex-wrap justify-center gap-3">
                  <button onClick={() => input.current?.click()} className="h-11 rounded-full bg-ink px-5 font-medium text-white hover:bg-ink-soft">
                    Choose files
                  </button>
                  <button onClick={async () => addFiles(await sampleFiles())} className="h-11 rounded-full bg-claret px-5 font-medium text-white hover:bg-claret-deep">
                    Try 3 sample invoices
                  </button>
                </div>
                <p className="text-xs text-muted">Text-based PDFs work offline with the rule engine · scans need the Claude mode (API key)</p>
              </>
            )}
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-3">
            {[
              ['Two extraction engines', 'Claude reads the PDF directly and returns typed fields via structured outputs; a layout-aware rule engine works with no key.'],
              ['Checks the maths', 'Subtotal + VAT = total, 15% Saudi VAT, line items vs subtotal, VAT number format, due dates.'],
              ['Excel in one click', 'An “Invoices” summary sheet and a “Line items” sheet, formatted and filterable.'],
            ].map(([t, b]) => (
              <div key={t} className="border-t-2 border-claret pt-4">
                <p className="font-medium">{t}</p>
                <p className="mt-1 text-sm text-muted">{b}</p>
              </div>
            ))}
          </div>
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 p-4 lg:h-[calc(100dvh-64px)] lg:grid-cols-[260px_1fr_440px]">
          <aside className="overflow-y-auto rounded-2xl border border-line bg-panel p-2">
            {docs.map((d) => {
              const problems = d.result?.issues?.filter((i) => i.level !== 'info').length ?? 0;
              return (
                <button
                  key={d.id}
                  onClick={() => setSelected(d.id)}
                  className={cx('flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition', selected === d.id ? 'bg-claret-wash' : 'hover:bg-canvas')}
                >
                  {d.status === 'processing' ? (
                    <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted" />
                  ) : d.status === 'error' ? (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-bad" />
                  ) : (
                    <CheckCircle2 className={cx('mt-0.5 size-4 shrink-0', problems ? 'text-warn' : 'text-ok')} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{d.result?.fields?.vendor_name ?? d.file.name}</span>
                    <span className="num block truncate text-xs text-muted">
                      {d.result?.fields ? `${d.result.fields.invoice_number ?? '—'} · ${d.result.fields.total?.toLocaleString('en-US', { minimumFractionDigits: 2 }) ?? '—'}` : d.status === 'error' ? 'Could not read' : 'Extracting…'}
                    </span>
                  </span>
                  {problems > 0 && <span className="rounded-full bg-warn-wash px-1.5 text-xs text-warn">{problems}</span>}
                </button>
              );
            })}
            <button onClick={() => (setDocs([]), setSelected(null))} className="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-canvas">
              <Trash2 className="size-4" /> Clear all
            </button>
          </aside>
          <section className="min-h-[60vh] overflow-hidden rounded-2xl border border-line bg-panel">
            {current && <iframe key={current.id} src={current.url} title={current.file.name} className="h-full min-h-[60vh] w-full" />}
          </section>
          <section className="overflow-y-auto rounded-2xl border border-line bg-panel">
            {current && <InvoiceDetail doc={current} onChange={(f) => updateFields(current.id, f)} />}
          </section>
        </main>
      )}
    </div>
  );
}
