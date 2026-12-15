import { parseFirmwareLedStates } from "@/features/admin/lib/kit-led-states";
import { useFeederConfig } from "@/features/calibration/api/use-feeder-config";
import { useModuleCount } from "@/features/calibration/api/use-module-count";
import {
  dropCardAndFeedNext,
  feedFirstCard,
} from "@/features/calibration/lib/foil-lighting-capture";
import { useSerial } from "@/features/scanner/api/use-serial";
import { FOIL_LIGHTING_COMMAND_TIMEOUT_MS } from "@/lib/constants/calibration";
import type {
  FoilLightingNextCardOutcome,
  FoilLightingSorter,
} from "@/lib/interfaces/calibration";
import {
  FEEDER_RESPONSE_TIMEOUT_MS,
  GET_LEDS_COMMAND,
  JAM_COMMAND_TIMEOUT_MS,
  feederTestBottomBinRoute,
  parseSerialReply,
  supportsSorterLeds,
  type FirmwareLedState,
  type FirmwareLedUpdate,
} from "@magic-vault/shared";
import { useCallback } from "react";

export function useFoilLightingSorter(): FoilLightingSorter {
  const { sendRequest, sendRoute, isConnected, isReady, firmwareVersion } =
    useSerial();
  const moduleCount = useModuleCount();
  const { feederConfig } = useFeederConfig();

  const sendLedCommand = useCallback(
    async (command: object): Promise<string> => {
      const result = await sendRequest(command, FOIL_LIGHTING_COMMAND_TIMEOUT_MS);
      if (!result.sent || !result.line) throw new Error("no reply");
      return result.line;
    },
    [sendRequest],
  );

  const readLedStates = useCallback(async (): Promise<FirmwareLedState[][]> => {
    const ledStates = parseFirmwareLedStates(
      await sendLedCommand(GET_LEDS_COMMAND),
    );
    if (!ledStates) throw new Error("unreadable LED states");
    return ledStates;
  }, [sendLedCommand]);

  const sendLedUpdate = useCallback(
    async (update: FirmwareLedUpdate) => {
      const reply = parseSerialReply(await sendLedCommand({ setLed: update }));
      if (reply?.status !== "ok") throw new Error("LED command refused");
    },
    [sendLedCommand],
  );

  const sendParsed = useCallback(
    async (command: object, timeoutMs: number) => {
      const { sent, line } = await sendRequest(command, timeoutMs);
      return sent ? parseSerialReply(line) : null;
    },
    [sendRequest],
  );
  const feedOnce = useCallback(
    () => sendParsed({ feeder: true }, FEEDER_RESPONSE_TIMEOUT_MS),
    [sendParsed],
  );

  const feedFirst = useCallback(
    (): Promise<FoilLightingNextCardOutcome> =>
      feedFirstCard({
        feedOnce,
        feedRetryCount: feederConfig.feedRetryCount,
      }).catch((): FoilLightingNextCardOutcome => "feedFailed"),
    [feedOnce, feederConfig.feedRetryCount],
  );

  const feedNext = useCallback(
    (): Promise<FoilLightingNextCardOutcome> =>
      dropCardAndFeedNext({
        routeCardToBottomBin: () =>
          sendRoute(feederTestBottomBinRoute(moduleCount), {
            requireLoadedCard: true,
          }),
        readSensors: () => sendParsed({ readIR: true }, JAM_COMMAND_TIMEOUT_MS),
        feedOnce,
        feedRetryCount: feederConfig.feedRetryCount,
      }).catch((): FoilLightingNextCardOutcome => "feedFailed"),
    [sendParsed, feedOnce, sendRoute, moduleCount, feederConfig.feedRetryCount],
  );

  return {
    isConnected,
    isReady,
    firmwareVersion,
    isFirmwareSupported: supportsSorterLeds(firmwareVersion),
    readLedStates,
    sendLedUpdate,
    feedFirstCard: feedFirst,
    dropCardAndFeedNext: feedNext,
  };
}
