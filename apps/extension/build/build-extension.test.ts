import { createHash } from "node:crypto";
import { EXTENSION_ID } from "@jobpilot/contracts";
import { expect, it } from "vitest";
import { createManifest, SITES } from "./build-extension.ts";

const manifest = createManifest({ backend: "http://localhost:4100", sites: SITES });

it("has the id that the backend accepts", () => {
  const hash = createHash("sha256").update(Buffer.from(manifest.key, "base64")).digest("hex").slice(0, 32);
  expect([...hash].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join("")).toBe(EXTENSION_ID);
});

it("can reach only the local backend, and runs only on supported job boards", () => {
  expect(manifest.host_permissions).toEqual(["http://localhost:4100/*"]);
  expect(manifest.permissions).toEqual(["storage"]);
  for (const site of manifest.content_scripts[0]!.matches) expect(site).toMatch(/^https:\/\/((job-)?boards(\.eu)?\.greenhouse\.io|jobs\.lever\.co|jobs\.ashbyhq\.com)\/\*$/);
});
