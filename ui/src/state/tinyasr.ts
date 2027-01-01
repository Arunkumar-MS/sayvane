// Experimental TinyASR engine: which language packs exist and what they cover.
import type { ModelInfo, Settings } from "../ipc/types";
import { LANGUAGES, languageName, PACK_ONLY_LANGUAGES } from "../lib/languages";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

export const packLabel = (pack: ModelInfo) => LIST.format(pack.languages.map(languageName));

export const packFor = (packs: ModelInfo[], code: string | null) => packs.find((p) => code !== null && p.languages.includes(code));

const installed = (packs: ModelInfo[]) => packs.filter((p) => p.installed);

/** Languages that can still be added, by name, each with the pack to download. */
export function addableLanguages(packs: ModelInfo[]) {
  const covered = new Set(packs.filter((p) => p.installed || p.download).flatMap((p) => p.languages));
  return [...new Set(packs.flatMap((p) => p.languages))]
    .filter((code) => !covered.has(code))
    .map((code) => ({ code, name: languageName(code), pack: packFor(packs, code)! }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Spoken languages to offer: what Whisper knows, plus what installed packs add to it. */
export function spokenLanguages(packs: ModelInfo[], settings: Settings) {
  const added = settings.tinyasrEnabled ? installed(packs).flatMap((p) => p.languages) : [];
  const extra = PACK_ONLY_LANGUAGES.filter((l) => added.includes(l.code) || l.code === settings.language);
  return [...LANGUAGES, ...extra].sort((a, b) => a.name.localeCompare(b.name));
}

/** What the engine does with these settings, in words; `add` is a pack worth offering. */
export function tinyStatus(packs: ModelInfo[], settings: Settings, cloud: boolean): { text: string; add?: ModelInfo } {
  const ready = installed(packs);
  if (ready.length === 0) return { text: "Add the language you speak to start using it." };
  if (settings.task === "translate") return { text: "TinyASR can't translate, so your speech model is used while output is set to English." };
  const lead = cloud ? "Cloud is on, so this only steps in when the cloud can't be reached. " : "";
  const code = settings.language;
  if (code === null)
    return { text: `${lead}Your language is detected each time. Short phrases can be misjudged, so choosing your spoken language below is more reliable.` };
  if (packFor(ready, code)) return { text: `${lead}Used for ${languageName(code)}.` };
  return { text: `${lead}${languageName(code)} isn't added yet, so your speech model is used.`, add: packFor(packs, code) };
}
