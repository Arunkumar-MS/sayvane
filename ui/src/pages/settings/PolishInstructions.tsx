import { useEffect, useId, useState } from "react";
import { CircleAlert, PencilLine, Wand } from "lucide-react";
import { api } from "../../ipc/commands";
import { errorText, saveSettings, useStore } from "../../state/store";
import { Button, Section } from "../../components/ui";
import { CUSTOM_STYLE, MAX_INSTRUCTIONS, POLISH_STYLES, styleById } from "../../lib/polishStyles";
import { cx } from "../../lib/cx";

const SAMPLE = "um so can you send me the the report by Friday no wait Thursday and also uh book a room for five people";

export function PolishInstructions({ canTry }: { canTry: boolean }) {
  const style = useStore((s) => s.snapshot!.settings.polishStyle);
  const own = useStore((s) => s.snapshot!.settings.polishInstructions);
  /** Text being written; null while a saved style is shown as is. */
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const id = useId();

  const custom = style === CUSTOM_STYLE;
  const saved = custom ? own : styleById(style).instructions;
  const editing = draft !== null || custom;
  const text = draft ?? saved;
  const dirty = draft !== null && draft.trim() !== (custom ? own : "");
  const active = editing ? CUSTOM_STYLE : style;

  const pick = (next: string) => {
    if (next === CUSTOM_STYLE) {
      if (custom) return;
      // Nothing saved yet: start from the style in use instead of a blank box.
      if (own) void saveSettings({ polishStyle: CUSTOM_STYLE });
      else setDraft(saved);
      return;
    }
    setDraft(null);
    if (next !== style) void saveSettings({ polishStyle: next });
  };

  const save = async () => {
    if (!draft?.trim()) return;
    setSaving(true);
    const ok = await saveSettings({ polishStyle: CUSTOM_STYLE, polishInstructions: draft });
    setSaving(false);
    if (ok) setDraft(null);
  };

  return (
    <Section title="Polish style" description="How the AI should rewrite what you say.">
      <div className="card polish-style">
        <div className="chips" role="radiogroup" aria-label="Polish style">
          {[...POLISH_STYLES, { id: CUSTOM_STYLE, label: "My own", hint: "Write your own instructions" }].map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={active === s.id} title={s.hint} className={cx("chip", active === s.id && "is-active")} onClick={() => pick(s.id)}>
              {s.id === CUSTOM_STYLE && <PencilLine size={12} aria-hidden />}
              {s.label}
            </button>
          ))}
        </div>

        {editing ? (
          <>
            <label className="field-label" htmlFor={id}>
              Your instructions
            </label>
            <textarea id={id} className="textarea polish-text" rows={6} maxLength={MAX_INSTRUCTIONS} value={text} placeholder="For example: Write in British English. Keep sentences short." onChange={(e) => setDraft(e.target.value)} />
            <div className="polish-actions">
              <span className="row-desc">{draft !== null && !custom && own ? "Saving replaces your current instructions." : "Written in plain words, in any language."}</span>
              <span className="spacer" />
              {draft !== null && (dirty || !custom) && (
                <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
              )}
              <Button size="sm" variant="primary" loading={saving} disabled={!dirty || !text.trim()} onClick={() => void save()}>
                Save
              </Button>
            </div>
          </>
        ) : (
          <div className="polish-preset">
            <p>{saved}</p>
            <Button size="sm" variant="secondary" icon={<PencilLine size={12} aria-hidden />} onClick={() => setDraft(saved)}>
              Edit
            </Button>
          </div>
        )}

        <TryIt instructions={text} canTry={canTry} />
      </div>
    </Section>
  );
}

function TryIt({ instructions, canTry }: { instructions: string; canTry: boolean }) {
  const [sample, setSample] = useState(SAMPLE);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  useEffect(() => setResult(null), [instructions]);

  const run = async () => {
    setBusy(true);
    try {
      setResult({ ok: true, text: await api.previewPolish(instructions, sample) });
    } catch (e) {
      setResult({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="try">
      <label className="field-label" htmlFor={id}>
        Try it
      </label>
      <div className="try-line">
        <textarea id={id} className="textarea try-text" rows={2} value={sample} onChange={(e) => setSample(e.target.value)} />
        <Button variant="secondary" icon={<Wand size={13} aria-hidden />} loading={busy} disabled={!canTry || !sample.trim() || !instructions.trim()} onClick={() => void run()}>
          Polish
        </Button>
      </div>
      {!canTry && <div className="field-hint">Connect a service above to try it.</div>}
      {result && (
        <div className={cx("try-result", !result.ok && "is-error")} role="status">
          {!result.ok && <CircleAlert size={14} aria-hidden />}
          <span className="selectable">{result.text}</span>
        </div>
      )}
    </div>
  );
}
