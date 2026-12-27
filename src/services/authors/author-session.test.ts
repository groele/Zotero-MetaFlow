import { afterEach, describe, expect, it, vi } from "vitest";
import { TypedEventBus } from "../../kernel/event-bus";
import { AuthorSession } from "./author-session";

const query = { libraryID: 1, timelineRows: [], includeThesisAdvisor: false };
const live = () => false;
function paper(key = "K", libraryID = 1) {
  return {
    libraryID,
    key,
    itemType: "journalArticle",
    getField: (name: string) => name === "date" ? "2025" : "",
    getCreators: () => [{ name: "Alice Smith" }, { name: "Bob Chan" }],
  };
}
function setup() {
  const getAll = vi.fn(async (id: number) => [paper("K", id)]);
  vi.stubGlobal("Zotero", { Items: { getAll } });
  const bus = new TypedEventBus();
  return { bus, getAll, session: new AuthorSession(bus) };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("author analysis under a mounted owner", () => {
  it("transfers a pending read to the active view and computes each aggregate once", async () => {
    const { getAll, session } = setup();
    let left = false;
    const one = session.read(query, () => left);
    left = true;
    const two = session.read(query, live);
    const snapshot = await two;
    expect(snapshot).toBeTruthy();
    expect(await one).toBe(snapshot);
    expect(await session.read({ ...query }, live)).toBe(snapshot);
    expect(snapshot?.authors.authors).toHaveLength(2);
    expect(snapshot?.coauthors.pairs).toHaveLength(1);
    expect(snapshot?.authors).toBe(snapshot?.authors);
    expect(snapshot?.coauthors).toBe(snapshot?.coauthors);
    expect(snapshot?.evidence.get("K")).toBe(snapshot?.prepared[0]);
    expect(getAll).toHaveBeenCalledTimes(1);
  });

  it("isolates libraries, dashboard inputs, creator roles and mounted owners", async () => {
    const { getAll, session } = setup();
    const old = session.read(query, live);
    const next = session.read({ ...query, libraryID: 2 }, live);
    expect(await old).toBeNull();
    expect((await next)?.scope.papers[0].libraryID).toBe(2);
    const advisor = { ...query, includeThesisAdvisor: true };
    await session.read(query, live);
    await session.read(advisor, live);
    await session.read({ ...advisor, timelineRows: [] }, live);
    expect((await session.read({ ...advisor, yearFilter: "2024" }, live))?.scope.papers).toHaveLength(0);
    await new AuthorSession(null).read(query, live);
    expect(getAll).toHaveBeenCalledTimes(7);
  });

  it("shares only fresh data, even on redraw, and unsubscribes on close", async () => {
    const { bus, getAll, session } = setup();
    vi.useFakeTimers();
    const read = () => session.read(query, live);
    const first = await read();
    const notify = (type: string, event: string) => bus.emit("notifier:event", { type, event, ids: [7] });
    notify("item", "redraw");
    vi.advanceTimersByTime(59_999);
    expect(await read()).toBe(first);
    vi.advanceTimersByTime(1);
    expect(await read()).not.toBe(first);
    await session.wholeLibrary(1, false, live);
    notify("collection-item", "add");
    await read();
    await session.wholeLibrary(1, false, live);
    expect(getAll).toHaveBeenCalledTimes(3);
    notify("item", "modify");
    await read();
    await session.wholeLibrary(1, false, live);
    bus.emit("runner:batch-finished", { itemIDs: [7] });
    await read();
    bus.emit("cache:audit-recorded", { action: "restore", target: "all", outcome: "ok" });
    await read();
    expect(getAll).toHaveBeenCalledTimes(7);
    session.dispose();
    session.dispose();
    expect(bus.listenerCount()).toBe(0);
    expect(await read()).toBeNull();
    expect(getAll).toHaveBeenCalledTimes(7);
  });

  it("restarts an invalidated load once and only returns the newer snapshot", async () => {
    const { session, getAll } = setup();
    getAll.mockResolvedValueOnce([paper("obsolete")]);
    const pending = session.read(query, live);
    session.invalidate();
    expect((await pending)?.scope.papers.map(p => p.itemKey)).toEqual(["K"]);
    expect(getAll).toHaveBeenCalledTimes(2);
  });

  it("releases an interrupted or failed read and bounds retries during edits", async () => {
    const { session, getAll } = setup();
    getAll.mockImplementation(async () => {
      session.invalidate();
      return [paper("stale")];
    });
    await expect(session.read(query, live)).rejects.toThrow("changed");
    expect(getAll).toHaveBeenCalledTimes(2);
    getAll.mockRejectedValueOnce(new Error("no access")).mockResolvedValueOnce([paper()]);
    await expect(session.read(query, live)).rejects.toThrow("no access");
    expect(await session.read(query, live)).toBeTruthy();
    const pending = session.wholeLibrary(1, false, live);
    session.dispose();
    expect(await pending).toBeNull();
    expect(getAll).toHaveBeenCalledTimes(5);
  });

  it("honours changes to recursive collection membership without a library rescan", async () => {
    const { session, getAll, bus } = setup();
    let recursive = false;
    const child = { id: 11, libraryID: 1, getChildItems: () => [paper("CHILD")] };
    const parent = { id: 10, libraryID: 1, getChildItems: () => [paper()], getChildCollections: () => [child] };
    Object.assign(Zotero, { Prefs: { get: () => recursive }, Collections: { get: () => parent } });
    const read = () => session.read({ ...query, collectionID: 10 }, live);
    expect((await read())?.scope.papers).toHaveLength(1);
    recursive = true;
    expect((await read())?.scope.papers).toHaveLength(2);
    const before = await read();
    bus.emit("notifier:event", { type: "collection-item", event: "add", ids: ["11-3"] });
    expect(await read()).not.toBe(before);
    expect(getAll).not.toHaveBeenCalled();
  });
});
