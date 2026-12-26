import { AsyncLocalStorage } from "node:async_hooks";
import type pg from "pg";
import { pool } from "./connection.ts";

const current = new AsyncLocalStorage<pg.PoolClient>();

/** The connection of the transaction that is open in the running code, if there is one. */
export const openTransaction = () => current.getStore();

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
    const result = await current.run(client, task);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch((problem: Error) => { broken = problem; });
    throw error;
  } finally {
    client.release(broken); // a connection that cannot roll back is thrown away
  }
}
