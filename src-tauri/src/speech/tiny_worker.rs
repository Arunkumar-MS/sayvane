//! TinyASR recognition process (experimental).
//!
//! The app starts itself again with [`ARG`], so this engine is isolated like the whisper.cpp
//! worker without shipping another program. It speaks the same protocol, described in
//! speech-worker/README.md: newline-delimited JSON over stdin and stdout.

use super::tiny::TinyPlan;
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

pub const ARG: &str = "--tinyasr-worker";

/// Returned when the spoken language has no installed pack, so the caller can use Whisper.
pub const NOT_COVERED: &str = "language_not_covered";

const RATE: usize = 16_000;
/// Language detection uses at most the first 30 s of speech.
const DETECT_SAMPLES: usize = 60 * RATE;
/// Subtitles read badly when one line covers a long stretch of speech.
const MAX_SEGMENT_SECONDS: f32 = 8.0;

type Failure = (&'static str, String);

pub fn run() {
    serve(std::io::stdin().lock(), std::io::stdout());
}

/// Runs until the input ends or a shutdown is requested. Jobs run on their own thread so a
/// cancel is heard while one is running.
pub fn serve(input: impl BufRead, output: impl Write + Send + 'static) {
    let out = Arc::new(Mutex::new(output));
    let canceled: Arc<Mutex<Option<String>>> = Default::default();
    let (tx, rx) = mpsc::channel::<Value>();
    let jobs = {
        let (out, canceled) = (out.clone(), canceled.clone());
        std::thread::spawn(move || {
            let mut engine = Engine::default();
            for req in rx {
                let reply = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    engine.handle(&req, &canceled, &out)
                }))
                .unwrap_or_else(|_| {
                    engine = Engine::default();
                    Err(("internal", "TinyASR stopped unexpectedly.".into()))
                });
                reply_to(&out, &req, reply);
            }
        })
    };
    for line in input.lines() {
        let Ok(line) = line else { break };
        let Ok(req) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        match req["command"].as_str() {
            Some("cancel") => {
                *canceled.lock().unwrap() = req["jobId"].as_str().map(str::to_owned);
                reply_to(&out, &req, Ok(json!({})));
            }
            // Unloading ends the process too: that returns its memory, and the next job
            // starts a new one in a fraction of a second.
            Some("shutdown" | "unload") => {
                reply_to(&out, &req, Ok(json!({})));
                return; // the process ends, whatever the job thread is doing
            }
            _ => {
                let _ = tx.send(req);
            }
        }
    }
    // Input closed: finish what was already asked for.
    drop(tx);
    let _ = jobs.join();
}

fn reply_to(out: &Mutex<impl Write>, req: &Value, reply: Result<Value, Failure>) {
    let mut v = match reply {
        Ok(v) => v,
        Err(("canceled", _)) => json!({ "type": "canceled", "ok": false }),
        Err((code, message)) => {
            json!({ "type": "error", "ok": false, "error": { "code": code, "message": message } })
        }
    };
    if v.get("ok").is_none() {
        v["ok"] = json!(true);
    }
    for key in ["requestId", "jobId", "generation"] {
        if !req[key].is_null() {
            v[key] = req[key].clone();
        }
    }
    send(out, &v);
}

fn send(out: &Mutex<impl Write>, v: &Value) {
    let mut o = out.lock().unwrap();
    let _ = writeln!(o, "{v}").and_then(|_| o.flush());
}

#[derive(Default)]
struct Engine {
    /// One pack at a time keeps memory near 120 MB; switching takes a fraction of a second.
    pack: Option<(PathBuf, tinyasr::Models)>,
    detector: Option<tinyasr::lid::Model>,
    /// Time the current job spent loading files.
    loading: Duration,
}

impl Engine {
    fn handle(
        &mut self,
        req: &Value,
        canceled: &Mutex<Option<String>>,
        out: &Mutex<impl Write>,
    ) -> Result<Value, Failure> {
        match req["command"].as_str() {
            Some("hello") => Ok(
                json!({ "type": "hello", "cpuSupported": true, "engineVersion": tinyasr::version() }),
            ),
            Some("transcribe") => self.transcribe(req, canceled, out),
            _ => Err(("bad_request", "Unknown command.".into())),
        }
    }

