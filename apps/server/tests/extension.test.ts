import type { AddressInfo } from "node:net";
import { EXTENSION_ID } from "@jobpilot/contracts";
import type { Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { environment } from "../src/config/environment.ts";
import { query } from "../src/database/postgres/connection.ts";
import { addTestAccount, type TestAccount } from "./support/accounts.ts";
import { addJob, answerAll, app, call, close, detail, forms, lever, queue, reset, start, stop, until, user } from "./support/bench.ts";
import { openChromeWithExtension } from "./support/chrome-with-extension.ts";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });
vi.mock("../src/integrations/embeddings/embeddings.ts", () => import("./support/fake-embeddings.ts"));

const FORMS = ["greenhouse/one?letter=file", "lever/two?after=page", "ashby/three"];
let chrome: Awaited<ReturnType<typeof openChromeWithExtension>>;

beforeAll(async () => {
  await app.listen({ port: 0, host: "127.0.0.1" });
  environment.port = (app.server.address() as AddressInfo).port;
  await reset();
  await queue(...await Promise.all(FORMS.map((form) => addJob(form))));
  await start();
  const ids = [1, 2, 3];
  await Promise.all(ids.map((id) => until(id, "needs_answers")));
  await answerAll({ ...lever, authorised: "Yes", hear: "Job Board", Privacy: "Yes", certify: "Yes" });
  await Promise.all(ids.map((id) => until(id, "ready")));
  await stop();
  chrome = await openChromeWithExtension(`http://localhost:${environment.port}`, forms.url);
  await connect(user);
});
beforeEach(async () => { await query("update applications set state = 'needs_you'"); forms.submissions.length = 0; });
afterAll(async () => { await stop(); await chrome?.close(); await close(); });

