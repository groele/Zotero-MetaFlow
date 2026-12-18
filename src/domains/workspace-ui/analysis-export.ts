import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { ClipboardHelper } from "zotero-plugin-toolkit";
import { showNativeNotice } from "../../services/journals/journal-card-share";
import { t } from "../../services/publication-timeline/timeline-view";

type Model = ReturnType<typeof dashboardData>;

function drawBox(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
  if (typeof (c as any).roundRect === "function" && typeof c.beginPath === "function") {
    c.beginPath();
    (c as any).roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1;
      c.stroke();
    }
    return;
  }
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
  if (stroke && typeof (c as any).strokeRect === "function") {
    c.strokeStyle = stroke;
    c.lineWidth = 1;
    (c as any).strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
}

export function summaryImage(owner: Window, model: Model, heading: string, scope: string) {
  const canvas = owner.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
  canvas.width = 2160;
  canvas.height = 1520;
  const c = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
  c.scale(2, 2);
  c.fillStyle = "#f6f8fc";
  c.fillRect(0, 0, 1080, 760);
  const text = (s: string, x: number, y: number, size = 16, color = "#334155", limit = 990, weight = 500) => {
    c.font = `${weight} ${size}px "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif`;
    c.fillStyle = color;
    c.fillText(s, x, y, limit);
  };
  text(`ZOTERO METAFLOW   /   ${t("panel")}`, 40, 46, 14, "#2f6fed", 990, 700);
  text(heading, 40, 92, 32, "#111827", 990, 750);
  text(`${scope}   ·   ${t("sample")} ${model.rows.length}   ·   ${t("valid")} ${model.cycle.n}`, 40, 128, 15, "#556275", 990, 500);
  const cycle = model.cycle;
  text(`${t("cycle")}   ·   ${t("median")} ${cycle.median ?? "—"} ${t("unit")}   ·   Q1–Q3  ${cycle.q1 ?? "—"}–${cycle.q3 ?? "—"} ${t("unit")}`, 40, 172, 20, "#2f6fed", 990, 700);
  function bars(title: string, labels: string[], counts: number[], x: number, y: number, width: number, color: string) {
    drawBox(c, x, y, width, 235, 14, "#ffffff", "rgba(15, 23, 42, 0.085)");
    text(title, x + 20, y + 34, 16, "#111827", width - 40, 660);
    const step = (width - 36) / counts.length;
    const peak = Math.max(...counts, 1);
    counts.forEach((v, i) => {
      const h = v ? Math.max(6, 114 * v / peak) : 0;
      const center = x + 18 + step * (i + 0.5);
      const barFill = counts.length === 12 || title.startsWith(t("weekdays"))
        ? `hsl(${counts.length === 12 ? 216 : 172} 76% ${85 - 40 * v / peak}%)`
        : (v === peak && v > 0 ? "#2f6fed" : color);
      drawBox(c, center - step * 0.28, y + 190 - h, step * 0.56, h, 5, barFill);
      c.textAlign = "center";
      text(String(v), center, y + 180 - h, 14, v === peak && v > 0 ? "#2f6fed" : "#556275", step - 2, v === peak ? 700 : 550);
      text(labels[i], center, y + 215, 12.5, "#556275", step - 2, 500);
      c.textAlign = "left";
    });
  }
  bars(`${t("distribution")} · ${t("unit")}`, model.distribution.map(b => b.label), model.distribution.map(b => b.count), 40, 198, 1000, "#93c5fd");
  bars(`${t("months")} · n=${model.calendar.dated}`, t("months-labels").split("|"), model.calendar.months, 40, 450, 600, "#2f6fed");
  bars(`${t("weekdays")} · n=${model.calendar.dated}`, t("weekdays-labels").split("|"), model.calendar.weekdays, 656, 450, 384, "#0ea598");
  text(`${t("scope")}  ·  ${t("bias")}`, 40, 728, 13, "#64748b", 990, 500);
  return canvas.toDataURL("image/png");
}

export async function copySummaryImage(owner: Window, model: Model, heading: string, scope: string): Promise<boolean> {
  const data = summaryImage(owner, model, heading, scope);
  try {
    if (typeof Cc !== "undefined") {
      new ClipboardHelper().addImage(data).copy();
      showNativeNotice(`${t("copied")} · ${t("imageSummary")}`);
      return true;
    }
    const WindowClipboardItem = (owner as any)?.ClipboardItem;
    if (WindowClipboardItem && owner.navigator?.clipboard?.write) {
      const bytes = Uint8Array.from(owner.atob(data.split(",")[1]), ch => ch.charCodeAt(0));
      const blob = new Blob([bytes], { type: "image/png" });
      await owner.navigator.clipboard.write([new WindowClipboardItem({ "image/png": blob })]);
      showNativeNotice(`${t("copied")} · ${t("imageSummary")}`);
      return true;
    }
  }
  catch {
    // Fall through to failure notice
  }
  showNativeNotice(t("failed"));
  return false;
}
