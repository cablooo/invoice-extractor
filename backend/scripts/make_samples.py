"""
Create three sample PDF invoices with different layouts (fictional vendors).

The third one contains a deliberate VAT arithmetic error so the validator has
something to catch.

    python scripts/make_samples.py
"""

from __future__ import annotations

from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

OUT = Path(__file__).resolve().parents[1] / "samples"
OUT.mkdir(exist_ok=True)
W, H = A4


def money(x: float) -> str:
    return f"{x:,.2f}"


def table(c: canvas.Canvas, x: float, y: float, headers: list[str], rows: list[list[str]], widths: list[float], fill=colors.HexColor("#0f3d3e")):
    c.setFillColor(fill)
    c.rect(x, y - 2 * mm, sum(widths), 8 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9)
    cx = x
    for h, w in zip(headers, widths):
        if h in ("Qty", "Quantity", "Unit Price", "Rate", "Amount", "Line Total", "Price"):
            c.drawRightString(cx + w - 2 * mm, y, h)
        else:
            c.drawString(cx + 2 * mm, y, h)
        cx += w
    c.setFillColor(colors.black)
    c.setFont("Helvetica", 9)
    y -= 9 * mm
    for row in rows:
        cx = x
        for i, (val, w) in enumerate(zip(row, widths)):
            if i >= len(row) - 3:
                c.drawRightString(cx + w - 2 * mm, y, val)
            else:
                c.drawString(cx + 2 * mm, y, val)
            cx += w
        c.setStrokeColor(colors.HexColor("#dddddd"))
        c.line(x, y - 3 * mm, x + sum(widths), y - 3 * mm)
        y -= 8 * mm
    return y


def invoice_najd():
    items = [("A4 copy paper, 80gsm (box of 5 reams)", 12, 95.00), ("Ergonomic office chair, mesh back", 4, 649.00),
             ("Whiteboard markers, assorted (pack of 12)", 10, 38.50), ("Laser toner cartridge 85A", 6, 210.00)]
    sub = sum(q * p for _, q, p in items)
    vat = round(sub * 0.15, 2)
    c = canvas.Canvas(str(OUT / "najd-office-supplies.pdf"), pagesize=A4)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(20 * mm, H - 25 * mm, "Najd Office Supplies Co.")
    c.setFont("Helvetica", 9)
    c.drawString(20 * mm, H - 31 * mm, "King Fahd Road, Al Olaya, Riyadh 12211")
    c.drawString(20 * mm, H - 36 * mm, "VAT Registration Number: 310123456700003")
    c.setFont("Helvetica-Bold", 20)
    c.drawRightString(W - 20 * mm, H - 25 * mm, "TAX INVOICE")
    c.setFont("Helvetica", 10)
    c.drawRightString(W - 20 * mm, H - 33 * mm, "Invoice No: INV-2025-0412")
    c.drawRightString(W - 20 * mm, H - 39 * mm, "Invoice Date: 14/10/2025")
    c.drawRightString(W - 20 * mm, H - 45 * mm, "Due Date: 13/11/2025")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(20 * mm, H - 55 * mm, "Bill To:")
    c.setFont("Helvetica", 10)
    c.drawString(20 * mm, H - 61 * mm, "Rawabi Consulting LLC")
    c.drawString(20 * mm, H - 66 * mm, "Prince Sultan St, Jeddah")
    c.drawString(20 * mm, H - 71 * mm, "Customer VAT: 300987654300003")
    rows = [[d, str(q), money(p), money(q * p)] for d, q, p in items]
    y = table(c, 20 * mm, H - 85 * mm, ["Description", "Qty", "Unit Price", "Amount"], rows, [95 * mm, 20 * mm, 27 * mm, 28 * mm])
    c.setFont("Helvetica", 10)
    for label, val in [("Subtotal", sub), ("VAT 15%", vat)]:
        y -= 4 * mm
        c.drawString(120 * mm, y, label)
        c.drawRightString(W - 20 * mm, y, f"SAR {money(val)}")
    y -= 8 * mm
    c.setFont("Helvetica-Bold", 12)
    c.drawString(120 * mm, y, "Total Amount Due")
    c.drawRightString(W - 20 * mm, y, f"SAR {money(sub + vat)}")
    c.setFont("Helvetica", 8)
    c.drawString(20 * mm, 20 * mm, "Payment by bank transfer to IBAN SA03 8000 0000 6080 1016 7519 within 30 days.")
    c.save()


