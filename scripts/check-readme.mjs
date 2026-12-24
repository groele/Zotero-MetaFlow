import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Check the link forms used by the three landing pages without contacting GitHub.
export function checkReadmeLinks() {
  const pages = ["README.md", "README.en.md", "README.zh-CN.md"];
  const contents = new Map(pages.map(file => [file, readFileSync(file, "utf8")]));
  const illustrations = [];
  for (const [file, text] of contents) {
    const assets = [];
    const check = (url, alt) => {
      if (alt !== undefined)
        assert.ok(alt.trim(), `${file}: missing alternative text for ${url}`);
      if (/^https?:\/\//i.test(url))
        return;
      const [relative, anchor] = url.split("#");
      const target = path.normalize(decodeURIComponent(relative || file));
      assert.ok(existsSync(target), `${file}: missing local target ${url}`);
      if (anchor && contents.has(target)) {
        const ids = [...contents.get(target).matchAll(/<a\s+id="([^"]+)"/g)].map(m => m[1]);
        assert.equal(ids.filter(id => id === anchor).length, 1, `${file}: missing or duplicate anchor ${url}`);
      }
      if (alt !== undefined) {
        const locale = url.match(/-(zh-CN|en-US)\./)?.[1];
        if (locale)
          assert.equal(locale, file === "README.en.md" ? "en-US" : "zh-CN", `${file}: wrong illustration language for ${url}`);
        assets.push(url.replace(/-(zh-CN|en-US)\./, "."));
      }
    };
    // Remove inline images first so a linked badge also checks its outer destination.
    const links = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
      check(url, alt);
      return "image";
    });
    for (const [, url] of links.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g))
      check(url);
    for (const [tag] of text.matchAll(/<img\b[^>]*>/gi)) {
      const src = tag.match(/\bsrc="([^"]+)"/)?.[1];
      assert.ok(src, `${file}: missing image source`);
      check(src, tag.match(/\balt="([^"]*)"/)?.[1] ?? "");
    }
    illustrations.push(assets.sort());
  }
  assert.deepEqual(illustrations[0], illustrations[1], "Chinese and English README illustrations differ");
}
