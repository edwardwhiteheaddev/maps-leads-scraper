import asyncio
import csv
import json
import re
import time
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Optional, List, Dict

from playwright.async_api import (
    async_playwright,
    TimeoutError as PlaywrightTimeoutError,
)


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def extract_first_email(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    m = EMAIL_RE.search(text)
    if not m:
        return None
    e = m.group(0).strip().strip("\"'<>[](){}.,;:")
    if not e or "@" not in e:
        return None
    return e


@dataclass
class BusinessRow:
    business_name: str
    business_category: Optional[str]
    address: Optional[str]
    city: Optional[str]
    phone: Optional[str]
    email: Optional[str]
    website_url: Optional[str]
    hours_of_operation: Optional[str]


def safe_strip(s: Optional[str]) -> Optional[str]:
    if s is None:
        return None
    # Google Maps often prefixes values with icon glyphs (private-use Unicode) and newlines.
    # Example seen in the wild: "\ue0c8\nCnr Chris Hani Rd...".
    s2 = re.sub(r"[\uE000-\uF8FF]", "", s)
    s2 = re.sub(r"\s+", " ", s2).strip()
    return s2 if s2 else None


def is_english_like(text: Optional[str], min_ascii_ratio: float = 0.9) -> bool:
    """Heuristic filter: reject if too many non-ASCII chars (foreign-language results)."""
    if not text:
        return True
    ascii_count = sum(1 for ch in text if ord(ch) < 128)
    return (ascii_count / len(text)) >= min_ascii_ratio


def infer_city_from_address(address: Optional[str]) -> Optional[str]:
    """
    Best-effort city extraction from the address string.
    Google Maps address formats vary heavily by country.
    """
    if not address:
        return None
    parts = [p.strip() for p in address.split(",") if p.strip()]
    if len(parts) >= 2:
        # Often "... , City" or "... , City, Postal"
        # We'll pick the second-to-last as a heuristic.
        return parts[-2]
    return None


async def safe_get_attribute(
    locator, name: str, timeout: Optional[int] = None
) -> Optional[str]:
    """Best-effort attribute retrieval that swallows transient navigation/timeouts."""
    try:
        return await locator.get_attribute(name=name, timeout=timeout)
    except asyncio.CancelledError:
        return None
    except Exception:
        return None


async def get_place_field(page, label: str) -> Optional[str]:
    """
    Tries to find a sidebar row by its aria-label / data-item-id patterns.
    Google Maps DOM changes frequently; we try several strategies.
    """
    # Strategy A: data-item-id patterns often include labels like:
    #   "address", "phone", "authority" (website), "hours"
    # But they are not stable. We'll keep multiple attempts.

    # Try common button rows containing label text
    try:
        locator = page.locator(f'button:has-text("{label}")').first
        if await locator.count() > 0:
            txt = await locator.inner_text()
            return safe_strip(txt.replace(label, "").strip(": ").strip())
    except Exception:
        pass

    return None


async def extract_sidebar_details(page) -> Dict[str, Optional[str]]:
    """
    Extract details from the currently open place sidebar.
    Uses multiple heuristics to be resilient to small DOM changes.
    """
    details: Dict[str, Optional[str]] = {
        "name": None,
        "category": None,
        "address": None,
        "phone": None,
        "email": None,
        "website": None,
        "hours": None,
    }

    # Name
    for sel in ["h1", "h1.DUwDvf", 'h1[class*="DUwDvf"]']:
        loc = page.locator(sel).first
        if await loc.count() > 0:
            name = safe_strip(await loc.inner_text())
            if name:
                details["name"] = name
                break

    # Category (often a button near the name)
    # Heuristic: look for the category text near the title container
    try:
        cat = page.locator('button[jsaction*="pane.rating.category"]').first
        if await cat.count() > 0:
            details["category"] = safe_strip(await cat.inner_text())
    except Exception:
        pass

    # Address / Phone / Website use data-item-id in many layouts
    # Address
    try:
        addr = page.locator('[data-item-id*="address"]').first
        if await addr.count() > 0:
            details["address"] = safe_strip(await addr.inner_text())
    except Exception:
        pass

    # Phone
    try:
        phone = page.locator('[data-item-id*="phone"]').first
        if await phone.count() > 0:
            details["phone"] = safe_strip(await phone.inner_text())
    except Exception:
        pass

    # Website (often 'authority' or 'website')
    try:
        web = page.locator('[data-item-id*="authority"]').first
        if await web.count() > 0:
            # Sometimes inner_text is just "Website" and the href is on an <a>
            link = web.locator("a").first
            href = None
            if await link.count() > 0:
                href = await safe_get_attribute(link, "href", timeout=5000)
            if href and "http" in href:
                details["website"] = href
            else:
                txt = safe_strip(await web.inner_text())
                details["website"] = txt
    except Exception:
        pass

    # Email (rare, but some listings include it)
    # Strategy A: mailto link
    try:
        mailto = page.locator('a[href^="mailto:"]').first
        if await mailto.count() > 0:
            href = await safe_get_attribute(mailto, "href", timeout=5000)
            if href and href.lower().startswith("mailto:"):
                addr = href.split(":", 1)[1].split("?", 1)[0]
                details["email"] = safe_strip(addr)
    except Exception:
        pass

    # Strategy B: data-item-id hints
    if not details.get("email"):
        try:
            em = page.locator('[data-item-id*="email"]').first
            if await em.count() > 0:
                txt = safe_strip(await em.inner_text())
                details["email"] = extract_first_email(txt) or txt
        except Exception:
            pass

    # Strategy C: scan sidebar text for email-like strings (best-effort)
    if not details.get("email"):
        try:
            container = page.locator('div[role="main"]').first
            if await container.count() > 0:
                txt = await container.inner_text()
                if txt and len(txt) > 200_000:
                    txt = txt[:200_000]
                details["email"] = extract_first_email(txt)
        except Exception:
            pass

    # Hours (this is the least stable; multiple layouts exist)
    # We'll try the "Hours" section text blob.
    try:
        hours_section = page.locator('div:has-text("Hours")').first
        if await hours_section.count() > 0:
            # Try to capture a compact readable subset
            txt = safe_strip(await hours_section.inner_text())
            if txt and "Hours" in txt:
                details["hours"] = txt
    except Exception:
        pass

    # Extra normalization: sometimes address/phone locators include labels
    for k in ["address", "phone"]:
        if details[k]:
            details[k] = re.sub(
                r"^(Address|Phone)\s*", "", details[k], flags=re.I
            ).strip()

    return details


async def scroll_results_panel(page, panel_locator, max_scrolls: int = 25):
    """
    Scroll the left results panel to load more listings.
    """
    last_height = 0
    for _ in range(max_scrolls):
        try:
            height = await panel_locator.evaluate("el => el.scrollHeight")
            await panel_locator.evaluate("el => el.scrollTo(0, el.scrollHeight)")
            await page.wait_for_timeout(700)
            if height == last_height:
                break
            last_height = height
        except Exception:
            break


async def scrape_query(
    page, query: str, max_places: int, delay_ms: int
) -> List[Dict[str, Optional[str]]]:
    """
    Runs a single Google Maps search and extracts up to max_places details.
    """
    results: List[Dict[str, Optional[str]]] = []

    # Go to Google Maps
    await page.goto("https://www.google.com/maps", wait_until="domcontentloaded")
    await page.wait_for_timeout(1200)

    # Search box
    search_box = page.locator("input#searchboxinput")
    await search_box.fill(query)
    await page.keyboard.press("Enter")

    # Wait for results
    await page.wait_for_timeout(2500)

    # Identify left panel scroller
    # Common: div[role="feed"] contains results list
    panel = page.locator('div[role="feed"]').first
    try:
        await panel.wait_for(timeout=10000)
    except PlaywrightTimeoutError:
        # If no results panel, bail
        return results

    # Scroll to load a decent amount
    await scroll_results_panel(page, panel, max_scrolls=30)

    # Each result often is an <a> inside the feed; we click sequentially
    # We'll collect unique hrefs first to avoid panel reflow issues
    cards = panel.locator('a[href*="/maps/place/"]')
    count = await cards.count()
    hrefs = []
    for i in range(
        min(count, max_places * 2)
    ):  # collect a bit extra; some may be duplicates
        href = await cards.nth(i).get_attribute("href")
        if href and href not in hrefs:
            hrefs.append(href)
        if len(hrefs) >= max_places:
            break

    for href in hrefs[:max_places]:
        try:
            await page.goto(href, wait_until="domcontentloaded")
            await page.wait_for_timeout(1800)

            details = await extract_sidebar_details(page)
            if details.get("name"):
                results.append(details)

            await page.wait_for_timeout(delay_ms)
        except Exception:
            # Skip problematic entries
            continue

    return results


def export_csv(rows: List[BusinessRow], output_path: Path):
    # Use UTF-8 with BOM so Excel on Windows displays accents correctly (e.g., "café").
    with output_path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "Business Name",
                "Business Category (e.g., café, auto repair, dentist)",
                "Address",
                "City",
                "Phone",
                "Email (if any)",
                "Website URL (if any)",
                "Hours of operation",
            ],
        )
        writer.writeheader()
        for r in rows:
            writer.writerow(
                {
                    "Business Name": r.business_name,
                    "Business Category (e.g., café, auto repair, dentist)": r.business_category
                    or "",
                    "Address": r.address or "",
                    "City": r.city or "",
                    "Phone": r.phone or "",
                    "Email (if any)": r.email or "",
                    "Website URL (if any)": r.website_url or "",
                    "Hours of operation": r.hours_of_operation or "",
                }
            )


