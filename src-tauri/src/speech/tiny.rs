//! TinyASR language packs (experimental): the catalog, and which pack a recording needs.
//! Recognition itself runs in tiny_worker.rs.

use super::models::{ManifestModel, ModelManager};
use super::worker::SpeechJob;
use crate::ipc_types::{Settings, Task};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

const CATALOG_JSON: &str = include_str!("../../../models/tinyasr.json");
const VAD_ID: &str = "tinyasr-vad";
const DETECTOR_ID: &str = "tinyasr-lid";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub engine_version: String,
    /// Small files every pack needs: speech detection and language detection.
    pub support: Vec<ManifestModel>,
    pub packs: Vec<ManifestModel>,
}

pub fn catalog() -> &'static Catalog {
    static C: std::sync::OnceLock<Catalog> = std::sync::OnceLock::new();
    C.get_or_init(|| serde_json::from_str(CATALOG_JSON).expect("models/tinyasr.json is valid"))
}

/// Model id shown for entries this engine transcribed.
pub const ENGINE_ID: &str = "tinyasr";

pub fn manager(dir: PathBuf) -> ModelManager {
    ModelManager::new(dir, &catalog().packs, &catalog().support)
}

pub fn is_pack(id: &str) -> bool {
    catalog().packs.iter().any(|p| p.id == id)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanPack {
    pub path: PathBuf,
    pub languages: Vec<String>,
}

/// Everything the worker needs for one recording.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TinyPlan {
    pub packs: Vec<PlanPack>,
    pub vad: PathBuf,
    pub detector: PathBuf,
    /// None detects the language first.
    pub language: Option<String>,
    pub hints: String,
}

fn base(code: &str) -> &str {
    code.split(['-', '_']).next().unwrap_or(code)
}

impl TinyPlan {
    /// The same recording as a TinyASR job.
    pub fn job(&self, whisper: &SpeechJob) -> SpeechJob {
        let pack = self
            .language
            .as_deref()
            .and_then(|l| self.pack_for(l))
            .or(self.packs.first());
        SpeechJob {
            model_path: pack.map(|p| p.path.clone()).unwrap_or_default(),
            options: serde_json::to_value(self).unwrap_or_default(),
            ..whisper.clone()
        }
    }

    pub fn pack_for(&self, language: &str) -> Option<&PlanPack> {
        self.packs
            .iter()
            .find(|p| p.languages.iter().any(|l| l == base(language)))
    }
}

/// A plan when TinyASR is switched on and can handle these settings; None means Whisper.
pub fn plan(s: &Settings, packs: &ModelManager) -> Option<TinyPlan> {
    // TinyASR writes down what was said; it cannot translate.
    if !s.tinyasr_enabled || s.task == Task::Translate {
        return None;
    }
    let plan = TinyPlan {
        packs: catalog()
            .packs
            .iter()
            .filter_map(|p| {
                Some(PlanPack {
                    path: packs.path_if_installed(&p.id)?,
                    languages: p.languages.clone(),
                })
            })
            .collect(),
        vad: packs.path_if_installed(VAD_ID)?,
        detector: packs.path_if_installed(DETECTOR_ID)?,
        language: s.language.clone(),
        hints: s.vocabulary_hints.clone(),
    };
    match &plan.language {
        Some(l) => plan.pack_for(l).is_some(),
        None => !plan.packs.is_empty(),
    }
    .then_some(plan)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manager_with(ids: &[&str]) -> (tempfile::TempDir, ModelManager) {
        let dir = tempfile::tempdir().unwrap();
        let m = manager(dir.path().to_path_buf());
        for id in ids {
            m.fake_install(id);
        }
        (dir, m)
    }

    fn on(language: Option<&str>) -> Settings {
        Settings {
            tinyasr_enabled: true,
            language: language.map(str::to_owned),
            ..Settings::default()
        }
    }

    #[test]
    fn catalog_is_pinned_and_covers_the_main_languages() {
        let c = catalog();
        for m in c.support.iter().chain(&c.packs) {
            assert_eq!(m.sha256.len(), 64, "{}", m.id);
            assert!(m.url.starts_with("https://raw.githubusercontent.com/dkaraush/tinyasr/388ffb2eb7d3ba39d9c6b39272f2d6a47b1dc454/"));
            assert!(m.unpacked_bytes.is_some_and(|n| n > m.size_bytes));
        }
        let first = |l: &str| {
            c.packs
                .iter()
                .find(|p| p.languages.iter().any(|x| x == l))
                .map(|p| p.id.as_str())
        };
        assert_eq!(first("en"), Some("tinyasr-en-es-it-pt"));
        assert_eq!(first("hi"), Some("tinyasr-hi-mr-ur"));
        assert_eq!(first("kn"), Some("tinyasr-ta-te-kn-ml"));
        assert_eq!(first("th"), Some("tinyasr-th-lo"));
        for l in ["zh", "no", "uz", "ku", "ar"] {
            assert!(first(l).is_some(), "{l}");
        }
    }

    #[test]
    fn used_only_when_on_and_able() {
        let (_d, m) = manager_with(&[VAD_ID, DETECTOR_ID, "tinyasr-ta-te-kn-ml"]);
        let path = plan(&on(Some("kn")), &m)
            .unwrap()
            .pack_for("kn")
            .unwrap()
            .path
            .clone();
        assert!(path.ends_with("ta-te-kn-ml.tzf"));
        assert!(plan(&on(None), &m).is_some(), "detects the language");
        assert!(plan(&on(Some("hi")), &m).is_none(), "no Hindi pack");
        assert!(
            plan(
                &Settings {
                    tinyasr_enabled: false,
                    ..on(Some("kn"))
                },
                &m
            )
            .is_none(),
            "off by default"
        );
        assert!(
            plan(
                &Settings {
                    task: Task::Translate,
                    ..on(Some("kn"))
                },
                &m
            )
            .is_none(),
            "cannot translate"
        );
        assert!(!Settings::default().tinyasr_enabled);
    }

    #[test]
    fn needs_its_support_files() {
        let (_d, m) = manager_with(&["tinyasr-ta-te-kn-ml"]);
        assert!(plan(&on(Some("kn")), &m).is_none());
    }
}
