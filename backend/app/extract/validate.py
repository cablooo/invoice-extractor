"""Cross-checks that catch extraction mistakes and genuine invoice errors."""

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
