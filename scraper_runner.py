import asyncio
import base64
import json
import os
import re
import signal
import sys
import time
from dataclasses import asdict
from pathlib import Path
from typing import Any, Dict, List, Optional

import phonenumbers
from phonenumbers.phonenumberutil import PhoneNumberType
from playwright.async_api import (
    async_playwright,
    TimeoutError as PlaywrightTimeoutError,
)

# Reuse core helpers from scraper.py to avoid duplication.
from scraper import (
    BusinessRow,
    safe_strip,
    is_english_like,
    infer_city_from_address,
    extract_sidebar_details,
    scroll_results_panel,
)


def emit(event: str, payload: Optional[Dict[str, Any]] = None):
    sys.stdout.write(json.dumps({"event": event, "payload": payload or {}}) + "\n")
    sys.stdout.flush()


_last_preview_ms = 0


def _truthy_env(name: str, default: str) -> bool:
    v = os.getenv(name, default)
    return str(v).lower() in ("1", "true", "yes", "y", "on")


async def emit_live_preview_screenshot(
    page, label: str, headless: bool, force: bool = False
) -> None:
    """Emit a throttled base64 JPEG screenshot over stdout.

    No files are written. The web UI can render this as a transient preview.
    """

    global _last_preview_ms

    # Default behavior: enabled in non-headless mode for local debugging.
    enabled = _truthy_env("SCRAPER_LIVE_PREVIEW", "0" if headless else "1")
    if not enabled or page is None:
        return

    interval_ms = int(os.getenv("SCRAPER_PREVIEW_INTERVAL_MS", "5000"))
    quality = int(os.getenv("SCRAPER_PREVIEW_JPEG_QUALITY", "40"))
    max_bytes = int(os.getenv("SCRAPER_PREVIEW_MAX_BYTES", str(250 * 1024)))

    now_ms = int(time.time() * 1000)
    if not force and (now_ms - _last_preview_ms) < interval_ms:
        return

    try:
        img_bytes: bytes = await page.screenshot(
            type="jpeg", quality=quality, full_page=False
        )
        if max_bytes > 0 and len(img_bytes) > max_bytes:
            # Too big; skip rather than flooding stdout/SSE.
            return
        b64 = base64.b64encode(img_bytes).decode("ascii")
        emit(
            "screenshot_ready",
            {
                "mime": "image/jpeg",
                "b64": b64,
                "label": label,
                "ts": now_ms,
            },
        )
        _last_preview_ms = now_ms
    except Exception:
        # Best-effort only; never crash the scrape.
        return


def normalize_phone(
    raw: Optional[str], default_region: Optional[str] = None
) -> Optional[str]:
    if not raw:
        return None
    try:
        parsed = phonenumbers.parse(raw, default_region)
        if not phonenumbers.is_possible_number(parsed):
            return None
        return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
    except Exception:
        return None


def is_mobile_like_number(
    raw: Optional[str],
    default_region: Optional[str] = None,
    fallback_regex: Optional[re.Pattern] = None,
) -> bool:
    if not raw:
        return False
    try:
        if default_region:
            parsed = phonenumbers.parse(raw, default_region)
            if not phonenumbers.is_possible_number(parsed):
                return False
            t = phonenumbers.number_type(parsed)
            return t in (PhoneNumberType.MOBILE, PhoneNumberType.FIXED_LINE_OR_MOBILE)
    except Exception:
        pass

    if fallback_regex is not None:
        try:
            return bool(fallback_regex.search(raw))
        except Exception:
            return False
    return False


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def extract_emails_from_text(text: str, limit: int = 5) -> List[str]:
    if not text:
        return []
    found = EMAIL_RE.findall(text)
    seen = set()
    out: List[str] = []
    for raw in found:
        e = raw.strip().strip("\"'<>[](){}.,;:")
        e = e.replace("mailto:", "")
        if not e or "@" not in e:
            continue
        e_l = e.lower()
        if e_l in seen:
            continue
        seen.add(e_l)
        out.append(e)
        if len(out) >= limit:
            break
    return out


