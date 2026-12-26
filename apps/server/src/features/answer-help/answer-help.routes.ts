import { FieldHelpRequestSchema, HelpRequestSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import * as service from "./answer-help.service.ts";

const idOf = (request: { params: unknown }) => z.object({ id: z.coerce.number().int().positive() }).parse(request.params).id;
const AI = { config: { ai: true } };

export async function answerHelpRoutes(app: FastifyInstance) {
  app.post("/questions/help-all", AI, async (request) => ({ questions: await service.helpWithAll(userOf(request)) }));
  app.get("/questions/:id/help", async (request) => ({ versions: await service.listQuestionVersions(userOf(request), idOf(request)) }));
  app.post("/questions/:id/help", AI, async (request) => {
    await service.helpWithQuestion(userOf(request), idOf(request), HelpRequestSchema.parse(request.body));
    return { versions: await service.listQuestionVersions(userOf(request), idOf(request)) };
  });
  app.get("/applications/:id/help", async (request) => ({ versions: await service.listFieldVersions(userOf(request), idOf(request), z.object({ key: z.string() }).parse(request.query).key) }));
  app.post("/applications/:id/help", AI, async (request) => {
    const { key, ...help } = FieldHelpRequestSchema.parse(request.body);
    await service.helpWithField(userOf(request), idOf(request), key, help);
    return { versions: await service.listFieldVersions(userOf(request), idOf(request), key) };
  });
}
