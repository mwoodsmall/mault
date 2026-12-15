import {
  LED_DEFAULT_LEVELS,
  LED_STRIP_COUNT,
  SORTER_LED_BRIGHTNESS_MAX,
  SORTER_LED_BRIGHTNESS_MIN,
  SORTER_LED_BUSY_RETRY_ATTEMPTS,
  SORTER_LED_BUSY_RETRY_MS,
  isFirmwareFeatureSupported,
} from "./constants/firmware.constant";
import type { SorterIdleCommandLink } from "./interfaces/devices.interface";
import type {
  FirmwareLedUpdate,
  SorterLedState,
} from "./interfaces/firmware.interface";

export function supportsSorterLeds(
  firmwareVersion: string | null | undefined,
): boolean {
  return isFirmwareFeatureSupported(firmwareVersion, "ledStrips");
}

export function clampSorterLedBrightness(brightness: number): number {
  return Math.min(
    SORTER_LED_BRIGHTNESS_MAX,
    Math.max(SORTER_LED_BRIGHTNESS_MIN, Math.round(brightness)),
  );
}

export function sorterLedBrightnessPercent(brightness: number): number {
  return Math.round((brightness / SORTER_LED_BRIGHTNESS_MAX) * 100);
}

export function sorterLedCommands(
  state: SorterLedState,
): { setLed: FirmwareLedUpdate }[] {
  return Array.from({ length: LED_STRIP_COUNT }, (_, index) => ({
    setLed: state.isOn
      ? {
          strip: index + 1,
          on: true,
          ...LED_DEFAULT_LEVELS,
          brightness: clampSorterLedBrightness(state.brightness),
        }
      : { strip: index + 1, on: false },
  }));
}

export function applySorterLedState(
  link: SorterIdleCommandLink,
  firmwareVersion: string | null | undefined,
  state: SorterLedState,
  isStillWanted: () => boolean,
): Promise<boolean> {
  return applySorterLedStateWithinAttempts(
    link,
    firmwareVersion,
    state,
    isStillWanted,
    SORTER_LED_BUSY_RETRY_ATTEMPTS,
  );
}

export function keepApplyingSorterLedStateWhileWanted(
  link: SorterIdleCommandLink,
  firmwareVersion: string | null | undefined,
  state: SorterLedState,
  isStillWanted: () => boolean,
): Promise<boolean> {
  return applySorterLedStateWithinAttempts(
    link,
    firmwareVersion,
    state,
    isStillWanted,
    Number.POSITIVE_INFINITY,
  );
}

async function applySorterLedStateWithinAttempts(
  link: SorterIdleCommandLink,
  firmwareVersion: string | null | undefined,
  state: SorterLedState,
  isStillWanted: () => boolean,
  maxBusyAttempts: number,
): Promise<boolean> {
  if (!supportsSorterLeds(firmwareVersion)) return false;
  for (
    let attempt = 0;
    attempt < maxBusyAttempts && isStillWanted();
    attempt++
  ) {
    const applied = await link.runWhenIdle(async () => {
      for (const command of sorterLedCommands(state)) {
        const reply = await link.sendParsed(command);
        if (reply?.status !== "ok") return false;
      }
      return true;
    });
    if (applied !== null) return applied;
    await new Promise((resolve) => setTimeout(resolve, SORTER_LED_BUSY_RETRY_MS));
  }
  return false;
}
