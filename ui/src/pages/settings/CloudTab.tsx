import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronRight, CircleAlert, CircleCheck, Cloud, ExternalLink, Mic, Plug, RefreshCw, ShieldCheck, Sparkles, X } from "lucide-react";
import { api } from "../../ipc/commands";
import type { CloudModel, CloudModels, CloudService, CloudTest, ConnectionResult, ProviderProfile } from "../../ipc/types";
import { attempt, errorText, loadProfiles, navigate, saveSettings, store, toast, useStore } from "../../state/store";
import { SERVICES, connections, isService, serviceOfKey, turnCloudPolish, turnOnCloudSpeech } from "../../state/cloud";
import { Button, Callout, Row, Section, Segmented, Switch } from "../../components/ui";
import { cx } from "../../lib/cx";
import { KindIcon, ProviderManager } from "./ProviderManager";
import { PolishInstructions } from "./PolishInstructions";

export function CloudTab() {
  const settings = useStore((s) => s.snapshot!.settings);
  const profiles = useStore((s) => s.profiles);
  const notice = useStore((s) => s.polishNotice);
  const [connecting, setConnecting] = useState(false);
  const [test, setTest] = useState<CloudTest | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    void loadProfiles();
  }, []);

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    const r = await attempt("Couldn't run the test", api.testCloud);
    if (r) setTest(r);
    setTesting(false);
  };

  const { speech, polish, spare } = connections(settings, profiles);
  const connected = speech ?? polish ?? spare;

  return (
    <>
      {notice && !connected && (
        <Callout
          tone="info"
          className="settings-callout"
          title="Connect a service to use AI polish"
          action={
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => store.set({ polishNotice: false })}>
              <X size={14} aria-hidden />
            </button>
          }
        >
          AI polish fixes grammar and removes filler words after you speak.
        </Callout>
      )}

      {profiles === null ? (
        <div className="group">
          <Row label="Loading…" />
        </div>
      ) : !connected || connecting ? (
        <ConnectCard
          onCancel={connected ? () => setConnecting(false) : undefined}
          onConnected={async () => {
            store.set({ polishNotice: false });
            await loadProfiles();
            setConnecting(false);
            await runTest();
          }}
        />
      ) : (
        <ConnectedCard speech={speech} polish={polish} main={connected} test={test} testing={testing} onTest={runTest} onChange={() => setConnecting(true)} onDisconnected={() => setTest(null)} />
      )}

      <PolishInstructions canTry={polish !== null} />

      <details className="advanced">
        <summary className="advanced-summary">
          <ChevronRight size={14} aria-hidden className="advanced-chev" />
          <span>Advanced</span>
          <span className="advanced-hint">Your own API, a company gateway, or a model on this computer</span>
        </summary>
        <div className="advanced-body">
          <ProviderManager />
          <CustomSpeech />
        </div>
      </details>
    </>
  );
}

// ---------- Not connected ----------

