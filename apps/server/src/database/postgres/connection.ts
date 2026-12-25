import pg from "pg";
import { environment } from "../../config/environment.ts";

export const pool = new pg.Pool({ connectionString: environment.databaseUrl, max: 20, connectionTimeoutMillis: 10_000 });
// Without a listener, a dropped idle connection would crash the process. The pool replaces it by itself.
pool.on("error", (error) => console.error("Lost an idle database connection:", error.message));

export async function query<Row>(sql: string, values: unknown[] = []): Promise<Row[]> {
  return (await pool.query(sql, values)).rows as Row[];
}
