import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.extract.pipeline import ExtractionError, process_pdf
from app.extract.rules import cells, to_iso_date
from app.extract.schema import InvoiceFields, LineItem
from app.extract.validate import validate
from app.main import app

SAMPLES = Path(__file__).resolve().parents[1] / "samples"


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    # Tests never call the real API.
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)


def run(name: str) -> dict:
    return process_pdf((SAMPLES / name).read_bytes(), name)


# ------------------------------------------------------------------ parsing helpers


def test_cells_split_on_two_or_more_spaces():
    assert [c.text for c in cells("Invoice #: BQR/24/1187      Customer: Sahar Cafe Group")] == ["Invoice #: BQR/24/1187", "Customer: Sahar Cafe Group"]
    assert [c.text for c in cells(" Chair, mesh back     4     649.00    2,596.00")] == ["Chair, mesh back", "4", "649.00", "2,596.00"]


@pytest.mark.parametrize("raw, iso", [("14/10/2025", "2025-10-14"), ("2025-09-03", "2025-09-03"), ("1 Oct 2025", "2025-10-01"), ("March 5, 2025", "2025-03-05")])
def test_dates_normalised_to_iso(raw, iso):
    assert to_iso_date(raw) == iso


# ------------------------------------------------------------------ rule-based extraction on three layouts


def test_classic_layout():
    r = run("najd-office-supplies.pdf")
    f = r["fields"]
    assert (f["invoice_number"], f["invoice_date"], f["due_date"]) == ("INV-2025-0412", "2025-10-14", "2025-11-13")
    assert (f["vendor_name"], f["customer_name"]) == ("Najd Office Supplies Co.", "Rawabi Consulting LLC")
    assert (f["vendor_vat"], f["customer_vat"]) == ("310123456700003", "300987654300003")
    assert (f["subtotal"], f["vat_amount"], f["total"]) == (5381.0, 807.15, 6188.15)
    assert len(f["line_items"]) == 4 and f["line_items"][1]["amount"] == 2596.0
    assert r["issues"] == [] and r["method"] == "rules"


def test_two_column_header_with_code_column():
    f = run("bayt-al-qahwa-roasters.pdf")["fields"]
    assert f["invoice_number"] == "BQR/24/1187"
    assert f["customer_name"] == "Sahar Cafe Group"
    assert f["customer_vat"] == "311122233300003"
    assert [i["description"] for i in f["line_items"]][0] == "Ethiopia Yirgacheffe beans 1kg"  # SKU column skipped
    assert f["total"] == 3700.7


def test_vat_error_is_flagged():
    r = run("cloudnest-hosting.pdf")
    assert r["fields"]["invoice_date"] == "2025-10-01"
    assert [i["field"] for i in r["issues"]] == ["vat_amount"]


# ------------------------------------------------------------------ validation & errors


def test_validation_catches_inconsistent_totals():
    inv = InvoiceFields(invoice_number="X", invoice_date="2025-01-10", due_date="2025-01-01", vendor_name="V", subtotal=100, vat_amount=15, total=120,
                        vendor_vat="123", line_items=[LineItem(description="a", quantity=2, unit_price=40, amount=90)])
    fields = {i["field"] for i in validate(inv)}
    assert {"total", "line_items", "vendor_vat", "due_date"} <= fields


def test_llm_failure_falls_back_to_rules():
    def broken_llm(_: bytes) -> InvoiceFields:
        raise TimeoutError
    r = process_pdf((SAMPLES / "najd-office-supplies.pdf").read_bytes(), "x.pdf", llm=broken_llm)
    assert r["method"] == "rules"
    assert "rule-based extractor instead" in r["note"]
    assert r["fields"]["total"] == 6188.15


def test_rejects_non_pdf():
    with pytest.raises(ExtractionError, match="not a PDF"):
        process_pdf(b"hello", "x.pdf")


# ------------------------------------------------------------------ HTTP API

client = TestClient(app)


def test_extract_and_export_endpoints():
    files = [("files", (p.name, p.read_bytes(), "application/pdf")) for p in sorted(SAMPLES.glob("*.pdf"))]
    files.append(("files", ("notes.pdf", b"not really a pdf", "application/pdf")))
    res = client.post("/api/extract", files=files)
    assert res.status_code == 200
    body = res.json()
    assert len(body) == 4 and body[-1]["error"] == "This file is not a PDF."

    ok = [b for b in body if "error" not in b]
    xlsx = client.post("/api/export", json=[{"file_name": b["file_name"], "method": b["method"], "fields": b["fields"]} for b in ok])
    assert xlsx.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx.content))
    assert wb.sheetnames == ["Invoices", "Line items"]
    assert wb["Invoices"].max_row == 4  # header + 3 invoices
    assert wb["Line items"].max_row == 1 + 4 + 4 + 3


def test_health_reports_rules_mode_without_key():
    assert client.get("/api/health").json()["mode"] == "rules"
