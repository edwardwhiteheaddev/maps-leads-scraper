import csv
from pathlib import Path

from scraper import BusinessRow, export_csv


def test_export_csv_includes_email(tmp_path: Path):
    out = tmp_path / "results.csv"

    rows = [
        BusinessRow(
            business_name="Acme Plumbing",
            business_category="Plumber",
            address="1 Main St",
            city="Metropolis",
            phone="+15551234567",
            email="hello@acme.example",
            website_url=None,
            hours_of_operation="Mon-Fri 9-5",
        )
    ]

    export_csv(rows, out)

    with out.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        assert "Email (if any)" in (reader.fieldnames or [])
        parsed = list(reader)

    assert len(parsed) == 1
    assert parsed[0]["Email (if any)"] == "hello@acme.example"
