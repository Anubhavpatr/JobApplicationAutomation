import { AsyncLocalStorage } from "node:async_hooks";
import type pg from "pg";
import { pool } from "./connection.ts";

interface Transaction { client: pg.PoolClient; last: Promise<unknown> }
const current = new AsyncLocalStorage<Transaction>();

/** The transaction that is open in the running code, if there is one. */
export const openTransaction = () => current.getStore();

/** One after another, because a connection does one thing at a time, and some callers do not wait for the result. */
export function queryInside(transaction: Transaction, sql: string, values: unknown[]): Promise<pg.QueryResult> {
  const result = transaction.last.then(() => transaction.client.query(sql, values));
  transaction.last = result.catch(() => undefined);
  return result;
}

/**
 * Runs several changes together: all of them happen, or none. Every `query` inside takes part by itself, also in other
 * features. Never call another service inside: a slow one would hold locks and connections.
 */
export async function inTransaction<T>(task: () => Promise<T>): Promise<T> {
  if (openTransaction()) return task(); // part of the larger one
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    const transaction: Transaction = { client, last: Promise.resolve() };
    const result = await current.run(transaction, task);
    await transaction.last;
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch((problem: Error) => { broken = problem; });
    throw error;
  } finally {
    client.release(broken); // a connection that cannot roll back is thrown away
  }
}
