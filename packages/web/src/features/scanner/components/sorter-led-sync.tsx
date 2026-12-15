import { useDevice } from "@/features/calibration/api/use-device";
import { useFeatureFlag } from "@/features/feature-flags/api/use-feature-flag";
import { useScannedCards } from "@/features/scanner/api/use-scanned-cards";
import { useSorterLeds } from "@/features/scanner/api/use-sorter-leds";
import { scanLog } from "@/lib/scan-log";
import { SORTER_LED_DEFAULT_BRIGHTNESS } from "@magic-vault/shared";
import { useEffect, useRef } from "react";

export function SorterLedSync() {
  const isSorterLedsEnabled = useFeatureFlag("sorterLeds");
  const device = useDevice();
  const { isScanLightingWanted } = useScannedCards();
  const { canControlLeds, keepApplyingLedsWhileWanted } = useSorterLeds();
  const brightness = device?.ledBrightness ?? SORTER_LED_DEFAULT_BRIGHTNESS;
  const isScanning = isSorterLedsEnabled && isScanLightingWanted;
  const mayBeLitRef = useRef(true);

  useEffect(() => {
    if (!canControlLeds) {
      mayBeLitRef.current = true;
      return;
    }
    if (isScanning) mayBeLitRef.current = true;
    if (!mayBeLitRef.current) return;
    let isCurrent = true;
    scanLog(
      `[foil-lighting] strip sync wants ${isScanning ? "on" : "off"} at brightness ${brightness}`,
    );
    void keepApplyingLedsWhileWanted(
      { isOn: isScanning, brightness },
      () => isCurrent,
    ).then((applied) => {
      scanLog(
        `[foil-lighting] strip sync ${isScanning ? "on" : "off"} ${applied ? "applied" : "not applied"}`,
      );
      if (applied && isCurrent && !isScanning) mayBeLitRef.current = false;
    });
    return () => {
      isCurrent = false;
    };
  }, [canControlLeds, isScanning, brightness, keepApplyingLedsWhileWanted]);

  return null;
}
