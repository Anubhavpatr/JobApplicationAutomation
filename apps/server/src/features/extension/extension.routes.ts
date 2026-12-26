import { ConnectSchema, PageQuerySchema, type ConnectionList } from "@jobpilot/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { userOf } from "../../app/access.ts";
import { UserFacingError } from "../../errors/user-facing-error.ts";
import { connectWithCode, createCode, disconnect, listConnections } from "./extension-codes.ts";
import { getFormFor, matchPage } from "./extension.service.ts";

const EXTENSION = { config: { extension: true } };

/** Connecting is how the extension signs in, so nobody is signed in yet. */
export async function connectExtensionRoutes(app: FastifyInstance) {
  app.post("/extension/connect", (request) => connectWithCode(ConnectSchema.parse(request.body).code, request.ip));
}

export async function extensionRoutes(app: FastifyInstance) {
  app.get("/extension/match", EXTENSION, (request) => matchPage(userOf(request), PageQuerySchema.parse(request.query).url));
  app.get("/extension/form", EXTENSION, (request) => getFormFor(userOf(request), PageQuerySchema.parse(request.query).url));
  app.post("/extension/code", (request) => createCode(userOf(request)));
  const list = async (userId: number): Promise<ConnectionList> => ({
    connections: (await listConnections(userId)).map(({ id, createdAt, usedAt }) => ({ id, connectedAt: createdAt.toISOString(), usedAt: usedAt.toISOString() })),
  });
  app.get("/extension/connections", (request) => list(userOf(request)));
  app.delete("/extension/connections/:id", async (request) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    if (!(await disconnect(userOf(request), id))) throw new UserFacingError("This connection no longer exists.", 404);
    return list(userOf(request));
  });
}
