import pg from "pg";
import { environment } from "../../config/environment.ts";
import { openTransaction } from "./transaction.ts";

// Without jit=off, Postgres spends up to a second compiling a query that then runs for a few milliseconds.
export const pool = new pg.Pool({ connectionString: environment.databaseUrl, max: 20, connectionTimeoutMillis: 10_000, options: "-c jit=off" });
// Without a listener, a dropped idle connection would crash the process. The pool replaces it by itself.
pool.on("error", (error) => console.error("Lost an idle database connection:", error.message));

/** Takes part in the open transaction, if there is one. */
export async function query<Row>(sql: string, values: unknown[] = []): Promise<Row[]> {
  return (await (openTransaction() ?? pool).query(sql, values)).rows as Row[];
}
