/* ===================== ЗВУК ===================== */
// Набор звуков «ДИНО» поверх общего AudioCore (common/audio.js) + музыка биомов (MUSIC из world.js).
const sfx = (function () {
  const tone = AudioCore.tone, noise = AudioCore.noise, note = AudioCore.note;
  const mus = { id: null, step: 0, t: 0 };
  return {
    // шаг комбо повышает тон укуса: 1 -> 240, 2 -> 300, 3 -> 380
    bite:  function (step) { const st = step || 1; tone(240 + (st - 1) * 70, 0.07, 'square', 0.045, 130 + (st - 1) * 60); noise(0.05, 0.03, 1800); },
    hit:   function () { tone(150, 0.1, 'sawtooth', 0.05, 70); noise(0.06, 0.035, 700); },
    hurt:  function () { tone(180, 0.22, 'square', 0.06, 70); },
    jump:  function () { tone(420, 0.08, 'square', 0.03, 620); },
    kill:  function () { tone(560, 0.12, 'square', 0.04, 900); noise(0.1, 0.03, 1200); },
    boss:  function () { tone(95, 0.55, 'sawtooth', 0.07, 55); noise(0.35, 0.05, 450); },
    perk:  function () { tone(520, 0.1, 'triangle', 0.05, 780); tone(780, 0.16, 'triangle', 0.05, 1100); },
    die:   function () { tone(220, 0.6, 'sawtooth', 0.07, 50); noise(0.4, 0.05, 300); },
    warn:  function () { tone(760, 0.06, 'square', 0.035, 520); tone(760, 0.06, 'square', 0.03, 520); },
    dash:  function () { tone(320, 0.12, 'sawtooth', 0.035, 140); noise(0.1, 0.025, 1400); },
    stomp: function () { tone(120, 0.12, 'square', 0.055, 60); noise(0.08, 0.04, 400); },
    weak:  function () { tone(880, 0.1, 'triangle', 0.05, 1320); },
    snarl: function () { tone(150, 0.16, 'sawtooth', 0.03, 75); },
    roar:  function () { tone(92, 0.42, 'sawtooth', 0.055, 44); noise(0.32, 0.05, 600); },
    shot:  function () { tone(520, 0.1, 'square', 0.03, 240); },
    toggle: function () { return AudioCore.toggle(); },
    isMuted: function () { return AudioCore.isMuted(); },
    // фоновая музыка биома (шаговый секвенсор: бас + мелодия + хэт)
    musicTick: function (dt, id) {
      if (!id || AudioCore.isMuted()) { mus.id = id || null; return; }
      if (!AudioCore.ensure()) return;
      const tr = MUSIC[id];
      if (!tr) return;
      if (mus.id !== id) { mus.id = id; mus.step = 0; mus.t = 0.02; }
      mus.t -= dt;
      const spb = 60 / tr.bpm / 4;
      let guard = 0;
      while (mus.t <= 0 && guard++ < 4) {
        mus.t += spb;
        const s = mus.step % 16;
        const deg = tr.mel[s];
        if (deg >= 0) {
          const semi = tr.sc[deg % tr.sc.length] + 12;
          note(tr.root * Math.pow(2, semi / 12), spb * 1.6, tr.wave, 0.026);
        }
        if (s % 4 === 0) {
          const b = tr.bass[(mus.step >> 2) % tr.bass.length];
          note(tr.root * Math.pow(2, (tr.sc[b % tr.sc.length] - 12) / 12), spb * 3.2, 'triangle', 0.048);
        }
        if (s % 8 === 4) noise(0.05, 0.01, 3200);
        mus.step++;
      }
    }
  };
})();
