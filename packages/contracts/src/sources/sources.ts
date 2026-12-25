import { z } from "zod";

export const JOB_BOARD_IDS = ["greenhouse", "lever", "ashby"] as const;
export const JobBoardIdSchema = z.enum(JOB_BOARD_IDS);
export type JobBoardId = z.infer<typeof JobBoardIdSchema>;

export const SourceSchema = z.object({
  id: z.number(), board: JobBoardIdSchema, company: z.string(), enabled: z.boolean(),
  openJobs: z.number(), matchingJobs: z.number(), checkedAt: z.string().nullable(), problem: z.string().nullable(),
});
export type Source = z.infer<typeof SourceSchema>;
export const SourcesViewSchema = z.object({ checking: z.boolean(), sources: z.array(SourceSchema) });
export type SourcesView = z.infer<typeof SourcesViewSchema>;

export const AddSourceSchema = z.object({ url: z.string().trim().min(1, "Paste the address of a company's job page").max(500) });
export const ToggleSourceSchema = z.object({ enabled: z.boolean() });
