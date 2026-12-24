/**
 * NoelAudioPlayer:
 * - Hỗ trợ phát file nhạc .mp3/.m4a/.wav/.ogg từ máy người dùng, từ thư mục music/, hoặc từ URL.
 * - Tích hợp sẵn Hộp Nhạc Giáng Sinh (Web Audio API Music Box) siêu êm dịu khi chưa chèn file nhạc riêng.
 */
(function (global) {
  "use strict";

  // Note frequency helper (MIDI -> Hz)
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Dreamy Christmas Music Box medley: "We Wish You a Merry Christmas" + "Silent Night"
  // Format: [melodyMidi, harmonyMidi (or null), durationBeats]
  const MUSIC_BOX_SCORE = [
    // --- We Wish You a Merry Christmas (warm, slow lullaby tempo) ---
    [62, 50, 1.0],
    [67, 55, 1.0], [67, null, 0.5], [69, null, 0.5], [67, null, 0.5], [66, null, 0.5],
    [64, 52, 1.0], [64, null, 1.0], [64, null, 1.0],
    [69, 57, 1.0], [69, null, 0.5], [71, null, 0.5], [69, null, 0.5], [67, null, 0.5],
    [66, 54, 1.0], [62, null, 1.0], [62, null, 1.0],
    [71, 59, 1.0], [71, null, 0.5], [72, null, 0.5], [71, null, 0.5], [69, null, 0.5],
    [67, 55, 1.0], [64, 52, 1.0], [62, null, 0.5], [62, null, 0.5],
    [64, 57, 1.0], [69, 54, 1.0], [66, 50, 1.0],
    [67, 55, 2.5], [null, null, 0.5],

    // --- Silent Night (soft high music-box register) ---
    [67, 55, 1.5], [69, null, 0.5], [67, null, 1.0],
    [64, 52, 3.0],
    [67, 55, 1.5], [69, null, 0.5], [67, null, 1.0],
    [64, 52, 3.0],
    [74, 59, 2.0], [74, null, 1.0],
    [71, 55, 3.0],
    [72, 60, 2.0], [72, null, 1.0],
    [67, 55, 3.0],
    [69, 57, 2.0], [69, null, 1.0],
    [72, 60, 1.5], [71, null, 0.5], [69, null, 1.0],
    [67, 55, 1.5], [69, null, 0.5], [67, null, 1.0],
    [64, 52, 3.0],
    [74, 59, 2.0], [74, null, 1.0],
    [77, 62, 1.5], [74, null, 0.5], [71, null, 1.0],
    [72, 60, 3.0], [76, 64, 3.0],
    [72, 60, 1.5], [67, null, 0.5], [64, null, 1.0],
    [67, 55, 1.5], [65, 53, 0.5], [62, 50, 1.0],
    [60, 48, 4.0], [null, null, 1.0]
  ];

  class NoelAudioPlayer {
    constructor(options) {
      this.volume = typeof options.volume === "number" ? options.volume : 0.7;
      this.onStateChange = options.onStateChange || function () {};
      this.onError = options.onError || function () {};

      this.mode = "synth"; // "file" | "synth"
      this.isPlaying = false;
      this.title = options.title || "Christmas Music Box";
      this.objectUrl = null;
      this.customUrl = "";

      // HTMLAudioElement for custom MP3/M4A/WAV/URL
      this.audioEl = new Audio();
      this.audioEl.loop = true;
      this.audioEl.preload = "auto";
      this.audioEl.volume = this.volume;

      this.audioEl.addEventListener("error", () => {
        if (this.mode === "file") {
          this.onError("Không thể phát file/link nhạc này — đã tự động chuyển về Hộp Nhạc Giáng Sinh.");
          this.useBuiltinSynth(this.isPlaying);
        }
      });

      // Web Audio Music Box state
      this.ctx = null;
      this.masterGain = null;
      this.delayNode = null;
      this.synthTimer = null;
      this.noteIndex = 0;

      if (options.musicUrl && options.musicUrl.trim()) {
        this.setMusicUrl(options.musicUrl.trim(), options.title);
      }
    }

    initAudioContext() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume();
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.42;

      // Soft stereo-like dreamy echo for snow-globe music box atmosphere
      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.28;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.26;
      const wetFilter = this.ctx.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 2600;

      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.delayNode);
      this.delayNode.connect(wetFilter);
      wetFilter.connect(feedback);
      feedback.connect(this.delayNode);
      wetFilter.connect(this.ctx.destination);
    }

    playMusicBoxTone(midi, gainScale, delaySec) {
      if (!this.ctx || !this.masterGain || midi == null) return;
      const now = this.ctx.currentTime + (delaySec || 0);
      const freq = midiToFreq(midi);

      // Fundamental warm sine
      const osc1 = this.ctx.createOscillator();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq, now);

      // Delicate bell overtone (2x octave + slight shimmer)
      const osc2 = this.ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2, now);

      const env1 = this.ctx.createGain();
      env1.gain.setValueAtTime(0.0001, now);
      env1.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.014);
      env1.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);

      const env2 = this.ctx.createGain();
      env2.gain.setValueAtTime(0.0001, now);
      env2.gain.exponentialRampToValueAtTime(0.065 * gainScale, now + 0.008);
      env2.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);

      osc1.connect(env1);
      osc2.connect(env2);
      env1.connect(this.masterGain);
      env2.connect(this.masterGain);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 2.3);
      osc2.stop(now + 0.85);
    }

    scheduleNextSynthNote() {
      if (!this.isPlaying || this.mode !== "synth") return;
      const entry = MUSIC_BOX_SCORE[this.noteIndex % MUSIC_BOX_SCORE.length];
      this.noteIndex = (this.noteIndex + 1) % MUSIC_BOX_SCORE.length;

      const [melody, harmony, beats] = entry;
      const beatMs = 460; // gentle romantic 130/2 -> ~65 BPM lullaby feel

      if (melody != null) {
        this.playMusicBoxTone(melody, 1.0, 0);
      }
      if (harmony != null) {
        this.playMusicBoxTone(harmony, 0.52, 0.015);
      }

      this.synthTimer = window.setTimeout(() => {
        this.scheduleNextSynthNote();
      }, beats * beatMs);
    }

    stopSynth() {
      if (this.synthTimer) {
        clearTimeout(this.synthTimer);
        this.synthTimer = null;
      }
    }

    setMusicFile(file, autoPlay) {
      if (!file) return;
      this.stopSynth();
      this.audioEl.pause();

      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
      }

      this.objectUrl = URL.createObjectURL(file);
      this.customUrl = "";
      this.audioEl.src = this.objectUrl;
      this.audioEl.currentTime = 0;
      this.mode = "file";

      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      this.title = cleanName || "Nhạc của bạn";

      if (autoPlay) {
        this.play();
      } else {
        this.emitState();
      }
    }

    setMusicUrl(url, customTitle, autoPlay) {
      if (!url) {
        this.useBuiltinSynth(autoPlay);
        return;
      }
      this.stopSynth();
      this.audioEl.pause();

      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
      }

      this.customUrl = url;
      this.audioEl.src = url;
      this.audioEl.currentTime = 0;
      this.mode = "file";

      if (customTitle && customTitle !== "Christmas Music Box") {
        this.title = customTitle;
      } else {
        try {
          const parts = decodeURIComponent(url.split("?")[0]).split("/");
          const fileName = parts[parts.length - 1] || "Nhạc Giáng Sinh";
          this.title = fileName.replace(/\.[^/.]+$/, "") || "Nhạc Giáng Sinh";
        } catch (e) {
          this.title = "Nhạc Giáng Sinh";
        }
      }

      if (autoPlay) {
        this.play();
      } else {
        this.emitState();
      }
    }

    useBuiltinSynth(autoPlay) {
      this.audioEl.pause();
      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
      }
      this.customUrl = "";
      this.mode = "synth";
      this.title = "Christmas Music Box";
      this.noteIndex = 0;

      if (autoPlay) {
        this.play();
      } else {
        this.isPlaying = false;
        this.stopSynth();
        this.emitState();
      }
    }

    async play() {
      this.isPlaying = true;
      if (this.mode === "file") {
        this.stopSynth();
        this.audioEl.volume = this.volume;
        try {
          await this.audioEl.play();
        } catch (err) {
          // If custom URL fails or is blocked, gracefully notify or fallback
          if (err && err.name !== "NotAllowedError") {
            this.useBuiltinSynth(true);
            return;
          }
          this.isPlaying = false;
        }
      } else {
        this.initAudioContext();
        this.stopSynth();
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.setValueAtTime(this.volume * 0.42, this.ctx.currentTime);
        }
        this.scheduleNextSynthNote();
      }
      this.emitState();
    }

    pause() {
      this.isPlaying = false;
      this.audioEl.pause();
      this.stopSynth();
      this.emitState();
    }

    toggle() {
      if (this.isPlaying) {
        this.pause();
      } else {
        this.play();
      }
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v) || 0));
      this.audioEl.volume = this.volume;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.volume * 0.42, this.ctx.currentTime, 0.04);
      }
    }

    getModeDescription() {
      if (this.mode === "file") {
        return "Đang dùng nhạc riêng: " + this.title;
      }
      return "Đang dùng: Hộp Nhạc Giáng Sinh (tích hợp sẵn)";
    }

    emitState() {
      this.onStateChange({
        isPlaying: this.isPlaying,
        mode: this.mode,
        title: this.title,
        volume: this.volume,
        description: this.getModeDescription()
      });
    }
  }

  global.NoelAudioPlayer = NoelAudioPlayer;
})(window);
