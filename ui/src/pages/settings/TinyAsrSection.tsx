import { useId, useState } from "react";
import { Download, Scale, Trash2, X } from "lucide-react";
import { api } from "../../ipc/commands";
import type { EngineComparison, EngineRun, ModelInfo } from "../../ipc/types";
import { attempt, saveSettings, useStore } from "../../state/store";
import { cloudSpeechOn } from "../../state/cloud";
import { addableLanguages, packLabel, tinyStatus } from "../../state/tinyasr";
import { Button, Progress, Row, Section, Switch } from "../../components/ui";
import { formatBytes } from "../../lib/format";
import { languageName } from "../../lib/languages";

const install = (pack: ModelInfo) => attempt("Couldn't start download", () => api.installModel(pack.id));

export function TinyAsrSection() {
  const settings = useStore((s) => s.snapshot!.settings);
  const packs = useStore((s) => s.packs);
  const cloud = useStore((s) => cloudSpeechOn(s.snapshot!.settings, s.profiles));
  const on = settings.tinyasrEnabled;
  const mine = packs.filter((p) => p.installed || p.download);
  const status = tinyStatus(packs, settings, cloud);

  return (
    <Section title="TinyASR" description="A second, very small speech engine to try out. It also runs entirely on this computer." aside={<span className="tag tag-accent">Experimental</span>}>
      <div className="group">
        <Row
          label="Use TinyASR for the languages I add"
          description="It may hear some languages, such as Hindi and Kannada, better than a small speech model. Everything else keeps using your speech model."
          control={<Switch hideLabel label="Use TinyASR for the languages I add" checked={on} onChange={(v) => void saveSettings({ tinyasrEnabled: v })} />}
        />
        {on && (
          <>
            <Row
              label="In use now"
              description={status.text}
              control={
                status.add &&
                !status.add.download && (
                  <Button size="sm" variant="secondary" onClick={() => void install(status.add!)}>
                    Add {languageName(settings.language!)}
                  </Button>
                )
              }
            />
            {mine.map((p) => (
              <PackRow key={p.id} pack={p} />
            ))}
            <AddLanguage packs={packs} spoken={settings.language} />
            <Compare ready={packs.some((p) => p.installed)} />
          </>
        )}
      </div>
    </Section>
  );
}

function PackRow({ pack }: { pack: ModelInfo }) {
  const dl = pack.download;
  const failed = dl?.state === "failed";
  const label = packLabel(pack);
  const share = dl ? dl.receivedBytes / Math.max(1, dl.totalBytes) : 0;
  return (
    <Row
      label={label}
      description={failed ? <span className="model-error">{dl.error ?? "Download failed"}</span> : dl ? undefined : `Installed · ${formatBytes(pack.sizeBytes)} download`}
      control={
        failed ? (
          <Button size="sm" variant="secondary" icon={<Download size={12} aria-hidden />} onClick={() => void install(pack)}>
            Retry
          </Button>
        ) : dl ? (
          <div className="model-progress pack-progress">
            <Progress value={share} indeterminate={dl.state === "verifying" || share === 0} label={`Downloading ${label}`} />
            <span className="model-progress-text">{dl.state === "verifying" ? "Verifying…" : `${Math.round(share * 100)}%`}</span>
            <Button size="sm" variant="ghost" icon={<X size={12} aria-hidden />} onClick={() => void attempt("Couldn't cancel", () => api.cancelModelInstall(pack.id))}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={12} aria-hidden />}
            aria-label={`Remove ${label}`}
            onClick={() => void attempt("Couldn't remove language", () => api.removeModel(pack.id))}
          >
            Remove
          </Button>
        )
      }
    />
  );
}

function AddLanguage({ packs, spoken }: { packs: ModelInfo[]; spoken: string | null }) {
  const id = useId();
  const options = addableLanguages(packs);
  const [picked, setPicked] = useState<string | null>(null);
  // Starts on the language the user already dictates in.
  const choice = options.find((o) => o.code === (picked ?? spoken));
  if (options.length === 0) return null;
  const others = choice ? choice.pack.languages.filter((l) => l !== choice.code) : [];
  return (
    <Row
      label="Add a language"
      htmlFor={id}
      description={others.length > 0 ? `Comes with ${others.map(languageName).join(", ")}.` : "Downloaded once, then works offline."}
      control={
        <>
          <select id={id} className="select select-md" value={choice?.code ?? ""} onChange={(e) => setPicked(e.target.value)}>
            <option value="" disabled>
              Choose…
            </option>
            {options.map((o) => (
              <option key={o.code} value={o.code}>
                {o.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="primary"
            disabled={!choice}
            icon={<Download size={12} aria-hidden />}
            onClick={async () => {
              await install(choice!.pack);
              setPicked("");
            }}
          >
            {choice ? `Add · ${formatBytes(choice.pack.sizeBytes)}` : "Add"}
          </Button>
        </>
      }
    />
  );
}

function Compare({ ready }: { ready: boolean }) {
  const models = useStore((s) => s.models);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<EngineComparison | null>(null);
  const run = async () => {
    setRunning(true);
    const r = await attempt("Couldn't compare", () => api.compareEngines());
    if (r) setResult(r);
    setRunning(false);
  };
  return (
    <div className="row row-stack compare">
      <div className="row-text">
        <div className="compare-head">
          <div>
            <div className="row-label">Compare on your own voice</div>
            <div className="row-desc">Dictate something, then run that recording through both engines. Nothing is saved or changed.</div>
          </div>
          <Button size="sm" variant="secondary" icon={<Scale size={13} aria-hidden />} loading={running} disabled={!ready} onClick={() => void run()}>
            {result ? "Compare again" : "Compare"}
          </Button>
        </div>
        {result && (
          <div className="compare-results" role="status">
            <EngineCard name="TinyASR" run={result.tinyasr} />
            <EngineCard name={`Whisper · ${models.find((m) => m.id === result.whisperModel)?.label ?? result.whisperModel}`} run={result.whisper} />
            <p className="compare-note">
              Your latest recording, {result.audioSeconds.toFixed(0)} s long, from {new Date(result.recordedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function EngineCard({ name, run }: { name: string; run: EngineRun }) {
  return (
    <div className="compare-card">
      <div className="compare-name">
        <span>{name}</span>
        {!run.error && <span className="compare-time">{run.seconds < 10 ? run.seconds.toFixed(1) : Math.round(run.seconds)} s</span>}
      </div>
      {run.error ? (
        <p className="model-error">{run.error}</p>
      ) : (
        <p className="compare-text" lang={run.language ?? undefined} dir="auto">
          {run.text || "No speech heard."}
        </p>
      )}
    </div>
  );
}
