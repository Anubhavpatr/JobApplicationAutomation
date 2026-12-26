import pg from "pg";
import { environment } from "../../config/environment.ts";
import { openTransaction, queryInside } from "./transaction.ts";
import { log } from "../../tracing/logger.ts";

// Without jit=off, Postgres spends up to a second compiling a query that then runs for a few milliseconds.
export const pool = new pg.Pool({ connectionString: environment.databaseUrl, max: 20, connectionTimeoutMillis: 10_000, options: "-c jit=off" });
// Without a listener, a dropped idle connection would crash the process. The pool replaces it by itself.
pool.on("error", (error) => log.warn("Lost an idle database connection", {}, error));

/** Takes part in the open transaction, if there is one. */
export async function query<Row>(sql: string, values: unknown[] = []): Promise<Row[]> {
  const transaction = openTransaction();
  return (await (transaction ? queryInside(transaction, sql, values) : pool.query(sql, values))).rows as Row[];
}
