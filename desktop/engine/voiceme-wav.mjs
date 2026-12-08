const sampleRate = 24000;

function waveData(wav) {
  if (wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF" ||
      wav.toString("ascii", 8, 12) !== "WAVE" || wav.readUInt32LE(4) !== wav.length - 8) throw new Error("INVALID_AUDIO");
  let bytesPerSample = 0;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const name = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (size > wav.length - start) break;
    if (name === "fmt " && size >= 16) {
      const format = wav.readUInt16LE(start);
      const bits = wav.readUInt16LE(start + 14);
      if (wav.readUInt16LE(start + 2) !== 1 || wav.readUInt32LE(start + 4) !== sampleRate ||
          !((format === 1 && bits === 16) || (format === 3 && bits === 32))) break;
      bytesPerSample = bits / 8;
    }
    if (name === "data" && bytesPerSample && size > 0 && size % bytesPerSample === 0) {
      return { bytesPerSample, data: wav.subarray(start, start + size) };
    }
    offset = start + size + size % 2;
  }
  throw new Error("INVALID_AUDIO");
}

export function wavDuration(wav) {
  const { data, bytesPerSample } = waveData(wav);
  return data.length / (sampleRate * bytesPerSample);
}

export function pcm16(wav) {
  const { data, bytesPerSample } = waveData(wav);
  if (bytesPerSample === 2) return data;
  const pcm = Buffer.alloc(data.length / 2);
  for (let offset = 0; offset < data.length; offset += 4) {
    const sample = data.readFloatLE(offset);
    if (!Number.isFinite(sample)) throw new Error("INVALID_AUDIO");
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), offset / 2);
  }
  return pcm;
}

export function encodeWav(pcm, rate = sampleRate) {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function trimEdges(pcm) {
  const frameBytes = 480;
  const samples = [];
  for (let offset = 0; offset < pcm.length; offset += frameBytes) {
    const stop = Math.min(offset + frameBytes, pcm.length);
    let energy = 0;
    for (let index = offset; index < stop; index += 2) energy += pcm.readInt16LE(index) ** 2;
    samples.push(energy / ((stop - offset) / 2) >= 100 ** 2);
  }
  const first = samples.indexOf(true);
  if (first < 0) return null;
  const last = samples.lastIndexOf(true);
  const start = Math.max(0, first - 6) * frameBytes;
  const end = Math.min(pcm.length, (last + 9) * frameBytes);
  return pcm.subarray(start, end);
}

// The verifier expects 16 kHz mono. Use a low-pass filter before decimating 24 kHz by 3:2.
const taps = [0, 0.5].map((phase) => {
  const weights = Array.from({ length: 25 }, (_, index) => {
    const step = index - 12 - phase;
    const x = 0.6 * step;
    const window = 0.5 + 0.5 * Math.cos(Math.PI * step / 13);
    return window * (x === 0 ? 0.6 : Math.sin(Math.PI * x) / (Math.PI * step));
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
});

export function verificationWav(pcm) {
  const length = pcm.length / 2;
  const result = Buffer.alloc(Math.floor(length * 2 / 3) * 2);
  for (let i = 0; i < result.length / 2; i++) {
    const source = Math.floor(i * 1.5);
    const weights = taps[i % 2];
    let sample = 0;
    for (let j = Math.max(0, 12 - source); j < Math.min(weights.length, length + 12 - source); j++) {
      sample += weights[j] * pcm.readInt16LE((source + j - 12) * 2);
    }
    result.writeInt16LE(Math.round(Math.max(-32768, Math.min(32767, sample))), i * 2);
  }
  return encodeWav(result, 16000);
}
