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
  dropCardAndFeedNext,
  feedFirstCard,
  foilLightingCameraSettings,
  foilLightingCaptureFiles,
  foilLightingCaptureId,
  runFoilLightingCapture,
  runFoilLightingStack,
  saveFoilLightingCaptureFiles,
} from "./foil-lighting-capture";
import type {
  FoilLightingCaptureStatus,
  FoilLightingNextCardOutcome,
} from "@/lib/interfaces/calibration";

const WARM_LED: FirmwareLedState = {
  on: true,
  red: 200,
  green: 120,
  blue: 0,
  white: 10,
  brightness: 64,
};

const CARD_CONTOUR = {
  topLeft: { x: 100, y: 300 },
  topRight: { x: 980, y: 310 },
  bottomRight: { x: 990, y: 1540 },
  bottomLeft: { x: 90, y: 1530 },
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
  it("lights each LED alone, all and none, waiting before every frame", async () => {
    const harness = captureHarness([strip({ ...WARM_LED, on: false })]);

    const result = await runFoilLightingCapture(harness.input);

    expect(result.frames.map((frame) => frame.lighting)).toEqual([
      "led1",
      "led2",
      "led3",
      "led4",
      "led5",
      "led6",
      "led7",
      "led8",
      "allLeds",
      "noLeds",
    ]);
    const firstLedEvents = Array.from(
      { length: LEDS_PER_STRIP },
      (_, ledIndex) => `led ${ledIndex + 1} ${ledIndex === 0 ? "on" : "off"}`,
    );
    expect(harness.events.slice(0, LEDS_PER_STRIP + 2)).toEqual([
      ...firstLedEvents,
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
      cardFrames: {
        contour: CARD_CONTOUR,
        width: 756,
        height: 1056,
        frames: [{ lighting: "led1", image: new Blob(["card"]) }],
      },
      brightness: 200,
      frameSize: { width: 1080, height: 1920 },
      cameraSettings: foilLightingCameraSettings(
        { exposure: { min: 1, max: 5000, step: 1 }, whiteBalance: null },
        { exposure: 156, whiteBalance: null },
        {
          focusRange: { min: 0, max: 255, step: 5 },
          focusDistance: 120,
          zoomRange: { min: 100, max: 400, step: 1 },
          zoomLevel: 180,
        },
      ),
      result: await runFoilLightingCapture(harness.input),
    });

    expect(files.map((file) => file.name)).toEqual([
      ...Array.from(
        { length: LEDS_PER_STRIP },
        (_, ledIndex) => `20261123T101530-led-${ledIndex + 1}.png`,
      ),
      "20261123T101530-all.png",
      "20261123T101530-off.png",
      "20261123T101530-led-1-card.png",
      "20261123T101530.json",
    ]);
    const details = JSON.parse(await readBlobText(files.at(-1)!.blob));
    expect(details.cardContour).toEqual(CARD_CONTOUR);
    expect(details.frames[1].cardFile).toBeNull();
    expect(details.cardFinish).toBe("foil");
    expect(details.brightness).toBe(200);
    expect(details.cameraSettings).toEqual({
      exposure: { mode: "locked", value: 156 },
      whiteBalance: { mode: "unavailable", value: null },
      focus: { mode: "locked", value: 120 },
      zoom: { mode: "locked", value: 180 },
    });
    expect(details.frames[0]).toEqual({
      lighting: "led1",
      file: "20261123T101530-led-1.png",
      cardFile: "20261123T101530-led-1-card.png",
      isLedLit: FOIL_LIGHTING_STATES[0].isLedLit,
    });
  });
});

describe("foilLightingCameraSettings", () => {
  it("reports a control the camera has but hasn't locked as auto", () => {
    expect(
      foilLightingCameraSettings(
        {
          exposure: { min: 1, max: 5000, step: 1 },
          whiteBalance: { min: 2800, max: 6500, step: 10 },
        },
        { exposure: null, whiteBalance: 4600 },
        {
          focusRange: { min: 0, max: 255, step: 5 },
          focusDistance: null,
          zoomRange: null,
          zoomLevel: null,
        },
      ),
    ).toEqual({
      exposure: { mode: "auto", value: null },
      whiteBalance: { mode: "locked", value: 4600 },
      focus: { mode: "auto", value: null },
      zoom: { mode: "unavailable", value: null },
    });
  });
});

describe("feedFirstCard", () => {
  it("retries a feed that timed out and reports an empty hopper", async () => {
    const feeds: (Record<string, unknown> | null)[] = [
      { status: "ok", detected: false },
      { status: "ok", detected: true },
    ];
    await expect(
      feedFirstCard({ feedOnce: async () => feeds.shift() ?? null, feedRetryCount: 1 }),
    ).resolves.toBe("cardReady");
    await expect(
      feedFirstCard({ feedOnce: async () => ({ empty: true }), feedRetryCount: 1 }),
    ).resolves.toBe("hopperEmpty");
  });
});

