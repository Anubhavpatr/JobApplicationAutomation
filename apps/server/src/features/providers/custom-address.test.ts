import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const found = vi.hoisted(() => ({ addresses: [{ address: "93.184.215.14", family: 4 }] }));
vi.mock("node:dns", async (original) => ({ ...await original<typeof import("node:dns")>(), lookup: (_: string, __: object, done: Function) => done(null, found.addresses) }));
const { checkAddress, fetchAnywhere, fetchOutside, isInternal } = await import("./custom-address.ts");

const hits: string[] = [];
const server = createServer((request, response) => { hits.push(request.url!); response.writeHead(request.url === "/moved" ? 302 : 200, request.url === "/moved" ? { location: "/secret" } : {}); response.end("inside"); });
let port = 0;
beforeAll(async () => { await new Promise<void>((done) => server.listen(0, "127.0.0.1", done)); port = (server.address() as AddressInfo).port; });
afterAll(() => { server.close(); });

describe("addresses entered by users", () => {
  it.each(["http://localhost:11434/v1", "http://127.0.0.1", "http://2130706433/", "http://0x7f.1/", "http://10.1.2.3", "http://192.168.1.1", "http://172.20.0.2", "http://169.254.169.254/latest", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fd00::1]/", "http://postgres.internal", "http://printer.local"])("refuses %s", (address) => {
    expect(() => checkAddress(address)).toThrow(/own network/);
  });
  it.each(["https://api.example.com/v1", "https://93.184.215.14", "http://172.32.0.1", "http://[2606:4700::1111]/"])("accepts %s", (address) => {
    expect(() => checkAddress(address)).not.toThrow();
  });
  it("knows internal addresses, and treats what is no address as one", () => {
    expect(["8.8.8.8", "1.1.1.1", "2606:4700::1111"].map(isInternal)).toEqual([false, false, false]);
    expect(["127.0.0.1", "::1", "::", "fe80::1", "64:ff9b::7f00:1", "240.0.0.1", "nonsense"].every(isInternal)).toBe(true);
  });
  it.each([["alone", ["127.0.0.1"]], ["beside a public one", ["93.184.215.14", "127.0.0.1"]]])("refuses a name that leads inside, %s", async (_, addresses) => {
    found.addresses = addresses.map((address) => ({ address, family: 4 }));
    await expect(fetchOutside(`http://harmless.example.com:${port}/secret`)).rejects.toThrow();
    expect(hits).toEqual([]);
  });
  it("does not follow a redirect", async () => {
    const response = await fetchAnywhere(`http://127.0.0.1:${port}/moved`);
    expect(response.status).toBe(302);
    expect(hits).toEqual(["/moved"]);
  });
});
