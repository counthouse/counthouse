// wrangler only warns about a key it does not know, so a typo such as `preview_url` would deploy
// with that setting ignored. Its own schema, shipped with the pinned version, lists every key.
import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

type Definition = { properties: Record<string, unknown> };
const site = join(import.meta.dirname, "..");
// The package exports no path to its schema, but it sits next to `package.json`.
const schemaFile = fileURLToPath(
  new URL("config-schema.json", import.meta.resolve("wrangler/package.json")),
);
const definitions: Record<string, Definition> = JSON.parse(
  readFileSync(schemaFile, "utf8"),
).definitions;
const config = JSON.parse(readFileSync(join(site, "wrangler.json"), "utf8"));

function unknownKeys(value: object, definition: string): string[] {
  const known = Object.keys(definitions[definition].properties);
  return Object.keys(value).filter((key) => !known.includes(key));
}

test("wrangler.json uses only keys wrangler knows", () => {
  assert.deepEqual(unknownKeys(config, "RawConfig"), []);
  assert.deepEqual(unknownKeys(config.assets, "Assets"), []);
  for (const route of config.routes)
    assert.deepEqual(unknownKeys(route, "CustomDomainRoute"), []);
});

test("wrangler.json's $schema is the pinned wrangler's schema", () => {
  assert.equal(
    realpathSync(resolve(site, config.$schema)),
    realpathSync(schemaFile),
  );
});
