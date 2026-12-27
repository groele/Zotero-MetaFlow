import { requestCredentials } from "./credential-request";

import { containsCredentials } from "./request-policy";

type RequestOptions = NonNullable<Parameters<typeof Zotero.HTTP.request>[2]>;
export type HTTPTransport = (method: "GET" | "POST" | "HEAD", url: string, options: RequestOptions) => ReturnType<typeof Zotero.HTTP.request>;
let override: HTTPTransport | undefined;

export function useHTTPTransport(transport?: HTTPTransport): () => void {
  const previous = override;
  override = transport;
  return () => {
    override = previous;
  };
}

export function requestTransport(method: "GET" | "POST" | "HEAD", url: string, options: RequestOptions) {
  if (override)
    return override(method, url, options);
  if (containsCredentials(url, options))
    return requestCredentials(method, url, options);
  return Zotero.HTTP.request(method as "GET" | "POST", url, options);
}
