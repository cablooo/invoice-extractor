const e=`https://cdn.jsdelivr.net/pyodide/v314.0.8/full/`,t=e=>self.postMessage(e);let n=null;function r(){return n??=(async()=>{t({type:`progress`,message:`Downloading the Python runtime…`});let{loadPyodide:n}=await import(
/* @vite-ignore */
`${e}pyodide.mjs`),r=await n({indexURL:e});t({type:`progress`,message:`Installing pypdf, openpyxl and pydantic…`}),await r.loadPackage([`micropip`,`pydantic`]),await r.runPythonAsync(`import micropip
await micropip.install(["pypdf", "openpyxl"])`),r.FS.mkdirTree(`/home/pyodide/extract`);for(let[e,t]of Object.entries({"__init__.py":``,"schema.py":`"""The structured invoice shape shared by the rule-based extractor, the LLM extractor and the exports."""

from __future__ import annotations

from pydantic import BaseModel, Field


class LineItem(BaseModel):
    description: str
    quantity: float | None = None
    unit_price: float | None = None
    amount: float | None = None


class InvoiceFields(BaseModel):
    invoice_number: str | None = Field(None, description="Invoice number or ID exactly as printed")
    invoice_date: str | None = Field(None, description="Issue date in ISO format YYYY-MM-DD")
    due_date: str | None = Field(None, description="Payment due date in ISO format YYYY-MM-DD")
    vendor_name: str | None = Field(None, description="Legal name of the company that issued the invoice")
    vendor_vat: str | None = Field(None, description="Seller VAT / tax registration number, digits only")
    customer_name: str | None = Field(None, description="Name of the billed customer")
    customer_vat: str | None = Field(None, description="Customer VAT / tax registration number, digits only")
    currency: str | None = Field(None, description="ISO 4217 currency code, e.g. SAR")
    subtotal: float | None = Field(None, description="Total before VAT")
    vat_amount: float | None = Field(None, description="VAT / tax amount")
    total: float | None = Field(None, description="Grand total including VAT")
    line_items: list[LineItem] = Field(default_factory=list)


FIELD_LABELS = {
    "invoice_number": "Invoice number",
    "invoice_date": "Invoice date",
    "due_date": "Due date",
    "vendor_name": "Vendor",
    "vendor_vat": "Vendor VAT no.",
    "customer_name": "Customer",
    "customer_vat": "Customer VAT no.",
    "currency": "Currency",
    "subtotal": "Subtotal",
    "vat_amount": "VAT",
    "total": "Total",
}
`,"rules.py":`"""\r
Rule-based invoice extraction from layout-preserving PDF text.\r
\r
Lines are split into "cells" wherever there are 2+ spaces, which keeps two-column\r
headers ("Invoice #: X      Customer: Y") apart. Labels are matched per cell, with a\r
column-aware lookup for blocks like "Bill To:" whose value sits on the next line.\r
"""\r
\r
from __future__ import annotations\r
\r
import re\r
from dataclasses import dataclass\r
from datetime import datetime\r
\r
from .schema import InvoiceFields, LineItem\r
\r
\r
@dataclass\r
class Cell:\r
    text: str\r
    start: int\r
\r
\r
def cells(line: str) -> list[Cell]:\r
    # A cell is a run of words separated by single spaces; 2+ spaces start a new cell.\r
    return [Cell(m.group(0), m.start()) for m in re.finditer(r"\\S+(?: \\S+)*", line)]\r
\r
\r
AMOUNT = r"-?\\d+(?:,\\d{3})*(?:\\.\\d{1,2})?"\r
VAT_NO = re.compile(r"\\b3\\d{13}3\\b")\r
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()\r
\r
\r
def to_amount(text: str) -> float | None:\r
    m = re.search(AMOUNT, text.replace(" ", "") if re.search(r"\\d \\d{3}", text) else text)\r
    return float(m.group(0).replace(",", "")) if m else None\r
\r
\r
def to_iso_date(text: str) -> str | None:\r
    text = text.strip().rstrip(".")\r
    patterns = ["%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y", "%d %b %Y", "%d %B %Y", "%b %d, %Y", "%B %d, %Y", "%Y/%m/%d"]\r
    m = re.search(r"\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|\\d{4}[/-]\\d{1,2}[/-]\\d{1,2}|\\d{1,2} [A-Za-z]{3,9} \\d{4}|[A-Za-z]{3,9} \\d{1,2}, \\d{4}", text)\r
    if not m:\r
        return None\r
    for p in patterns:\r
        try:\r
            return datetime.strptime(m.group(0), p).date().isoformat()\r
        except ValueError:\r
            continue\r
    return None\r
\r
\r
LABELS = {\r
    "invoice_number": r"invoice\\s*(?:no\\.?|number|#|num\\.?)|inv\\.?\\s*#|invoice id",\r
    "invoice_date": r"invoice\\s*date|issue\\s*date|date\\s*of\\s*issue|^date",\r
    "due_date": r"due\\s*date|payment\\s*due|due\\s*on|pay\\s*by",\r
    "customer": r"bill(?:ed)?\\s*to|invoice\\s*to|sold\\s*to|customer(?!\\s*vat)",\r
    "subtotal": r"sub\\s*-?\\s*total|total\\s*excl\\.?\\s*vat|net\\s*amount|amount\\s*before\\s*vat|total\\s*before\\s*tax",\r
    "vat_amount": r"^vat\\b|vat\\s*\\(?\\d+\\s*%|vat\\s*amount|^tax\\b|tax\\s*\\(?\\d+\\s*%",\r
    "total": r"grand\\s*total|total\\s*amount\\s*due|amount\\s*due|total\\s*incl\\.?\\s*vat|total\\s*due|^total\\b(?!\\s*excl)",\r
}\r
\r
\r
def _value_after_label(cell_text: str, label_re: str) -> str | None:\r
    m = re.search(rf"(?:{label_re})\\s*[:#]?\\s*(.*)$", cell_text, re.IGNORECASE)\r
    return m.group(1).strip(" :#") if m else None\r
\r
\r
def extract_with_rules(text: str) -> InvoiceFields:\r
    lines = [line.rstrip() for line in text.splitlines() if line.strip()]\r
    grid = [cells(line) for line in lines]\r
    found: dict[str, object] = {}\r
\r
    def lookup(key: str) -> tuple[int, Cell, str] | None:\r
        for i, row in enumerate(grid):\r
            for cell in row:\r
                value = _value_after_label(cell.text, LABELS[key])\r
                if value is not None:\r
                    return i, cell, value\r
        return None\r
\r
    # Simple label: value fields\r
    for key in ("invoice_number", "invoice_date", "due_date"):\r
        hit = lookup(key)\r
        if hit:\r
            value = hit[2]\r
            found[key] = to_iso_date(value) if key.endswith("date") else value.split()[0] if value else None\r
\r
    # Money fields: the amount may be in the same cell or the next cell on the row\r
    for key in ("subtotal", "vat_amount", "total"):\r
        for i, row in enumerate(grid):\r
            for j, cell in enumerate(row):\r
                is_label = re.search(LABELS[key], cell.text, re.IGNORECASE)\r
                # "VAT Registration Number: 3101…" is an ID, not an amount; "Subtotal" is not "Total".\r
                is_id = re.search(r"reg|number|\\bno\\b|\\bid\\b|#", cell.text, re.IGNORECASE)\r
                if is_label and not is_id and not (key == "total" and re.search(LABELS["subtotal"], cell.text, re.IGNORECASE)):\r
                    candidates = [cell.text.split(":")[-1]] + [c.text for c in row[j + 1 :]]\r
                    for cand in candidates:\r
                        stripped = VAT_NO.sub("", re.sub(r"(?i)sar|ر\\.س|usd|\\$|vat\\s*\\(?\\d+\\s*%\\)?|\\(?\\d+\\s*%\\)?", "", cand))\r
                        amount = to_amount(stripped)\r
                        if amount is not None and re.search(r"\\d", stripped):\r
                            found.setdefault(key, amount)\r
                            break\r
                if key in found:\r
                    break\r
            if key in found:\r
                break\r
\r
    # Customer: inline ("Customer: X") or the line below a "Bill To:" label, in the same column\r
    hit = lookup("customer")\r
    if hit:\r
        i, cell, value = hit\r
        if value and not VAT_NO.search(value):\r
            found["customer_name"] = value\r
        else:\r
            for row in grid[i + 1 : i + 3]:\r
                below = [c for c in row if abs(c.start - cell.start) <= 8]\r
                if below and below[0].text:\r
                    found["customer_name"] = below[0].text\r
                    break\r
\r
    # VAT numbers: the one next to a customer label belongs to the buyer, otherwise the first is the seller's\r
    vat_numbers = [(i, m.group(0)) for i, line in enumerate(lines) for m in VAT_NO.finditer(line)]\r
    customer_line = hit[0] if hit else None\r
    for i, number in vat_numbers:\r
        line = lines[i].lower()\r
        is_customer = "customer" in line or (customer_line is not None and i > customer_line and i - customer_line <= 3 and "vat no" in line.replace(".", ""))\r
        if is_customer and "customer_vat" not in found:\r
            found["customer_vat"] = number\r
        elif "vendor_vat" not in found:\r
            found["vendor_vat"] = number\r
    if "customer_vat" not in found and len(vat_numbers) >= 2:\r
        found["customer_vat"] = vat_numbers[1][1]\r
\r
    # Vendor: the most company-like name among the first lines\r
    head = [row[0].text for row in grid[:4] if row]\r
    company = next((t for t in head if re.search(r"\\b(co\\.?|ltd\\.?|llc|company|est\\.?|group|roasters|supplies)\\b", t, re.IGNORECASE)), None)\r
    vendor = company or next((t for t in head if not re.fullmatch(r"(tax\\s*)?invoice", t, re.IGNORECASE)), None)\r
    if vendor:\r
        found["vendor_name"] = re.split(r"\\s+[-–|]\\s+", vendor)[0].strip()\r
\r
    upper = text.upper()\r
    found["currency"] = "SAR" if ("SAR" in upper or "ر.س" in text or "RIYAL" in upper) else "USD" if ("USD" in upper or "$" in text) else None\r
\r
    found["line_items"] = _line_items(grid)\r
    return InvoiceFields(**found)\r
\r
\r
def _line_items(grid: list[list[Cell]]) -> list[LineItem]:\r
    """Rows between the table header and the first totals row: description … qty  price  amount."""\r
    start = next(\r
        (i for i, row in enumerate(grid) if any(re.match(r"description|item", c.text, re.I) for c in row)\r
         and any(re.match(r"qty|quantity", c.text, re.I) for c in row)),\r
        None,\r
    )\r
    if start is None:\r
        return []\r
    items: list[LineItem] = []\r
    for row in grid[start + 1 :]:\r
        texts = [c.text for c in row]\r
        if any(re.search(LABELS[k], t, re.I) for t in texts for k in ("subtotal", "total", "vat_amount")):\r
            break\r
        numbers = [t for t in texts if re.fullmatch(AMOUNT, t)]\r
        words = [t for t in texts if not re.fullmatch(AMOUNT, t)]\r
        if len(numbers) >= 3 and words:\r
            qty, unit, amount = (float(n.replace(",", "")) for n in numbers[-3:])\r
            # Prefer the longest text cell as the description (skips SKU/code columns)\r
            items.append(LineItem(description=max(words, key=len), quantity=qty, unit_price=unit, amount=amount))\r
    return items\r
`,"validate.py":`"""Cross-checks that catch extraction mistakes and genuine invoice errors."""

from __future__ import annotations

from .schema import InvoiceFields

STANDARD_VAT_RATE = 0.15  # Saudi Arabia
TOLERANCE = 0.05


def validate(inv: InvoiceFields) -> list[dict[str, str]]:
    issues: list[dict[str, str]] = []

    def add(level: str, field: str, message: str) -> None:
        issues.append({"level": level, "field": field, "message": message})

    for key, label in [("invoice_number", "Invoice number"), ("invoice_date", "Invoice date"), ("vendor_name", "Vendor"), ("total", "Total")]:
        if getattr(inv, key) in (None, ""):
            add("error", key, f"{label} was not found.")

    if inv.subtotal is not None and inv.vat_amount is not None and inv.total is not None:
        if abs(inv.subtotal + inv.vat_amount - inv.total) > TOLERANCE:
            add("error", "total", f"Subtotal + VAT = {inv.subtotal + inv.vat_amount:,.2f}, but the total says {inv.total:,.2f}.")
    if inv.subtotal is not None and inv.vat_amount is not None:
        expected = round(inv.subtotal * STANDARD_VAT_RATE, 2)
        if abs(expected - inv.vat_amount) > TOLERANCE:
            add("warning", "vat_amount", f"VAT is {inv.vat_amount:,.2f}; 15% of the subtotal would be {expected:,.2f}.")

    if inv.line_items:
        line_sum = round(sum(i.amount or 0 for i in inv.line_items), 2)
        if inv.subtotal is not None and abs(line_sum - inv.subtotal) > TOLERANCE:
            add("warning", "line_items", f"Line items add up to {line_sum:,.2f} but the subtotal is {inv.subtotal:,.2f}.")
        for n, item in enumerate(inv.line_items, 1):
            if item.quantity is not None and item.unit_price is not None and item.amount is not None:
                if abs(item.quantity * item.unit_price - item.amount) > TOLERANCE:
                    add("warning", "line_items", f"Line {n}: {item.quantity:g} × {item.unit_price:,.2f} ≠ {item.amount:,.2f}.")
    else:
        add("info", "line_items", "No line items were detected.")

    for key, label in [("vendor_vat", "Vendor VAT number"), ("customer_vat", "Customer VAT number")]:
        value = getattr(inv, key)
        if value and not (len(value) == 15 and value.isdigit() and value[0] == "3" and value[-1] == "3"):
            add("warning", key, f"{label} should be 15 digits starting and ending with 3.")

    if inv.invoice_date and inv.due_date and inv.due_date < inv.invoice_date:
        add("warning", "due_date", "The due date is before the invoice date.")
    return issues
`,"excel.py":`"""Excel export: one summary row per invoice plus a sheet of all line items."""

from __future__ import annotations

import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADER_FILL = PatternFill("solid", fgColor="0F3D3E")
HEADER_FONT = Font(bold=True, color="FFFFFF")
MONEY = "#,##0.00"

SUMMARY_COLUMNS = [
    ("File", "file_name", 28),
    ("Invoice no.", "invoice_number", 18),
    ("Invoice date", "invoice_date", 13),
    ("Due date", "due_date", 13),
    ("Vendor", "vendor_name", 28),
    ("Vendor VAT", "vendor_vat", 18),
    ("Customer", "customer_name", 26),
    ("Customer VAT", "customer_vat", 18),
    ("Currency", "currency", 9),
    ("Subtotal", "subtotal", 14),
    ("VAT", "vat_amount", 12),
    ("Total", "total", 14),
    ("Extracted by", "method", 12),
    ("Issues", "issues", 50),
]


def _style_header(ws, widths: list[int]) -> None:
    for col, width in enumerate(widths, 1):
        cell = ws.cell(row=1, column=col)
        cell.fill, cell.font = HEADER_FILL, HEADER_FONT
        cell.alignment = Alignment(vertical="center")
        ws.column_dimensions[get_column_letter(col)].width = width
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions


def build_workbook(results: list[dict]) -> bytes:
    """\`results\` are pipeline results: {file_name, method, fields: {...}, issues: [...]}."""
    wb = Workbook()
    summary = wb.active
    summary.title = "Invoices"
    summary.append([c[0] for c in SUMMARY_COLUMNS])
    for r in results:
        f = r["fields"]
        row = []
        for _, key, _ in SUMMARY_COLUMNS:
            if key == "file_name":
                row.append(r.get("file_name"))
            elif key == "method":
                row.append(r.get("method"))
            elif key == "issues":
                row.append("; ".join(i["message"] for i in r.get("issues", []) if i["level"] != "info") or "OK")
            else:
                row.append(f.get(key))
        summary.append(row)
    for row in summary.iter_rows(min_row=2):
        for cell in row[9:12]:
            cell.number_format = MONEY
    _style_header(summary, [c[2] for c in SUMMARY_COLUMNS])

    items = wb.create_sheet("Line items")
    items.append(["Invoice no.", "Vendor", "Description", "Quantity", "Unit price", "Amount"])
    for r in results:
        f = r["fields"]
        for li in f.get("line_items", []):
            items.append([f.get("invoice_number"), f.get("vendor_name"), li.get("description"), li.get("quantity"), li.get("unit_price"), li.get("amount")])
    for row in items.iter_rows(min_row=2):
        row[4].number_format = row[5].number_format = MONEY
    _style_header(items, [18, 28, 48, 10, 14, 14])

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
`,"pipeline.py":`"""
PDF → structured invoice → validation. Pure Python (pypdf, pydantic, openpyxl), so the
same package also runs in the browser through Pyodide for the static demo.
"""

from __future__ import annotations

import io
from collections.abc import Callable

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from .rules import extract_with_rules
from .schema import InvoiceFields
from .validate import validate

MAX_PAGES = 10


class ExtractionError(ValueError):
    """The file can't be processed (not a PDF, encrypted, scanned image without text…)."""


def pdf_text(data: bytes) -> str:
    if not data.startswith(b"%PDF"):
        raise ExtractionError("This file is not a PDF.")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ExtractionError("The PDF is password-protected.")
        pages = reader.pages[:MAX_PAGES]
        return "\\n".join(page.extract_text(extraction_mode="layout") or "" for page in pages)
    except PdfReadError as err:
        raise ExtractionError(f"The PDF could not be read ({err}).") from err


LlmExtractor = Callable[[bytes], InvoiceFields]


def process_pdf(data: bytes, file_name: str, llm: LlmExtractor | None = None) -> dict:
    """
    Extracts fields with the LLM when one is provided (it reads the PDF itself, so it also
    handles scans and unusual layouts), falling back to the rule-based extractor.
    """
    text = pdf_text(data)
    method, note, fields = "rules", None, None

    if llm is not None:
        try:
            fields = llm(data)
            method = "claude"
        except Exception as err:  # noqa: BLE001 — any LLM failure falls back to rules
            note = f"AI extraction failed ({type(err).__name__}); used the rule-based extractor instead."

    if fields is None:
        if not text.strip():
            raise ExtractionError("No text found — this looks like a scanned image. Configure an API key to extract it with Claude.")
        fields = extract_with_rules(text)

    return {
        "file_name": file_name,
        "method": method,
        "note": note,
        "fields": fields.model_dump(),
        "issues": validate(fields),
        "text_preview": text[:4000],
    }
`}))r.FS.writeFile(`/home/pyodide/extract/${e}`,t);return r.runPython(`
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
`),r})(),n}self.addEventListener(`message`,async e=>{let n=e.data;try{let e=await r(),i;n.op===`extract`?(t({type:`progress`,message:`Reading ${n.name}…`}),e.globals.set(`payload`,new Uint8Array(n.bytes)),e.globals.set(`name`,n.name),i=e.runPython(`run_extract(payload.to_py(), name)`)):n.op===`validate`?(e.globals.set(`fields_json`,n.fields),i=e.runPython(`run_validate(fields_json)`)):(e.globals.set(`items_json`,n.items),i=e.runPython(`run_export(items_json)`)),t({type:`done`,id:n.id,out:i})}catch(e){t({type:`failed`,id:n.id,message:e.message})}});