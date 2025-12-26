import * as cheerio from "cheerio";

type CacheEntry = { prefixes: string[]; fetchedAt: number };

const cache = new Map<string, CacheEntry>();
const CACHE_MS = 24 * 60 * 60 * 1000;
const WIKI_URL = "https://en.wikipedia.org/wiki/List_of_mobile_telephone_prefixes_by_country";

function normalizeCountry(input: string): string {
    return input.trim().toLowerCase();
}

export function buildPhoneRegex(prefixes: string[]): string {
    if (!prefixes.length) return "(\\+?\\d[\\d\\s\\-\\(\\)]{7,})";
    const escaped = prefixes
        .map((p) => p.replace(/[.+*?^${}()|[\]\\]/g, "\\$&"))
        .join("|");
    return `^(?:${escaped})[\\s\\-\\(\\)]*\\d{6,}$`;
}

export function parsePrefixesFromHtml(html: string, country: string): string[] {
    const key = normalizeCountry(country);
    const $ = cheerio.load(html);
    const prefixes: string[] = [];

    $("table.wikitable tbody tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 2) return;
        const countryCell = normalizeCountry($(cells[0]).text());
        if (!countryCell.includes(key) && !key.includes(countryCell)) return;
        const prefixCell = $(cells[1]).text();
        const parts = prefixCell
            .replace(/\(.*?\)/g, " ")
            .replace(/\s+/g, " ")
            .split(/[,;/]|\bor\b/i)
            .map((p) => p.trim())
            .filter(Boolean);
        prefixes.push(...parts);
    });

    return Array.from(new Set(prefixes));
}

export async function fetchCountryPrefixes(country: string): Promise<string[]> {
    const key = normalizeCountry(country);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.fetchedAt < CACHE_MS) {
        return cached.prefixes;
    }

    const res = await fetch(WIKI_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`Failed to fetch prefixes: ${res.status}`);
    const html = await res.text();
    const prefixes = parsePrefixesFromHtml(html, key);
    cache.set(key, { prefixes, fetchedAt: Date.now() });
    return prefixes;
}
