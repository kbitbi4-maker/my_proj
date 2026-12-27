/* ==================== ОБЩИЙ ЗВУК (WebAudio) ==================== */
// Звук без файлов: осцилляторы (tone/note) и шумовой «хруст» (noise). Контекст создаётся
// лениво при первом звуке (браузеры требуют жест пользователя). Наборы звуков (sfx) —
// в движках режимов: «ДИНО» (dino/js/audio.js) и «РОЛЕВАЯ» (rpg/js/core.js).
const AudioCore = (function () {
  let ac = null, muted = false;
  function ensure() {
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; }
    }
    if (ac && ac.state === 'suspended' && ac.resume) ac.resume();
    return ac;
  }
  function tone(freq, dur, type, vol, slideTo) {
    const a = ensure();
    if (!a || muted) return;
    try {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type || 'square';
      const t0 = a.currentTime;
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(vol || 0.05, t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* звук не критичен */ }
  }
  // шумовой «хруст» для ударов, рыка и взрывов
  function noise(dur, vol, freq) {
    const a = ensure();
    if (!a || muted) return;
    try {
      const len = Math.max(1, Math.floor(a.sampleRate * dur));
      const buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = a.createBufferSource(); src.buffer = buf;
      const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 800;
      const g = a.createGain(); g.gain.value = vol || 0.05;
      src.connect(f); f.connect(g); g.connect(a.destination);
      src.start(a.currentTime);
    } catch (e) { /* звук не критичен */ }
  }
  // короткая «нота» с плавным фронтом (музыка)
  function note(freq, dur, wave, vol) {
    const a = ensure();
    if (!a || muted) return;
    try {
      const o = a.createOscillator(), g = a.createGain();
      o.type = wave || 'square';
      const t0 = a.currentTime;
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* звук не критичен */ }
  }
  return {
    ensure: ensure, tone: tone, noise: noise, note: note,
    toggle: function () { muted = !muted; return muted; },
    isMuted: function () { return muted; }
  };
})();
