import { z } from "zod";
import { deleteStoredData } from "../../features/accounts/delete-account.ts";
import type { StepHandler } from "../step-handlers.ts";

const Input = z.object({ account: z.number(), applications: z.array(z.number()) });

export const deleteAccountDataStep: StepHandler = async ({ input }) => {
  const { account, applications } = Input.parse(input);
  await deleteStoredData(account, applications);
};
