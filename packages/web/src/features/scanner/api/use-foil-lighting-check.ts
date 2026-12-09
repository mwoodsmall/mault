import { orgSettingsQueryOptions } from "@/features/companies/api/org-settings";
import { useOrg } from "@/features/companies/api/use-organization";
import { useCollections } from "@/features/collections/api/use-collections";
import { useFeatureFlag } from "@/features/feature-flags/api/use-feature-flag";
import { useCameraContext } from "@/features/scanner/api/use-camera";
import { useFoilDetectionGameKey } from "@/features/scanner/api/use-foil-detection-game-key";
import { useScannedCards } from "@/features/scanner/api/use-scanned-cards";
import { useSerial } from "@/features/scanner/api/use-serial";
import { parseFirmwareLedStates } from "@/features/admin/lib/kit-led-states";
import { FOIL_LIGHTING_COMMAND_TIMEOUT_MS } from "@/lib/constants/calibration";
import { delay } from "@/lib/delay";
import { scanLog } from "@/lib/scan-log";
import {
  GET_LEDS_COMMAND,
  executeScanFoilLighting,
  parseSerialReply,
  needsFoilLightingCheck,
  type FoilLightingCheck,
} from "@magic-vault/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef } from "react";

export function useFoilLightingCheck(): FoilLightingCheck {
  const isFoilLightingDetectionEnabled = useFeatureFlag("foilLightingDetection");
  const { isReady, firmwareVersion, sendRequest, runWhenIdle } = useSerial();
  const { imageControlValues } = useCameraContext();
  const { forceFoilType } = useScannedCards();
  const { activeCollection } = useCollections();
  const { activeOrg } = useOrg();
  const { data: orgSettings } = useQuery(
    orgSettingsQueryOptions(activeOrg?.id),
  );
  const foilDetectionGameKey = useFoilDetectionGameKey(
    activeCollection?.game?.key,
  );

  const latest = {
    isFoilLightingDetectionEnabled,
    isReady,
    firmwareVersion,
    sendRequest,
    runWhenIdle,
    isCameraExposureLocked: imageControlValues.exposure !== null,
    forceFoilType,
    gameKey: foilDetectionGameKey,
    isFoilStarDetectionEnabled: orgSettings?.foilStarDetectionEnabled ?? false,
  };
  const latestRef = useRef(latest);
  latestRef.current = latest;

  return useMemo<FoilLightingCheck>(() => ({
    isNeededFor: (card, printedFoilMarker) =>
      needsFoilLightingCheck({
        forceFoilType: latestRef.current.forceFoilType,
        foilOnlyFoilType: card.foilOnlyFoilType,
        hasNoFoilPrinting: card.hasNoFoilPrinting,
        isFoilAlreadyDetected:
          latestRef.current.isFoilStarDetectionEnabled &&
          printedFoilMarker?.marker === "star",
      }),
    run: async (captureCard, isActive) => {
      const current = latestRef.current;
      if (!current.isFoilLightingDetectionEnabled) return null;
      const sendLedCommand = async (command: object): Promise<string> => {
        const result = await current.sendRequest(
          command,
          FOIL_LIGHTING_COMMAND_TIMEOUT_MS,
        );
        if (!result.sent || !result.line) throw new Error("no reply");
        return result.line;
      };
      try {
        const detection = await current.runWhenIdle(() =>
          executeScanFoilLighting({
            gameKey: current.gameKey,
            forceFoilType: current.forceFoilType,
            isReady: current.isReady,
            firmwareVersion: current.firmwareVersion,
            isCameraExposureLocked: current.isCameraExposureLocked,
            readLedStates: async () => {
              const ledStates = parseFirmwareLedStates(
                await sendLedCommand(GET_LEDS_COMMAND),
              );
              if (!ledStates) throw new Error("unreadable LED states");
              return ledStates;
            },
            sendLedUpdate: async (update) => {
              const reply = parseSerialReply(
                await sendLedCommand({ setLed: update }),
              );
              if (reply?.status !== "ok") throw new Error("LED command refused");
            },
            captureCard,
            delay,
            isActive: () => latestRef.current.isReady && (isActive?.() ?? true),
          }),
        );
        if (detection?.lightingMeasurement) {
          scanLog(
            `[foil-lighting] glint ${detection.lightingMeasurement.glintShare.toFixed(5)} color shift ${detection.lightingMeasurement.colorShift.toFixed(3)} foil ${detection.isFoilDetected}`,
          );
        }
        return detection ?? null;
      } catch (error) {
        scanLog(
          `[foil-lighting] failed: ${error instanceof Error ? error.message : "unknown error"}`,
        );
        return null;
      }
    },
  }), []);
}
