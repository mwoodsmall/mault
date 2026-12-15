import { useFoilLightingSorter } from "@/features/calibration/api/use-foil-lighting-sorter";
import { measureFoilLightingCard } from "@/features/calibration/lib/foil-lighting-calibration";
import { runFoilLightingStack } from "@/features/calibration/lib/foil-lighting-capture";
import { snapshotFrameCanvas } from "@/features/calibration/lib/foil-lighting-dewarp";
import { useCameraContext } from "@/features/scanner/api/use-camera";
import {
  applyTrackImageControl,
  clampToCameraRange,
  trackImageControlRange,
} from "@/features/scanner/lib/camera-image-controls";
import { FOIL_LIGHTING_CALIBRATION_EXPOSURE_SETTLE_MS } from "@/lib/constants/calibration";
import { delay } from "@/lib/delay";
import type {
  FoilLightingCalibrationCounts,
  FoilLightingCalibrationFinish,
  FoilLightingCaptureStatus,
} from "@/lib/interfaces/calibration";
import {
  FOIL_LIGHTING_CALIBRATION_CAMERA_EXPOSURES,
  foilLightingDetectionCameraExposure,
  type FoilLightingCalibrationSample,
  type FoilLightingDetectionSettings,
  type FoilLightingExposureProfile,
  type FoilLightingKey,
} from "@magic-vault/shared";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

export function useFoilLightingCalibration(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  drawCurrentFrame: () => void,
  detectionSettings: FoilLightingDetectionSettings | null,
) {
  const sorter = useFoilLightingSorter();
  const { stream, imageControlValues } = useCameraContext();
  const scanCameraExposure = imageControlValues.exposure;
  const [samples, setSamples] = useState<FoilLightingCalibrationSample[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [status, setStatus] = useState<FoilLightingCaptureStatus>("idle");
  const [activeLighting, setActiveLighting] = useState<FoilLightingKey | null>(
    null,
  );
  const [activeCameraExposure, setActiveCameraExposure] = useState<
    number | null
  >(null);
  const [runningFinish, setRunningFinish] =
    useState<FoilLightingCalibrationFinish | null>(null);
  const [isStopRequested, setIsStopRequested] = useState(false);
  const isStopRequestedRef = useRef(false);

  useEffect(
    () => () => {
      isStopRequestedRef.current = true;
    },
    [],
  );

  const cameraTrack = stream?.getVideoTracks()[0] ?? null;
  const exposureRange = useMemo(
    () => (cameraTrack ? trackImageControlRange(cameraTrack, "exposure") : null),
    [cameraTrack],
  );

  const detectionCameraExposureFor = useCallback(
    (settings: FoilLightingDetectionSettings | null): number | null => {
      if (scanCameraExposure === null) return null;
      return exposureRange
        ? clampToCameraRange(
            foilLightingDetectionCameraExposure(settings, scanCameraExposure),
            exposureRange,
          )
        : scanCameraExposure;
    },
    [exposureRange, scanCameraExposure],
  );

  const sweepCameraExposures = useMemo(() => {
    if (!exposureRange) {
      return scanCameraExposure === null ? [] : [scanCameraExposure];
    }
    const exposures = [
      detectionCameraExposureFor(detectionSettings),
      detectionCameraExposureFor(null),
      ...FOIL_LIGHTING_CALIBRATION_CAMERA_EXPOSURES.map((exposure) =>
        clampToCameraRange(exposure, exposureRange),
      ),
    ].filter((exposure): exposure is number => exposure !== null);
    return [...new Set(exposures)].sort((lower, higher) => lower - higher);
  }, [
    detectionCameraExposureFor,
    detectionSettings,
    exposureRange,
    scanCameraExposure,
  ]);

  const measureCard = useCallback(
    async (isFoil: boolean): Promise<FoilLightingCaptureStatus> => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0) return "cameraFailed";
      setStatus("capturing");
      let failedStatus: FoilLightingCaptureStatus = "ledFailed";
      try {
        const profilesByCameraExposure: FoilLightingExposureProfile[] = [];
        for (const cameraExposure of sweepCameraExposures) {
          setActiveCameraExposure(cameraExposure);
          if (cameraTrack && exposureRange) {
            failedStatus = "cameraFailed";
            await applyTrackImageControl(cameraTrack, "exposure", cameraExposure);
            await delay(FOIL_LIGHTING_CALIBRATION_EXPOSURE_SETTLE_MS);
            failedStatus = "ledFailed";
          }
          const profile = await measureFoilLightingCard({
            sorter,
            grabFrame: async () => {
              try {
                drawCurrentFrame();
                return snapshotFrameCanvas(canvas);
              } catch (error) {
                failedStatus = "cameraFailed";
                throw error;
              }
            },
            waitMs: delay,
            onLightingChange: setActiveLighting,
          });
          if (!profile) break;
          profilesByCameraExposure.push({ cameraExposure, profile });
        }
        if (profilesByCameraExposure.length === sweepCameraExposures.length) {
          setSamples((current) => [
            ...current,
            { isFoil, profilesByCameraExposure },
          ]);
        } else {
          setSkippedCount((count) => count + 1);
        }
        return "saved";
      } catch {
        return failedStatus;
      } finally {
        setActiveLighting(null);
        setActiveCameraExposure(null);
      }
    },
    [
      canvasRef,
      cameraTrack,
      drawCurrentFrame,
      exposureRange,
      sorter,
      sweepCameraExposures,
    ],
  );

  const runStack = useCallback(
    async (finish: FoilLightingCalibrationFinish) => {
      isStopRequestedRef.current = false;
      setIsStopRequested(false);
      setRunningFinish(finish);
      try {
        setStatus(
          await runFoilLightingStack({
            feedFirstCard: () => {
              setStatus("feedingNextCard");
              return sorter.feedFirstCard();
            },
            captureCard: () => measureCard(finish === "foil"),
            dropCardAndFeedNext: () => {
              setStatus("feedingNextCard");
              return sorter.dropCardAndFeedNext();
            },
            isStopRequested: () => isStopRequestedRef.current,
          }),
        );
      } catch {
        setStatus("cameraFailed");
      } finally {
        if (cameraTrack && exposureRange && scanCameraExposure !== null) {
          await applyTrackImageControl(
            cameraTrack,
            "exposure",
            scanCameraExposure,
          ).catch(() => null);
        }
        setRunningFinish(null);
      }
    },
    [cameraTrack, exposureRange, measureCard, scanCameraExposure, sorter],
  );

  const requestStop = useCallback(() => {
    isStopRequestedRef.current = true;
    setIsStopRequested(true);
  }, []);

  const startOver = useCallback(() => {
    setSamples([]);
    setSkippedCount(0);
    setStatus("idle");
  }, []);

  const counts = useMemo<FoilLightingCalibrationCounts>(
    () => ({
      foil: samples.filter((sample) => sample.isFoil).length,
      nonFoil: samples.filter((sample) => !sample.isFoil).length,
      skipped: skippedCount,
    }),
    [samples, skippedCount],
  );

  return {
    sorter,
    isCameraExposureLocked: scanCameraExposure !== null,
    samples,
    counts,
    status,
    activeLighting,
    activeCameraExposure,
    sweepCameraExposures,
    detectionCameraExposureFor,
    runningFinish,
    isStopRequested,
    runStack,
    requestStop,
    startOver,
  };
}