    fn load(&mut self, pack: &Path, vad: &Path) -> Result<(), Failure> {
        if self.pack.as_ref().is_none_or(|(p, _)| p != pack) {
            let t = Instant::now();
            self.pack = None; // free the old one first
            let mut m = tinyasr::Models::load_file(pack, vad).map_err(|e| {
                (
                    "model_load_failed",
                    format!("The TinyASR language pack could not be loaded ({e})."),
                )
            })?;
            m.set_threads(threads());
            self.pack = Some((pack.to_path_buf(), m));
            self.loading += t.elapsed();
        }
        Ok(())
    }

    /// The language spoken, chosen among every language the detector knows. None: no speech.
    fn detect(&mut self, pcm: &[f32], plan: &TinyPlan) -> Result<Option<String>, Failure> {
        if self.detector.is_none() {
            let t = Instant::now();
            let fail = |e: &str| {
                (
                    "model_load_failed",
                    format!("Language detection could not be loaded ({e})."),
                )
            };
            let mut d = tinyasr::lid::Model::from_file(&plan.detector).map_err(fail)?;
            let vad = std::fs::read(&plan.vad).map_err(|_| fail("missing file"))?;
            d.set_vad(&vad).map_err(fail)?;
            self.detector = Some(d);
            self.loading += t.elapsed();
        }
        let d = self.detector.as_ref().expect("just loaded");
        let all: Vec<&str> = d.languages().iter().map(String::as_str).collect();
        Ok(d.detect(&pcm[..pcm.len().min(DETECT_SAMPLES)], &all)
            .map(|(lang, _)| lang))
    }

    fn transcribe(
        &mut self,
        req: &Value,
        canceled: &Mutex<Option<String>>,
        out: &Mutex<impl Write>,
    ) -> Result<Value, Failure> {
        let plan: TinyPlan = serde_json::from_value(req["options"].clone())
            .map_err(|e| ("bad_request", format!("Bad options: {e}")))?;
        let job = req["jobId"].as_str().unwrap_or_default();
        let stop = || canceled.lock().unwrap().as_deref() == Some(job);
        let started = Instant::now();
        self.loading = Duration::ZERO;
        let pcm = read_wav(Path::new(req["audioPath"].as_str().unwrap_or_default()))?;
        let seconds = pcm.len() as f64 / RATE as f64;

        let lang = match &plan.language {
            Some(l) => l.clone(),
            None => match self.detect(&pcm, &plan)? {
                Some(l) => l,
                None => return Ok(result("", None, vec![], seconds)),
            },
        };
        let Some(pack) = plan.pack_for(&lang) else {
            return Err((
                NOT_COVERED,
                format!("No TinyASR language pack is installed for this language ({lang})."),
            ));
        };
        self.load(&pack.path, &plan.vad)?;
        let loading = self.loading;
        let models = &self.pack.as_ref().expect("just loaded").1;
        let mut t =
            tinyasr::Transcription::new(models, &lang, 0).map_err(|e| ("model_load_failed", e))?;
        let hints: Vec<&str> = plan
            .hints
            .split([',', ';', '\n'])
            .map(str::trim)
            .filter(|h| !h.is_empty())
            .collect();
        t.set_context_phrases(&hints, 0.0);

        let mut text = Joiner::default();
        let mut segments = Segments::default();
        // Fed in pieces so a long import stays cancelable and reports progress.
        let mut chunks = pcm.chunks(30 * RATE);
        loop {
            while let Some(words) = t.next() {
                if stop() {
                    return Err(("canceled", String::new()));
                }
                for w in &words {
                    text.push(&w.text, w.join);
                    segments.push(w);
                }
                segments.end();
                let percent =
                    (f64::from(t.position()) / seconds.max(0.001) * 100.0).clamp(0.0, 100.0);
                send(
                    out,
                    &json!({ "type": "progress", "jobId": req["jobId"], "generation": req["generation"], "percent": percent }),
                );
            }
            if stop() {
                return Err(("canceled", String::new()));
            }
            match chunks.next() {
                Some(c) => t.push(c),
                None if segments.finished => break,
                None => {
                    t.finish();
                    segments.finished = true;
                }
            }
        }
        let mut r = result(&text.0, Some(&lang), segments.done, seconds);
        r["result"]["recognitionSeconds"] = json!((started.elapsed() - loading).as_secs_f64());
        Ok(r)
    }
}

