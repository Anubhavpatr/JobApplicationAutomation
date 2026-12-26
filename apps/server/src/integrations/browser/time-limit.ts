/** Chrome answers most requests without any time limit of its own, so one that hangs would hold its work forever. */
export async function withLimit<T>(milliseconds: number, what: string, task: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`Chrome did not answer in time (${what})`)), milliseconds); });
  try { return await Promise.race([task, late]); } finally { clearTimeout(timer); }
}
