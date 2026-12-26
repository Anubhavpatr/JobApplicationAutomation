import { createReadStream, existsSync } from "node:fs";
import { AnswerEditSchema, AnswerInputSchema, ApplicationQuerySchema, ApproveInputSchema, LetterEditSchema, OutcomeInputSchema, PausedInputSchema, QueueInputSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { forgetVersions } from "../answer-help/answer-help.service.ts";
import { DOCUMENT_FILES, documentPath } from "../documents/documents.service.ts";
import { listQuestions } from "../questions/questions.service.ts";
import * as service from "./applications.service.ts";
import * as review from "./review.service.ts";

const Params = z.object({ id: z.coerce.number().int().positive() });
const FileParams = Params.extend({ file: z.enum(["resume", "letter", "screenshot"]) });
const idOf = (request: { params: unknown }) => Params.parse(request.params).id;

/** Also used by the browser extension. */
const EXTENSION = { config: { extension: true } };

export async function applicationsRoutes(app: FastifyInstance) {
  app.get("/applications", EXTENSION, (request) => service.listApplications(userOf(request), ApplicationQuerySchema.parse(request.query)));
  app.post("/applications", (request) => service.queueJobs(userOf(request), QueueInputSchema.parse(request.body)));
  app.get("/applications/work", EXTENSION, (request) => service.getWork(userOf(request)));
  app.put("/applications/work", async (request) => {
    await service.setPaused(userOf(request), PausedInputSchema.parse(request.body).paused);
    return service.getWork(userOf(request));
  });
  app.get("/applications/:id", (request) => service.getApplication(userOf(request), idOf(request)));
  app.post("/applications/:id/retry", async (request) => { await service.retry(userOf(request), idOf(request)); return service.getApplication(userOf(request), idOf(request)); });
  app.post("/applications/:id/skip", async (request) => { await service.skip(userOf(request), idOf(request)); return service.getApplication(userOf(request), idOf(request)); });
  app.post("/applications/:id/approve", async (request) => { await review.approve(userOf(request), idOf(request), ApproveInputSchema.parse(request.body).updatedAt); return service.getApplication(userOf(request), idOf(request)); });
  app.put("/applications/:id/answer", async (request) => {
    const edit = AnswerEditSchema.parse(request.body);
    await review.editAnswer(userOf(request), idOf(request), edit);
    await forgetVersions(userOf(request), { applicationId: idOf(request), key: edit.key
  });
    return service.getApplication(userOf(request), idOf(request)); });
  app.put("/applications/:id/letter", async (request) => { await review.editLetter(userOf(request), idOf(request), LetterEditSchema.parse(request.body)); return service.getApplication(userOf(request), idOf(request)); });
  app.put("/applications/:id/outcome", EXTENSION, async (request) => { await review.setOutcome(userOf(request), idOf(request), OutcomeInputSchema.parse(request.body)); return service.getApplication(userOf(request), idOf(request)); });
  app.get("/applications/:id/files/:file", async (request, reply) => {
    const { id, file } = FileParams.parse(request.params);
    await service.getApplication(userOf(request), id); // refuses the files of someone else
    const location = documentPath(id, file);
    if (!existsSync(location)) throw new UserFacingError("This file does not exist yet.", 404);
    return reply.type(file === "screenshot" ? "image/jpeg" : "application/pdf").header("content-disposition", `inline; filename="${DOCUMENT_FILES[file]}"`).header("cache-control", "no-cache").send(createReadStream(location));
  });

  // Questions are answered here, because an answer releases the applications that wait for it.
  app.get("/questions", EXTENSION, (request) => listQuestions(userOf(request)));
  app.put("/questions/:id", async (request) => { await service.answerQuestion(userOf(request), idOf(request), AnswerInputSchema.parse(request.body).values); await forgetVersions(userOf(request), { questionId: idOf(request) }); return listQuestions(userOf(request)); });
  app.delete("/questions/:id", async (request) => { await service.forgetAnswer(userOf(request), idOf(request)); return listQuestions(userOf(request)); });
}
