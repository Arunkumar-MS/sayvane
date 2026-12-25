// Shared rules for the one-step cloud setup: which services it knows, what is connected,
// and how to turn each feature on.
import { api } from "../ipc/commands";
import type { CloudService, ProviderProfile, Settings } from "../ipc/types";
import { attempt, saveSettings, setPolishEnabled, store, toast } from "./store";

export interface ServiceInfo {
  kind: CloudService;
  label: string;
  hint: string;
  tag?: string;
  keyUrl: string;
  /** What to press on the key page. */
  keyStep: string;
  keyExample: string;
}

export const SERVICES: ServiceInfo[] = [
  {
    kind: "groq",
    label: "Groq",
    hint: "Very fast. Has a free tier.",
    tag: "Easiest",
    keyUrl: "https://console.groq.com/keys",
    keyStep: "Sign in, press Create API Key, then copy it.",
    keyExample: "gsk_…",
  },
  {
    kind: "openrouter",
    label: "OpenRouter",
    hint: "Hundreds of models. Speech needs credit.",
    keyUrl: "https://openrouter.ai/keys",
    keyStep: "Sign in, press Create Key, then copy it.",
    keyExample: "sk-or-…",
  },
  {
    kind: "openai",
    label: "OpenAI",
    hint: "GPT models. Needs credit.",
    keyUrl: "https://platform.openai.com/api-keys",
    keyStep: "Sign in, press Create new secret key, then copy it.",
    keyExample: "sk-…",
  },
];

export const isService = (p: ProviderProfile): boolean => SERVICES.some((s) => s.kind === p.kind);

/** Recognizes a service from its key. Plain "sk-" keys are shared by several companies. */
export function serviceOfKey(key: string): CloudService | null {
  const k = key.trim();
  if (k.startsWith("gsk_")) return "groq";
  if (k.startsWith("sk-or-")) return "openrouter";
  if (k.startsWith("sk-proj-") || k.startsWith("sk-svcacct-")) return "openai";
  return null;
}

export interface Connections {
  /** Provider that recognizes speech when cloud speech is on. */
  speech: ProviderProfile | null;
  polish: ProviderProfile | null;
  /** Best provider for a feature that has none yet. */
  spare: ProviderProfile | null;
}

export function connections(settings: Settings, profiles: ProviderProfile[] | null): Connections {
  const list = profiles ?? [];
  const byId = (id: string | null) => list.find((p) => p.id === id) ?? null;
  const speech = byId(settings.cloudProfileId);
  const polish = byId(settings.activeProfileId);
  const spare = [speech, polish, ...list].find((p) => p && isService(p)) ?? null;
  return { speech, polish, spare };
}

export function cloudSpeechOn(settings: Settings, profiles: ProviderProfile[] | null): boolean {
  return settings.transcriptionEngine === "cloud" && connections(settings, profiles).speech !== null;
}

/** Turns cloud speech on, choosing a model if needed. Calls `onSetup` when nothing is connected. */
export async function turnOnCloudSpeech(onSetup: () => void): Promise<void> {
  const settings = store.get().snapshot!.settings;
  const { speech, spare } = connections(settings, store.get().profiles);
  if (speech) {
    await saveSettings({ transcriptionEngine: "cloud" });
    return;
  }
  if (!spare) {
    onSetup();
    return;
  }
  const models = await attempt("Couldn't turn on cloud speech", () => api.cloudModels(spare.id));
  if (!models) return;
  if (models.speech.length === 0) {
    toast(`${spare.label} has no speech models for your key`, "error");
    return;
  }
  await saveSettings({ transcriptionEngine: "cloud", cloudProfileId: spare.id, cloudModel: models.speech[0].id });
}

export async function turnCloudPolish(on: boolean): Promise<void> {
  const settings = store.get().snapshot!.settings;
  const { polish, spare } = connections(settings, store.get().profiles);
  if (on && !polish && spare) {
    const ok = await attempt("Couldn't turn on AI polish", () => api.setActiveProfile(spare.id));
    if (!ok) return;
    const snapshot = store.get().snapshot!;
    store.set({ snapshot: { ...snapshot, settings: ok } });
  }
  await setPolishEnabled(on);
}
