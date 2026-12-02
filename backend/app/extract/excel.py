"""Excel export: one summary row per invoice plus a sheet of all line items."""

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
    """`results` are pipeline results: {file_name, method, fields: {...}, issues: [...]}."""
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