def export_xlsx_optional(rows: List[BusinessRow], output_path: Path) -> bool:
    """
    Optional true .xlsx export if openpyxl is installed.
    Returns True if exported, False if openpyxl not installed.
    """
    try:
        from openpyxl import Workbook
    except Exception:
        return False

    wb = Workbook()
    ws = wb.active
    ws.title = "Leads"

    headers = [
        "Business Name",
        "Business Category (e.g., café, auto repair, dentist)",
        "Address",
        "City",
        "Phone",
        "Email (if any)",
        "Website URL (if any)",
        "Hours of operation",
    ]
    ws.append(headers)

    for r in rows:
        ws.append(
            [
                r.business_name,
                r.business_category or "",
                r.address or "",
                r.city or "",
                r.phone or "",
                r.email or "",
                r.website_url,
                r.hours_of_operation or "",
            ]
        )

    wb.save(output_path)
    return True


async def main():
    config = json.loads(Path("config.json").read_text(encoding="utf-8"))
    queries: List[str] = config["queries"]
    max_places = int(config.get("max_places_per_query", 50))
    headless = bool(config.get("headless", False))
    delay_ms = int(config.get("delay_ms_between_places", 900))

    require_mobile = bool(config.get("require_mobile_like_number", False))
    mobile_regex = re.compile(config.get("mobile_regex", r"(\+?\d[\d\s\-\(\)]{7,})"))

    english_ratio = float(config.get("min_ascii_ratio", 0.9))
    phone_must_match_regex = config.get("phone_must_match_regex")
    phone_must_not_match_regex = config.get("phone_must_not_match_regex")

    phone_must_match = (
        re.compile(phone_must_match_regex) if phone_must_match_regex else None
    )
    phone_must_not_match = (
        re.compile(phone_must_not_match_regex) if phone_must_not_match_regex else None
    )

    all_rows: List[BusinessRow] = []

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=headless)
        page = await browser.new_page()

        for q in queries:
            raw = await scrape_query(page, q, max_places=max_places, delay_ms=delay_ms)

            for d in raw:
                name = safe_strip(d.get("name"))
                if not name:
                    continue

                category = safe_strip(d.get("category"))
                address = safe_strip(d.get("address"))
                phone = safe_strip(d.get("phone"))
                website = safe_strip(d.get("website"))
                hours = safe_strip(d.get("hours"))

                # Filter: must have phone
                if not phone:
                    continue

                # Optional phone pattern filters to avoid landlines.
                if phone_must_match and not phone_must_match.search(phone):
                    continue
                if phone_must_not_match and phone_must_not_match.search(phone):
                    continue

                # Optional mobile-like filtering
                if require_mobile:
                    if not mobile_regex.search(phone):
                        continue

                # English-only heuristic: reject if key fields look non-ASCII.
                if not all(
                    is_english_like(val, english_ratio)
                    for val in (name, category, address, hours)
                ):
                    continue

                city = infer_city_from_address(address)

                all_rows.append(
                    BusinessRow(
                        business_name=name,
                        business_category=category,
                        address=address,
                        city=city,
                        phone=phone,
                        website_url=website,
                        hours_of_operation=hours,
                    )
                )

        await browser.close()

    # De-duplicate by (name, phone)
    dedup: Dict[str, BusinessRow] = {}
    for r in all_rows:
        key = f"{r.business_name.lower()}|{(r.phone or '').lower()}"
        if key not in dedup:
            dedup[key] = r
    final_rows = list(dedup.values())

    base = config.get("output_base_name", "results")
    out_csv = Path(f"{base}.csv")
    export_csv(final_rows, out_csv)

    # Optional xlsx
    out_xlsx = Path(f"{base}.xlsx")
    wrote_xlsx = export_xlsx_optional(final_rows, out_xlsx)

    print(f"Saved CSV:  {out_csv.resolve()}")
    if wrote_xlsx:
        print(f"Saved XLSX: {out_xlsx.resolve()}")
    else:
        print("XLSX not saved (install openpyxl to enable).")
    print(f"Total leads (no website + phone): {len(final_rows)}")


if __name__ == "__main__":
    asyncio.run(main())
