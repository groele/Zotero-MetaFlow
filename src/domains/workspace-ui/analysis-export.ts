import { t } from "../../services/publication-timeline/timeline-view";
import type { dashboardData } from "../../services/publication-timeline/dashboard-data";

type Model = ReturnType<typeof dashboardData>;
export function summaryImage(owner:Window, model:Model, heading:string, scope:string) {
  const canvas=owner.document.createElementNS("http://www.w3.org/1999/xhtml","canvas") as HTMLCanvasElement;
  canvas.width=2160;canvas.height=1520;
  const c=canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
  c.scale(2,2);
  c.fillStyle="#f1f5f9";c.fillRect(0,0,1080,760);
  const text=(s:string,x:number,y:number,size=16,color="#334155",limit=990)=>{
    c.font="500 "+size+"px system-ui";c.fillStyle=color;c.fillText(s,x,y,limit);
  };
  text("ZOTERO METAFLOW   /   "+t("panel"),40,48,17,"#2563eb");
  text(heading,40,94,32,"#0f172a");
  text(scope+"   ·   "+t("sample")+" "+model.rows.length+"   ·   "+t("valid")+" "+model.cycle.n,40,130);
  const cycle=model.cycle;
  text(t("cycle")+"   ·   "+t("median")+" "+(cycle.median??"—")+" "+t("unit")+"   ·   Q1–Q3   "+(cycle.q1??"—")+" – "+(cycle.q3??"—"),40,174,22,"#1d4ed8");
  function bars(title:string,labels:string[],counts:number[],x:number,y:number,width:number,color:string){
    c.fillStyle="#ffffff";c.fillRect(x,y,width,235);
    text(title,x+20,y+34,17,"#0f172a",width-40);
    const step=(width-36)/counts.length, peak=Math.max(...counts,1);
    counts.forEach((v,i)=>{
      const h=116*v/peak, center=x+18+step*(i+.5);
      c.fillStyle=counts.length===12||title.startsWith(t("weekdays"))?"hsl("+(counts.length===12?218:172)+" 76% "+(88-45*v/peak)+"%)":color;c.fillRect(center-step*.32,y+190-h,step*.64,h);
      c.textAlign="center";text(String(v),center,y+180-h,15,color,step-2);
      text(labels[i],center,y+215,13,"#475569",step-2);c.textAlign="left";
    });
  }
  bars(t("distribution")+" · "+t("unit"),model.distribution.map(b=>b.label),model.distribution.map(b=>b.count),40,198,1000,"#2563eb");
  bars(t("months")+" · n="+model.calendar.dated,t("months-labels").split("|"),model.calendar.months,40,450,600,"#2563eb");
  bars(t("weekdays")+" · n="+model.calendar.dated,t("weekdays-labels").split("|"),model.calendar.weekdays,656,450,384,"#0d9488");
  text(t("scope")+"  ·  "+t("bias"),40,726,14);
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
