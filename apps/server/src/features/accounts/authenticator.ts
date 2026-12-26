import { generateSecret, generateURI, verify } from "otplib";

const STEP_SECONDS = 30;
const ACCEPTED_DRIFT_SECONDS = 30; // clocks differ, and typing takes time

export const newSecret = () => generateSecret();
/** What the picture to scan contains. */
export const setupAddress = (secret: string, name: string) => generateURI({ issuer: "JobPilot", label: name, secret });

/** Returns the time step the code belongs to, or nothing if it is wrong. A step up to `lastStep` was already used, so each code works once. */
export async function checkCode(secret: string, code: string, lastStep: number, now = Date.now()): Promise<number | undefined> {
  const epoch = Math.floor(now / 1000);
  const { valid } = await verify({ secret, token: code, epoch, epochTolerance: ACCEPTED_DRIFT_SECONDS });
  if (!valid) return undefined;
  for (const step of [-1, 0, 1].map((away) => Math.floor(epoch / STEP_SECONDS) + away)) {
    if (step > lastStep && (await verify({ secret, token: code, epoch: step * STEP_SECONDS, epochTolerance: 0 })).valid) return step;
  }
  return undefined;
}
