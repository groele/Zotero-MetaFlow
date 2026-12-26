import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { webcrypto } from "node:crypto";
import { win32 as path } from "node:path";
import { it } from "vitest";
import { createBackup } from "./snapshots";

const root = "D:\\Zotero Flow";
function fixture() {
  const z = { isWin: true, DataDirectory: { dir: "D:\\Library" }, Profile: { dir: "C:\\Profiles\\One" }, getMainWindow: () => ({ crypto: webcrypto, TextEncoder, Uint8Array }) };
  const disk = new Map<string, string | null>();
  const io = {
    exists: async (p: string) => disk.has(p) || p === "D:\\",
    getChildren: async (p: string) => [...disk.keys()].filter(k => path.dirname(k) === p && k !== p),
    stat: async (p: string) => ({ type: disk.get(p) === null ? "directory" : "regular", size: Buffer.byteLength(disk.get(p) || "") }),
    getFile: async (p: string) => ({ path: p, target: p, fileSize: 0, isSymlink: () => false }),
    readUTF8: async (p: string) => disk.get(p),
    writeUTF8: async (p: string, s: string) => disk.set(p, s),
    makeDirectory: async (p: string) => { for (let k = p; path.dirname(k) !== k; k = path.dirname(k))disk.set(k, null); },
    move: async (a: string, b: string) => {
      for (const [k, v] of [...disk]) {
        if (k === a || k.startsWith(`${a}\\`)) {
          disk.set(b + k.slice(a.length), v);
          disk.delete(k);
        }
      }
    },
    remove: async (p: string) => disk.delete(p),
  };
  const api = createBackup({ host: { Zotero: z, IOUtils: io, PathUtils: { join: path.join, normalize: path.normalize, parent: path.dirname, filename: path.basename } }, addonId: "test-MetaFlow", plugin: "MetaFlow", version: "test", sources: () => [] });
  return { api, disk, z };
}

it("unexpected files block recovery, do not suppress a new copy and survive retention", async () => {
  const { api, disk } = fixture();
  const files = { "backup.json": "{\"a\":1}" };
  const original = await api.save(root, files, "auto", 2);
  const id = path.basename(original);
  assert.match(id, /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_自动备份$/);
  assert.ok(disk.has(path.join(original, Object.keys(files)[0])));
  for (const name of ["extra.json", "data", "other"]) {
    const file = path.join(original, name);
    disk.set(file, name.endsWith("other") ? null : "{}");
    await assert.rejects(api.read(root, id));
    disk.delete(file);
  }
  const stray = path.join(original, "unknown.json");
  disk.set(stray, "{}");
  const fresh = await api.save(root, files, "auto", 2);
  assert.notEqual(fresh, original);
  assert.deepEqual(await api.read(root, path.basename(fresh)), files);
  for (let a = 2; a <= 4; a++) {
    await api.save(root, { "backup.json": JSON.stringify({ a }) }, "auto", 2);
  }
  assert.equal(disk.get(stray), "{}");
  assert.equal((await api.list(root)).length, 3);
});