async def fetch_primary_email(context, website_url: Optional[str]) -> Optional[str]:
    if not website_url:
        return None
    url = website_url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        return None
    try:
        resp = await context.request.get(url, timeout=5000, max_redirects=5)
        if not resp.ok:
            return None
        text = await resp.text()
        if len(text) > 500_000:
            text = text[:500_000]
        emails = extract_emails_from_text(text, limit=3)
        return emails[0] if emails else None
    except Exception:
        return None


async def scrape_query_with_events(
    page,
    query: str,
    max_places: int,
    delay_ms: int,
    cancel: asyncio.Event,
    preview=None,
):
    results: List[Dict[str, Optional[str]]] = []
    await page.goto("https://www.google.com/maps", wait_until="domcontentloaded")
    await page.wait_for_timeout(1200)

    if preview:
        await preview(page, "Opened Google Maps", True)

    search_box = page.locator("input#searchboxinput")
    await search_box.fill(query)
    await page.keyboard.press("Enter")
    await page.wait_for_timeout(2500)

    if preview:
        await preview(page, f"Search: {query}", False)

    panel = page.locator('div[role="feed"]').first
    try:
        await panel.wait_for(timeout=10000)
    except PlaywrightTimeoutError:
        return results

    await scroll_results_panel(page, panel, max_scrolls=30)
    cards = panel.locator('a[href*="/maps/place/"]')
    count = await cards.count()
    hrefs = []
    for i in range(min(count, max_places * 2)):
        href = await cards.nth(i).get_attribute("href")
        if href and href not in hrefs:
            hrefs.append(href)
        if len(hrefs) >= max_places:
            break

    for href in hrefs[:max_places]:
        if cancel.is_set():
            break
        try:
            await page.goto(href, wait_until="domcontentloaded")
            await page.wait_for_timeout(1800)
            details = await extract_sidebar_details(page)
            if details.get("name"):
                if preview:
                    await preview(page, f"Place: {details.get('name')}", False)
                emit("place_opened", {"query": query, "name": details.get("name")})
                results.append(details)
            await page.wait_for_timeout(delay_ms)
        except Exception:
            continue

    return results


