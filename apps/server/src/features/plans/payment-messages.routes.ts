import type { FastifyInstance } from "fastify";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { readMessage } from "../../integrations/stripe/stripe.ts";
import { paymentCount } from "../../tracing/metrics.ts";
import { receiveMessage } from "./plans.service.ts";

/** Open to everyone, because Stripe cannot sign in. Its signature takes that place, so nothing is read before it was checked. */
export async function paymentMessagesRoutes(app: FastifyInstance) {
  await app.register(async (own) => {
    own.removeAllContentTypeParsers();
    own.addContentTypeParser("*", { parseAs: "buffer" }, (_, body, done) => done(null, body));
    own.post("/payment-messages", { config: { unlimited: true } }, async (request) => {
      const signature = request.headers["stripe-signature"];
      const message = Buffer.isBuffer(request.body) && typeof signature === "string" ? readMessage(request.body, signature) : undefined;
      if (!message) {
        paymentCount.inc({ outcome: "refused" });
        throw new UserFacingError("This message does not come from Stripe.", 400);
      }
      await receiveMessage(message);
      return { received: true };
    });
  });
}