fn result(text: &str, language: Option<&str>, segments: Vec<Value>, seconds: f64) -> Value {
    json!({ "type": "result", "result": {
        "text": text, "language": language, "segments": segments, "durationSeconds": seconds, "backend": "cpu",
    } })
}

/// Steps wait for their slowest thread, so use only as many as there are likely fast cores.
fn threads() -> usize {
    std::thread::available_parallelism().map_or(1, |n| (n.get() / 2).clamp(1, 4))
}

fn read_wav(path: &Path) -> Result<Vec<f32>, Failure> {
    let fail = |e: hound::Error| {
        (
            "audio_read_failed",
            format!("The recording could not be read: {e}"),
        )
    };
    let mut r = hound::WavReader::open(path).map_err(fail)?;
    let spec = r.spec();
    if spec.sample_rate as usize != RATE || spec.channels != 1 {
        return Err((
            "audio_read_failed",
            "The recording is not 16 kHz mono.".into(),
        ));
    }
    match spec.sample_format {
        hound::SampleFormat::Float => r.samples::<f32>().collect::<Result<_, _>>().map_err(fail),
        hound::SampleFormat::Int => {
            let scale = 1.0 / (1i64 << (spec.bits_per_sample - 1)) as f32;
            r.samples::<i32>()
                .map(|s| s.map(|s| s as f32 * scale))
                .collect::<Result<_, _>>()
                .map_err(fail)
        }
    }
}

/// Puts words together. Languages written without spaces mark words that join the last one.
#[derive(Default)]
struct Joiner(String);

impl Joiner {
    fn push(&mut self, word: &str, join: bool) {
        if !join && !self.0.is_empty() {
            self.0.push(' ');
        }
        self.0.push_str(word);
    }
}

/// Hundredths are as fine as the engine's word times get.
fn seconds(t: f32) -> f64 {
    (f64::from(t) * 100.0).round() / 100.0
}

#[derive(Default)]
struct Segments {
    done: Vec<Value>,
    text: Joiner,
    start: f32,
    stop: f32,
    finished: bool,
}

impl Segments {
    fn push(&mut self, w: &tinyasr::Word) {
        if self.text.0.is_empty() {
            self.start = w.start;
        }
        self.text.push(&w.text, w.join);
        self.stop = w.end;
        if w.text
            .ends_with(['.', '?', '!', '。', '？', '！', '।', '؟', '۔'])
            || self.stop - self.start > MAX_SEGMENT_SECONDS
        {
            self.end();
        }
    }

