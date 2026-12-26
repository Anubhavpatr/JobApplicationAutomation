import { z } from "zod";

/** For users. The allowance is shown as a rough number of applications, because its real unit means nothing to them. */
export const OfferedPlanSchema = z.object({ id: z.number(), name: z.string(), /** Australian cents a month. */ price: z.number(), applications: z.number() });
export type OfferedPlan = z.infer<typeof OfferedPlanSchema>;

export const PlansViewSchema = z.object({
  plans: z.array(OfferedPlanSchema),
  /** Whether plans can be paid for here. */
  payable: z.boolean(),
  /** The user's plan, with a date for whichever comes next. */
  current: z.object({
    plan: z.number().nullable(), name: z.string(), given: z.boolean(), renewsAt: z.string().nullable(), endsAt: z.string().nullable(),
    /** A smaller plan that starts at the end of the month. */
    next: z.string().nullable(),
    /** Whether the last payment failed. */
    unpaid: z.boolean(),
  }).nullable(),
});
export type PlansView = z.infer<typeof PlansViewSchema>;

export const AllowanceSchema = z.object({
  /** What pays for AI requests with the shared keys: the plan, the free trial, or nothing. */
  from: z.enum(["plan", "trial", "nothing"]),
  usedPercent: z.number(), renewsAt: z.string().nullable(),
  /** Whether the AI does nothing for this user, because neither an own key nor an allowance is there. */
  paused: z.boolean(),
});
export type Allowance = z.infer<typeof AllowanceSchema>;

/** A page of Stripe, where the user pays or changes the plan. */
export const PaymentPageSchema = z.object({ url: z.url() });

const dollars = (most: number) => z.number("Enter an amount").min(0, "Enter an amount").max(most, "This is too high");
export const PlanInputSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(40, "This name is too long"),
  /** Australian cents a month. */
  price: z.number("Enter a price").int().min(100, "The least is A$1").max(100_000, "The most is A$1,000"),
  /** US dollars of AI cost a month. */
  allowance: dollars(1000),
  /** Whether users can choose it. */
  offered: z.boolean(),
});
export type PlanInput = z.infer<typeof PlanInputSchema>;
export const AdminPlanSchema = PlanInputSchema.extend({ id: z.number(), users: z.number() });
export type AdminPlan = z.infer<typeof AdminPlanSchema>;
export const AdminPlansSchema = z.object({
  plans: z.array(AdminPlanSchema), stripe: z.enum(["ready", "no key", "no signature secret"]),
  /** Measured average of the last 30 days in US dollars, once there is enough to tell. */
  applicationCost: z.number().nullable(),
  users: z.array(z.object({ id: z.number(), name: z.string(), plan: z.number().nullable(), given: z.boolean(), paying: z.boolean(), usedPercent: z.number().nullable() })),
});
export type AdminPlans = z.infer<typeof AdminPlansSchema>;
export const GivenPlanSchema = z.object({ plan: z.number().int().positive().nullable() });
