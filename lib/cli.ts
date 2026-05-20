/**
 * Tiny argv parser — supports `--key value` and `--key=value`.
 * Boolean flags (no value or value starts with `--`) default to "true".
 *
 * Not as robust as commander, but no dependency and obvious to read.
 */

export type ParsedArgs = Record<string, string>;

export function parseArgs(argv: string[]): ParsedArgs {
  const out: ParsedArgs = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (key.includes("=")) {
      const eq = key.indexOf("=");
      out[key.slice(0, eq)] = key.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = "true";
    }
  }
  return out;
}
