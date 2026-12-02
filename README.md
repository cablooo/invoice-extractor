# Ledgerly: PDF invoice extractor

Upload PDF invoices and get structured data: invoice number, dates, vendor and customer with VAT numbers, totals and every line item. Ledgerly then **checks the maths** and exports everything to a formatted **Excel** workbook. It's built with **Python, FastAPI and React**, uses **Claude** for extraction, and has a rule-based fallback that works without an API key.

**Live demo:** https://cablooo.github.io/invoice-extractor/
The demo runs the **same Python extraction package in your browser** via Pyodide, so your PDFs never leave your device. The first run downloads Python, pypdf and openpyxl (about 20 s).

![Review screen](docs/screenshots/review.png)

## Features

- **Batch upload.** Drag in several PDFs, or try the three bundled sample invoices. Each one comes from a different fictional supplier with a different layout and different labels.
- **Two extraction engines:**
  - **Claude** (when `ANTHROPIC_API_KEY` is set). The PDF is sent as a `document` block, so Claude reads text *and* scanned images, and the response is constrained to a Pydantic schema with **structured outputs** (`messages.parse`).
  - **Rule engine** (always available). Layout-aware parsing of the PDF text. Lines are split into cells on 2+ spaces, so two-column headers and table rows stay apart. Label patterns cover the common variants ("Invoice #", "Issue date", "Net Amount", "Grand Total", "Total incl. VAT"…). Dates are normalised to ISO, and Saudi VAT numbers (15 digits, 3…3) are assigned to seller or buyer.
  - If the AI call fails, the invoice is still processed by the rules, with a note.
- **Validation:** subtotal + VAT = total, VAT = 15% of the subtotal, line items sum to the subtotal, each line's qty × price = amount, VAT-number format, and due date after issue date. One sample has a deliberate VAT error, and it gets flagged.
- **Review and correct.** The PDF preview sits side by side with editable fields. Problem fields are highlighted, and edits are re-validated instantly.
- **Excel export.** An *Invoices* summary sheet (one row per invoice, including the issues found) and a *Line items* sheet, with money formats, frozen headers and filters.

| Validation | Upload |
| --- | --- |
| ![A VAT mismatch is flagged](docs/screenshots/validation.png) | ![Upload screen](docs/screenshots/upload.png) |

## Architecture

```
backend/app/extract/      ← pure Python: pypdf + pydantic + openpyxl
  pipeline.py   PDF → text → (Claude | rules) → validate
  rules.py      layout-aware rule-based extraction
  validate.py   arithmetic and format checks
  excel.py      workbook builder
  schema.py     InvoiceFields / LineItem (Pydantic)
backend/app/llm.py         Claude extractor (structured outputs, PDF document input)
backend/app/main.py        FastAPI: /api/extract, /api/validate, /api/export, /api/samples
frontend/                  React + TypeScript UI
frontend/src/engine/       Web Worker that runs backend/app/extract/*.py in Pyodide (demo build)
```

**Claude settings:**
- model `claude-opus-5-5` (`CLAUDE_MODEL`) at effort `medium` (`CLAUDE_EFFORT`), because accuracy matters more than speed for extraction
- `output_format=InvoiceFields` for typed, schema-valid output
- server-side refusal fallback (`fallbacks="default"`)
- a refusal or empty parse falls back to the rule engine

## Tech stack

| Layer | Tools |
| --- | --- |
| Backend | Python 3.11+, FastAPI, pypdf, Pydantic, openpyxl, Anthropic Python SDK, pytest |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, lucide-react |
| Browser runtime | Pyodide (CPython on WebAssembly) in a Web Worker, with micropip-installed pypdf and openpyxl |
| Samples | reportlab (`scripts/make_samples.py`) |

## Getting started

**Backend** (Python 3.11+):

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env               # optional: add ANTHROPIC_API_KEY for Claude extraction
uvicorn app.main:app --reload --port 8001
```

**Frontend** (Node 20.19+ or 22.12+):

```bash
cd frontend
npm install
npm run dev        # http://localhost:5178 (proxies /api to :8001)
```

Without an API key, everything works with the rule engine. `.env` is git-ignored, so never commit it.

| Where | Command | What it does |
| --- | --- | --- |
| backend | `pytest` | 13 tests: cell splitting, date formats, three invoice layouts, validation, LLM-failure fallback, API extract and Excel export. Runs with warnings as errors and never calls the API. |
| backend | `python scripts/make_samples.py` | Regenerate the sample PDFs |
| frontend | `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| frontend | `npm run deploy` | Build the Pyodide demo and publish it to GitHub Pages |

## What I learned

- **Layout is information.** Extracting text with pypdf's layout mode and splitting on runs of 2+ spaces kept columns apart, which made two-column headers and tables parseable with simple rules.
- **Small regex details cause big bugs.** A greedy optional group merged "4" and "649.00" into one cell, so every other line item vanished. A short amount pattern read the VAT *registration number* as the VAT *amount*. Both showed up immediately once I checked the validator's output on real samples.
- **Validation turns extraction into a product.** Arithmetic cross-checks catch extraction mistakes and genuine invoice errors with the same code, and they tell the reviewer exactly where to look.
- **Structured outputs remove the parsing layer.** Constraining Claude to the same Pydantic model the rule engine fills means both engines feed one validator, one UI and one exporter.
- **Pure-Python cores travel well.** Choosing pypdf and openpyxl over native libraries let the exact backend package run in the browser through Pyodide.

## License

MIT. The sample invoices and companies are fictional.
