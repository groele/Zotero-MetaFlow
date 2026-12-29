import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : path.endsWith(".ts") ? [path] : [];
  });
}

it("keeps every TypeScript source and test within the 360-line ceiling", { timeout: 15_000 }, async () => {
  const files = sourceFiles("src");
  const oversized: string[] = [];
  // Bound outstanding file handles and keep the failure list in directory order.
  const chunkSize = 24;
  for (let start = 0; start < files.length; start += chunkSize) {
    const chunk = files.slice(start, start + chunkSize);
    const counts = await Promise.all(chunk.map(async file => (await readFile(file, "utf8")).trimEnd().split(/\r?\n/).length));
    oversized.push(...chunk.filter((_, index) => counts[index] > 360));
  }
  expect(oversized).toEqual([]);
});

it("defines each Fluent message once per locale across resources", () => {
  for (const locale of ["en-US", "zh-CN"]) {
    const seen = new Map<string, string>();
    for (const name of readdirSync(`addon/locale/${locale}`).filter(name => name.endsWith(".ftl"))) {
      const text = readFileSync(`addon/locale/${locale}/${name}`, "utf8");
      for (const match of text.matchAll(/^([\w-]+)\s*=/gm)) {
        // The scaffold prefixes bare IDs but preserves an existing prefix.
        const id = match[1].replace(/^metaref-/, "");
        expect(seen.has(id), `${locale}: ${id} in ${seen.get(id)} and ${name}`).toBe(false);
        seen.set(id, name);
      }
    }
  }
});
