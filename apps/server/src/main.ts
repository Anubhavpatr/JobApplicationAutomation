import { checkHealth } from "./app/health.ts";
import { createServer } from "./app/server.ts";
import { environment } from "./config/environment.ts";
import { pool } from "./database/postgres/connection.ts";
import { migrate } from "./database/postgres/migrate.ts";
import { connectRedis, disconnectRedis } from "./database/redis/connection.ts";
import { prepareStoredAnswers } from "./features/ai/ai.service.ts";
import { createFirstAdmin } from "./features/accounts/first-admin.ts";
import { restoreQuestionVectors } from "./features/questions/questions.service.ts";
import { forgetOldSessions } from "./features/accounts/sessions.service.ts";
import { measureWaiting } from "./features/applications/applications.service.ts";
import { log } from "./tracing/logger.ts";
import { startMetricsServer } from "./tracing/metrics-server.ts";
import { startApplicationWorkers } from "./workers/application-workers.ts";
import { startJobUpdates } from "./workers/job-updates.ts";

const applied = await migrate();
if (applied.length) log.info("Database updated", { count: applied.length });

const { created, message } = await createFirstAdmin();
if (message) (created ? log.info : log.warn)(message);

await connectRedis();
await prepareStoredAnswers();
const server = await createServer();
await server.listen({ host: environment.host, port: environment.port });
log.info(`Dashboard: ${environment.publicUrl}`);
// Finding answers by meaning is an extra, so a problem here must not stop the start.
void restoreQuestionVectors().catch((error: Error) => log.warn("Saved answers cannot be found by meaning yet", {}, error));
const stopJobUpdates = await startJobUpdates();
const stopApplicationWorkers = await startApplicationWorkers();
const stopMetrics = await startMetricsServer({
  refresh: async () => { await Promise.all([measureWaiting(), checkHealth()]); },
  isHealthy: async () => (await checkHealth()).ok,
});
const forgetting = setInterval(() => void forgetOldSessions().catch((error) => log.warn("Old sessions could not be removed", {}, error)), 24 * 60 * 60 * 1000);
await forgetOldSessions();

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(forgetting);
  stopJobUpdates();
  await stopMetrics();
  await stopApplicationWorkers();
  await server.close();
  disconnectRedis();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
