"""FastAPI service: upload PDF invoices, get structured fields, export to Excel."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .extract.excel import build_workbook
from .extract.pipeline import ExtractionError, process_pdf
from .extract.schema import InvoiceFields
from .extract.validate import validate
from .llm import llm_status, make_llm_extractor

ROOT = Path(__file__).resolve().parents[1]
# Minimal .env loader (no extra dependency): KEY=value lines, comments ignored.
if (ROOT / ".env").exists():
    for line in (ROOT / ".env").read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())

SAMPLES = ROOT / "samples"
FRONTEND_DIST = ROOT.parent / "frontend" / "dist"
MAX_BYTES = 15 * 1024 * 1024
MAX_FILES = 20

app = FastAPI(title="Invoice extractor", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5178").split(","), allow_methods=["*"], allow_headers=["*"])


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, **llm_status()}


@app.post("/api/extract")
async def extract(files: Annotated[list[UploadFile], File(description="One or more PDF invoices")]) -> list[dict]:
    if len(files) > MAX_FILES:
        raise HTTPException(413, f"Upload at most {MAX_FILES} files at once.")
    llm = make_llm_extractor()
    results = []
    for upload in files:
        data = await upload.read(MAX_BYTES + 1)
        name = upload.filename or "invoice.pdf"
        if len(data) > MAX_BYTES:
            results.append({"file_name": name, "error": "File is larger than 15 MB."})
            continue
        try:
            results.append(await run_in_threadpool(process_pdf, data, name, llm))
        except ExtractionError as err:
            results.append({"file_name": name, "error": str(err)})
    return results


class ExportItem(BaseModel):
    file_name: str
    method: str = "rules"
    fields: InvoiceFields


@app.post("/api/validate")
def revalidate(fields: InvoiceFields) -> list[dict]:
    """Re-run the checks after the user edits a field in the UI."""
    return validate(fields)


@app.post("/api/export")
def export(items: list[ExportItem]) -> Response:
    if not items:
        raise HTTPException(400, "Nothing to export.")
    results = [{"file_name": i.file_name, "method": i.method, "fields": i.fields.model_dump(), "issues": validate(i.fields)} for i in items]
    return Response(
        build_workbook(results),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="invoices.xlsx"'},
    )


@app.get("/api/samples")
def samples() -> list[str]:
    return sorted(p.name for p in SAMPLES.glob("*.pdf"))


@app.get("/api/samples/{name}")
def sample(name: str) -> FileResponse:
    path = (SAMPLES / name).resolve()
    if path.parent != SAMPLES.resolve() or not path.exists():
        raise HTTPException(404, "Sample not found.")
    return FileResponse(path, media_type="application/pdf")


if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
