import { Callout } from "@/components/callout";
import { ResponsiveSegmented } from "@/components/responsive-segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFoilLightingCapture } from "@/features/calibration/api/use-foil-lighting-capture";
import {
  FOIL_LIGHTING_CAPTURE_FORM_ID,
  FOIL_LIGHTING_CARD_FINISHES,
  FOIL_LIGHTING_FAILED_STATUSES,
  FOIL_LIGHTING_NOTE_MAX_LENGTH,
} from "@/lib/constants/calibration";
import type { FoilLightingCaptureProps } from "@/lib/interfaces/calibration";
import { cn } from "@/lib/utils";
import {
  foilLightingCaptureSchema,
  type FoilLightingCaptureFormValues,
} from "@/schemas/foil-lighting-capture.schema";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  FIRMWARE_FEATURE_MIN_VERSIONS,
  FOIL_LIGHTING_SETTLE_MS,
} from "@magic-vault/shared";
import {
  IconBulb,
  IconFolder,
  IconLoader2,
  IconPlayerStop,
  IconPlayerTrackNext,
  IconStack2,
} from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

export function FoilLightingCapture({
  canvasRef,
  drawCurrentFrame,
  canCapture,
  className,
}: FoilLightingCaptureProps) {
  const { t } = useTranslation("calibration");
  const noteInputId = useId();
  const previewHeadingId = useId();
  const livePreviewRef = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false);
  const {
    status,
    activeLighting,
    previews,
    savedCaptureCount,
    isCardMissingFromLastCapture,
    isConnected,
    isSorterReady,
    isFirmwareSupported,
    directoryName,
    canChooseDirectory,
    chooseDirectory,
    capture,
    feedNextCard,
    captureStack,
    requestStackStop,
    isRunningStack,
    isStackStopRequested,
    stackCapturedCount,
    isCameraOnAuto,
  } = useFoilLightingCapture(canvasRef, drawCurrentFrame);
  const { control, register, handleSubmit, resetField } = useForm<FoilLightingCaptureFormValues>({
    resolver: zodResolver(foilLightingCaptureSchema),
    defaultValues: { cardFinish: "foil", note: "" },
  });

  useEffect(() => {
    if (!open) return;
    let animationFrame = 0;
    const draw = () => {
      const source = canvasRef.current;
      const destination = livePreviewRef.current;
      if (source && destination && source.width > 0 && source.height > 0) {
        if (
          destination.width !== source.width ||
          destination.height !== source.height
        ) {
          destination.width = source.width;
          destination.height = source.height;
        }
        destination.getContext("2d")?.drawImage(source, 0, 0);
      }
      animationFrame = requestAnimationFrame(draw);
    };
    animationFrame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animationFrame);
  }, [open, canvasRef]);

  const isCapturing = status === "capturing";
  const hasFailed = FOIL_LIGHTING_FAILED_STATUSES.includes(status);
  const isFeedingNextCard = status === "feedingNextCard";
  const canStartCapture =
    canCapture &&
    isConnected &&
    isFirmwareSupported &&
    !isRunningStack &&
    !isCapturing &&
    !isFeedingNextCard;
  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) requestStackStop();
    setOpen(isOpen);
  };
  const handleFeedNextCard = async () => {
    if ((await feedNextCard()) === "cardReady") resetField("note");
  };
  const capturingText = activeLighting
    ? t("foilLightingCapture.status.capturing", {
        lighting: t(`foilLightingCapture.lighting.${activeLighting}`),
      })
    : t("foilLightingCapture.capturing");

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={cn("w-full", className)}
        onClick={() => setOpen(true)}
      >
        <IconBulb />
        {t("foilLightingCapture.heading")}
      </Button>
      <Dialog drawerOnMobile={false} open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("foilLightingCapture.heading")}</DialogTitle>
            <DialogDescription>
              {t("foilLightingCapture.description")}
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
              {!isConnected && (
                <Callout variant="warning">
                  {t("foilLightingCapture.notConnected")}
                </Callout>
              )}
              {isConnected && !isFirmwareSupported && (
                <Callout variant="warning">
                  {t("foilLightingCapture.needsFirmware", {
                    version: FIRMWARE_FEATURE_MIN_VERSIONS.ledStrips,
                  })}
                </Callout>
              )}
              {isConnected && !isSorterReady && (
                <Callout variant="warning">
                  {t("foilLightingCapture.sorterNotReady")}
                </Callout>
              )}

              {canCapture && isCameraOnAuto && (
                <Callout variant="warning">
                  {t("foilLightingCapture.cameraNotLocked")}
                </Callout>
              )}

              <form
                id={FOIL_LIGHTING_CAPTURE_FORM_ID}
                className="flex flex-col gap-3"
                onSubmit={handleSubmit(capture)}
              >
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-medium">
                    {t("foilLightingCapture.cardFinishLabel")}
                  </span>
                  <Controller
                    control={control}
                    name="cardFinish"
                    render={({ field }) => (
                      <ResponsiveSegmented
                        label={t("foilLightingCapture.cardFinishLabel")}
                        items={FOIL_LIGHTING_CARD_FINISHES.map((cardFinish) => ({
                          key: cardFinish,
                          label: t(`foilLightingCapture.cardFinish.${cardFinish}`),
                        }))}
                        value={field.value}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={noteInputId}>
                    {t("foilLightingCapture.noteLabel")}
                  </Label>
                  <Input
                    id={noteInputId}
                    maxLength={FOIL_LIGHTING_NOTE_MAX_LENGTH}
                    placeholder={t("foilLightingCapture.notePlaceholder")}
                    autoComplete="off"
                    {...register("note")}
                  />
                </div>
              </form>

              <div className="flex flex-col gap-1.5 rounded-lg bg-foreground/6 p-2.5">
                <p className="text-xs text-foreground/70">
                  {directoryName
                    ? t("foilLightingCapture.folderChosen", { name: directoryName })
                    : canChooseDirectory
                      ? t("foilLightingCapture.folderNotChosen")
                      : t("foilLightingCapture.folderUnsupported")}
                </p>
                {canChooseDirectory && (
                  <Button
                    type="button"
                    variant="outline"
                    className="self-start"
                    disabled={isRunningStack || isCapturing || isFeedingNextCard}
                    onClick={() => void chooseDirectory()}
                  >
                    <IconFolder />
                    {directoryName
                      ? t("foilLightingCapture.changeFolder")
                      : t("foilLightingCapture.chooseFolder")}
                  </Button>
                )}
              </div>

              <Button
                type="submit"
                form={FOIL_LIGHTING_CAPTURE_FORM_ID}
                disabled={!canStartCapture}
              >
                {isCapturing && (
                  <IconLoader2 className="animate-spin motion-reduce:animate-none" />
                )}
                {isCapturing ? capturingText : t("foilLightingCapture.capture")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  !isSorterReady ||
                  isRunningStack ||
                  isCapturing ||
                  isFeedingNextCard
                }
                onClick={() => void handleFeedNextCard()}
              >
                {isFeedingNextCard ? (
                  <IconLoader2 className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <IconPlayerTrackNext />
                )}
                {isFeedingNextCard
                  ? t("foilLightingCapture.feedingNextCard")
                  : t("foilLightingCapture.feedNextCard")}
              </Button>

              <div className="flex flex-col gap-1.5 rounded-lg bg-foreground/6 p-2.5">
                <p className="text-xs text-foreground/70">
                  {t("foilLightingCapture.captureStackHelp")}
                </p>
                {isRunningStack ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isStackStopRequested}
                    onClick={requestStackStop}
                  >
                    <IconPlayerStop />
                    {isStackStopRequested
                      ? t("foilLightingCapture.stoppingStack")
                      : t("foilLightingCapture.stopStack")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canStartCapture || !isSorterReady}
                    onClick={() => void handleSubmit(captureStack)()}
                  >
                    <IconStack2 />
                    {t("foilLightingCapture.captureStack")}
                  </Button>
                )}
              </div>

              <p role="status" className="text-xs text-foreground/70">
                {isCapturing && capturingText}
                {status === "saved" &&
                  t("foilLightingCapture.status.saved", {
                    total: savedCaptureCount,
                  })}
                {isFeedingNextCard && t("foilLightingCapture.feedingNextCard")}
                {(status === "stackDone" || status === "stackStopped") &&
                  t(`foilLightingCapture.status.${status}`, {
                    total: stackCapturedCount,
                  })}
                {(status === "cardReady" || status === "hopperEmpty") &&
                  t(`foilLightingCapture.status.${status}`)}
              </p>
              {isCardMissingFromLastCapture && previews.length > 0 && (
                <Callout variant="warning">
                  {t("foilLightingCapture.cardNotFound")}
                </Callout>
              )}
              {hasFailed && (
                <Callout variant="error">
                  {t(`foilLightingCapture.status.${status}`)}
                </Callout>
              )}

              <p className="text-2xs text-foreground/70">
                {t("foilLightingCapture.exposureNote", {
                  milliseconds: FOIL_LIGHTING_SETTLE_MS,
                })}
              </p>
            </div>
          </div>

          {previews.length > 0 && (
            <section
              aria-labelledby={previewHeadingId}
              className="flex flex-col gap-2"
            >
              <h3 id={previewHeadingId} className="text-xs font-medium">
                {t("foilLightingCapture.previewHeading")}
              </h3>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5 md:gap-1.5">
                {previews.map((preview) => (
                  <figure key={preview.lighting} className="flex flex-col gap-1">
                    <img
                      src={preview.url}
                      alt={t("foilLightingCapture.previewAlt", {
                        lighting: t(
                          `foilLightingCapture.lighting.${preview.lighting}`,
                        ),
                      })}
                      className="w-full rounded-md bg-muted object-contain"
                    />
                    <figcaption className="text-2xs text-foreground/70">
                      {t(`foilLightingCapture.lighting.${preview.lighting}`)}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
