"""
Claude-based extraction. The PDF is sent as-is (Claude reads text and scans natively) and
the answer is constrained to the InvoiceFields schema with structured outputs.
"""

from __future__ import annotations

import base64
import os

import anthropic

from .extract.schema import InvoiceFields

MODEL = os.getenv("CLAUDE_MODEL", "claude-opus-5-5")
EFFORT = os.getenv("CLAUDE_EFFORT", "medium")  # extraction accuracy matters more than speed here

PROMPT = """Extract the invoice fields from this document.
- Dates must be ISO format (YYYY-MM-DD). Amounts are plain numbers without currency symbols or thousands separators.
- VAT numbers: digits only. Use null for anything that is not on the invoice — never guess.
- Include every line item with its quantity, unit price and line amount."""


class LlmRefusal(RuntimeError):
    pass


def make_llm_extractor():
    """Returns an extractor callable, or None when no API key is configured (rule-based only)."""
    if not os.getenv("ANTHROPIC_API_KEY") or os.getenv("LLM_MODE") == "mock":
        return None
    client = anthropic.Anthropic(max_retries=2)

    def extract(pdf: bytes) -> InvoiceFields:
        response = client.beta.messages.parse(
            model=MODEL,
            max_tokens=16000,
            output_config={"effort": EFFORT},
            # On a safety-classifier decline, the API retries on a fallback model in the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "document",
                            "source": {"type": "base64", "media_type": "application/pdf", "data": base64.standard_b64encode(pdf).decode()},
                        },
                        {"type": "text", "text": PROMPT},
                    ],
                }
            ],
            output_format=InvoiceFields,
        )
        if response.stop_reason == "refusal" or response.parsed_output is None:
            raise LlmRefusal(f"No structured output (stop_reason={response.stop_reason})")
        return response.parsed_output

    return extract


def llm_status() -> dict:
    enabled = bool(os.getenv("ANTHROPIC_API_KEY")) and os.getenv("LLM_MODE") != "mock"
    return {"mode": "claude" if enabled else "rules", "model": MODEL if enabled else None}
