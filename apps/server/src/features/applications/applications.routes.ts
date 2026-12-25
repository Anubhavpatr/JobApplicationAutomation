import { createReadStream, existsSync } from "node:fs";
import { AnswerEditSchema, AnswerInputSchema, ApplicationQuerySchema, ApproveInputSchema, LetterEditSchema, OutcomeInputSchema, PausedInputSchema, QueueInputSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { DOCUMENT_FILES, documentPath } from "../documents/documents.service.ts";
import { listQuestions } from "../questions/questions.service.ts";
import * as service from "./applications.service.ts";
import * as review from "./review.service.ts";

const Params = z.object({ id: z.coerce.number().int().positive() });
const FileParams = Params.extend({ file: z.enum(["resume", "letter", "screenshot"]) });
const idOf = (request: { params: unknown }) => Params.parse(request.params).id;

export async function applicationsRoutes(app: FastifyInstance) {
  app.get("/applications", (request) => service.listApplications(ApplicationQuerySchema.parse(request.query)));
  app.post("/applications", (request) => service.queueJobs(QueueInputSchema.parse(request.body)));
  app.get("/applications/work", () => service.getWork());
  app.put("/applications/work", async (request) => {
    await service.setPaused(PausedInputSchema.parse(request.body).paused);
    return service.getWork();
  });
  app.get("/applications/:id", (request) => service.getApplication(idOf(request)));
  app.post("/applications/:id/retry", async (request) => { await service.retry(idOf(request)); return service.getApplication(idOf(request)); });
  app.post("/applications/:id/skip", async (request) => { await service.skip(idOf(request)); return service.getApplication(idOf(request)); });
  app.post("/applications/:id/approve", async (request) => { await review.approve(idOf(request), ApproveInputSchema.parse(request.body).updatedAt); return service.getApplication(idOf(request)); });
  app.put("/applications/:id/answer", async (request) => { await review.editAnswer(idOf(request), AnswerEditSchema.parse(request.body)); return service.getApplication(idOf(request)); });
  app.put("/applications/:id/letter", async (request) => { await review.editLetter(idOf(request), LetterEditSchema.parse(request.body)); return service.getApplication(idOf(request)); });
  app.put("/applications/:id/outcome", async (request) => { await review.setOutcome(idOf(request), OutcomeInputSchema.parse(request.body).submitted); return service.getApplication(idOf(request)); });
  app.get("/applications/:id/files/:file", async (request, reply) => {
    const { id, file } = FileParams.parse(request.params);
    const location = documentPath(id, file);
    if (!existsSync(location)) throw new UserFacingError("This file does not exist yet.", 404);
    return reply.type(file === "screenshot" ? "image/jpeg" : "application/pdf").header("content-disposition", `inline; filename="${DOCUMENT_FILES[file]}"`).header("cache-control", "no-cache").send(createReadStream(location));
  });

  // Questions are answered here, because an answer releases the applications that wait for it.
  app.get("/questions", () => listQuestions());
  app.put("/questions/:id", async (request) => { await service.answerQuestion(idOf(request), AnswerInputSchema.parse(request.body).values); return listQuestions(); });
  app.delete("/questions/:id", async (request) => { await service.forgetAnswer(idOf(request)); return listQuestions(); });
}