describe("runFoilLightingStack", () => {
  function stack(steps: {
    firstCard?: FoilLightingNextCardOutcome;
    captures?: FoilLightingCaptureStatus[];
    nextCards: FoilLightingNextCardOutcome[];
    stopAfterCaptures?: number;
  }) {
    const events: string[] = [];
    const captures = [...(steps.captures ?? [])];
    const nextCards = [...steps.nextCards];
    let captureCount = 0;
    return {
      events,
      input: {
        feedFirstCard: async () => {
          events.push("first");
          return steps.firstCard ?? "cardReady";
        },
        captureCard: async () => {
          events.push("capture");
          captureCount++;
          return captures.shift() ?? "saved";
        },
        dropCardAndFeedNext: async () => {
          events.push("next");
          return nextCards.shift() ?? "hopperEmpty";
        },
        isStopRequested: () => captureCount === steps.stopAfterCaptures,
      },
    };
  }

  it("captures every card until the hopper is empty", async () => {
    const { events, input } = stack({ nextCards: ["cardReady", "hopperEmpty"] });
    await expect(runFoilLightingStack(input)).resolves.toBe("stackDone");
    expect(events).toEqual(["first", "capture", "next", "capture", "next"]);
  });

  it("captures nothing when the hopper starts empty", async () => {
    const { events, input } = stack({ firstCard: "hopperEmpty", nextCards: [] });
    await expect(runFoilLightingStack(input)).resolves.toBe("hopperEmpty");
    expect(events).toEqual(["first"]);
  });

  it("stops at a failed capture without dropping the card", async () => {
    const { events, input } = stack({ captures: ["saveFailed"], nextCards: [] });
    await expect(runFoilLightingStack(input)).resolves.toBe("saveFailed");
    expect(events).toEqual(["first", "capture"]);
  });

  it("stops at a jam", async () => {
    const { input } = stack({ nextCards: ["dropFailed"] });
    await expect(runFoilLightingStack(input)).resolves.toBe("dropFailed");
  });

  it("stops when asked, with the next card left uncaptured", async () => {
    const { events, input } = stack({
      nextCards: ["cardReady", "cardReady"],
      stopAfterCaptures: 1,
    });
    await expect(runFoilLightingStack(input)).resolves.toBe("stackStopped");
    expect(events).toEqual(["first", "capture", "next"]);
  });
});

describe("dropCardAndFeedNext", () => {
  function sorter(replies: {
    route: unknown;
    sensors?: { ir: boolean[] };
    feeds?: (Record<string, unknown> | null)[];
  }) {
    const commands: string[] = [];
    const feeds = [...(replies.feeds ?? [{ status: "ok", detected: true }])];
    return {
      commands,
      input: {
        routeCardToBottomBin: async () => {
          commands.push("route");
          return replies.route;
        },
        readSensors: async () => {
          commands.push("readIR");
          return replies.sensors ?? { ir: [false] };
        },
        feedOnce: async () => {
          commands.push("feed");
          return feeds.shift() ?? null;
        },
        feedRetryCount: 1,
      },
    };
  }

  it("drops the card before feeding the next one", async () => {
    const { commands, input } = sorter({ route: { status: "ok" } });
    await expect(dropCardAndFeedNext(input)).resolves.toBe("cardReady");
    expect(commands).toEqual(["route", "readIR", "feed"]);
  });

  it("feeds the first card when the scanner is empty", async () => {
    const { input } = sorter({ route: { noLoadedCard: true } });
    await expect(dropCardAndFeedNext(input)).resolves.toBe("cardReady");
  });

  it("never feeds onto a card that failed to drop", async () => {
    const jammed = sorter({ route: { error: "timeout at module 2" } });
    await expect(dropCardAndFeedNext(jammed.input)).resolves.toBe("dropFailed");
    expect(jammed.commands).toEqual(["route"]);

    const stuck = sorter({ route: { status: "ok" }, sensors: { ir: [true] } });
    await expect(dropCardAndFeedNext(stuck.input)).resolves.toBe("cardStuck");
    expect(stuck.commands).toEqual(["route", "readIR"]);
  });

  it("reports an empty hopper and a feed that never arrives", async () => {
    const empty = sorter({ route: { status: "ok" }, feeds: [{ empty: true }] });
    await expect(dropCardAndFeedNext(empty.input)).resolves.toBe("hopperEmpty");

    const silent = sorter({ route: { status: "ok" }, feeds: [null] });
    await expect(dropCardAndFeedNext(silent.input)).resolves.toBe("feedFailed");
  });
});

describe("saveFoilLightingCaptureFiles", () => {
  function folderFailingWrites(failingWriteCount: number) {
    let failuresLeft = failingWriteCount;
    const writtenNames: string[] = [];
    const folder = {
      getFileHandle: async (name: string) => ({
        createWritable: async () => ({
          write: async () => {
            if (failuresLeft > 0) {
              failuresLeft -= 1;
              throw new Error("locked");
            }
            writtenNames.push(name);
          },
          close: async () => {},
        }),
      }),
    };
    const directory = {
      getDirectoryHandle: async () => folder,
    } as unknown as FileSystemDirectoryHandle;
    return { directory, writtenNames };
  }
  const files = [{ name: "frame.png", blob: new Blob(["frame"]) }];

  it("writes a file again after a failed write", async () => {
    const { directory, writtenNames } = folderFailingWrites(2);
    const waits: number[] = [];
    await saveFoilLightingCaptureFiles(files, "foil", directory, async (ms) => {
      waits.push(ms);
    });
    expect(writtenNames).toEqual(["frame.png"]);
    expect(waits).toHaveLength(2);
  });

  it("gives up once every attempt has failed", async () => {
    const { directory } = folderFailingWrites(100);
    await expect(
      saveFoilLightingCaptureFiles(files, "foil", directory, async () => {}),
    ).rejects.toThrow("locked");
  });
});
