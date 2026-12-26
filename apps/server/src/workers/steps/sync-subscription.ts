import { z } from "zod";
import { syncSubscription } from "../../features/plans/plans.service.ts";
import type { StepHandler } from "../step-handlers.ts";

/** After a message of Stripe: asks how the subscription stands now. */
export const syncSubscriptionStep: StepHandler = async ({ input }) => syncSubscription(z.object({ customer: z.string() }).parse(input).customer);
