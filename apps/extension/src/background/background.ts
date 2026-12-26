import { ApplicationDetailSchema, PageMatchSchema, PreparedFormSchema, type PageMatch } from "@jobpilot/contracts";
import { api } from "../lib/backend.ts";
import { protectConnection, readConnection } from "../lib/connection.ts";
import { RequestSchema, type Envelope, type Reply, type RequestType } from "../lib/messages.ts";
import { forgetPressed, readPressed, rememberPressed } from "./pressed-tabs.ts";

interface Page { url: string; tab: number }

/** While the extension is not connected it stays silent on job pages. The popup asks for the code. */
const match = async ({ url }: Page): Promise<PageMatch> => !(await readConnection()) ? { application: null } : api(`/extension/match?url=${encodeURIComponent(url)}`, PageMatchSchema);
const markSubmitted = (id: number, confirmedBySite: boolean) => api(`/applications/${id}/outcome`, ApplicationDetailSchema, { method: "PUT", body: { submitted: true, confirmedBySite } });

const HANDLERS: { [Type in RequestType]: (page: Page) => Promise<Reply<Type>> } = {
  match,
  form: ({ url }) => api(`/extension/form?url=${encodeURIComponent(url)}`, PreparedFormSchema),
  async pressed(page) {
    const { application } = await match(page);
    if (application?.state === "needs_you") await rememberPressed(page.tab, application.id);
    return null;
  },
  async confirmed({ tab }) {
    const id = await readPressed(tab);
    if (id === undefined) return false;
    await markSubmitted(id, true);
    await forgetPressed(tab);
    return true;
  },
  async submitted(page) {
    const { application } = await match(page);
    if (!application) throw new Error("JobPilot does not know this page.");
    await markSubmitted(application.id, false);
    await forgetPressed(page.tab);
    return null;
  },
};

void protectConnection();

// One at a time, because the confirmation can arrive while Submit is still being noted.
let previous: Promise<unknown> = Promise.resolve();

chrome.runtime.onMessage.addListener((message, sender, reply: (envelope: Envelope) => void) => {
  const request = RequestSchema.safeParse(message);
  if (sender.id !== chrome.runtime.id || !request.success || !sender.url || sender.tab?.id === undefined) return false;
  const page = { url: sender.url, tab: sender.tab.id };
  const handle: (page: Page) => Promise<unknown> = HANDLERS[request.data.type];
  previous = previous.then(() => handle(page)).then((data) => reply({ ok: true, data }), (error: Error) => reply({ ok: false, error: error.message }));
  return true; // the reply comes later
});
chrome.tabs.onRemoved.addListener((tab) => void forgetPressed(tab));
