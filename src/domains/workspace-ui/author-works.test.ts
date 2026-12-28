import type { AuthorWorksPage } from "../../services/authors/author-works-online";
import type { AuthorStatRow } from "../../services/publication-timeline/author-stats";
import { describe, expect, it, vi } from "vitest";
import { appendAuthorWorks } from "./author-works";
import { FakeDocument, FakeNode } from "./journal-period-fixtures";

const fetchPage = vi.hoisted(() => vi.fn());
vi.mock("../../services/authors/author-works-online", async (original) => {
  const actual = await original<typeof import("../../services/authors/author-works-online")>();
  return { ...actual, createAuthorWorksReader: () => fetchPage };
});
vi.mock("../../services/preferences/prefs", () => ({ getPref: (key: string, fallback: unknown) => key === "authors.openAlexApiKey" ? "fixture" : fallback }));
vi.mock("../../services/preferences/subsystems", () => ({ isSubsystemEnabled: () => true }));
vi.mock("../../kernel/pref-service", () => ({ observeHostPrefs: vi.fn() }));
vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));

function page(from: number, count: number, nextCursor: string | null): AuthorWorksPage {
  return {
    authorId: "A123",
    nextCursor,
    total: 23,
    works: Array.from({ length: count }, (_, i) => ({
      id: `W${from + i}`,
      title: `Study ${from + i}`,
      year: from === 1 ? "2026" : "",
      journal: "Optics",
      doi: "",
      retracted: false,
      url: "",
    })),
  };
}

async function mount() {
  fetchPage.mockReset().mockResolvedValueOnce(page(1, 20, "a"));
  const doc = Object.assign(new FakeDocument(), { defaultView: { AbortController } });
  const host = new FakeNode("div", doc);
  const author = {
    itemKeys: [],
    key: "name",
    totalPapers: 0,
    identityEvidence: { status: "verified", openAlexId: "A123" },
  } as unknown as AuthorStatRow;
  const controller = new AbortController();
  appendAuthorWorks(host as unknown as HTMLElement, author, new Map(), undefined, controller.signal);
  await host.querySelector(".mf-work-toggle")!.click();
  expect(fetchPage).not.toHaveBeenCalled();
  await host.querySelectorAll(".mf-work-controls")[0].children[1].click();
  const remote = host.querySelector(".mf-work-online")!;
  const button = (key: string) => remote.querySelectorAll("button").find(b => b.textContent === `author-works-${key}`)!;
  await vi.waitFor(() => expect(remote.querySelectorAll(".mf-work-title")).toHaveLength(20));
  const list = remote.querySelector(".mf-work-list")!;
  Object.defineProperty(list, "childElementCount", { get: () => list.children.length });
  return { controller, remote, button, list };
}

describe("author works browsing with a controlled page source", () => {
  it("keeps the focused row and reading position when the next batch appends out of view", async () => {
    const { remote, button, list, controller } = await mount();
    const first = list.children[0];
    first.children[0].focus();
    Object.assign(list, { scrollTop: 124 });
    fetchPage.mockResolvedValueOnce(page(21, 3, null));
    await button("next").click();
    await vi.waitFor(() => expect(remote.querySelector(".mf-work-count")!.textContent).toBe("author-works-complete"));
    expect(list.children[0] === first).toBe(true);
    expect(Reflect.get(list, "scrollTop")).toBe(124);
    await button("page").click();
    expect(list.children).toHaveLength(3);
    expect(Reflect.get(list, "scrollTop")).toBe(0);
    controller.abort();
  });

  it("shows newly matched rows and unknown years before automatic paging finishes, then ignores a late response", async () => {
    const { remote, button, controller } = await mount();
    const search = remote.querySelector("input")!;
    search.value = "Study 21";
    search.oninput!();
    let finish!: (data: AuthorWorksPage) => void;
    const last = new Promise<AuthorWorksPage>((resolve) => {
      finish = resolve;
    });
    fetchPage.mockResolvedValueOnce(page(21, 1, "b")).mockReturnValueOnce(last);
    await button("remaining").click();
    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(3));
    const title = () => remote.querySelector(".mf-work-title")?.textContent;
    expect(title()).toBe("Study 21");
    const year = remote.querySelector("select")!;
    expect(year.children.map(n => n.value)).toEqual(["", "2026", "?"]);
    year.value = "?";
    year.onchange!();
    search.value = "";
    search.oninput!();
    await button("stop").click();
    finish(page(22, 2, null));
    await last;
    await Promise.resolve();
    expect(remote.querySelectorAll(".mf-work-title")).toHaveLength(1);
    expect(title()).toBe("Study 21");
    controller.abort();
  });
});
