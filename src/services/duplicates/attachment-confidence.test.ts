import type { AuditRow } from "./attachment-hygiene-runner";
import { expect, it } from "vitest";
import { loadAttachmentHygieneRoleConfig } from "./attachment-hygiene-roles";
import { planAttachmentRoles } from "./attachment-hygiene-runner";

async function audit(filename: string, text: string, title = "") {
  const parent = { getField: (f: string) => f === "DOI" ? "10.1234/main" : f === "title" ? "Optical properties of thin films" : "" };
  const row: AuditRow = { id: 1, filename, title: "", role: "other", linked: false, changes: [] };
  const attachment = { attachmentFilename: filename, attachmentText: text, renameAttachmentFile: () => false };
  const contentType = filename.endsWith(".pdf") ? "application/pdf" : "";
  const candidate = { id: 1, title, contentType, exists: true, linkMode: 0, dateModifiedMs: 0, annotationCount: 0 };
  await planAttachmentRoles(parent as any, [candidate], new Map([[1, attachment as any]]), new Map([[1, row]]), loadAttachmentHygieneRoleConfig());
  return row;
}

it("leaves weak evidence and unrelated personal files alone", async () => {
  expect(await audit("my-notes.docx", "")).toMatchObject({ role: "other", changes: [] });
  expect(await audit("scan.pdf", "")).toMatchObject({ role: "uncertain", changes: [] });
  expect(await audit("article.pdf", "")).toMatchObject({ role: "uncertain", changes: [] });
  expect((await audit("scan.pdf", "", "Full Text PDF")).changes.map(c => c.kind)).not.toContain("rename");
  expect(await audit("article.pdf", "DOI: 10.1234/other\nReferences\n[1] DOI: 10.1234/main")).toMatchObject({ role: "foreign", changes: [] });
  expect(await audit("article.pdf", "DOI: 10.1234/other Also cited: 10.1234/main")).toMatchObject({ role: "foreign", changes: [] });
});
it("keeps automatic organization enabled for clear roles", async () => {
  const main = await audit("doc.pdf", "DOI: 10.1234/main\nOptical properties of thin films");
  expect(main.role).toBe("main_pdf");
  expect(main.changes.map(c => c.kind)).toContain("rename");
  expect((await audit("table_s1.xlsx", "")).role).toBe("supplement");
});

it("recognizes a titled manuscript after automatic renaming without relying on its Main suffix", async () => {
  const name = "Chen_2024_Optical properties of thin films_Main.pdf";
  expect((await audit(name, "", "[Main] Optical properties of thin films")).role).toBe("main_pdf");
  expect((await audit(name, "DOI: 10.1234/wrong")).role).toBe("foreign");
  expect((await audit("Chen_2024_Optical properties of unrelated particles_Main.pdf", "")).role).toBe("uncertain");
});
