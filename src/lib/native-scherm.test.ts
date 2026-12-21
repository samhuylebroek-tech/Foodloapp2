/**
 * M10-B (DEEL 3E, werkregister B-05) — "Scherm blijft aan" in de kookstand, met een nagebootste
 * `navigator.wakeLock`. Bewijst de logica (aanvragen, vrijgeven, nette terugval); geen echt toestel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const keepAwake = vi.fn(async () => undefined);
const allowSleep = vi.fn(async () => undefined);
let natief = false;
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => natief } }));
vi.mock("@capacitor-community/keep-awake", () => ({ KeepAwake: { keepAwake, allowSleep } }));

import { houdSchermAan, laatSchermWeerSlapen } from "./native";

type Venster = { __foodloWakeLock?: { release: () => Promise<void> } };

function zetBrowser(wakeLock?: { request: (soort: string) => Promise<unknown> }) {
  vi.stubGlobal("window", {} as Venster);
  vi.stubGlobal("navigator", wakeLock ? { wakeLock } : {});
}

beforeEach(() => {
  natief = false;
  keepAwake.mockClear();
  allowSleep.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("scherm aan tijdens het koken", () => {
  it("browser met Wake Lock: vraagt 'screen' aan en geeft het daarna weer vrij", async () => {
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release }));
    zetBrowser({ request });
    expect(await houdSchermAan()).toBe(true);
    expect(request).toHaveBeenCalledWith("screen");
    expect((window as unknown as Venster).__foodloWakeLock).toBeTruthy();
    await laatSchermWeerSlapen();
    expect(release).toHaveBeenCalledTimes(1);
    expect((window as unknown as Venster).__foodloWakeLock).toBeUndefined();
    // Twee keer vrijgeven is geen fout.
    await expect(laatSchermWeerSlapen()).resolves.toBeUndefined();
  });

  it("browser zonder Wake Lock (bv. oudere Safari): false, zodat de kookstand de tip toont", async () => {
    zetBrowser();
    expect(await houdSchermAan()).toBe(false);
  });

  it("geweigerd (batterijbesparing, tabblad niet zichtbaar): false, geen fout naar de gebruiker", async () => {
    zetBrowser({
      request: async () => {
        throw new DOMException("Niet toegestaan", "NotAllowedError");
      },
    });
    await expect(houdSchermAan()).resolves.toBe(false);
  });

  it("app op het toestel (Capacitor): de native KeepAwake, niet de browser-API", async () => {
    natief = true;
    const request = vi.fn();
    zetBrowser({ request });
    expect(await houdSchermAan()).toBe(true);
    expect(keepAwake).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
    await laatSchermWeerSlapen();
    expect(allowSleep).toHaveBeenCalledTimes(1);
  });

  it("zonder venster (server-rendering): doet niets", async () => {
    vi.stubGlobal("window", undefined);
    expect(await houdSchermAan()).toBe(false);
    await expect(laatSchermWeerSlapen()).resolves.toBeUndefined();
  });
});
