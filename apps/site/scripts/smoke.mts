// Checks a deployed site: `node scripts/smoke.mts <origin> <commit SHA>`. The expected headers and
// 404 title come from `out/`, the files that were deployed.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

import { out } from "./built-pages.mts";
import { headersFor, parseHeadersFile } from "./headers-file.mts";

const [origin, sha] = process.argv.slice(2);
if (!origin || !sha) throw new Error("usage: smoke.mts <origin> <sha>");

const rules = parseHeadersFile(readFileSync(join(out, "_headers"), "utf8"));
const notFoundTitle = /<title>([^<]*)<\/title>/.exec(
  readFileSync(join(out, "404.html"), "utf8"),
)?.[1];
if (!notFoundTitle) throw new Error("out/404.html has no <title>");

const home = new URL("/", origin).href;
// One hashed file, for the long-lived `Cache-Control` of `/_next/static/*`.
const staticFile = readdirSync(join(out, "_next", "static"), {
  recursive: true,
  encoding: "utf8",
})
  .map((name) => `/_next/static/${name}`)
  .find((path) => path.endsWith(".css"));
if (!staticFile) throw new Error("out/_next/static has no CSS file");

const get = (path: string, base = origin) =>
  fetch(new URL(path, base), {
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });

type Problems = string[];

// A new version can take a moment to reach every location, and a new domain's certificate a few
// minutes, so a failed request is retried too.
async function servesThisCommit(
  attempts = 20,
  delayMs = 15_000,
): Promise<Problems> {
  let served = "";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await get("/version.txt");
      served = response.ok
        ? (await response.text()).trim()
        : `status ${response.status}`;
    } catch (error) {
      served = `request failed: ${String(error instanceof Error ? (error.cause ?? error.message) : error)}`;
    }
    if (served === sha) return [];
    if (attempt < attempts) await setTimeout(delayMs);
  }
  return [`/version.txt: ${served}, expected ${sha}`];
}

async function redirects(
  from: string,
  status: number,
  to: string,
): Promise<Problems> {
  const response = await get(from);
  const location = response.headers.get("location");
  const target = location === null ? null : new URL(location, origin).href;
  return response.status === status && target === to
    ? []
    : [
        `${from} answers ${response.status} to ${location}, expected ${status} to ${to}`,
      ];
}

async function servesNotFoundPage(path: string): Promise<Problems> {
  const response = await get(path);
  const body = await response.text();
  return response.status === 404 &&
    body.includes(`<title>${notFoundTitle}</title>`)
    ? []
    : [`${path} answers ${response.status}, expected 404 with the 404 page`];
}

async function sendsHeaders(path: string): Promise<Problems> {
  const response = await get(path);
  return Object.entries(headersFor(rules, path))
    .filter(([name, value]) => response.headers.get(name) !== value)
    .map(
      ([name, value]) =>
        `${path} ${name}: ${response.headers.get(name)}, expected ${value}`,
    );
}

const problems = [
  ...(await servesThisCommit()),
  // Plain HTTP is a second address unless it redirects; checked only where HTTPS is served.
  ...(origin.startsWith("https://")
    ? await redirects(home.replace(/^https:/, "http:"), 301, home)
    : []),
  ...(await redirects("/es", 307, new URL("/es/", origin).href)),
  ...(await servesNotFoundPage("/en/")),
  ...(await sendsHeaders("/es/")),
  ...(await sendsHeaders("/en/")),
  ...(await sendsHeaders("/version.txt")),
  ...(await sendsHeaders(staticFile)),
];

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `${origin} serves ${sha} with the expected redirects, 404 page and headers`,
  );
}
