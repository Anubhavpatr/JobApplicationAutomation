import { fileURLToPath } from "node:url";
import { buildExtension, SITES } from "./build-extension.ts";

const outDir = fileURLToPath(new URL("../dist", import.meta.url));
await buildExtension({ outDir, backend: "http://localhost:4100", sites: SITES });
console.log(`Extension built. In chrome://extensions, turn on Developer mode, choose "Load unpacked" and select:\n${outDir}`);
