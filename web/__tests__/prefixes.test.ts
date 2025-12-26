import { buildPhoneRegex, parsePrefixesFromHtml } from "../lib/prefixes";

describe("buildPhoneRegex", () => {
    it("builds a regex that matches numbers with given prefixes", () => {
        const re = new RegExp(buildPhoneRegex(["+27", "27", "0"]));
        expect(re.test("+27612345678")).toBe(true);
        expect(re.test("0712345678")).toBe(true);
        expect(re.test("9912345678")).toBe(false);
    });

    it("falls back to generic pattern when no prefixes", () => {
        const re = new RegExp(buildPhoneRegex([]));
        expect(re.test("+123 456 7890")).toBe(true);
    });
});

describe("parsePrefixesFromHtml", () => {
    const sampleHtml = `
    <table class="wikitable"><tbody>
      <tr><td>South Africa</td><td>+27, 27, 0</td></tr>
      <tr><td>Namibia</td><td>+264, 081</td></tr>
    </tbody></table>`;

    it("extracts unique prefixes for country", () => {
        const prefixes = parsePrefixesFromHtml(sampleHtml, "South Africa");
        expect(prefixes).toEqual(["+27", "27", "0"]);
    });

    it("returns empty when country not present", () => {
        const prefixes = parsePrefixesFromHtml(sampleHtml, "Kenya");
        expect(prefixes).toEqual([]);
    });
});
