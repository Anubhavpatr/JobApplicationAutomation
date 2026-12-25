import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

export type Platform = "greenhouse" | "lever" | "ashby";
/** What the form sent: the text of each answer by its label, and the names of attached files. */
export interface Submission { platform: Platform; job: string; answers: Record<string, string> }

const page = (name: Platform) => fileURLToPath(new URL(`./pages/${name}.tsx`, import.meta.url));

export async function startTestForms() {
  const submissions: Submission[] = [];
  const bundled = await build({
    entryPoints: [page("greenhouse"), page("lever"), page("ashby")], bundle: true, write: false, outdir: "/", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
  });
  const scripts = new Map(bundled.outputFiles.map((file) => [file.path.replaceAll("\\", "/").split("/").at(-1), file.text]));
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "POST") {
      let body = "";
      for await (const chunk of request) body += chunk;
      submissions.push(JSON.parse(body));
      response.end("{}");
      return;
    }
    const script = scripts.get(pathname.slice(1));
    if (script) {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(script);
      return;
    }
    const platform = pathname.split("/")[1];
    if (!scripts.has(`${platform}.js`)) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><title>Test form</title><style>.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden}.hidden{display:none}</style>
      <h1>Test job</h1><p>Thank you for your interest in this job.</p><div id="root"></div><script src="/${platform}.js"></script>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    submissions,
    stop: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
