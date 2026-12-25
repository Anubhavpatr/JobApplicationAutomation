import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { build, type InlineConfig } from "vite";
import { PUBLIC_KEY } from "./public-key.ts";

/** The only pages the extension works on: those of the supported job boards. */
export const SITES = [
  "https://boards.greenhouse.io/*", "https://job-boards.greenhouse.io/*", "https://boards.eu.greenhouse.io/*", "https://job-boards.eu.greenhouse.io/*",
  "https://jobs.lever.co/*", "https://jobs.ashbyhq.com/*",
];

interface Options { outDir: string; backend: string; sites: string[] }

export const createManifest = ({ backend, sites }: Omit<Options, "outDir">) => ({
  manifest_version: 3, name: "JobPilot", version: "0.1.0", minimum_chrome_version: "120", key: PUBLIC_KEY,
  description: "Fills in job applications that JobPilot prepared and you approved. You press Submit.",
  permissions: ["storage"],
  host_permissions: [`${backend}/*`],
  background: { service_worker: "background.js" },
  action: { default_title: "JobPilot", default_popup: "index.html" },
  // Some companies show the form inside a frame on their own page.
  content_scripts: [{ matches: sites, js: ["content.js"], all_frames: true, run_at: "document_idle" }],
});

/** Chrome runs the parts in separate places, and scripts on pages cannot load others. So each part becomes one file. */
export async function buildExtension({ outDir, backend, sites }: Options) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const source = fileURLToPath(new URL("../src", import.meta.url));
  const shared = (output: InlineConfig["build"]): InlineConfig => ({
    configFile: false, logLevel: "warn", plugins: [react(), tailwindcss()],
    define: { __BACKEND__: JSON.stringify(backend), "process.env.NODE_ENV": '"production"' },
    build: { outDir, emptyOutDir: false, target: "chrome120", ...output },
  });
  const script = (name: string, entry: string) => build({
    ...shared({ lib: { entry: path.join(source, entry), name: "jobPilotExtension", formats: ["iife"], fileName: () => name } }), root: source,
  });
  await Promise.all([
    build({ ...shared({}), root: path.join(source, "popup"), base: "./" }),
    script("background.js", "background/background.ts"),
    script("content.js", "content/content.tsx"),
    writeFile(path.join(outDir, "manifest.json"), JSON.stringify(createManifest({ backend, sites }), null, 2)),
  ]);
}
