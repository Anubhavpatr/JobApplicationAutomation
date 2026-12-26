import { createServer } from "node:http";
import { environment } from "../config/environment.ts";
import { log } from "./logger.ts";
import { registry } from "./metrics.ts";

/**
 * Offers the measurements to Prometheus, on a port that is not part of the dashboard's address. `refresh` updates those that
 * are read rather than counted, and `isHealthy` answers Docker's health check of a worker.
 */
export async function startMetricsServer({ refresh, isHealthy }: { refresh(): Promise<void>; isHealthy(): Promise<boolean> }): Promise<() => Promise<void>> {
  const server = createServer((request, response) => {
    const answer = async () => {
      if (request.url === "/health") return void response.writeHead((await isHealthy()) ? 200 : 503).end();
      if (request.url !== "/metrics") return void response.writeHead(404).end();
      await refresh().catch((error: unknown) => log.warn("Some measurements could not be updated", {}, error));
      response.writeHead(200, { "content-type": registry.contentType }).end(await registry.metrics());
    };
    answer().catch((error: unknown) => { log.error("Measurements could not be read", {}, error); response.writeHead(500).end(); });
  });
  // Monitoring is an extra. If the port is taken, everything else still works.
  await new Promise<void>((resolve) => {
    server.once("error", (error) => { log.warn("Measurements are not available", {}, error); resolve(); });
    server.listen(environment.metricsPort, environment.host, resolve);
  });
  return () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections(); });
}
