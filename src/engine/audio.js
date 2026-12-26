/**
 * Deterministic Web Audio Rhythm Engine + Uploaded Audio Waveform & Beat Peak Analyzer.
 * Supports built-in procedural tracks (so every film plays with crisp audio out of the box)
 * as well as user-uploaded MP3/WAV tracks with real waveform & heavy-beat detection.
 */

export const SYNTH_TRACKS = [
  { id: 'editorial', name: '极简节拍 (Editorial Pulse)', bpm: 120 },
  { id: 'kinetic', name: '重拍快剪 (Kinetic Snare)', bpm: 128 },
  { id: 'cinema', name: '电影氛围 (Cinema Sub)', bpm: 96 },
  { id: 'silent', name: '静音无音轨 (Silent)', bpm: 120 },
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.customBuffer = null;
    this.customName = '';
    this.trackId = 'editorial';
    this.bpm = 120;
    this.muted = false;
    this.volume = 0.72;
    this.activeSource = null;
    this.gainNode = null;
    this.waveform = [];
    this.beatFrames = [];
    this.lastTriggeredBeat = -1;
  }

  ensureContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = this.muted ? 0 : this.volume;
        this.gainNode.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.gainNode) {
      this.gainNode.gain.value = muted ? 0 : this.volume;
    }
  }

  setSynthTrack(trackId, totalFrames, fps = 24) {
    this.customBuffer = null;
    this.customName = '';
    this.trackId = trackId;
    const preset = SYNTH_TRACKS.find((t) => t.id === trackId) || SYNTH_TRACKS[0];
    this.bpm = preset.bpm;
    this.computeSynthWaveform(totalFrames, fps);
  }

  /**
   * Decode user-uploaded audio file and detect waveform envelope + beat frames.
   */
  async loadFile(file, totalFrames, fps = 24) {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    this.customBuffer = audioBuffer;
    this.customName = file.name;
    this.trackId = 'custom';
    this.analyzeAudioBuffer(audioBuffer, totalFrames, fps);
    return {
      name: file.name,
      duration: audioBuffer.duration,
      beatFrames: this.beatFrames,
      waveform: this.waveform,
    };
  }

  analyzeAudioBuffer(buffer, totalFrames, fps = 24) {
    const data = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const bins = Math.max(48, Math.min(240, totalFrames));
    const durationSec = totalFrames / fps;
    const maxSamples = Math.min(data.length, Math.floor(durationSec * sr));
    const step = Math.max(1, Math.floor(maxSamples / bins));

    const peaks = [];
    for (let i = 0; i < bins; i++) {
      let sum = 0;
      const start = i * step;
      const end = Math.min(maxSamples, start + step);
      for (let j = start; j < end; j += 4) {
        sum += Math.abs(data[j]);
      }
      const count = Math.max(1, (end - start) / 4);
      peaks.push(sum / count);
    }

    const maxPeak = Math.max(...peaks, 0.001);
    this.waveform = peaks.map((p) => p / maxPeak);

    // Simple energy onset detector for beat markers
    const beats = [];
    const avg = this.waveform.reduce((a, b) => a + b, 0) / Math.max(1, this.waveform.length);
    const threshold = Math.max(0.45, avg * 1.42);
    const minBeatGap = Math.max(4, Math.round(fps / 3));
    let lastBeatFrame = -minBeatGap;
    for (let i = 1; i < this.waveform.length - 1; i++) {
      const v = this.waveform[i];
      if (v > threshold && v >= this.waveform[i - 1] && v >= this.waveform[i + 1]) {
        const frame = Math.round((i / this.waveform.length) * totalFrames);
        if (frame - lastBeatFrame >= minBeatGap) {
          beats.push(frame);
          lastBeatFrame = frame;
        }
      }
    }
    this.beatFrames = beats;
  }

  computeSynthWaveform(totalFrames, fps = 24) {
    const bins = Math.max(48, Math.min(240, totalFrames));
    const beatsPerSec = this.bpm / 60;
    const framesPerBeat = fps / beatsPerSec;
    const beats = [];
    for (let f = 0; f < totalFrames; f += framesPerBeat) {
      beats.push(Math.round(f));
    }
    this.beatFrames = this.trackId === 'silent' ? [] : beats;

    this.waveform = Array.from({ length: bins }, (_, idx) => {
      if (this.trackId === 'silent') return 0.04;
      const f = (idx / bins) * totalFrames;
      const phase = (f % framesPerBeat) / framesPerBeat;
      const beatIndex = Math.floor(f / framesPerBeat);
      const isHeavy = beatIndex % 4 === 0;
      const decay = Math.exp(-phase * (isHeavy ? 4.2 : 6.0));
      const base = this.trackId === 'cinema' ? 0.22 : 0.1;
      return Math.min(1, base + decay * (isHeavy ? 0.88 : 0.56));
    });
  }

  startPlayback(startFrame, fps = 24) {
    this.stopPlayback();
    this.lastTriggeredBeat = -1;
    if (this.muted || this.trackId === 'silent') return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.customBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.customBuffer;
      src.connect(this.gainNode);
      const offsetSec = Math.min(this.customBuffer.duration - 0.05, Math.max(0, startFrame / fps));
      src.start(0, offsetSec);
      this.activeSource = src;
    }
  }

  stopPlayback() {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // ignore if already ended
      }
      this.activeSource = null;
    }
    this.lastTriggeredBeat = -1;
  }

  /**
   * Trigger procedural percussion hits synchronized to frame index during playback.
   */
  tickFrame(frame, fps = 24) {
    if (this.muted || this.customBuffer || this.trackId === 'silent') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const framesPerBeat = fps / (this.bpm / 60);
    const beatNum = Math.floor(frame / framesPerBeat);
    if (beatNum !== this.lastTriggeredBeat) {
      this.lastTriggeredBeat = beatNum;
      this.playBeatHit(beatNum);
    }
  }

  playBeatHit(beatNum, destination = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    const out = destination || this.gainNode;
    const now = ctx.currentTime;
    const isDownbeat = beatNum % 4 === 0;
    const isSnare = beatNum % 4 === 2;

    if (this.trackId === 'cinema') {
      // Deep warm sub pulse + subtle shimmer
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isDownbeat ? 65 : 52, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.35);
      gain.gain.setValueAtTime(isDownbeat ? 0.55 : 0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.42);
      return;
    }

    // Crisp kick / click for editorial & kinetic presets
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSnare && this.trackId === 'kinetic' ? 'triangle' : 'sine';
    const startFreq = isDownbeat ? 150 : isSnare ? 240 : 110;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(isDownbeat ? 0.65 : isSnare ? 0.4 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.15);

    // Subtle high tick
    const hi = ctx.createOscillator();
    const hiGain = ctx.createGain();
    hi.type = 'square';
    hi.frequency.setValueAtTime(isDownbeat ? 1280 : 880, now);
    hiGain.gain.setValueAtTime(0.045, now);
    hiGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.03);
    hi.connect(hiGain);
    hiGain.connect(out);
    hi.start(now);
    hi.stop(now + 0.035);
  }
}