async def run(config: Dict[str, Any]):
    cancel_event = asyncio.Event()

    def handle_signal(*_: Any):
        cancel_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, handle_signal)

    queries: List[str] = config["queries"]
    max_places = int(config.get("max_places_per_query", 50))
    headless = bool(config.get("headless", False))
    delay_ms = int(config.get("delay_ms_between_places", 900))

    # Product rule: only keep mobile-like numbers for easy communication.
    # (We keep the config key for compatibility but enforce the rule here.)
    require_mobile = True
    mobile_regex = re.compile(config.get("mobile_regex", r"(\+?\d[\d\s\-\(\)]{7,})"))

    english_ratio = float(config.get("min_ascii_ratio", 0.9))
    phone_must_match_regex = config.get("phone_must_match_regex")
    phone_must_not_match_regex = config.get("phone_must_not_match_regex")
    country_hint = config.get("dynamic_country")

    phone_must_match = (
        re.compile(phone_must_match_regex) if phone_must_match_regex else None
    )
    phone_must_not_match = (
        re.compile(phone_must_not_match_regex) if phone_must_not_match_regex else None
    )

    enable_trace = bool(config.get("enable_trace", False))
    output_base = config.get("output_base_name", "results")
    run_id = config.get("run_id", "run")
    storage_mode = str(config.get("storage_mode") or "cloud").lower()
    if storage_mode not in ("cloud", "download"):
        storage_mode = "cloud"

    owner_key = str(config.get("owner_key") or "anonymous")
    # Basic filesystem-safe slug
    owner_key = re.sub(r"[^a-zA-Z0-9_-]", "_", owner_key)[:64]

    out_dir = Path("runs") / owner_key / run_id
    out_dir.mkdir(parents=True, exist_ok=True)

    all_rows: List[BusinessRow] = []

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=headless)
        context = await browser.new_context()
        page = await context.new_page()

        async def preview(page_obj, label: str, force: bool = False):
            await emit_live_preview_screenshot(
                page_obj, label=label, headless=headless, force=force
            )

        if enable_trace:
            await context.tracing.start(screenshots=True, snapshots=True, sources=True)

        for q in queries:
            if cancel_event.is_set():
                break
            emit("query_started", {"query": q})
            raw = await scrape_query_with_events(
                page,
                q,
                max_places=max_places,
                delay_ms=delay_ms,
                cancel=cancel_event,
                preview=preview,
            )

            for d in raw:
                if cancel_event.is_set():
                    break
                name = safe_strip(d.get("name"))
                if not name:
                    continue
                category = safe_strip(d.get("category"))
                address = safe_strip(d.get("address"))
                phone = safe_strip(d.get("phone"))
                email = safe_strip(d.get("email"))
                website = safe_strip(d.get("website"))
                hours = safe_strip(d.get("hours"))

                if email:
                    # Normalize/validate just in case the source contains extra text.
                    extracted = extract_emails_from_text(email, limit=1)
                    email = extracted[0] if extracted else None
                if website:
                    # Product rule: skip businesses that have a website.
                    emit("filtered_out", {"reason": "has_website", "name": name})
                    continue

                # If we did ever keep website results in the future, email extraction would go here.
                # email = await fetch_primary_email(context, website)

                if not phone:
                    emit("filtered_out", {"reason": "no_phone", "name": name})
                    continue
                if phone_must_match and not phone_must_match.search(phone):
                    emit("filtered_out", {"reason": "regex_mismatch", "name": name})
                    continue
                if phone_must_not_match and phone_must_not_match.search(phone):
                    emit("filtered_out", {"reason": "regex_blocked", "name": name})
                    continue
                if require_mobile and not is_mobile_like_number(
                    phone, country_hint, mobile_regex
                ):
                    emit("filtered_out", {"reason": "mobile_required", "name": name})
                    continue
                if not all(
                    is_english_like(val, english_ratio)
                    for val in (name, category, address, hours)
                ):
                    emit("filtered_out", {"reason": "non_ascii", "name": name})
                    continue

                city = infer_city_from_address(address)
                normalized_phone = normalize_phone(phone, country_hint)

                all_rows.append(
                    BusinessRow(
                        business_name=name,
                        business_category=category,
                        address=address,
                        city=city,
                        phone=normalized_phone or phone,
                        email=email,
                        website_url=website,
                        hours_of_operation=hours,
                    )
                )
                emit(
                    "contact_found", {"name": name, "phone": normalized_phone or phone}
                )

        if enable_trace:
            trace_path = out_dir / f"trace-{run_id}.zip"
            await context.tracing.stop(path=str(trace_path))
            emit("trace_ready", {"trace": str(trace_path)})

        await browser.close()

    dedup: Dict[str, BusinessRow] = {}
    for r in all_rows:
        key = f"{r.business_name.lower()}|{(r.phone or '').lower()}"
        if key not in dedup:
            dedup[key] = r
    final_rows = list(dedup.values())

    # Write outputs
    base = output_base
    out_csv = out_dir / f"{base}.csv"
    from scraper import (
        export_csv,
        export_xlsx_optional,
    )  # lazy import to avoid circular at top

    wrote_csv = False
    if storage_mode == "download":
        export_csv(final_rows, out_csv)
        wrote_csv = True
    out_json = out_dir / f"{base}.json"
    out_json.write_text(
        json.dumps([asdict(r) for r in final_rows], ensure_ascii=False),
        encoding="utf-8",
    )
    out_xlsx = out_dir / f"{base}.xlsx"
    wrote_xlsx = False
    if storage_mode == "download":
        wrote_xlsx = export_xlsx_optional(final_rows, out_xlsx)

    emit(
        "run_stats",
        {"leads": len(final_rows), "queries": len(queries)},
    )
    emit(
        "run_completed",
        {
            "csv": str(out_csv) if wrote_csv else None,
            "json": str(out_json),
            "xlsx": str(out_xlsx) if wrote_xlsx else None,
        },
    )


async def main():
    raw = sys.stdin.read()
    config = json.loads(raw)
    timeout = int(config.get("timeout_seconds") or 0)
    if timeout > 0:
        await asyncio.wait_for(run(config), timeout=timeout)
    else:
        await run(config)


if __name__ == "__main__":
    asyncio.run(main())
