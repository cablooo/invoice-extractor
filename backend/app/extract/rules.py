"""
Rule-based invoice extraction from layout-preserving PDF text.

Lines are split into "cells" wherever there are 2+ spaces, which keeps two-column
headers ("Invoice #: X      Customer: Y") apart. Labels are matched per cell, with a
column-aware lookup for blocks like "Bill To:" whose value sits on the next line.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime

from .schema import InvoiceFields, LineItem


@dataclass
class Cell:
    text: str
    start: int


def cells(line: str) -> list[Cell]:
    # A cell is a run of words separated by single spaces; 2+ spaces start a new cell.
    return [Cell(m.group(0), m.start()) for m in re.finditer(r"\S+(?: \S+)*", line)]


AMOUNT = r"-?\d+(?:,\d{3})*(?:\.\d{1,2})?"
VAT_NO = re.compile(r"\b3\d{13}3\b")
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


def to_amount(text: str) -> float | None:
    m = re.search(AMOUNT, text.replace(" ", "") if re.search(r"\d \d{3}", text) else text)
    return float(m.group(0).replace(",", "")) if m else None


def to_iso_date(text: str) -> str | None:
    text = text.strip().rstrip(".")
    patterns = ["%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y", "%d %b %Y", "%d %B %Y", "%b %d, %Y", "%B %d, %Y", "%Y/%m/%d"]
    m = re.search(r"\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2} [A-Za-z]{3,9} \d{4}|[A-Za-z]{3,9} \d{1,2}, \d{4}", text)
    if not m:
        return None
    for p in patterns:
        try:
            return datetime.strptime(m.group(0), p).date().isoformat()
        except ValueError:
            continue
    return None


LABELS = {
    "invoice_number": r"invoice\s*(?:no\.?|number|#|num\.?)|inv\.?\s*#|invoice id",
    "invoice_date": r"invoice\s*date|issue\s*date|date\s*of\s*issue|^date",
    "due_date": r"due\s*date|payment\s*due|due\s*on|pay\s*by",
    "customer": r"bill(?:ed)?\s*to|invoice\s*to|sold\s*to|customer(?!\s*vat)",
    "subtotal": r"sub\s*-?\s*total|total\s*excl\.?\s*vat|net\s*amount|amount\s*before\s*vat|total\s*before\s*tax",
    "vat_amount": r"^vat\b|vat\s*\(?\d+\s*%|vat\s*amount|^tax\b|tax\s*\(?\d+\s*%",
    "total": r"grand\s*total|total\s*amount\s*due|amount\s*due|total\s*incl\.?\s*vat|total\s*due|^total\b(?!\s*excl)",
}


def _value_after_label(cell_text: str, label_re: str) -> str | None:
    m = re.search(rf"(?:{label_re})\s*[:#]?\s*(.*)$", cell_text, re.IGNORECASE)
    return m.group(1).strip(" :#") if m else None


def extract_with_rules(text: str) -> InvoiceFields:
    lines = [line.rstrip() for line in text.splitlines() if line.strip()]
    grid = [cells(line) for line in lines]
    found: dict[str, object] = {}

    def lookup(key: str) -> tuple[int, Cell, str] | None:
        for i, row in enumerate(grid):
            for cell in row:
                value = _value_after_label(cell.text, LABELS[key])
                if value is not None:
                    return i, cell, value
        return None

    # Simple label: value fields
    for key in ("invoice_number", "invoice_date", "due_date"):
        hit = lookup(key)
        if hit:
            value = hit[2]
            found[key] = to_iso_date(value) if key.endswith("date") else value.split()[0] if value else None

    # Money fields: the amount may be in the same cell or the next cell on the row
    for key in ("subtotal", "vat_amount", "total"):
        for i, row in enumerate(grid):
            for j, cell in enumerate(row):
                is_label = re.search(LABELS[key], cell.text, re.IGNORECASE)
                # "VAT Registration Number: 3101…" is an ID, not an amount; "Subtotal" is not "Total".
                is_id = re.search(r"reg|number|\bno\b|\bid\b|#", cell.text, re.IGNORECASE)
                if is_label and not is_id and not (key == "total" and re.search(LABELS["subtotal"], cell.text, re.IGNORECASE)):
                    candidates = [cell.text.split(":")[-1]] + [c.text for c in row[j + 1 :]]
                    for cand in candidates:
                        stripped = VAT_NO.sub("", re.sub(r"(?i)sar|ر\.س|usd|\$|vat\s*\(?\d+\s*%\)?|\(?\d+\s*%\)?", "", cand))
                        amount = to_amount(stripped)
                        if amount is not None and re.search(r"\d", stripped):
                            found.setdefault(key, amount)
                            break
                if key in found:
                    break
            if key in found:
                break

    # Customer: inline ("Customer: X") or the line below a "Bill To:" label, in the same column
    hit = lookup("customer")
    if hit:
        i, cell, value = hit
        if value and not VAT_NO.search(value):
            found["customer_name"] = value
        else:
            for row in grid[i + 1 : i + 3]:
                below = [c for c in row if abs(c.start - cell.start) <= 8]
                if below and below[0].text:
                    found["customer_name"] = below[0].text
                    break

    # VAT numbers: the one next to a customer label belongs to the buyer, otherwise the first is the seller's
    vat_numbers = [(i, m.group(0)) for i, line in enumerate(lines) for m in VAT_NO.finditer(line)]
    customer_line = hit[0] if hit else None
    for i, number in vat_numbers:
        line = lines[i].lower()
        is_customer = "customer" in line or (customer_line is not None and i > customer_line and i - customer_line <= 3 and "vat no" in line.replace(".", ""))
        if is_customer and "customer_vat" not in found:
            found["customer_vat"] = number
        elif "vendor_vat" not in found:
            found["vendor_vat"] = number
    if "customer_vat" not in found and len(vat_numbers) >= 2:
        found["customer_vat"] = vat_numbers[1][1]

    # Vendor: the most company-like name among the first lines
    head = [row[0].text for row in grid[:4] if row]
    company = next((t for t in head if re.search(r"\b(co\.?|ltd\.?|llc|company|est\.?|group|roasters|supplies)\b", t, re.IGNORECASE)), None)
    vendor = company or next((t for t in head if not re.fullmatch(r"(tax\s*)?invoice", t, re.IGNORECASE)), None)
    if vendor:
        found["vendor_name"] = re.split(r"\s+[-–|]\s+", vendor)[0].strip()

    upper = text.upper()
    found["currency"] = "SAR" if ("SAR" in upper or "ر.س" in text or "RIYAL" in upper) else "USD" if ("USD" in upper or "$" in text) else None

    found["line_items"] = _line_items(grid)
    return InvoiceFields(**found)


def _line_items(grid: list[list[Cell]]) -> list[LineItem]:
    """Rows between the table header and the first totals row: description … qty  price  amount."""
    start = next(
        (i for i, row in enumerate(grid) if any(re.match(r"description|item", c.text, re.I) for c in row)
         and any(re.match(r"qty|quantity", c.text, re.I) for c in row)),
        None,
    )
    if start is None:
        return []
    items: list[LineItem] = []
    for row in grid[start + 1 :]:
        texts = [c.text for c in row]
        if any(re.search(LABELS[k], t, re.I) for t in texts for k in ("subtotal", "total", "vat_amount")):
            break
        numbers = [t for t in texts if re.fullmatch(AMOUNT, t)]
        words = [t for t in texts if not re.fullmatch(AMOUNT, t)]
        if len(numbers) >= 3 and words:
            qty, unit, amount = (float(n.replace(",", "")) for n in numbers[-3:])
            # Prefer the longest text cell as the description (skips SKU/code columns)
            items.append(LineItem(description=max(words, key=len), quantity=qty, unit_price=unit, amount=amount))
    return items