function ConnectCard({ onConnected, onCancel }: { onConnected: () => void | Promise<void>; onCancel?: () => void }) {
  const [service, setService] = useState<CloudService>("groq");
  const [key, setKey] = useState("");
  const [speech, setSpeech] = useState(true);
  const [polish, setPolish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detected, setDetected] = useState(false);
  const keyId = useId();
  const info = SERVICES.find((s) => s.kind === service)!;

  const onKey = (v: string) => {
    setKey(v);
    setError(null);
    const found = serviceOfKey(v);
    setDetected(found !== null && found !== service);
    if (found) setService(found);
  };

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.connectCloud(service, key, speech, polish);
      setKey(""); // never keep the secret around
      toast(`${info.label} connected`);
      await onConnected();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card connect" aria-labelledby={`${keyId}-title`}>
      <div className="connect-head">
        <span className="connect-icon">
          <Cloud size={20} aria-hidden />
        </span>
        <div className="connect-head-text">
          <h2 className="connect-title" id={`${keyId}-title`}>
            Connect cloud AI
          </h2>
          <p className="connect-sub">One key turns on cloud speech to text and AI polish. It takes about a minute.</p>
        </div>
        {onCancel && (
          <button type="button" className="icon-btn" aria-label="Close" onClick={onCancel}>
            <X size={15} aria-hidden />
          </button>
        )}
      </div>

      <form
        className="connect-steps"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim() && (speech || polish)) void connect();
        }}
      >
        <Step n={1} title="Pick a service">
          <div className="services" role="radiogroup" aria-label="Cloud service">
            {SERVICES.map((s) => (
              <label key={s.kind} className={cx("service", s.kind === service && "is-active")}>
                <input
                  type="radio"
                  name={`${keyId}-service`}
                  className="sr-only"
                  checked={s.kind === service}
                  onChange={() => {
                    setService(s.kind);
                    setDetected(false);
                    setError(null);
                  }}
                />
                <span className="service-top">
                  <KindIcon kind={s.kind} size={16} />
                  <span className="service-label">{s.label}</span>
                  {s.tag && <span className="tag tag-accent">{s.tag}</span>}
                </span>
                <span className="service-hint">{s.hint}</span>
              </label>
            ))}
          </div>
        </Step>

        <Step n={2} title={`Get your ${info.label} key`}>
          <div className="connect-line">
            <Button variant="secondary" icon={<ExternalLink size={13} aria-hidden />} onClick={() => void attempt("Couldn't open the page", () => api.openUrl(info.keyUrl))}>
              Open {info.label} keys
            </Button>
            <span className="row-desc">{info.keyStep}</span>
          </div>
        </Step>

        <Step n={3} title="Paste it here">
          <label className="sr-only" htmlFor={keyId}>
            {info.label} key
          </label>
          <div className="connect-line">
            <input
              id={keyId}
              className="input mono"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              placeholder={info.keyExample}
              onChange={(e) => onKey(e.target.value)}
              aria-invalid={error !== null}
              aria-describedby={error ? `${keyId}-error` : undefined}
            />
            <Button variant="primary" type="submit" loading={busy} disabled={!key.trim() || (!speech && !polish)}>
              {busy ? "Checking key" : "Connect"}
            </Button>
          </div>
          {detected && !error && <div className="field-hint">That's a key for {info.label}, so {info.label} is now selected.</div>}
          {error && (
            <div className="connect-error" id={`${keyId}-error`} role="alert">
              <CircleAlert size={14} aria-hidden /> {error}
            </div>
          )}
          <div className="connect-uses">
            <Use checked={speech} onChange={setSpeech} label="Speech to text" note={`Sends your recordings to ${info.label}`} />
            <Use checked={polish} onChange={setPolish} label="AI polish" note={`Sends the text of what you said to ${info.label}`} />
          </div>
        </Step>
      </form>
      <div className="privacy-note">
        <ShieldCheck size={15} aria-hidden />
        <div>Your key stays in this computer's secure storage. You can disconnect at any time.</div>
      </div>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="connect-step">
      <span className="connect-n" aria-hidden>
        {n}
      </span>
      <div className="connect-step-body">
        <h3 className="connect-step-title">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function Use({ checked, onChange, label, note }: { checked: boolean; onChange: (v: boolean) => void; label: string; note: string }) {
  return (
    <label className="use">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="use-label">{label}</span>
        <span className="use-note">{note}</span>
      </span>
    </label>
  );
}

// ---------- Connected ----------

function ConnectedCard({
  speech,
  polish,
  main,
  test,
  testing,
  onTest,
  onChange,
  onDisconnected,
}: {
  speech: ProviderProfile | null;
  polish: ProviderProfile | null;
  main: ProviderProfile;
  test: CloudTest | null;
  testing: boolean;
  onTest: () => Promise<void>;
  onChange: () => void;
  onDisconnected: () => void;
}) {
  const settings = useStore((s) => s.snapshot!.settings);
  const hasLocal = useStore((s) => s.models.some((m) => m.installed));
  const [confirming, setConfirming] = useState(false);
  const [keyMissing, setKeyMissing] = useState(false);
  const cloudOn = settings.transcriptionEngine === "cloud" && speech !== null;
  const inUse = [speech, polish].filter((p, i, a): p is ProviderProfile => p !== null && a.findIndex((x) => x?.id === p.id) === i);
  const shown = inUse.length > 0 ? inUse : [main];
  const names = shown.map((p) => p.label).join(" and ");
  const speechModels = useCloudModels(speech);
  const polishModels = useCloudModels(polish);

  useEffect(() => {
    let live = true;
    if (main.authMode !== "bearer") {
      setKeyMissing(false);
      return;
    }
    api
      .credentialStatus(main.id)
      .then((c) => live && setKeyMissing(!c.bearerSaved || c.needsReconnect))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [main.id, main.authMode, main.baseUrl]);

  return (
    <section className="group" aria-label="Cloud AI">
      <div className="cloud-head">
        <span className="provider-icon">
          <KindIcon kind={main.kind} />
        </span>
        <div className="cloud-head-text">
          <h2 className="cloud-name">{names}</h2>
          {keyMissing ? (
            <span className="cloud-state is-bad">
              <CircleAlert size={12} aria-hidden /> Key needed
            </span>
          ) : (
            <span className="cloud-state">
              <CircleCheck size={12} aria-hidden /> Connected
            </span>
          )}
        </div>
        {confirming ? (
          <span className="inline-confirm">
            Disconnect and delete the key?
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Keep
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                for (const p of shown) await attempt(`Couldn't disconnect ${p.label}`, () => api.deleteProfile(p.id));
                await loadProfiles();
                setConfirming(false);
                onDisconnected();
                toast("Disconnected");
              }}
            >
              Disconnect
            </Button>
          </span>
        ) : (
          <>
            <Button size="sm" variant="secondary" icon={<Plug size={12} aria-hidden />} loading={testing} onClick={() => void onTest()} disabled={!cloudOn && !settings.polishEnabled}>
              Test
            </Button>
            <Button size="sm" variant={keyMissing ? "primary" : "secondary"} onClick={onChange}>
              {keyMissing ? "Paste key" : "Change key or service"}
            </Button>
            <Button size="sm" variant="ghost" className="danger-ghost" onClick={() => setConfirming(true)}>
              Disconnect
            </Button>
          </>
        )}
      </div>

      <Row
        label={
          <span className="cloud-row-label">
            <Mic size={14} aria-hidden /> Speech to text
          </span>
        }
        description={cloudOn ? `Recordings are sent to ${speech.label}.` : "Runs on this computer. Audio stays here."}
        control={
          <Segmented
            label="Speech to text"
            value={cloudOn ? "cloud" : "local"}
            onChange={(v) => void (v === "cloud" ? turnOnCloudSpeech(onChange) : saveSettings({ transcriptionEngine: "local" }))}
            options={[
              { value: "local", label: "This computer" },
              { value: "cloud", label: "Cloud" },
            ]}
          />
        }
      >
        {cloudOn && isService(speech) && (
          <ModelSelect label="Speech model" value={settings.cloudModel} state={speechModels} models={speechModels.data?.speech} onChange={(id) => void saveSettings({ cloudModel: id })} />
        )}
        <TestLine result={test?.speech ?? null} />
      </Row>

      <Row
        label={
          <span className="cloud-row-label">
            <Sparkles size={14} aria-hidden /> AI polish
          </span>
        }
        description={settings.polishEnabled && polish ? `The text of what you said is sent to ${polish.label}.` : "Off. What you say is typed as it was heard."}
        control={<Switch hideLabel label="AI polish" checked={settings.polishEnabled} onChange={(v) => void turnCloudPolish(v)} />}
      >
        {settings.polishEnabled && polish && isService(polish) && (
          <ModelSelect
            label="Polish model"
            value={polish.modelId}
            state={polishModels}
            models={polishModels.data?.polish}
            onChange={async (id) => {
              const saved = await attempt("Couldn't change the model", () => api.saveProfile({ ...polish, modelId: id }));
              if (saved) {
                await loadProfiles();
                toast("Saved");
              }
            }}
          />
        )}
        <TestLine result={test?.polish ?? null} />
      </Row>

      <div className="privacy-note">
        <ShieldCheck size={15} aria-hidden />
        <div>
          History, app names and your clipboard are never sent.{" "}
          {cloudOn &&
            (hasLocal ? (
              "If the service can't be reached, the speech model on this computer takes over."
            ) : (
              <>
                To keep working offline, also{" "}
                <button type="button" className="link-btn" onClick={() => navigate("settings", "dictation")}>
                  install a speech model
                </button>{" "}
                on this computer.
              </>
            ))}
        </div>
      </div>
    </section>
  );
}

