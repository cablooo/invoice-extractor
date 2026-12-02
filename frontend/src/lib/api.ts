import cloudnest from '../../../backend/samples/cloudnest-hosting.pdf?url';
import najd from '../../../backend/samples/najd-office-supplies.pdf?url';
import qahwa from '../../../backend/samples/bayt-al-qahwa-roasters.pdf?url';
import type { ExtractResult, InvoiceFields, Issue } from './types';

export const SAMPLES = [
  { name: 'najd-office-supplies.pdf', url: najd },
  { name: 'bayt-al-qahwa-roasters.pdf', url: qahwa },
  { name: 'cloudnest-hosting.pdf', url: cloudnest },
];

export async function sampleFiles(): Promise<File[]> {
  return Promise.all(SAMPLES.map(async (s) => new File([await (await fetch(s.url)).blob()], s.name, { type: 'application/pdf' })));
}

/* ---------------- demo mode: the Python package running in a worker ---------------- */

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (s: string) => void; reject: (e: Error) => void }>();
const listeners = new Set<(m: string) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('../engine/pyodide.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent) => {
      const m = e.data as { type: 'progress'; message: string } | { type: 'done'; id: number; out: string } | { type: 'failed'; id: number; message: string };
      if (m.type === 'progress') return listeners.forEach((fn) => fn(m.message));
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.type === 'done') p?.resolve(m.out);
      else p?.reject(new Error(m.message));
    });
  }
  return worker;
}

function call(message: Record<string, unknown>, transfer: Transferable[] = []): Promise<string> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, ...message }, transfer);
  });
}

export function onProgress(fn: (m: string) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function warmUp() {
  if (__DEMO__) getWorker();
}

/* ---------------- public API ---------------- */

export async function health(): Promise<{ mode: 'claude' | 'rules'; model: string | null }> {
  if (__DEMO__) return { mode: 'rules', model: null };
  try {
    return await (await fetch('/api/health')).json();
  } catch {
    return { mode: 'rules', model: null };
  }
}

export async function extract(file: File): Promise<ExtractResult> {
  if (__DEMO__) {
    const bytes = await file.arrayBuffer();
    return JSON.parse(await call({ op: 'extract', bytes, name: file.name }, [bytes]));
  }
  const form = new FormData();
  form.append('files', file);
  const res = await fetch('/api/extract', { method: 'POST', body: form });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? `Server error (${res.status})`);
  return (await res.json())[0];
}

export async function revalidate(fields: InvoiceFields): Promise<Issue[]> {
  if (__DEMO__) return JSON.parse(await call({ op: 'validate', fields: JSON.stringify(fields) }));
  const res = await fetch('/api/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) });
  return res.json();
}

export async function exportExcel(items: { file_name: string; method: string; fields: InvoiceFields }[]): Promise<Blob> {
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (__DEMO__) {
    const b64 = await call({ op: 'export', items: JSON.stringify(items) });
    return new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });
  }
  const res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(items) });
  if (!res.ok) throw new Error('Export failed.');
  return res.blob();
}
