// Every sound is synthesised with WebAudio: no audio files, no network. The
// music is a quiet bass-and-arp loop scheduled a bar ahead; every effect is a
// short oscillator or filtered-noise burst. Nothing here throws when audio is
// unavailable (headless runs, muted tabs): every call guards on the context.

const MUSIC_BAR = 0.46; // seconds per eighth note at the loop's pace
const BASS_LINE = [55, 0, 55, 65.41, 55, 0, 49, 58.27, 55, 0, 55, 65.41, 82.41, 0, 73.42, 65.41];
const ARP_LINE = [220, 261.63, 329.63, 440, 329.63, 261.63, 220, 196, 220, 261.63, 329.63, 392, 329.63, 261.63, 246.94, 220];

export function createAudio() {
  let context = null;
  let master = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = 0;
  let nextNoteTime = 0;
  let step = 0;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') void context.resume();
      return true;
    }
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      musicGain = context.createGain();
      musicGain.gain.value = 0.16;
      musicGain.connect(master);
      nextNoteTime = context.currentTime + 0.1;
      musicTimer = window.setInterval(scheduleMusic, 120);
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  function tone(at, frequency, duration, type, volume, slideTo) {
    if (!context) return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, frequency), at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + duration);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  function noise(at, duration, volume, filterFrequency) {
    if (!context) return;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFrequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(at);
  }

  function scheduleMusic() {
    if (!context || muted) return;
    while (nextNoteTime < context.currentTime + 0.35) {
      const bass = BASS_LINE[step % BASS_LINE.length];
      const arp = ARP_LINE[step % ARP_LINE.length];
      if (bass) {
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = 'triangle';
        osc.frequency.value = bass;
        gain.gain.setValueAtTime(0.5, nextNoteTime);
        gain.gain.exponentialRampToValueAtTime(0.001, nextNoteTime + MUSIC_BAR * 0.95);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(nextNoteTime);
        osc.stop(nextNoteTime + MUSIC_BAR);
      }
      if (step % 2 === 0 && arp) {
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = 'sine';
        osc.frequency.value = arp * 2;
        gain.gain.setValueAtTime(0.12, nextNoteTime);
        gain.gain.exponentialRampToValueAtTime(0.001, nextNoteTime + MUSIC_BAR * 0.5);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(nextNoteTime);
        osc.stop(nextNoteTime + MUSIC_BAR * 0.6);
      }
      nextNoteTime += MUSIC_BAR;
      step += 1;
    }
  }

  function now() {
    return context ? context.currentTime : 0;
  }

  return {
    /** Call from the first user gesture; safe to call any time. */
    unlock() {
      ensure();
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    shoot() {
      if (!context || muted) return;
      tone(now(), 720 + Math.random() * 120, 0.07, 'square', 0.10, 320);
    },
    boom(size) {
      if (!context || muted) return;
      const at = now();
      noise(at, 0.28 + size * 0.08, 0.32, 900 + size * 300);
      tone(at, 130, 0.25 + size * 0.06, 'sawtooth', 0.16, 42);
    },
    pickup(combo) {
      if (!context || muted) return;
      const at = now();
      const base = 620 * Math.pow(1.059, Math.min(combo, 24));
      tone(at, base, 0.09, 'sine', 0.16);
      tone(at + 0.06, base * 1.5, 0.12, 'sine', 0.14);
    },
    hit() {
      if (!context || muted) return;
      const at = now();
      noise(at, 0.4, 0.4, 500);
      tone(at, 220, 0.4, 'sawtooth', 0.22, 55);
    },
    dash() {
      if (!context || muted) return;
      const at = now();
      noise(at, 0.18, 0.18, 2400);
      tone(at, 300, 0.16, 'sine', 0.12, 900);
    },
    overdrive() {
      if (!context || muted) return;
      const at = now();
      [660, 880, 1108.7].forEach((f, i) => tone(at + i * 0.07, f, 0.14, 'square', 0.12));
    },
    graze() {
      if (!context || muted) return;
      tone(now(), 1567.98, 0.06, 'sine', 0.1);
    },
    boss() {
      if (!context || muted) return;
      const at = now();
      noise(at, 0.7, 0.3, 300);
      tone(at, 90, 0.7, 'sawtooth', 0.22, 38);
      tone(at + 0.1, 65.41, 0.6, 'triangle', 0.2, 49);
    },
    powerup() {
      if (!context || muted) return;
      const at = now();
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(at + i * 0.06, f, 0.14, 'square', 0.1));
    },
    wave() {
      if (!context || muted) return;
      const at = now();
      tone(at, 196, 0.16, 'triangle', 0.2);
      tone(at + 0.14, 294, 0.16, 'triangle', 0.2);
      tone(at + 0.28, 392, 0.3, 'triangle', 0.22);
    },
    clear() {
      if (!context || muted) return;
      const at = now();
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(at + i * 0.09, f, 0.22, 'triangle', 0.16));
    },
    gameOver() {
      if (!context || muted) return;
      const at = now();
      [392, 311.13, 233.08, 174.61].forEach((f, i) => tone(at + i * 0.22, f, 0.4, 'triangle', 0.18));
    },
    click() {
      if (!context || muted) return;
      tone(now(), 880, 0.05, 'sine', 0.12);
    },
  };
}
