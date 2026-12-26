import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Received { path: string; headers: IncomingMessage["headers"]; body: any }
type Reply = { status?: number; headers?: Record<string, string>; text?: string; stopReason?: string; use?: { input: number; cached: number; output: number }; /** Answers only after this. */ after?: Promise<unknown> };

const USE = { input: 600, cached: 400, output: 200 };

/** Speaks both the Claude and the OpenAI-compatible protocol, with replies chosen by each test. */
export async function startFakeAi() {
  const received: Received[] = [];
  const replies: Reply[] = [];
  let answer: ((request: string) => Reply) | undefined;
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    received.push({ path: request.url ?? "", headers: request.headers, body: raw ? JSON.parse(raw) : undefined });
    const reply = replies.shift() ?? answer?.(raw) ?? { text: "{}" };
    await reply.after;
    if (reply.status && reply.status >= 400) {
      response.writeHead(reply.status, { "content-type": "application/json", ...reply.headers });
      response.end(JSON.stringify({ type: "error", error: { type: "error", message: reply.text ?? "refused" } }));
    } else if (request.url?.includes("/models")) sendJson(response, { data: [{ id: "model-b", type: "model" }, { id: "model-a", type: "model" }], has_more: false });
    else if (request.url?.includes("/messages")) sendClaudeStream(response, reply);
    else {
      const { input, cached, output } = reply.use ?? USE;
      sendJson(response, { choices: [{ finish_reason: "stop", message: { content: reply.text } }], usage: { prompt_tokens: input + cached, completion_tokens: output, total_tokens: input + cached + output, prompt_tokens_details: { cached_tokens: cached } } });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    received,
    replyWith: (...next: Reply[]) => void replies.splice(0, replies.length, ...next),
    /** For requests whose order is not known. Used when no reply is waiting. */
    answerWith: (next: typeof answer) => { answer = next; },
    reset: () => { answer = undefined; received.length = 0; replies.length = 0; },
    stop: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}

function sendJson(response: ServerResponse, body: unknown) {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function sendClaudeStream(response: ServerResponse, reply: Reply) {
  const { input, cached, output } = reply.use ?? USE;
  const events: [string, object][] = [
    ["message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: input, cache_read_input_tokens: cached, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text: reply.text ?? "" } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: reply.stopReason ?? "end_turn", stop_sequence: null }, usage: { output_tokens: output } }],
    ["message_stop", {}],
  ];
  response.writeHead(200, { "content-type": "text/event-stream" });
  response.end(events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join(""));
}
