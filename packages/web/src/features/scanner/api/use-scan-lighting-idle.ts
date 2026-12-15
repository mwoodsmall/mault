import { SORTER_LED_IDLE_OFF_MS } from "@magic-vault/shared";
import { useCallback, useEffect, useState } from "react";

export function useScanLightingIdle(isScannerRunning: boolean) {
  const [scanActivityCount, setScanActivityCount] = useState(0);
  const [idleAtScanActivityCount, setIdleAtScanActivityCount] = useState<
    number | null
  >(null);
  const noteScanActivity = useCallback(
    () => setScanActivityCount((count) => count + 1),
    [],
  );

  useEffect(() => {
    if (!isScannerRunning) return;
    const idleTimer = setTimeout(
      () => setIdleAtScanActivityCount(scanActivityCount),
      SORTER_LED_IDLE_OFF_MS,
    );
    return () => clearTimeout(idleTimer);
  }, [isScannerRunning, scanActivityCount]);

  return {
    isScanLightingIdle:
      isScannerRunning && idleAtScanActivityCount === scanActivityCount,
    noteScanActivity,
  };
}
