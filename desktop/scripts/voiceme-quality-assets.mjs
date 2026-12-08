import { execFileSync } from "node:child_process";
import { copyFile, mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { downloadVerified, fileDigest, matchesAsset, qualityFiles } from "../engine/voiceme-assets.mjs";

const desktop = fileURLToPath(new URL("..", import.meta.url));
export const voiceQualitySource = () => resolve(process.env.KAYAX_VOICEME_QUALITY_DIR || join(desktop, ".local", "voiceme-quality"));
const whisperRevision = "96ec4d9823e9d0211944172da35f9f29134af990";
const sonicRevision = "b93885dcb70aae50c6f76b0fe4e0868f029a077e";
const model = {
  size: 59707625, sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
  url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/f281eb45af861ab5e5297d23694b7d46e090c02c/ggml-base-q5_1.bin",
};
const sources = {
  "whisper-source.zip": {
    size: 11390676, sha256: "b11e0931fc90e3186c196f2fb3845a8018a8335db8e31fd03c559adb2bbce084",
    url: "https://codeload.github.com/ggml-org/whisper.cpp/zip/" + whisperRevision,
  },
  "sonic.c": { size: 44899, sha256: "4a21d8086f844e3e68cb4f85961623a69d35da8ca93cf6ea704ccd125e64eaf5" },
  "sonic.h": { size: 13465, sha256: "a2fc087b68c25141e2fb7ab56e71b111bee79cf311fcc850d492eb574c0eeffe" },
  "sonic-license.txt": { size: 11358, sha256: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30" },
  "ggml-base-q5_1.bin": model,
};

export async function describeVoiceQuality() {
  const folder = voiceQualitySource();
  if (!(await matchesAsset(join(folder, "ggml-base-q5_1.bin"), model))) {
    throw new Error("Provision the official VoiceMe verification assets with npm run voiceme:quality.");
  }
  const entries = await Promise.all(Object.entries(qualityFiles).map(async ([name, limit]) => {
    const path = join(folder, name);
    const info = await stat(path);
    if (!info.isFile() || !info.size || info.size > limit) throw new Error("Invalid VoiceMe verification asset: " + name);
    return [name, { size: info.size, sha256: await fileDigest(path) }];
  }));
  return Object.fromEntries(entries);
}

async function prepare() {
  const folder = voiceQualitySource();
  await mkdir(folder, { recursive: true });
  await Promise.all(Object.entries(sources).map(async ([name, descriptor]) => {
    const target = join(folder, name);
    const upstream = name === "sonic-license.txt" ? "LICENSE" : name;
    const url = descriptor.url || "https://raw.githubusercontent.com/waywardgeek/sonic/" + sonicRevision + "/" + upstream;
    if (!(await matchesAsset(target, descriptor))) {
      await downloadVerified(url, target, AbortSignal.timeout(300_000), descriptor, undefined, "follow");
    }
  }));
  const source = join(folder, "whisper.cpp-" + whisperRevision);
  const build = join(folder, "whisper-cpu-static");
  const options = { cwd: folder, stdio: "inherit", windowsHide: true };
  const cmake = process.env.KAYAX_VOICEME_CMAKE || "cmake";
  const tar = join(process.env.SystemRoot || "C:/Windows", "System32", "tar.exe");
  execFileSync(tar, ["-xf", "whisper-source.zip"], options);
  execFileSync(cmake, ["-S", source, "-B", build, "-G", "Visual Studio 17 2022", "-A", "x64",
    "-DBUILD_SHARED_LIBS=OFF", "-DGGML_OPENMP=OFF", "-DGGML_NATIVE=OFF", "-DGGML_AVX2=ON", "-DGGML_AVX512=OFF",
    "-DCMAKE_POLICY_DEFAULT_CMP0091=NEW", "-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded",
    "-DWHISPER_BUILD_TESTS=OFF", "-DWHISPER_BUILD_EXAMPLES=ON", "-DWHISPER_BUILD_SERVER=OFF"], options);
  execFileSync(cmake, ["--build", build, "--config", "Release", "--target", "whisper-cli", "--parallel", "6"], options);
  const compiled = join(build, "bin", "Release", "whisper-cli.exe");
  await copyFile(compiled, join(folder, "whisper-cli.exe"));
  await copyFile(join(source, "LICENSE"), join(folder, "whisper-license.txt"));
  const tempoBuild = join(folder, "tempo-cpu-static");
  execFileSync(cmake, ["-S", join(desktop, "scripts", "voiceme-native"), "-B", tempoBuild,
    "-G", "Visual Studio 17 2022", "-A", "x64", "-DSONIC_SOURCE:PATH=" + folder.replaceAll("\\", "/")], options);
  execFileSync(cmake, ["--build", tempoBuild, "--config", "Release", "--target", "voiceme-tempo"], options);
  await copyFile(join(tempoBuild, "Release", "voiceme-tempo.exe"), join(folder, "voiceme-tempo.exe"));
  console.log("Prepared VoiceMe quality assets in " + folder);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await prepare();
