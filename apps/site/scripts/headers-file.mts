// Reads a Cloudflare `_headers` file: a path line, then indented `Name: value` lines. Only exact
// paths and paths ending in `*` are supported; anything else throws, so the tests never apply
// rules differently from Cloudflare without saying so.
export type HeaderRule = { path: string; headers: [string, string][] };

export function parseHeadersFile(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  for (const [index, line] of text.split("\n").entries()) {
    if (line.trim() === "") continue;
    const where = `_headers line ${index + 1}`;
    if (!/^\s/.test(line)) {
      if (!/^\/[^*:\s]*\*?$/.test(line))
        throw new Error(`${where}: unsupported path "${line}"`);
      rules.push({ path: line, headers: [] });
      continue;
    }
    const header = /^\s+([A-Za-z0-9-]+):\s*(\S.*)$/.exec(line);
    if (!header) throw new Error(`${where}: unsupported header line "${line}"`);
    const rule = rules.at(-1);
    if (!rule) throw new Error(`${where}: header before any path`);
    rule.headers.push([header[1], header[2].trim()]);
  }
  return rules;
}

// Every matching rule applies, and a header set by several is joined with a comma: Cloudflare's
// documented behaviour, not compared with Cloudflare by a test.
export function headersFor(
  rules: HeaderRule[],
  pathname: string,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const { path, headers } of rules) {
    const matches = path.endsWith("*")
      ? pathname.startsWith(path.slice(0, -1))
      : pathname === path;
    if (!matches) continue;
    for (const [name, value] of headers) {
      const key = name.toLowerCase();
      result[key] =
        result[key] === undefined ? value : `${result[key]}, ${value}`;
    }
  }
  return result;
}
