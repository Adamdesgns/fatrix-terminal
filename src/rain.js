/* ------------------------------------------------------------------ *
 * Fatrix rain — falling glyph columns. Draws behind the terminal at low
 * opacity, and takes the whole screen when the app goes idle (see the
 * screensaver in renderer.js).
 * ------------------------------------------------------------------ */

(function () {
  'use strict';

  // Half-width katakana, digits and a handful of latin, so the columns read
  // as glyphs rather than pure noise.
  const GLYPHS =
    'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789:・."=*+-<>¦｜╌ﾘﾂ';

  const FONT_SIZE = 16;
  const FRAME_MS = 45;

  const canvas = document.getElementById('rain');
  const ctx = canvas.getContext('2d', { alpha: false });

  let columns = 0;
  let drops = [];
  let width = 0;
  let height = 0;
  let boosted = false;
  let last = 0;
  let running = false;

  function randomGlyph() {
    return GLYPHS[(Math.random() * GLYPHS.length) | 0];
  }

  function makeDrop(startHigh) {
    return {
      // Fractional row position; only redraw when it crosses a whole row.
      y: startHigh ? -Math.random() * 40 : Math.random() * -20,
      lastRow: -1,
      speed: 0.35 + Math.random() * 0.85
    };
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);

    const next = Math.max(1, Math.ceil(width / FONT_SIZE));
    const grown = [];
    for (let i = 0; i < next; i++) {
      grown[i] = drops[i] || makeDrop(true);
    }
    drops = grown;
    columns = next;
  }

  function draw(now) {
    if (!running) return;
    requestAnimationFrame(draw);

    const interval = boosted ? FRAME_MS * 0.7 : FRAME_MS;
    if (now - last < interval) return;
    last = now;

    // Trail fade. A lighter fade in boosted mode leaves longer streaks.
    ctx.fillStyle = boosted ? 'rgba(0, 0, 0, 0.055)' : 'rgba(0, 0, 0, 0.085)';
    ctx.fillRect(0, 0, width, height);

    ctx.font = FONT_SIZE + 'px "Cascadia Mono", Consolas, monospace';
    ctx.textBaseline = 'top';

    const rows = height / FONT_SIZE;
    const speedScale = boosted ? 1.7 : 1;
    const resetChance = boosted ? 0.99 : 0.975;

    for (let i = 0; i < columns; i++) {
      const drop = drops[i];
      drop.y += drop.speed * speedScale;

      const row = Math.floor(drop.y);
      if (row === drop.lastRow) continue;
      drop.lastRow = row;
      if (row < 0) continue;

      const x = i * FONT_SIZE;
      const y = row * FONT_SIZE;

      // Dim the character the head just left, so the trail reads as a tail
      // rather than a solid bar.
      if (row > 0) {
        ctx.fillStyle = '#00b32d';
        ctx.fillText(randomGlyph(), x, y - FONT_SIZE);
      }

      // Bright head.
      ctx.fillStyle = '#c8ffd0';
      ctx.shadowColor = 'rgba(0, 255, 65, 0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText(randomGlyph(), x, y);
      ctx.shadowBlur = 0;

      if (row > rows && Math.random() > resetChance) {
        drops[i] = makeDrop(false);
      }
    }
  }

  window.FatrixRain = {
    start() {
      if (running) return;
      running = true;
      resize();
      window.addEventListener('resize', resize);
      requestAnimationFrame(draw);
    },
    /** Screensaver mode: faster, longer trails. */
    setBoost(on) {
      boosted = !!on;
    }
  };
})();
