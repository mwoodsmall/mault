import type { FirmwareLedState, FirmwareLedUpdate } from "./firmware.interface";
import type { FoilDetection } from "./foil-detection.interface";
import type { FoilLightingDetectionSettings } from "./foil-lighting.interface";
import type { RgbaImage } from "./vision-model.interface";

export interface FoilLightingCheckNeed {
  forceFoilType?: string | null;
  foilOnlyFoilType?: string | null;
  hasNoFoilPrinting?: boolean;
  isFoilAlreadyDetected?: boolean;
}

export interface ScanFoilLightingInput extends FoilLightingCheckNeed {
  gameKey: string | null | undefined;
  isReady: boolean;
  firmwareVersion: string | null | undefined;
  isCameraExposureLocked: boolean;
  detectionSettings?: FoilLightingDetectionSettings;
  readLedStates: () => Promise<FirmwareLedState[][]>;
  sendLedUpdate: (update: FirmwareLedUpdate) => Promise<void>;
  captureCard: () => Promise<RgbaImage | null>;
  delay: (ms: number) => Promise<void>;
  isActive?: () => boolean;
  scanLightingAfterDetection?: () => FirmwareLedUpdate[] | null;
  applyDetectionCameraExposure?: () => Promise<void>;
  restoreScanCameraExposure?: () => Promise<void>;
}

export type ScanFoilLightingResult = FoilDetection | null;
