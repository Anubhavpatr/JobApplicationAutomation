import { checkHealth } from "./app/health.ts";
import { createServer } from "./app/server.ts";
import { environment } from "./config/environment.ts";
import { pool } from "./database/postgres/connection.ts";
import { migrate } from "./database/postgres/migrate.ts";
import { connectRedis, disconnectRedis } from "./database/redis/connection.ts";
import { createFirstAdmin } from "./features/accounts/first-admin.ts";
import { measurePlans, tidyPlans } from "./features/plans/plans.service.ts";
import { forgetOldVersions } from "./features/answer-help/answer-help.service.ts";
import { forgetOldSessions } from "./features/accounts/sessions.service.ts";
import { forgetOldAttempts } from "./features/accounts/sign-in-attempts.ts";
import { prepareStoredAnswers } from "./features/ai/ai.service.ts";
import { measureWaiting } from "./features/applications/applications.service.ts";
import { prepareModels, startProviderHealth } from "./features/providers/provider-health.ts";
import { restoreQuestionVectors } from "./features/questions/questions.service.ts";
import { measureSteps } from "./features/steps/steps.service.ts";
import { startLiveUpdates, stopLiveUpdates } from "./live-updates/live-updates.ts";
import { log } from "./tracing/logger.ts";
import { startMetricsServer } from "./tracing/metrics-server.ts";
import { startJobUpdates } from "./workers/job-updates.ts";
import { startWorkers } from "./workers/start-workers.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const isHealthy = async () => (await checkHealth()).ok;

/** The dashboard, scheduled work and forms. Also does the AI work, unless that has programs of its own. */
async function startBackend() {
  const applied = await migrate();
  if (applied.length) log.info("Database updated", { count: applied.length });
  const { created, message } = await createFirstAdmin();
  if (message) (created ? log.info : log.warn)(message);

  await prepareModels();

  await connectRedis();
  await prepareStoredAnswers();
  const server = await createServer();
  await server.listen({ host: environment.host, port: environment.port });
  log.info(`Dashboard: ${environment.publicUrl}`);
  // Finding answers by meaning is an extra, so a problem here must not stop the start.
  void restoreQuestionVectors().catch((error: Error) => log.warn("Saved answers cannot be found by meaning yet", {}, error));
  const stopJobUpdates = await startJobUpdates();
  const stopProviderHealth = startProviderHealth();
  const forget = async () => { await forgetOldSessions(); await forgetOldAttempts(); await forgetOldVersions(); await tidyPlans(); };
  const forgetting = setInterval(() => void forget().catch((error) => log.warn("Old sessions could not be removed", {}, error)), DAY_MS);
  await forget();
  const stopMetrics = await startMetricsServer({ refresh: async () => { await Promise.all([measureWaiting(), measureSteps(), measurePlans(), checkHealth()]); }, isHealthy });
  return async () => {
    clearInterval(forgetting);
    stopJobUpdates();
    stopProviderHealth();
    await stopMetrics();
    await server.close();
  };
}

/** Only AI work, for a container of which several can run. */
async function startAiWorker() {
  await connectRedis();
  await prepareStoredAnswers();
  await startLiveUpdates();
  const stopMetrics = await startMetricsServer({ refresh: async () => { await checkHealth(); }, isHealthy });
  log.info("Ready for AI work");
  return async () => { await stopMetrics(); await stopLiveUpdates(); };
}

const stopProgram = await (environment.role === "ai" ? startAiWorker() : startBackend());
const stopWorkers = await startWorkers();

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await stopWorkers();
  await stopProgram();
  disconnectRedis();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