def invoice_qahwa():
    items = [("SKU-ETH-1K", "Ethiopia Yirgacheffe beans 1kg", 8, 145.00), ("SKU-COL-1K", "Colombia Huila beans 1kg", 6, 128.00),
             ("SKU-CUP-12", "Paper cups 12oz (carton of 1000)", 3, 310.00), ("SKU-V60-02", "V60 filter papers (box of 100)", 15, 24.00)]
    sub = sum(q * p for *_, q, p in items)
    vat = round(sub * 0.15, 2)
    c = canvas.Canvas(str(OUT / "bayt-al-qahwa-roasters.pdf"), pagesize=A4)
    c.setFillColor(colors.HexColor("#6b3e26"))
    c.rect(0, H - 40 * mm, W, 40 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(20 * mm, H - 20 * mm, "Bayt Al Qahwa Roasters")
    c.setFont("Helvetica", 9)
    c.drawString(20 * mm, H - 27 * mm, "Industrial City 2, Dammam | VAT Reg. No. 302456789100003")
    c.setFont("Helvetica-Bold", 14)
    c.drawRightString(W - 20 * mm, H - 20 * mm, "INVOICE")
    c.setFillColor(colors.black)
    c.setFont("Helvetica", 10)
    c.drawString(20 * mm, H - 52 * mm, "Invoice #: BQR/24/1187")
    c.drawString(20 * mm, H - 58 * mm, "Date: 2025-09-03")
    c.drawString(20 * mm, H - 64 * mm, "Payment Due: 2025-09-17")
    c.drawString(110 * mm, H - 52 * mm, "Customer: Sahar Cafe Group")
    c.drawString(110 * mm, H - 58 * mm, "Tahlia Street, Riyadh")
    c.drawString(110 * mm, H - 64 * mm, "VAT No: 311122233300003")
    rows = [[sku, d, str(q), money(p), money(q * p)] for sku, d, q, p in items]
    y = table(c, 20 * mm, H - 78 * mm, ["Code", "Description", "Quantity", "Price", "Line Total"], rows,
              [25 * mm, 75 * mm, 20 * mm, 22 * mm, 28 * mm], fill=colors.HexColor("#6b3e26"))
    c.setFont("Helvetica", 10)
    y -= 4 * mm
    c.drawString(120 * mm, y, "Net Amount")
    c.drawRightString(W - 20 * mm, y, money(sub))
    y -= 6 * mm
    c.drawString(120 * mm, y, "VAT (15%)")
    c.drawRightString(W - 20 * mm, y, money(vat))
    y -= 8 * mm
    c.setFont("Helvetica-Bold", 11)
    c.drawString(120 * mm, y, "Grand Total (SAR)")
    c.drawRightString(W - 20 * mm, y, money(sub + vat))
    c.save()


def invoice_cloudnest():
    items = [("Managed cloud server - 8 vCPU / 32 GB (Sep 2025)", 2, 1450.00), ("Daily backups - 500 GB", 1, 180.00),
             ("Premium support plan (monthly)", 1, 600.00)]
    sub = sum(q * p for _, q, p in items)
    vat_wrong = round(sub * 0.15, 2) + 37.50  # deliberate arithmetic error
    c = canvas.Canvas(str(OUT / "cloudnest-hosting.pdf"), pagesize=A4)
    c.setFont("Helvetica-Bold", 22)
    c.setFillColor(colors.HexColor("#1f4fd1"))
    c.drawString(20 * mm, H - 28 * mm, "CloudNest")
    c.setFillColor(colors.black)
    c.setFont("Helvetica", 9)
    c.drawString(20 * mm, H - 34 * mm, "CloudNest Hosting Ltd. - Digital City, Riyadh")
    c.drawString(20 * mm, H - 39 * mm, "Tax ID (VAT): 310555666700003")
    c.setFont("Helvetica-Bold", 12)
    c.drawString(20 * mm, H - 55 * mm, "Tax Invoice")
    c.setFont("Helvetica", 10)
    c.drawString(20 * mm, H - 62 * mm, "Invoice number: CN-90321")
    c.drawString(20 * mm, H - 68 * mm, "Issue date: 1 Oct 2025")
    c.drawString(20 * mm, H - 74 * mm, "Due date: 15 Oct 2025")
    c.drawString(110 * mm, H - 62 * mm, "Invoice To:")
    c.drawString(110 * mm, H - 68 * mm, "Masar Logistics Co.")
    c.drawString(110 * mm, H - 74 * mm, "VAT Number 300444555600003")
    rows = [[d, str(q), money(p), money(q * p)] for d, q, p in items]
    y = table(c, 20 * mm, H - 88 * mm, ["Description", "Qty", "Rate", "Amount"], rows, [100 * mm, 15 * mm, 27 * mm, 28 * mm],
              fill=colors.HexColor("#1f4fd1"))
    c.setFont("Helvetica", 10)
    for label, val in [("Total excl. VAT", sub), ("VAT 15%", vat_wrong)]:
        y -= 4 * mm
        c.drawString(115 * mm, y, label)
        c.drawRightString(W - 20 * mm, y, f"SAR {money(val)}")
    y -= 8 * mm
    c.setFont("Helvetica-Bold", 12)
    c.drawString(115 * mm, y, "Total incl. VAT")
    c.drawRightString(W - 20 * mm, y, f"SAR {money(sub + vat_wrong)}")
    c.save()


if __name__ == "__main__":
    invoice_najd()
    invoice_qahwa()
    invoice_cloudnest()
    print("Wrote", sorted(p.name for p in OUT.glob("*.pdf")))
