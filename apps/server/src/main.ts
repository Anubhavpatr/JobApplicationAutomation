import { createServer } from "./app/server.ts";
import { environment } from "./config/environment.ts";
import { pool } from "./database/postgres/connection.ts";
import { migrate } from "./database/postgres/migrate.ts";
import { connectRedis, disconnectRedis } from "./database/redis/connection.ts";
import { prepareStoredAnswers } from "./features/ai/ai.service.ts";
import { startApplicationWorkers } from "./workers/application-workers.ts";
import { startJobUpdates } from "./workers/job-updates.ts";

const applied = await migrate();
if (applied.length) console.log(`Database updated: ${applied.join(", ")}`);

await connectRedis();
await prepareStoredAnswers();
const server = await createServer();
await server.listen({ host: environment.host, port: environment.port });
console.log(`Dashboard: http://localhost:${environment.port}`);
const stopJobUpdates = await startJobUpdates();
const stopApplicationWorkers = await startApplicationWorkers();

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  stopJobUpdates();
  await stopApplicationWorkers();
  await server.close();
  disconnectRedis();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
