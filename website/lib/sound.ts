import { graphicsKey, soundOn } from "./day";
import type { PerspectiveCamera } from "three";

// The mixer exists only while a single seat view has opted in. Never
// request microphone permission or send a gate name to an online voice.
export function stadiumSound(signal: AbortSignal) {
  let context: AudioContext | undefined;
  let pan: StereoPannerNode | undefined, filter: BiquadFilterNode | undefined;
  let announcement: SpeechSynthesisUtterance | undefined;
  function stop() {
    if (announcement && window.speechSynthesis?.speaking)
      window.speechSynthesis.cancel();
    announcement = undefined;
    void context?.close();
    context = pan = filter = undefined;
  }
  function start() {
    try {
      mix();
    } catch {
      stop();
    }
  }
  function mix() {
    if (!soundOn()) return stop();
    if (context || !window.AudioContext) return;
    const ctx = (context = new AudioContext());
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(0.13, ctx.currentTime + 1);
    pan = ctx.createStereoPanner();
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 3600;
    filter.connect(pan).connect(bus).connect(ctx.destination);
    // A diffuse stereo bed with a slow swell and a syncopated terrace chant.
    const bed = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = bed.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / ctx.sampleRate;
        low = 0.88 * low + 0.12 * (2 * Math.random() - 1);
        const beat = Math.floor(t * 2),
          envelope = Math.sin(2 * Math.PI * t) ** 2;
        const note = [148, 148, 176, 0, 166, 148, 132, 0][beat % 8];
        const vowel = note
          ? Math.sin(2 * Math.PI * note * t) +
            0.36 * Math.sin(4 * Math.PI * note * t)
          : 0;
        const offset = t % 0.5;
        const drum =
          beat % 4 === 0 || beat % 4 === 2
            ? 0.34 *
              Math.sin(
                2 * Math.PI * (69 + 52 * Math.exp(-offset * 24)) * offset,
              ) *
              Math.exp(-offset * 14)
            : 0.17 * (Math.random() * 2 - 1) * Math.exp(-offset * 22);
        data[i] =
          drum +
          low * (1.1 + 0.36 * Math.sin(Math.PI * 0.5 * t)) +
          envelope *
            (0.039 * vowel + 0.065 * low) *
            Math.sin((Math.PI * t) / 8) ** 2;
      }
    }
    const loop = ctx.createBufferSource();
    loop.buffer = bed;
    loop.loop = true;
    loop.connect(filter);
    loop.start();
    void ctx.resume().catch(() => {});
  }
  function suspend() {
    if (document.hidden) void context?.suspend();
    else void context?.resume();
  }
  window.addEventListener(graphicsKey, start, { signal });
  // Browsers may suspend the audio context until the next direct gesture.
  const resume = () => {
    if (context?.state === "suspended") void context.resume().catch(() => {});
  };
  window.addEventListener("pointerdown", resume, { signal });
  window.addEventListener("keydown", resume, { signal });
  document.addEventListener("visibilitychange", suspend, { signal });
  signal.addEventListener("abort", stop, { once: true });
  start();
  return {
    announce(gate: string) {
      if (!context || !window.speechSynthesis || speechSynthesis.speaking)
        return;
      const lang = document.documentElement.lang || "en";
      const voice = speechSynthesis
        .getVoices()
        .find((v) => v.localService && v.lang.startsWith(lang));
      if (!voice) return;
      const prompt =
        lang === "fr"
          ? "Bienvenue. Porte "
          : lang === "ar"
            ? "مرحبا بكم. البوابة "
            : "Welcome. Gate ";
      const line = (announcement = new SpeechSynthesisUtterance(
        prompt + gate.replace(/-/g, " "),
      ));
      line.voice = voice;
      line.volume = 0.45;
      line.rate = 0.94;
      line.onend = line.onerror = () => {
        if (line === announcement) announcement = undefined;
      };
      speechSynthesis.speak(line);
    },
    update(cam: PerspectiveCamera, inside: boolean) {
      if (!context || !pan || !filter) return;
      const { x, y } = cam.position;
      const e = cam.matrixWorld.elements;
      const side = -(x * e[0] + y * e[1]) / Math.max(1, Math.hypot(x, y));
      pan.pan.setTargetAtTime(side * 0.62, context.currentTime, 0.12);
      filter.frequency.setTargetAtTime(
        inside ? 630 : 3700,
        context.currentTime,
        0.28,
      );
    },
  };
}
