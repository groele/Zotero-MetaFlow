import { createServer } from "node:http";

export async function startTransportFixture(progress) {
  let attempts = 0;
  const server = createServer((request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path === "/progress" && progress) {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk) => {
        if (body.length <= 8192)
          body += chunk.slice(0, 8193);
      });
      request.on("end", () => {
        let valid = false;
        if (request.method === "POST" && body.length <= 8192) {
          try {
            valid = progress.record(JSON.parse(body));
          }
          catch { /* Reject malformed progress reports. */ }
        }
        response.writeHead(valid ? 200 : 400);
        response.end("{}");
      });
      return;
    }
    if (path === "/retry" && ++attempts === 1) {
      response.writeHead(429, { "Retry-After": "0" });
      response.end("rate limited");
      return;
    }
    const send = () => {
      if (response.destroyed)
        return;
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ title: "Loopback fixture", attempt: attempts }));
    };
    if (path === "/slow") {
      const timer = setTimeout(send, 300);
      response.once("close", () => clearTimeout(timer));
    }
    else {
      send();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