function TestLine({ result }: { result: ConnectionResult | null }) {
  if (!result) return null;
  return (
    <div className={cx("cloud-test", result.ok ? "is-ok" : "is-error")} role="status">
      {result.ok ? <CircleCheck size={13} aria-hidden /> : <CircleAlert size={13} aria-hidden />}
      <span>
        {result.message}
        {result.latencyMs !== null && ` ${(result.latencyMs / 1000).toFixed(1)} s`}
      </span>
    </div>
  );
}

interface Catalog {
  data: CloudModels | null;
  error: string | null;
  reload: () => void;
}

function useCloudModels(profile: ProviderProfile | null): Catalog {
  const id = profile && isService(profile) ? profile.id : null;
  const [data, setData] = useState<CloudModels | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!id) return;
    let live = true;
    setError(null);
    api
      .cloudModels(id)
      .then((m) => live && setData(m))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [id, tick]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}

function ModelSelect({ label, value, models, state, onChange }: { label: string; value: string; models: CloudModel[] | undefined; state: Catalog; onChange: (id: string) => void }) {
  const list = models ?? [];
  const top = list.filter((m) => m.recommended || m.popular);
  const rest = list.filter((m) => !m.recommended && !m.popular);
  const known = list.some((m) => m.id === value);
  const text = (m: CloudModel) => (m.recommended ? `${m.label} (recommended)` : m.label);
  return (
    <div className="cloud-model">
      <select className="select select-sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={value}>{value || "Choose a model…"}</option>}
        {top.length > 0 && (
          <optgroup label="Suggested">
            {top.map((m) => (
              <option key={m.id} value={m.id}>
                {text(m)}
              </option>
            ))}
          </optgroup>
        )}
        {rest.length > 0 && (
          <optgroup label="All models">
            {rest.map((m) => (
              <option key={m.id} value={m.id}>
                {text(m)}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {state.error && (
        <span className="cloud-model-error">
          {state.error}
          <button type="button" className="icon-btn" aria-label="Load models again" onClick={state.reload}>
            <RefreshCw size={12} aria-hidden />
          </button>
        </span>
      )}
    </div>
  );
}

// ---------- Advanced ----------

/** Speech through a provider the guided setup doesn't know, such as a company gateway. */
function CustomSpeech() {
  const settings = useStore((s) => s.snapshot!.settings);
  const profiles = useStore((s) => s.profiles) ?? [];
  const providerId = useId();
  const modelId = useId();
  const [model, setModel] = useState(settings.cloudModel);
  useEffect(() => setModel(settings.cloudModel), [settings.cloudModel]);
  if (!profiles.some((p) => !isService(p))) return null;
  return (
    <Section title="Speech to text provider" description="For services with an OpenAI-compatible audio/transcriptions address.">
      <div className="group">
        <Row
          label="Provider"
          htmlFor={providerId}
          control={
            <select id={providerId} className="select select-md" value={settings.cloudProfileId ?? ""} onChange={(e) => void saveSettings({ cloudProfileId: e.target.value || null })}>
              <option value="">Not set</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          }
        />
        <Row
          label="Speech model ID"
          htmlFor={modelId}
          control={
            <input
              id={modelId}
              className="input mono"
              value={model}
              spellCheck={false}
              onChange={(e) => setModel(e.target.value)}
              onBlur={() => {
                if (model !== settings.cloudModel) void saveSettings({ cloudModel: model });
              }}
            />
          }
        />
      </div>
    </Section>
  );
}
