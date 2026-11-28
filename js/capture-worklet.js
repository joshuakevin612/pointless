// AudioWorklet: collects the shared tab's sound (already 16 kHz mono, because the
// AudioContext runs at 16 kHz with one channel mixed down) into blocks of 0.25 s and
// posts each block to the page. Nothing is played back here.

const BLOCK = 4000; // 0.25 s at 16 kHz

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BLOCK);
    this.len = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input.length) return true;
    const n = input[0].length;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let ch = 0; ch < input.length; ch++) v += input[ch][i];
      this.buf[this.len++] = v / input.length;
      if (this.len === BLOCK) {
        this.port.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(BLOCK);
        this.len = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture-processor', CaptureProcessor);
