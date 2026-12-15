import { Callout } from "@/components/callout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFoilLightingCalibration } from "@/features/calibration/api/use-foil-lighting-calibration";
import { useMirroredCanvas } from "@/features/calibration/api/use-mirrored-canvas";
import { FoilLightingCalibrationResults } from "@/features/calibration/components/foil-lighting-calibration-results";
import { FoilLightingCalibrationStack } from "@/features/calibration/components/foil-lighting-calibration-stack";
import { formatCameraExposure } from "@/features/calibration/lib/foil-lighting-calibration";
import {
  FOIL_LIGHTING_CALIBRATION_FINISHES,
  FOIL_LIGHTING_FAILED_STATUSES,
} from "@/lib/constants/calibration";
import type { FoilLightingCalibrationProps } from "@/lib/interfaces/calibration";
import { cn } from "@/lib/utils";
import { FIRMWARE_FEATURE_MIN_VERSIONS } from "@magic-vault/shared";
import { IconRefresh, IconTargetArrow } from "@tabler/icons-react";
import { useState } from "react";
import i18n from "i18next";
import { useTranslation } from "react-i18next";

export function FoilLightingCalibration({
  canvasRef,
  drawCurrentFrame,
  canCapture,
  draft,
  className,
}: FoilLightingCalibrationProps) {
  const { t } = useTranslation("calibration");
  const [open, setOpen] = useState(false);
  const livePreviewRef = useMirroredCanvas(canvasRef, open);
  const {
    sorter,
    isCameraExposureLocked,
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
  } = useFoilLightingCalibration(canvasRef, drawCurrentFrame, draft.settings);

  const isRunning = runningFinish !== null;
  const canRun =
    canCapture &&
    sorter.isConnected &&
    sorter.isReady &&
    sorter.isFirmwareSupported &&
    isCameraExposureLocked;
  const hasFailed = FOIL_LIGHTING_FAILED_STATUSES.includes(status);
  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) requestStop();
    setOpen(isOpen);
  };
  const statusText =
    status === "capturing"
      ? t("foilLightingCalibration.status.measuring", {
          count: counts.foil + counts.nonFoil + counts.skipped + 1,
          lighting: activeLighting
            ? t(`foilLightingCapture.lighting.${activeLighting}`)
            : "",
          exposure:
            activeCameraExposure === null
              ? ""
              : formatCameraExposure(activeCameraExposure),
        })
      : status === "feedingNextCard" ||
          status === "stackDone" ||
          status === "stackStopped" ||
          status === "hopperEmpty"
        ? t(`foilLightingCalibration.status.${status}`)
        : null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={cn("w-full", className)}
        onClick={() => setOpen(true)}
      >
        <IconTargetArrow />
        {t("foilLightingCalibration.heading")}
      </Button>
      <Dialog drawerOnMobile={false} open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("foilLightingCalibration.heading")}</DialogTitle>
            <DialogDescription>
              {t("foilLightingCalibration.description")}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 md:flex-row md:gap-3">
            <div className="relative flex min-h-64 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted md:w-64">
              <div
                role="img"
                aria-label={t("foilLightingCapture.livePreviewLabel")}
                className="w-full"
              >
                <canvas
                  ref={livePreviewRef}
                  className="max-h-[40dvh] w-full object-contain md:max-h-96"
                />
              </div>
              {!canCapture && (
                <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-foreground/70">
                  {t("foilLightingCapture.noCamera")}
                </p>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-4 md:gap-3">
              {!sorter.isConnected && (
                <Callout variant="warning">
                  {t("foilLightingCapture.notConnected")}
                </Callout>
              )}
              {sorter.isConnected && !sorter.isFirmwareSupported && (
                <Callout variant="warning">
                  {t("foilLightingCapture.needsFirmware", {
                    version: FIRMWARE_FEATURE_MIN_VERSIONS.ledStrips,
                  })}
                </Callout>
              )}
              {sorter.isConnected && !sorter.isReady && (
                <Callout variant="warning">
                  {t("foilLightingCapture.sorterNotReady")}
                </Callout>
              )}
              {isCameraExposureLocked && sweepCameraExposures.length > 0 && (
                <p className="text-xs text-foreground/70">
                  {t("foilLightingCalibration.sweepExposures", {
                    exposures: new Intl.ListFormat(i18n.language).format(
                      sweepCameraExposures.map(formatCameraExposure),
                    ),
                  })}
                </p>
              )}
              {canCapture && !isCameraExposureLocked && (
                <Callout variant="warning">
                  {t("foilLightingCalibration.exposureNotLocked")}
                </Callout>
              )}

              {FOIL_LIGHTING_CALIBRATION_FINISHES.map((finish) => (
                <FoilLightingCalibrationStack
                  key={finish}
                  finish={finish}
                  measuredCount={finish === "foil" ? counts.foil : counts.nonFoil}
                  runningFinish={runningFinish}
                  isStopRequested={isStopRequested}
                  canRun={canRun}
                  onRun={(runFinish) => void runStack(runFinish)}
                  onStop={requestStop}
                />
              ))}

              <p role="status" className="text-xs text-foreground/70">
                {statusText}
              </p>
              {hasFailed && (
                <Callout variant="error">
                  {t(`foilLightingCalibration.status.${status}`)}
                </Callout>
              )}
              {counts.skipped > 0 && (
                <p className="text-xs text-foreground/70">
                  {t("foilLightingCalibration.skippedCount", {
                    count: counts.skipped,
                  })}
                </p>
              )}
              {(samples.length > 0 || counts.skipped > 0) && (
                <Button
                  type="button"
                  variant="ghost"
                  className="self-start"
                  disabled={isRunning}
                  onClick={startOver}
                >
                  <IconRefresh />
                  {t("foilLightingCalibration.startOver")}
                </Button>
              )}
            </div>
          </div>

          {!isRunning && (
            <FoilLightingCalibrationResults
              draft={draft}
              samples={samples}
              detectionCameraExposureFor={detectionCameraExposureFor}
            />
          )}
          {draft.isDirty && (
            <Callout variant="info">
              {t("foilLightingCalibration.unsavedNotice")}
            </Callout>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
