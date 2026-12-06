import { describe, expect, it } from "vitest";
import {
  FOIL_LIGHTING_STATES,
  LEDS_PER_STRIP,
  foilLightingLedUpdates,
  ledUpdatesToRestore,
  type FirmwareLedState,
  type FirmwareLedUpdate,
} from "@magic-vault/shared";
import {
  foilLightingCaptureFiles,
  foilLightingCaptureId,
  runFoilLightingCapture,
} from "./foil-lighting-capture";

const WARM_LED: FirmwareLedState = {
  on: true,
  red: 200,
  green: 120,
  blue: 0,
  white: 10,
  brightness: 64,
};

function strip(led: FirmwareLedState): FirmwareLedState[] {
  return Array.from({ length: LEDS_PER_STRIP }, () => ({ ...led }));
}

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function captureHarness(ledStates: FirmwareLedState[][]) {
  const events: string[] = [];
  const updates: FirmwareLedUpdate[] = [];
  return {
    events,
    updates,
    input: {
      brightness: 200,
      readLedStates: async () => ledStates,
      sendLedUpdate: async (update: FirmwareLedUpdate) => {
        updates.push(update);
        events.push(`led ${update.led} ${update.on ? "on" : "off"}`);
      },
      grabFrame: async () => {
        events.push("frame");
        return new Blob([String(events.length)]);
      },
      waitMs: async () => {
        events.push("wait");
      },
      onLightingChange: () => {},
    },
  };
}

describe("foilLightingLedUpdates", () => {
  it("lights only the chosen LEDs, in white at the given brightness", () => {
    const updates = foilLightingLedUpdates(FOIL_LIGHTING_STATES[0], 200);

    expect(updates).toHaveLength(LEDS_PER_STRIP);
    expect(updates[0]).toEqual({
      strip: 1,
      led: 1,
      on: true,
      red: 0,
      green: 0,
      blue: 0,
      white: 255,
      brightness: 200,
    });
    expect(updates[LEDS_PER_STRIP - 1]).toEqual({
      strip: 1,
      led: LEDS_PER_STRIP,
      on: false,
    });
  });
});

describe("runFoilLightingCapture", () => {
  it("lights each half alone, all and none, waiting before every frame", async () => {
    const harness = captureHarness([strip({ ...WARM_LED, on: false })]);

    const result = await runFoilLightingCapture(harness.input);

    expect(result.frames.map((frame) => frame.lighting)).toEqual([
      "firstHalf",
      "secondHalf",
      "allLeds",
      "noLeds",
    ]);
    const firstHalfEvents = Array.from(
      { length: LEDS_PER_STRIP },
      (_, ledIndex) =>
        `led ${ledIndex + 1} ${ledIndex < LEDS_PER_STRIP / 2 ? "on" : "off"}`,
    );
    expect(harness.events.slice(0, LEDS_PER_STRIP + 2)).toEqual([
      ...firstHalfEvents,
      "wait",
      "frame",
    ]);
  });

  it("puts every LED back the way it was, also after a failure", async () => {
    const harness = captureHarness([strip(WARM_LED)]);
    const failingInput = {
      ...harness.input,
      grabFrame: async (): Promise<Blob> => {
        throw new Error("no frame");
      },
    };

    await expect(runFoilLightingCapture(failingInput)).rejects.toThrow("no frame");

    expect(harness.updates.slice(-LEDS_PER_STRIP)).toEqual(
      ledUpdatesToRestore([strip(WARM_LED)]),
    );
    expect(harness.updates.at(-1)).toEqual({
      strip: 1,
      led: LEDS_PER_STRIP,
      ...WARM_LED,
    });
  });
});

describe("foilLightingCaptureFiles", () => {
  it("names one image per lighting plus a details file after the time and note", async () => {
    const capturedAt = new Date("2026-11-23T10:15:30.250Z");
    expect(foilLightingCaptureId(capturedAt, "  Black Lotus (Foil) ")).toBe(
      "20261123T101530-black-lotus-foil",
    );

    const harness = captureHarness([strip({ ...WARM_LED, on: false })]);
    const files = foilLightingCaptureFiles({
      capturedAt,
      values: { cardFinish: "foil", note: "" },
      firmwareVersion: "2.14.0",
      brightness: 200,
      frameSize: { width: 1080, height: 1920 },
      result: await runFoilLightingCapture(harness.input),
    });

    expect(files.map((file) => file.name)).toEqual([
      "20261123T101530-first-half.png",
      "20261123T101530-second-half.png",
      "20261123T101530-all.png",
      "20261123T101530-off.png",
      "20261123T101530.json",
    ]);
    const details = JSON.parse(await readBlobText(files[4].blob));
    expect(details.cardFinish).toBe("foil");
    expect(details.brightness).toBe(200);
    expect(details.frames[0]).toEqual({
      lighting: "firstHalf",
      file: "20261123T101530-first-half.png",
      isLedLit: FOIL_LIGHTING_STATES[0].isLedLit,
    });
  });
});
