import { add, t } from "../../services/publication-timeline/timeline-view";
import { icon } from "./timeline-dashboard-charts";

// Keep a user's choice while resizing within one layout. Switching to a
// stacked layout should never put an open journal list above every chart.
export function bindJournalRail(host: HTMLElement, identity: HTMLElement, split: HTMLElement) {
  const side = add(identity, "button", "journal-rail-toggle");
  side.type = "button";
  side.title = t("sidebar");
  side.setAttribute("aria-label", t("sidebar"));
  side.append(icon(identity.ownerDocument!, "M2 2h12v12H2zM6 2v12"));
  add(side, "span", "", t("sidebar"));
  identity.prepend(side);
  let narrow = false;
  const expanded = (open: boolean) => {
    split.classList.toggle("folded", !open);
    side.setAttribute("aria-expanded", String(open));
  };
  const resize = (width: number) => {
    if (!width || narrow === (width <= 810))
      return;
    narrow = width <= 810;
    expanded(!narrow);
  };
  side.onclick = () => expanded(side.getAttribute("aria-expanded") !== "true");
  side.setAttribute("aria-expanded", "true");
  resize(host.clientWidth);
  const Observer = host.ownerDocument?.defaultView?.ResizeObserver;
  const observer = Observer && new Observer(([box]: ResizeObserverEntry[]) => {
    if (box)
      resize(box.contentRect.width);
  });
  observer?.observe(host);
  return {
    selected() {
      if (narrow) {
        expanded(false);
        side.focus?.({ preventScroll: true });
      }
    },
    dispose: () => observer?.disconnect(),
  };
}
