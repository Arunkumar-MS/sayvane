// Downloads the English TinyASR pack (checked against models/tinyasr.json) and, given the
// built app, has it transcribe the test recording.
// Usage: node scripts/check-tinyasr.mjs <folder> [path to the app's executable]
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const [folder, app] = process.argv.slice(2).map((p) => resolve(p));
const catalog = JSON.parse(readFileSync(join(root, "models/tinyasr.json"), "utf8"));
const pack = catalog.packs.find((p) => p.languages.includes("en"));

mkdirSync(folder, { recursive: true });
for (const file of [...catalog.support, pack]) {
  const dest = join(folder, file.fileName);
  if (existsSync(dest)) continue;
  const res = await fetch(file.url);
  if (!res.ok) throw new Error(`${file.url}: HTTP ${res.status}`);
  const gz = Buffer.from(await res.arrayBuffer());
  if (createHash("sha256").update(gz).digest("hex") !== file.sha256) throw new Error(`${file.fileName}: wrong checksum`);
  writeFileSync(dest, gunzipSync(gz));
}

if (app) {
  const job = (id, language) => ({
    command: "transcribe",
    requestId: id,
    jobId: id,
    generation: 1,
    audioPath: join(root, "tests/fixtures/hello.wav"),
    options: {
      packs: [{ path: join(folder, pack.fileName), languages: pack.languages }],
      vad: join(folder, "silero_vad.onnx"),
      detector: join(folder, "tinylid.bin"),
      language,
      hints: "",
    },
  });
  const input = [job("known", "en"), job("detected", null)].map((j) => JSON.stringify(j) + "\n").join("");
  const run = spawnSync(app, ["--tinyasr-worker"], { input, encoding: "utf8", timeout: 120_000 });
  const results = (run.stdout ?? "").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.type !== "progress");
  for (const r of results) console.log(r.requestId, r.result?.language, `${r.result?.recognitionSeconds?.toFixed(2)} s`, r.result?.text ?? r.error);
  const ok = run.status === 0 && results.length === 2 && results.every((r) => r.ok && r.result.language === "en" && /hello/i.test(r.result.text));
  if (!ok) throw new Error(`TinyASR failed (exit ${run.status}, ${run.signal ?? run.error ?? "no signal"}): ${run.stderr}`);
}
