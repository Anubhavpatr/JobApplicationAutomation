import { SystemSettingsSchema, type SystemSettings } from "@jobpilot/contracts";
import { publish } from "../../live-updates/live-updates.ts";
import { recordActivity } from "../activity/activity.service.ts";
import * as repository from "./system-settings.repository.ts";

/** Settings that concern everyone. Only an admin changes them. */
export async function getSystemSettings(): Promise<SystemSettings> {
  return SystemSettingsSchema.parse((await repository.readSystemSettings()) ?? {});
}

export async function saveSystemSettings(by: number, settings: SystemSettings) {
  await repository.writeSystemSettings(settings);
  await recordActivity("system settings changed", { by });
  publish({ type: "changed", what: "settings" }, null);
}
