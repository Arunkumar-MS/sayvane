import { describe, expect, it } from "vitest";
import catalog from "../../../models/tinyasr.json";
import type { ModelInfo, Settings } from "../ipc/types";
import { LANGUAGES, languageName } from "../lib/languages";
import { addableLanguages, packFor, packLabel, spokenLanguages, tinyStatus } from "./tinyasr";

const packs = (...installed: string[]) =>
  catalog.packs.map((p) => ({ ...p, installed: installed.includes(p.id), download: null }) as unknown as ModelInfo);
const settings = (s: Partial<Settings> = {}) => ({ tinyasrEnabled: true, language: null, task: "transcribe", ...s }) as Settings;

describe("TinyASR packs", () => {
  it("names every language in the catalog", () => {
    for (const code of catalog.packs.flatMap((p) => p.languages)) expect(languageName(code), code).not.toBe(code);
    expect(packLabel(packFor(packs(), "kn")!)).toBe("Tamil, Telugu, Kannada, and Malayalam");
  });

  it("offers only what is not there yet", () => {
    const names = addableLanguages(packs("tinyasr-ta-te-kn-ml")).map((l) => l.name);
    expect(names).toContain("Hindi");
    expect(names).not.toContain("Kannada");
    expect(new Set(names).size).toBe(names.length);
  });

  it("adds languages Whisper doesn't know only with a pack", () => {
    const has = (list: { code: string }[], code: string) => list.some((l) => l.code === code);
    expect(has(LANGUAGES, "kn")).toBe(true);
    expect(has(spokenLanguages(packs(), settings()), "ky")).toBe(false);
    expect(has(spokenLanguages(packs("tinyasr-kk-ky"), settings()), "ky")).toBe(true);
    expect(has(spokenLanguages(packs("tinyasr-kk-ky"), settings({ tinyasrEnabled: false })), "ky")).toBe(false);
    // Never leaves the current choice out of the list.
    expect(has(spokenLanguages(packs(), settings({ language: "ky" })), "ky")).toBe(true);
  });

  it("says which engine is used", () => {
    const kn = packs("tinyasr-ta-te-kn-ml");
    expect(tinyStatus(packs(), settings(), false).text).toMatch(/Add the language/);
    expect(tinyStatus(kn, settings({ language: "kn" }), false).text).toBe("Used for Kannada.");
    expect(tinyStatus(kn, settings({ language: "hi" }), false).add?.id).toBe("tinyasr-hi-mr-ur");
    expect(tinyStatus(kn, settings({ language: "kn", task: "translate" }), false).text).toMatch(/can't translate/);
    expect(tinyStatus(kn, settings({ language: "kn" }), true).text).toMatch(/^Cloud is on/);
  });
});
