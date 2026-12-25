import { describe, expect, it, vi } from "vitest";
import type { ProviderProfile, Settings } from "../ipc/types";

vi.stubGlobal("location", { search: "" });
const { cloudSpeechOn, connections, serviceOfKey } = await import("./cloud");

const profile = (id: string, kind: ProviderProfile["kind"]) => ({ id, kind, label: id }) as ProviderProfile;
const settings = (p: Partial<Settings>) => ({ transcriptionEngine: "local", cloudProfileId: null, activeProfileId: null, ...p }) as Settings;

describe("serviceOfKey", () => {
  it("recognizes each service, and leaves shared key shapes to the user", () => {
    expect(serviceOfKey(" gsk_abc ")).toBe("groq");
    expect(serviceOfKey("sk-or-v1-abc")).toBe("openrouter");
    expect(serviceOfKey("sk-proj-abc")).toBe("openai");
    expect(serviceOfKey("sk-abc")).toBeNull();
    expect(serviceOfKey("")).toBeNull();
  });
});

describe("connections", () => {
  const list = [profile("local", "local"), profile("groq", "groq")];

  it("offers an easy service for features that have none", () => {
    const c = connections(settings({ activeProfileId: "local" }), list);
    expect(c.polish?.id).toBe("local");
    expect(c.speech).toBeNull();
    expect(c.spare?.id).toBe("groq");
  });

  it("ignores a provider that was deleted", () => {
    const s = settings({ transcriptionEngine: "cloud", cloudProfileId: "gone" });
    expect(cloudSpeechOn(s, list)).toBe(false);
    expect(cloudSpeechOn({ ...s, cloudProfileId: "groq" }, list)).toBe(true);
    expect(cloudSpeechOn({ ...s, cloudProfileId: "groq" }, null)).toBe(false);
  });
});
