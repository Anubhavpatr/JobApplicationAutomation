import { AllowanceSchema, PaymentPageSchema, PlansViewSchema } from "@jobpilot/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const REFRESH_MS = 60_000;

export const usePlans = () => useQuery({ queryKey: ["plan", "plans"], queryFn: () => api("/plans", PlansViewSchema) });
export const useAllowance = () => useQuery({ queryKey: ["plan", "allowance"], queryFn: () => api("/allowance", AllowanceSchema), refetchInterval: REFRESH_MS });

/** Both lead to a page of Stripe. */
const usePaymentPage = <Input>(path: (input: Input) => string) =>
  useMutation({ mutationFn: (input: Input) => api(path(input), PaymentPageSchema, { method: "POST" }), onSuccess: ({ url }) => location.assign(url) });
export const usePay = () => usePaymentPage((plan: number) => `/plans/${plan}/pay`);
export const useManage = () => usePaymentPage((_: void) => "/plans/manage");
