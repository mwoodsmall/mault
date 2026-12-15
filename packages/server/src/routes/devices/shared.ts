import {
  DEFAULT_CAPTURE_SETTLE_DELAY_MS,
  DEFAULT_CHECK_BOTH_ORIENTATIONS,
  DEFAULT_MATCHES_NEEDED,
  SORTER_LED_DEFAULT_BRIGHTNESS,
  foilLightingDetectionSettingsSchema,
  type FoilLightingDetectionSettings,
} from "@magic-vault/shared";
import type { Context } from "hono";
import { isFeatureEnabled } from "../../lib/feature-flags";
import { isPlatformStaff, type AppEnv } from "../../middleware/auth";
import type { DeviceFieldFlags } from "../../lib/interfaces/devices";
import { toScanRegion } from "../org-settings/shared";

export async function deviceFieldFlagsFor(
  c: Context<AppEnv>,
): Promise<DeviceFieldFlags> {
  const context = {
    orgId: c.get("orgId"),
    isStaff: await isPlatformStaff(c.get("userId")),
  };
  const [isSorterLedsEnabled, isFoilLightingCalibrationEnabled] =
    await Promise.all([
      isFeatureEnabled("sorterLeds", context),
      isFeatureEnabled("foilLightingCalibration", context),
    ]);
  return { isSorterLedsEnabled, isFoilLightingCalibrationEnabled };
}

export function withFlaggedDeviceFields<
  T extends {
    ledBrightness: number;
    foilLightingSettings: FoilLightingDetectionSettings | null;
  },
>(device: T, flags: DeviceFieldFlags) {
  const { ledBrightness, foilLightingSettings, ...withoutFlaggedFields } = device;
  return {
    ...withoutFlaggedFields,
    ...(flags.isSorterLedsEnabled ? { ledBrightness } : {}),
    ...(flags.isFoilLightingCalibrationEnabled ? { foilLightingSettings } : {}),
  };
}

export function parseFoilLightingSettings(
  value: unknown,
): FoilLightingDetectionSettings | null {
  const parsed = foilLightingDetectionSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function toDevice(row: {
  guid: string | null;
  name: string;
  hardwareId: string | null;
  scanCoverage: number | null;
  scanOffsetX: number | null;
  scanOffsetY: number | null;
  captureSettleDelayMs: number | null;
  matchesNeeded: number | null;
  feederStopPulse: number | null;
  checkBothOrientations: boolean | null;
  flipCamera: boolean;
  moduleCount: number;
  channelLayout: string | null;
  setupCompletedAt: Date | null;
  pipelinedFeed: boolean;
  autoConnect: boolean;
  testOnConnect: boolean;
  ledBrightness: number | null;
  foilLightingSettings: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    guid: row.guid!,
    name: row.name,
    hardwareId: row.hardwareId,
    scanRegion: toScanRegion(row),
    captureSettleDelayMs:
      row.captureSettleDelayMs ?? DEFAULT_CAPTURE_SETTLE_DELAY_MS,
    matchesNeeded: row.matchesNeeded ?? DEFAULT_MATCHES_NEEDED,
    feederStopPulse: row.feederStopPulse,
    checkBothOrientations:
      row.checkBothOrientations ?? DEFAULT_CHECK_BOTH_ORIENTATIONS,
    flipCamera: row.flipCamera,
    moduleCount: row.moduleCount,
    channelLayout: row.channelLayout,
    setupCompletedAt: row.setupCompletedAt?.toISOString() ?? null,
    pipelinedFeed: row.pipelinedFeed,
    autoConnect: row.autoConnect,
    testOnConnect: row.testOnConnect,
    ledBrightness: row.ledBrightness ?? SORTER_LED_DEFAULT_BRIGHTNESS,
    foilLightingSettings: parseFoilLightingSettings(row.foilLightingSettings),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
