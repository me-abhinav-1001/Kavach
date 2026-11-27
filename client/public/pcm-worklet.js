/**
 * AudioWorklet: microphone (usually 44.1/48 kHz float) → 16 kHz mono PCM16, posted in
 * 100 ms frames (1,600 samples) together with a 0–1 level for the live waveform.
 * Runs on the audio rendering thread, so capture never stutters with the UI.
 */
const TARGET_RATE = 16000;
const FRAME_SAMPLES = 1600; // 100 ms at 16 kHz — the chunk size Sarvam recommends

class Pcm16Downsampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_RATE;
    this.position = 0; // fractional read position into the incoming stream
    this.carry = new Float32Array(0);
    this.frame = new Int16Array(FRAME_SAMPLES);
    this.filled = 0;
    this.peak = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    // Continue from where the previous block left off.
    const input = new Float32Array(this.carry.length + channel.length);
    input.set(this.carry);
    input.set(channel, this.carry.length);

    while (this.position + this.ratio <= input.length) {
      // Average the source samples that fall into this output sample (simple anti-aliasing).
      const start = Math.floor(this.position);
      const end = Math.min(input.length, Math.floor(this.position + this.ratio));
      let sum = 0;
      for (let i = start; i < end; i += 1) sum += input[i];
      const value = end > start ? sum / (end - start) : input[start];
      const clamped = Math.max(-1, Math.min(1, value));
      this.peak = Math.max(this.peak, Math.abs(clamped));
      this.frame[this.filled++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      this.position += this.ratio;

      if (this.filled === FRAME_SAMPLES) {
        const out = this.frame.slice(0);
        this.port.postMessage({ pcm: out.buffer, level: Math.min(1, this.peak * 1.6) }, [out.buffer]);
        this.filled = 0;
        this.peak = 0;
      }
    }

    const consumed = Math.floor(this.position);
    this.carry = input.slice(consumed);
    this.position -= consumed;
    return true;
  }
}

registerProcessor('pcm16-downsampler', Pcm16Downsampler);
