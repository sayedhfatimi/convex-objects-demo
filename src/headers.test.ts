import { describe, expect, it } from "vitest";
import headersFile from "../public/_headers?raw";

// The response headers vercel.json set on every path, word for word. Cloudflare serves them from
// public/_headers (copied into dist/ by the build); this keeps them from drifting. The CSP allows
// no third-party origin beyond Convex: the demo promises no analytics.
const EXPECTED: Record<string, string> = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'self'; connect-src 'self' https://*.convex.cloud wss://*.convex.cloud; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'; object-src 'none'",
};

// _headers: a URL pattern on an unindented line, then its headers indented as "Name: value".
// Blank lines and lines starting with # are ignored.
const parse = (text: string) => {
  const rules: { pattern: string; headers: [string, string][] }[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), headers: [] });
      continue;
    }
    const rule = rules.at(-1);
    if (!rule) throw new Error(`header before any URL pattern: ${line}`);
    const colon = line.indexOf(":");
    if (colon === -1) throw new Error(`header line with no colon: ${line}`);
    rule.headers.push([
      line.slice(0, colon).trim(),
      line.slice(colon + 1).trim(),
    ]);
  }
  return rules;
};

describe("public/_headers", () => {
  it("sets exactly the headers vercel.json set, on every path", () => {
    const rules = parse(headersFile);
    expect(rules.map((rule) => rule.pattern)).toEqual(["/*"]);
    expect(Object.fromEntries(rules[0].headers)).toEqual(EXPECTED);
    expect(rules[0].headers).toHaveLength(Object.keys(EXPECTED).length);
  });

  it("the parser refuses a malformed file instead of misreading it", () => {
    expect(() => parse("  Referrer-Policy: no-referrer\n")).toThrow(
      "header before any URL pattern",
    );
    expect(() => parse("/*\n  Referrer-Policy no-referrer\n")).toThrow(
      "header line with no colon",
    );
  });
});