    fn end(&mut self) {
        let text = std::mem::take(&mut self.text).0;
        if !text.is_empty() {
            self.done.push(json!({ "id": self.done.len(), "start": seconds(self.start), "end": seconds(self.stop), "text": text }));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::speech::tiny::PlanPack;

    /// Collects what the worker writes.
    #[derive(Clone, Default)]
    struct Sink(Arc<Mutex<Vec<u8>>>);
    impl Write for Sink {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn ask(requests: &[Value]) -> Vec<Value> {
        let input: String = requests.iter().map(|r| format!("{r}\n")).collect();
        let sink = Sink::default();
        serve(input.as_bytes(), sink.clone());
        let bytes = sink.0.lock().unwrap().clone();
        String::from_utf8(bytes)
            .unwrap()
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect()
    }

    fn plan(dir: &Path, language: Option<&str>) -> TinyPlan {
        TinyPlan {
            packs: vec![PlanPack {
                path: dir.join("en-es-it-pt.tzf"),
                languages: vec!["en".into(), "es".into()],
            }],
            vad: dir.join("silero_vad.onnx"),
            detector: dir.join("tinylid.bin"),
            language: language.map(str::to_owned),
            hints: String::new(),
        }
    }

    fn job(id: &str, plan: &TinyPlan) -> Value {
        let wav = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/hello.wav");
        json!({ "command": "transcribe", "requestId": id, "jobId": id, "generation": 3, "audioPath": wav, "options": plan })
    }

    #[test]
    fn answers_hello_and_reports_problems_clearly() {
        let p = plan(Path::new("/nonexistent"), Some("en"));
        let mut thai = p.clone();
        thai.language = Some("th".into());
        let r = ask(&[
            json!({ "command": "hello", "requestId": "a" }),
            job("b", &p),
            job("c", &thai),
            json!({ "command": "transcribe", "requestId": "d", "jobId": "d", "audioPath": "/nonexistent.wav", "options": p }),
            json!({ "command": "nonsense", "requestId": "e" }),
        ]);
        assert_eq!(
            (r[0]["ok"].clone(), r[0]["cpuSupported"].clone()),
            (json!(true), json!(true))
        );
        let codes: Vec<&str> = r[1..]
            .iter()
            .map(|v| v["error"]["code"].as_str().unwrap())
            .collect();
        assert_eq!(
            codes,
            [
                "model_load_failed",
                NOT_COVERED,
                "audio_read_failed",
                "bad_request"
            ]
        );
        assert_eq!(
            (r[1]["jobId"].clone(), r[1]["generation"].clone()),
            (json!("b"), json!(3))
        );
    }

    #[test]
    fn words_join_with_or_without_spaces() {
        let mut j = Joiner::default();
        for (w, join) in [("สวัสดี", false), ("ครับ", true), ("hello", false)] {
            j.push(w, join);
        }
        assert_eq!(j.0, "สวัสดีครับ hello");
    }

    #[test]
    fn segments_end_with_sentences_and_stay_short() {
        let w = |t: &str, start: f32| tinyasr::Word {
            text: t.into(),
            start,
            end: start + 0.5,
            join: false,
        };
        let mut s = Segments::default();
        for x in [
            w("Hello", 0.0),
            w("there.", 0.5),
            w("One", 1.0),
            w("long", 5.0),
            w("line", 9.0),
            w("more", 10.0),
        ] {
            s.push(&x);
        }
        s.end();
        let text: Vec<&str> = s.done.iter().map(|v| v["text"].as_str().unwrap()).collect();
        assert_eq!(text, ["Hello there.", "One long line", "more"]);
        assert_eq!(s.done[1]["start"], 1.0);
    }

    /// Real recognition; runs when SAYVANE_TEST_TINYASR points to a folder with the unpacked
    /// English pack, the VAD and the detector.
    #[test]
    fn transcribes_the_fixture_with_a_real_pack() {
        let Ok(dir) = std::env::var("SAYVANE_TEST_TINYASR") else {
            return;
        };
        let dir = Path::new(&dir);
        let r = ask(&[
            job("known", &plan(dir, Some("en"))),
            job("auto", &plan(dir, None)),
        ]);
        let results: Vec<&Value> = r.iter().filter(|v| v["type"] == "result").collect();
        assert_eq!(results.len(), 2, "{r:?}");
        for v in results {
            let res = &v["result"];
            assert!(
                res["text"]
                    .as_str()
                    .unwrap()
                    .to_lowercase()
                    .contains("hello"),
                "{res}"
            );
            assert_eq!(res["language"], "en");
            let segments: Vec<crate::ipc_types::Segment> =
                serde_json::from_value(res["segments"].clone()).unwrap();
            assert!(!segments.is_empty() && segments[0].end > segments[0].start);
        }
    }

    #[test]
    fn a_canceled_job_says_so() {
        let Ok(dir) = std::env::var("SAYVANE_TEST_TINYASR") else {
            return;
        };
        let r = ask(&[
            json!({ "command": "cancel", "requestId": "x", "jobId": "j" }),
            job("j", &plan(Path::new(&dir), Some("en"))),
        ]);
        assert_eq!(r.last().unwrap()["type"], "canceled");
    }
}
