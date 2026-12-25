import multipart from "@fastify/multipart";
import { ProfileInputSchema, SkillInputSchema } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import * as service from "./profile.service.ts";

const LARGEST_FILE = 10 * 1024 * 1024;

export async function profileRoutes(app: FastifyInstance) {
  await app.register(multipart, { limits: { fileSize: LARGEST_FILE, files: 1 } });
  app.get("/profile", () => service.getProfile());
  app.put("/profile", async (request) => {
    await service.saveProfile(ProfileInputSchema.parse(request.body));
    return service.getProfile();
  });
  app.post("/profile/skills", async (request) => {
    await service.addSkill(SkillInputSchema.parse(request.body).skill);
    return service.getProfile();
  });
  app.post("/profile/resume", async (request) => {
    const file = await request.file();
    if (!file) throw new UserFacingError("Choose a resume file to upload.");
    return { profile: await service.readUploadedResume(file.filename, await file.toBuffer()) };
  });
}
