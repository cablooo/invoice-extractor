"""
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
        return "\n".join(page.extract_text(extraction_mode="layout") or "" for page in pages)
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
