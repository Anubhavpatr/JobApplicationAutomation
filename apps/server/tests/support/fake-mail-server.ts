import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";

export interface ReceivedEmail { to: string; text: string; encrypted: boolean; user: string }

/** Imitates a mail server on this computer, with a certificate of its own. "plain" cannot encrypt. */
export async function startFakeMailServer(kind: "secure" | "standard" | "plain") {
  const received: ReceivedEmail[] = [];
  let refusals = 0;
  const server = new SMTPServer({
    secure: kind === "secure", disabledCommands: kind === "plain" ? ["STARTTLS"] : [], allowInsecureAuth: kind === "plain", authOptional: true, logger: false,
    onAuth: ({ username, password }, _, done) => (password === "mail secret" ? done(null, { user: username }) : done(new Error("Wrong password"))),
    onRcptTo: (_, __, done) => (refusals-- > 0 ? done(new Error("Try again later")) : done()),
    async onData(stream, session, done) {
      let text = "";
      for await (const chunk of stream) text += chunk;
      received.push({ to: session.envelope.rcptTo.map(({ address }) => address).join(), text: text.replace(/=\r?\n/g, "").replace(/=3D/g, "="), encrypted: session.secure, user: String(session.user ?? "") });
      done();
    },
  });
  server.on("error", () => {}); // a client that hangs up early is part of the tests
  await new Promise<void>((resolve) => { server.listen(0, "0.0.0.0", resolve); });
  return {
    port: (server.server.address() as AddressInfo).port, received,
    refuse: (times: number) => { refusals = times; },
    stop: () => new Promise<void>((resolve) => { server.close(() => resolve()); }),
  };
}
