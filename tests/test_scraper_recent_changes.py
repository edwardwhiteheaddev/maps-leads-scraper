import json
import tempfile
from pathlib import Path

import pytest

from scraper import BusinessRow, export_csv, safe_strip
from scraper_runner import (
    extract_emails_from_text,
    is_mobile_like_number,
    normalize_phone,
)


def test_safe_strip_removes_private_use_and_whitespace():
    raw = "\ue0c8\n  123 Main St\n\nSuite 5  "
    assert safe_strip(raw) == "123 Main St Suite 5"


def test_extract_emails_from_text_dedup_and_strip():
    html = """
    <a href='mailto:Sales@Example.com'>Email</a>
    Contact: sales@example.com, support@example.com.
    """
    emails = extract_emails_from_text(html)
    assert "Sales@Example.com" in emails or "sales@example.com" in [
        e.lower() for e in emails
    ]
    assert len({e.lower() for e in emails}) == len(emails)


def test_is_mobile_like_number_za_mobile_true():
    assert is_mobile_like_number("0712345678", "ZA") is True


def test_is_mobile_like_number_za_landline_false():
    # Johannesburg landline prefix (best-effort; should not be mobile-like)
    assert is_mobile_like_number("0112345678", "ZA") is False


def test_export_csv_includes_email_column_and_value():
    row = BusinessRow(
        business_name="Test Biz",
        business_category="Cafe",
        address="123 Main",
        city="Town",
        phone="+27712345678",
        email="hello@example.com",
        website_url=None,
        hours_of_operation="9-5",
    )

    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "out.csv"
        export_csv([row], out)
        text = out.read_text(encoding="utf-8-sig")

    assert "Email (if any)" in text.splitlines()[0]
    assert "hello@example.com" in text


def test_normalize_phone_basic_still_works():
    assert normalize_phone("0712345678", "ZA") in {"+27712345678", "+270712345678"}
