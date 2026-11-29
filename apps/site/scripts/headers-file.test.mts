import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { headersFor, parseHeadersFile } from "./headers-file.mts";

const rules = parseHeadersFile(
  [
    "/*",
    "  A: one",
    "  B: two",
    "",
    "/x/*",
    "  A: three",
    "",
    "/x/y.txt",
    "  C: four",
  ].join("\n"),
);

test("every matching rule applies and repeated headers are joined", () => {
  assert.deepEqual(headersFor(rules, "/x/y.txt"), {
    a: "one, three",
    b: "two",
    c: "four",
  });
  assert.deepEqual(headersFor(rules, "/"), { a: "one", b: "two" });
  assert.deepEqual(headersFor(rules, "/x/y.txtz"), {
    a: "one, three",
    b: "two",
  });
});

test("syntax the parser does not support throws", () => {
  for (const text of [
    "/:lang/*\n  A: b",
    "/a/*/b\n  A: b",
    "/*\n  ! A",
    "  A: b",
    "/*\n  A b",
  ])
    assert.throws(() => parseHeadersFile(text), /_headers line/, text);
});

test("the site's own file parses and sets the security headers on every path", () => {
  const file = readFileSync(
    join(import.meta.dirname, "..", "public", "_headers"),
    "utf8",
  );
  const headers = headersFor(parseHeadersFile(file), "/no-such-page/");
  for (const name of [
    "strict-transport-security",
    "x-content-type-options",
    "referrer-policy",
    "permissions-policy",
    "content-security-policy",
  ])
    assert.ok(headers[name], name);
});
