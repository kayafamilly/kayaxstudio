class VibeTestMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameLength = Math.round(sampleRate * 0.03);
    this.buffer = new Float32Array(this.frameLength);
    this.offset = 0;
  }

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (let i = 0; i < samples.length; i += 1) {
      this.buffer[this.offset++] = samples[i];
      if (this.offset === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(this.frameLength);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor("vibetest-mic", VibeTestMicProcessor);
