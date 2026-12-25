import { saveSettings, useStore } from "../../state/store";
import { Row, Section, Segmented, Switch } from "../../components/ui";

export function GeneralTab() {
  const os = useStore((s) => s.snapshot!.platform.os);
  const brand = useStore((s) => s.snapshot!.brand.displayName);
  const settings = useStore((s) => s.snapshot!.settings);

  return (
    <>
      <Section title="Appearance">
        <div className="group">
          <Row
            label="Theme"
            description={settings.theme === "system" ? `Follows your ${os === "macos" ? "Mac's" : "computer's"} light or dark setting.` : `Always ${settings.theme}.`}
            control={
              <Segmented
                label="Theme"
                value={settings.theme}
                onChange={(v) => void saveSettings({ theme: v })}
                options={[
                  { value: "system", label: "System" },
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                ]}
              />
            }
          />
          <Row
            label="Motion"
            description="Reduce animation in the app and the recording bar."
            control={
              <Segmented
                label="Motion"
                value={settings.reducedMotion}
                onChange={(v) => void saveSettings({ reducedMotion: v })}
                options={[
                  { value: "system", label: "System" },
                  { value: "reduce", label: "Reduced" },
                  { value: "full", label: "Full" },
                ]}
              />
            }
          />
        </div>
      </Section>

      <Section title="Behavior">
        <div className="group">
          <Row
            label="Open at login"
            description={`Start ${brand} quietly in the ${os === "macos" ? "menu bar" : "system tray"} when you sign in.`}
            control={<Switch hideLabel label="Open at login" checked={settings.launchAtLogin} onChange={(v) => void saveSettings({ launchAtLogin: v })} />}
          />
          <Row label="Sounds" description="A soft tone when recording starts and stops." control={<Switch hideLabel label="Sounds" checked={settings.soundsEnabled} onChange={(v) => void saveSettings({ soundsEnabled: v })} />} />
        </div>
      </Section>
    </>
  );
}
