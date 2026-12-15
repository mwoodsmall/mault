import {
  SORTER_LED_DEFAULT_BRIGHTNESS,
  SORTER_LED_IDLE_OFF_MS,
} from "@magic-vault/shared";
import { useEffect, useRef, useState } from "react";
import { useSorter } from "@/features/sorter/api/use-sorter";
import { useSorterLedsEnabled } from "@/features/sorter/api/use-sorter-leds-enabled";

export function useSorterLedSync(isScanning: boolean, scanActivityKey: string) {
  const { device, canControlLeds, applyLeds, keepApplyingLedsWhileWanted } =
    useSorter();
  const isEnabled = useSorterLedsEnabled();
  const [idleAtScanActivityKey, setIdleAtScanActivityKey] = useState<
    string | null
  >(null);
  useEffect(() => {
    if (!isScanning) return;
    const idleTimer = setTimeout(
      () => setIdleAtScanActivityKey(scanActivityKey),
      SORTER_LED_IDLE_OFF_MS,
    );
    return () => {
      clearTimeout(idleTimer);
      setIdleAtScanActivityKey(null);
    };
  }, [isScanning, scanActivityKey]);
  const isOn =
    isEnabled && isScanning && idleAtScanActivityKey !== scanActivityKey;
  const brightness = device?.ledBrightness ?? SORTER_LED_DEFAULT_BRIGHTNESS;
  const mayBeLitRef = useRef(true);

  useEffect(() => {
    if (!canControlLeds) {
      mayBeLitRef.current = true;
      return;
    }
    if (isOn) mayBeLitRef.current = true;
    if (!mayBeLitRef.current) return;
    let isCurrent = true;
    void keepApplyingLedsWhileWanted({ isOn, brightness }, () => isCurrent).then(
      (applied) => {
        if (applied && isCurrent && !isOn) mayBeLitRef.current = false;
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [canControlLeds, isOn, brightness, keepApplyingLedsWhileWanted]);

  const turnOffOnUnmount = useRef(() => {});
  turnOffOnUnmount.current = () => {
    if (mayBeLitRef.current) void applyLeds({ isOn: false, brightness });
  };
  useEffect(() => () => turnOffOnUnmount.current(), []);
}
