"""The structured invoice shape shared by the rule-based extractor, the LLM extractor and the exports."""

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
