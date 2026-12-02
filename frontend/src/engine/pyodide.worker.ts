/// <reference lib="webworker" />
/**
 * Runs the backend's extraction package (backend/app/extract) inside the browser with Pyodide.
 * Same Python files as the FastAPI server — imported verbatim at build time.
 */
import excelPy from '../../../backend/app/extract/excel.py?raw';
import initPy from '../../../backend/app/extract/__init__.py?raw';
import pipelinePy from '../../../backend/app/extract/pipeline.py?raw';
import rulesPy from '../../../backend/app/extract/rules.py?raw';
import schemaPy from '../../../backend/app/extract/schema.py?raw';
import validatePy from '../../../backend/app/extract/validate.py?raw';

const INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

interface Py {
  loadPackage(names: string[]): Promise<void>;
  runPython(code: string): unknown;
  runPythonAsync(code: string): Promise<unknown>;
  globals: { set(name: string, value: unknown): void };
  FS: { mkdirTree(path: string): void; writeFile(path: string, data: string): void };
}

type Request =
  | { id: number; op: 'extract'; bytes: ArrayBuffer; name: string }
  | { id: number; op: 'validate'; fields: string }
  | { id: number; op: 'export'; items: string };

const post = (m: unknown) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);
let ready: Promise<Py> | null = null;

function boot(): Promise<Py> {
  ready ??= (async () => {
    post({ type: 'progress', message: 'Downloading the Python runtime…' });
    const { loadPyodide } = (await import(/* @vite-ignore */ `${INDEX_URL}pyodide.mjs`)) as { loadPyodide: (o: { indexURL: string }) => Promise<Py> };
    const py = await loadPyodide({ indexURL: INDEX_URL });
    post({ type: 'progress', message: 'Installing pypdf, openpyxl and pydantic…' });
    await py.loadPackage(['micropip', 'pydantic']);
    await py.runPythonAsync('import micropip\nawait micropip.install(["pypdf", "openpyxl"])');
    py.FS.mkdirTree('/home/pyodide/extract');
    const files: Record<string, string> = {
      '__init__.py': initPy,
      'schema.py': schemaPy,
      'rules.py': rulesPy,
      'validate.py': validatePy,
      'excel.py': excelPy,
      'pipeline.py': pipelinePy,
    };
    for (const [name, src] of Object.entries(files)) py.FS.writeFile(`/home/pyodide/extract/${name}`, src);
    py.runPython(`
import base64, json, sys
sys.path.insert(0, "/home/pyodide")
from extract.pipeline import ExtractionError, process_pdf
from extract.schema import InvoiceFields
from extract.validate import validate
from extract.excel import build_workbook

def run_extract(data, name):
    try:
        return json.dumps(process_pdf(bytes(data), name))
    except ExtractionError as err:
        return json.dumps({"file_name": name, "error": str(err)})

def run_validate(fields_json):
    return json.dumps(validate(InvoiceFields.model_validate_json(fields_json)))

def run_export(items_json):
    items = json.loads(items_json)
    results = [{**i, "issues": validate(InvoiceFields.model_validate(i["fields"]))} for i in items]
    return base64.b64encode(build_workbook(results)).decode()
`);
    return py;
  })();
  return ready;
}

self.addEventListener('message', async (e: MessageEvent<Request>) => {
  const req = e.data;
  try {
    const py = await boot();
    let out: string;
    if (req.op === 'extract') {
      post({ type: 'progress', message: `Reading ${req.name}…` });
      py.globals.set('payload', new Uint8Array(req.bytes));
      py.globals.set('name', req.name);
      out = py.runPython('run_extract(payload.to_py(), name)') as string;
    } else if (req.op === 'validate') {
      py.globals.set('fields_json', req.fields);
      out = py.runPython('run_validate(fields_json)') as string;
    } else {
      py.globals.set('items_json', req.items);
      out = py.runPython('run_export(items_json)') as string;
    }
    post({ type: 'done', id: req.id, out });
  } catch (err) {
    post({ type: 'failed', id: req.id, message: (err as Error).message });
  }
});
