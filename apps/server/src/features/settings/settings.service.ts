import { SettingsSchema, type Settings } from "@jobpilot/contracts";
import { publish } from "../../live-updates/live-updates.ts";
import * as repository from "./settings.repository.ts";

export async function getSettings(userId: number): Promise<Settings> {
  return SettingsSchema.parse((await repository.readSettings(userId)) ?? {});
}

export async function saveSettings(userId: number, settings: Settings) {
  await repository.writeSettings(userId, settings);
  for (const what of ["settings", "providers"] as const) publish({ type: "changed", what }, userId);
}
