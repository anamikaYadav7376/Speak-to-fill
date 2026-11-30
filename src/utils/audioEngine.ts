declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

// AudioWorklet that resamples any hardware sampleRate down to 16 kHz, 16-bit mono PCM
// and emits ~32 ms chunks (512 samples @ 16 kHz).
const PCM_CAPTURE_WORKLET_CODE = `
class Pcm16kCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.ratio = sampleRate / this.targetRate;
    this.chunkSamples = 512; // 32ms at 16kHz
    this.output = new Int16Array(this.chunkSamples);
    this.outIndex = 0;
    this.phase = 0;
    this.prevSample = 0;
    this.hasPrev = false;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }
    const channel = input[0];

    if (!this.hasPrev) {
      this.prevSample = channel[0];
      this.hasPrev = true;
    }

    while (this.phase < channel.length) {
      const idx = Math.floor(this.phase);
      const frac = this.phase - idx;
      const s0 = idx === 0 ? this.prevSample : channel[idx - 1];
      const s1 = channel[idx];
      const sample = s0 + (s1 - s0) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.output[this.outIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

      if (this.outIndex >= this.chunkSamples) {
        const buffer = this.output.buffer.slice(0);
        this.port.postMessage(buffer, [buffer]);
        this.outIndex = 0;
      }

      this.phase += this.ratio;
    }

    this.phase -= channel.length;
    this.prevSample = channel[channel.length - 1];
    return true;
  }
}

registerProcessor('pcm-16k-capture', Pcm16kCaptureProcessor);
`;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface LiveAudioCallbacks {
  onMicPcmBase64: (base64: string) => void;
  onPlaybackActiveChange: (isPlaying: boolean) => void;
}

export class LiveAudioEngine {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGain: GainNode | null = null;
  private workletUrl: string | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private muted = false;
  private isPlaying = false;
  private callbacks: LiveAudioCallbacks;

  constructor(callbacks: LiveAudioCallbacks) {
    this.callbacks = callbacks;
  }

  public async initPlayback(): Promise<void> {
    const AudioCtx = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }

    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      this.outputCtx = new AudioCtx({ sampleRate: 24000 });
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }
  }

  public async startMic(): Promise<void> {
    await this.initPlayback();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone API unavailable');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    this.mediaStream = stream;

    const AudioCtx = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API unavailable');
    }

    const inputCtx = new AudioCtx({ sampleRate: 16000 });
    this.inputCtx = inputCtx;
    if (inputCtx.state === 'suspended') {
      await inputCtx.resume();
    }

    const blob = new Blob([PCM_CAPTURE_WORKLET_CODE], {
      type: 'application/javascript',
    });
    const url = URL.createObjectURL(blob);
    this.workletUrl = url;

    await inputCtx.audioWorklet.addModule(url);

    const sourceNode = inputCtx.createMediaStreamSource(stream);
    const workletNode = new AudioWorkletNode(inputCtx, 'pcm-16k-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
    });
    const silentGain = inputCtx.createGain();
    silentGain.gain.value = 0;

    workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      if (this.muted) return;
      if (event.data instanceof ArrayBuffer) {
        const base64 = arrayBufferToBase64(event.data);
        this.callbacks.onMicPcmBase64(base64);
      }
    };

    sourceNode.connect(workletNode);
    workletNode.connect(silentGain);
    silentGain.connect(inputCtx.destination);

    this.sourceNode = sourceNode;
    this.workletNode = workletNode;
    this.silentGain = silentGain;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mediaStream) {
      for (const track of this.mediaStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  public enqueuePcm24kBase64(base64: string): void {
    const ctx = this.outputCtx;
    if (!ctx || ctx.state === 'closed') return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const bytes = base64ToUint8Array(base64);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const buffer = ctx.createBuffer(1, sampleCount, 24000);
    const channelData = buffer.getChannelData(0);
    const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
    for (let i = 0; i < sampleCount; i += 1) {
      channelData[i] = view.getInt16(i * 2, true) / 32768;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startTime + buffer.duration;

    this.activeSources.add(source);
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.callbacks.onPlaybackActiveChange(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect error
      }
      if (this.activeSources.size === 0 && this.isPlaying) {
        this.isPlaying = false;
        this.nextStartTime = 0;
        this.callbacks.onPlaybackActiveChange(false);
      }
    };

    try {
      source.start(startTime);
    } catch {
      this.activeSources.delete(source);
    }
  }

  public interruptPlayback(): void {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore already stopped source
      }
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.isPlaying) {
      this.isPlaying = false;
      this.callbacks.onPlaybackActiveChange(false);
    }
  }

  public dispose(): void {
    this.interruptPlayback();

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // Ignore
      }
      this.workletNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }

    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // Ignore
      }
      this.silentGain = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }

    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
  }
}
