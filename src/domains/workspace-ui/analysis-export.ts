import { t } from "../../services/publication-timeline/timeline-view";
import type { dashboardData } from "../../services/publication-timeline/dashboard-data";

type Model = ReturnType<typeof dashboardData>;
export function summaryImage(owner:Window, model:Model, heading:string, scope:string) {
  const canvas=owner.document.createElementNS("http://www.w3.org/1999/xhtml","canvas") as HTMLCanvasElement;
  canvas.width=2160;canvas.height=1520;
  const c=canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
  c.scale(2, 2);
  c.fillStyle = "#f3f6fa";
  c.fillRect(0, 0, 1080, 760);
  const text = (s: string, x: number, y: number, size = 16, color = "#334155", limit = 990, weight = 500) => {
    c.font = `${weight} ${size}px system-ui, "Microsoft YaHei UI", sans-serif`;
    c.fillStyle = color;
    c.fillText(s, x, y, limit);
  };
  text(`ZOTERO METAFLOW   /   ${t("panel")}`, 40, 46, 14, "#2563eb", 990, 700);
  text(heading, 40, 92, 32, "#0f172a", 990, 750);
  text(`${scope}   ·   ${t("sample")} ${model.rows.length}   ·   ${t("valid")} ${model.cycle.n}`, 40, 128, 15, "#64748b", 990, 500);
  const cycle = model.cycle;
  text(`${t("cycle")}   ·   ${t("median")} ${cycle.median ?? "—"} ${t("unit")}   ·   Q1–Q3  ${cycle.q1 ?? "—"}–${cycle.q3 ?? "—"} ${t("unit")}`, 40, 172, 20, "#1d4ed8", 990, 700);
  function bars(title: string, labels: string[], counts: number[], x: number, y: number, width: number, color: string) {
    c.fillStyle = "#ffffff";
    c.fillRect(x, y, width, 235);
    if (typeof (c as any).strokeRect === "function") {
      c.strokeStyle = "#e2e8f0";
      c.lineWidth = 1;
      (c as any).strokeRect(x + 0.5, y + 0.5, width - 1, 234);
    }
    text(title, x + 20, y + 34, 16, "#0f172a", width - 40, 680);
    const step = (width - 36) / counts.length;
    const peak = Math.max(...counts, 1);
    counts.forEach((v, i) => {
      const h = v ? Math.max(6, 114 * v / peak) : 0;
      const center = x + 18 + step * (i + 0.5);
      c.fillStyle = counts.length === 12 || title.startsWith(t("weekdays"))
        ? `hsl(${counts.length === 12 ? 218 : 172} 72% ${86 - 42 * v / peak}%)`
        : (v === peak && v > 0 ? "#1d4ed8" : color);
      c.fillRect(center - step * 0.3, y + 190 - h, step * 0.6, h);
      c.textAlign = "center";
      text(String(v), center, y + 180 - h, 14, v === peak && v > 0 ? "#1d4ed8" : "#64748b", step - 2, v === peak ? 700 : 550);
      text(labels[i], center, y + 215, 12.5, "#475569", step - 2, 500);
      c.textAlign = "left";
    });
  }
  bars(`${t("distribution")} · ${t("unit")}`, model.distribution.map(b => b.label), model.distribution.map(b => b.count), 40, 198, 1000, "#60a5fa");
  bars(`${t("months")} · n=${model.calendar.dated}`, t("months-labels").split("|"), model.calendar.months, 40, 450, 600, "#2563eb");
  bars(`${t("weekdays")} · n=${model.calendar.dated}`, t("weekdays-labels").split("|"), model.calendar.weekdays, 656, 450, 384, "#0d9488");
  text(`${t("scope")}  ·  ${t("bias")}`, 40, 728, 13, "#64748b", 990, 500);
  return canvas.toDataURL("image/png");
}

export async function saveSummaryImage(owner:Window, model:Model, heading:string,scope:string){
  const data=summaryImage(owner,model,heading,scope);
  const { FilePicker }=(owner as any).ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
  const picker=new FilePicker();
  picker.init(owner,t("imageSummary"),picker.modeSave??1);
  picker.appendFilter("PNG","*.png");picker.defaultString="MetaFlow-"+new Date().toISOString().slice(0,10)+".png";
  const rv=await picker.show();
  if((rv===picker.returnOK||rv===picker.returnReplace)&&picker.file){
    const bytes=Uint8Array.from(owner.atob(data.split(",")[1]),c=>c.charCodeAt(0));
    await IOUtils.write(picker.file,bytes);
  }
}