const openPopup = async () => {
  const popup = await chrome.context.newPage();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/index.html`);
  return popup;
};
async function connect(to: TestAccount) {
  const popup = await openPopup();
  await popup.getByLabel("Code").fill((await call("POST", "/extension/code", undefined, to)).body.code.toLowerCase());
  await popup.getByRole("button", { name: "Connect" }).click();
  await popup.getByText("Connected to JobPilot as").waitFor();
  await popup.close();
}

/** The panel is closed off from the page, so it is used the way a person does: by looking at the accessibility tree and clicking. */
async function inPanel(page: Page) {
  const devtools = await page.context().newCDPSession(page);
  const read = async () => {
    const { nodes } = await devtools.send("Accessibility.getFullAXTree");
    return nodes.map(({ role, name, backendDOMNodeId }) => ({ role: role?.value as string, name: (name?.value ?? "") as string, node: backendDOMNodeId }));
  };
  const has = async (text: string) => (await read()).some(({ name }) => name.includes(text));
  return {
    has,
    sees: (text: string) => vi.waitUntil(() => has(text), { timeout: 40_000, interval: 200 }),
    async press(label: string) {
      const button = await vi.waitUntil(async () => (await read()).find(({ role, name }) => role === "button" && name === label), { timeout: 20_000, interval: 200 });
      const { model } = await devtools.send("DOM.getBoxModel", { backendNodeId: button.node });
      const [x1, y1, , , x2, y2] = model.content as [number, number, number, number, number, number];
      await page.mouse.click((x1 + x2) / 2, (y1 + y2) / 2);
    },
  };
}
async function open(address: string) {
  const page = await chrome.context.newPage();
  await page.goto(`${forms.url}/${address}`);
  return { page, panel: await inPanel(page) };
}
const pressSubmit = (page: Page) => page.getByRole("button", { name: /^submit/i }).click();

it("has the id that the backend accepts", () => expect(chrome.id).toBe(EXTENSION_ID));

it.each(FORMS.map((form, index) => [form, index + 1] as const))("fills %s, leaves Submit to the user, and records the confirmation", async (form, id) => {
  const { page, panel } = await open(form);
  await panel.press("Fill in the form");
  await panel.sees("Everything is filled in");
  await page.waitForTimeout(500);
  expect(forms.submissions).toEqual([]);
  expect((await detail(id)).state).toBe("needs_you");

  await pressSubmit(page);
  await vi.waitFor(async () => expect((await detail(id)).state).toBe("submitted"), { timeout: 20_000 });
  expect((await detail(id)).events[0]!.message).toBe("You sent it, and the site confirmed it");
  expect(forms.submissions).toHaveLength(1);
  expect(JSON.stringify(forms.submissions[0]!.answers)).toContain("Asha Rao - Resume.pdf");
  if (id === 1) expect(JSON.stringify(forms.submissions[0]!.answers)).toContain("Asha Rao - Cover letter.pdf");
  await panel.sees("marked it as submitted");
  await page.close();
});

it("shows what is left, and does not mistake a form with errors for a confirmation", async () => {
  await query("update jobs set form_url = $1 where id = (select job_id from applications where id = 2)", [`${forms.url}/lever/two?extra=1&after=error`]);
  const { page, panel } = await open("lever/two?extra=1&after=error");
  await panel.press("Fill in the form");
  await panel.sees('"Why did you leave your last job?" is not answered.');
  await page.locator("[name='cards[1][field3]']").fill("A new challenge");
  await pressSubmit(page);
  await page.waitForTimeout(3_000);
  expect((await detail(2)).state).toBe("needs_you");
  await panel.press("I have submitted it");
  await vi.waitFor(async () => expect((await detail(2)).events[0]!.message).toBe("You marked it as submitted"));
  await page.close();
});

it("believes a confirmation page only after Submit was pressed in the same tab", async () => {
  const { page } = await open("lever/two/thanks");
  await page.waitForTimeout(3_000);
  expect((await detail(2)).state).toBe("needs_you");
  await page.close();
});

it("offers nothing for applications that were not handed to the user", async () => {
  for (const state of ["ready", "submitted", "check_result"]) {
    await query("update applications set state = $1 where id = 1", [state]);
    const { page, panel } = await open(FORMS[0]!);
    await page.waitForTimeout(1_500);
    expect(await panel.has("Fill in the form"), state).toBe(false);
    expect((await call("GET", `/extension/form?url=${encodeURIComponent(`${forms.url}/${FORMS[0]}`)}`)).status).toBe(409);
    await page.close();
  }
});

it("shows in its popup what is waiting, and follows changes", async () => {
  await query("update applications set state = 'ready' where id = 1");
  const popup = await openPopup();
  await popup.getByText("Connected to JobPilot").waitFor();
  await popup.getByText("1 application to review").waitFor();
  expect(await popup.getByRole("link", { name: /Company lever/ }).getAttribute("href")).toBe(`http://localhost:${environment.port}/#/applications/2`);
  await call("POST", "/applications/1/skip");
  await popup.getByText("Nothing to review").waitFor();
  await popup.close();
});

it("shows nothing of another account, and stops when it is disconnected in the dashboard", async () => {
  const other = await addTestAccount("Ben");
  const [{ id }] = (await call("GET", "/extension/connections")).body.connections;
  const popup = await openPopup();
  await popup.getByText("Connected to JobPilot as Asha").waitFor();
  expect((await call("DELETE", `/extension/connections/${id}`, undefined, other)).status).toBe(404);
  await call("DELETE", `/extension/connections/${id}`);
  await popup.getByLabel("Code").waitFor(); // it notices by itself
  await popup.close();

  const silent = await open(FORMS[0]!);
  await silent.page.waitForTimeout(1_500);
  expect(await silent.panel.has("Fill in the form")).toBe(false);
  await silent.page.close();

  await connect(other);
  const theirs = await open(FORMS[0]!);
  await theirs.page.waitForTimeout(1_500);
  expect(await theirs.panel.has("Fill in the form")).toBe(false);
  await theirs.page.close();
});
