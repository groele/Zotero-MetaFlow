import { afterEach, expect, it, vi } from "vitest";
import { connectFlowNetwork, disconnectFlowNetwork } from "./flowNetwork";
import { clearRequestCache, requestGET } from "./http";

const url = "https://limited.example/data";
const privateOptions = { headers: { "X-Api-Key": "fixture-key" } };
const busy = (status: number, seconds: string) => ({ status, xmlhttp: { getResponseHeader: () => seconds } });

afterEach(() => {
  vi.unstubAllGlobals();
  clearRequestCache();
  disconnectFlowNetwork();
  vi.useRealTimers();
});

for (const firstPrivate of [true, false]) {
  it(`keeps a ${firstPrivate ? "private" : "public"} 429 local to its request class`, async () => {
    const host = {};
    connectFlowNetwork(host, "MetaFlow");
    const send = vi.fn().mockRejectedValueOnce(busy(429, "60")).mockResolvedValue({ status: 200 });
    vi.stubGlobal("Zotero", { HTTP: { request: send } });
    const first = firstPrivate ? privateOptions : {};
    await expect(requestGET(url, first)).rejects.toMatchObject({ status: 429 });
    await expect(requestGET(url, first)).rejects.toMatchObject({ status: 429 });
    await expect(requestGET(url, firstPrivate ? {} : privateOptions)).resolves.toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(2);
  });
}

it("does not extend a service-wide 503 to match a concurrent account throttle", async () => {
  vi.useFakeTimers();
  connectFlowNetwork({}, "MetaFlow");
  const gate = Promise.withResolvers<never>();
  const send = vi.fn().mockReturnValueOnce(gate.promise).mockRejectedValueOnce(busy(429, "120")).mockResolvedValue({ status: 200 });
  vi.stubGlobal("Zotero", { HTTP: { request: send } });
  const pending = expect(requestGET(url)).rejects.toMatchObject({ status: 503 });
  await expect(requestGET(url, privateOptions)).rejects.toMatchObject({ status: 429 });
  gate.reject(busy(503, "10"));
  await pending;
  await expect(requestGET(url)).rejects.toMatchObject({ status: 503 });
  await vi.advanceTimersByTimeAsync(11000);
  await expect(requestGET(url)).resolves.toMatchObject({ status: 200 });
  await expect(requestGET(url, privateOptions)).rejects.toMatchObject({ status: 429 });
  expect(send).toHaveBeenCalledTimes(3);
});

it("keeps requests working with a different version of the shared registry", async () => {
  const other = { protocol: 2, clients: ["RefFlow"] };
  connectFlowNetwork({ ZoteroFlowNetworkV1: other }, "MetaFlow");
  vi.stubGlobal("Zotero", { HTTP: { request: vi.fn().mockResolvedValue({ status: 200 }) } });
  await expect(requestGET(url)).resolves.toMatchObject({ status: 200 });
  expect(other.clients).toEqual(["RefFlow"]);
});
