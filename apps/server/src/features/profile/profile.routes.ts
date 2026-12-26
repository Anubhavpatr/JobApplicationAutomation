import multipart from "@fastify/multipart";
import { ProfileInputSchema, SkillInputSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { userOf } from "../../app/access.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import * as service from "./profile.service.ts";

const LARGEST_FILE = 10 * 1024 * 1024;

export async function profileRoutes(app: FastifyInstance) {
  await app.register(multipart, { limits: { fileSize: LARGEST_FILE, files: 1 } });
  app.get("/profile", (request) => service.getProfile(userOf(request)));
  app.put("/profile", async (request) => {
    await service.saveProfile(userOf(request), ProfileInputSchema.parse(request.body));
    return service.getProfile(userOf(request));
  });
  app.post("/profile/skills", async (request) => {
    await service.addSkill(userOf(request), SkillInputSchema.parse(request.body).skill);
    return service.getProfile(userOf(request));
  });
  app.post("/profile/resume", { config: { ai: true } }, async (request) => {
    const file = await request.file();
    if (!file) throw new UserFacingError("Choose a resume file to upload.");
    return service.startReadingResume(userOf(request), file.filename, await file.toBuffer());
  });
}
