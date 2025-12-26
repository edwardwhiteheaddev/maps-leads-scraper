from scraper_runner import normalize_phone


def test_normalize_phone_basic():
    assert normalize_phone("0712345678", "ZA") in {"+27712345678", "+270712345678"}


def test_normalize_phone_invalid():
    assert normalize_phone("abc", "ZA") is None
