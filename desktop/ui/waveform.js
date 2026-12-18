export function mountWaveform(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const ribbons = [
    { offset: -.07, phase: .7, hue: 246, strands: 22 },
    { offset: .03, phase: .2, hue: 211, strands: 30 },
    { offset: .12, phase: -.3, hue: 171, strands: 26 },
  ];
  let width = 0;
  let height = 0;
  let visible = false;
  let frame = 0;
  let drawnAt = 0;

  function draw(time) {
    ctx.clearRect(0, 0, width, height);
    const start = width * (width < 650 ? .32 : .24);
    const span = width - start;
    const drift = Math.sin(time * .36);
    ctx.globalCompositeOperation = "screen";
    for (const { offset, phase, hue, strands } of ribbons) {
      for (let strand = 0; strand < strands; strand++) {
        const cross = strand / (strands - 1) - .5;
        const edge = Math.abs(cross) * 2;
        ctx.beginPath();
        for (let point = -5; point <= 98; point++) {
          const t = point / 82;
          const rotation = t * 5.4 + phase + .18 * drift;
          const fan = .55 + .55 * Math.sin(Math.PI * t * .8);
          const x = start + span * (t + cross * .22 * Math.cos(rotation));
          const y = height * (1.04 - t * .76 + offset
            + .23 * Math.sin(t * 6.8 + phase + .18 * drift)
            + cross * .59 * fan * Math.sin(rotation));
          if (point === -5) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineWidth = strand % 7 === 0 ? 1.25 : .72;
        const highlight = strand % 7 === 0 ? .09 : 0;
        ctx.strokeStyle = `hsla(${hue + cross * 18}, 84%, ${63 + edge * 19}%, ${.16 + edge * .33 + highlight})`;
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  const reduced = () => reducedMotion.matches || document.documentElement.dataset.motion === "reduced";

  function animate(now) {
    // The loop checks the preference itself: the media query's change event can arrive a few frames late.
    if (reduced()) return draw(0);
    if (now - drawnAt > 30) {
      draw(now / 850);
      drawnAt = now;
    }
    frame = requestAnimationFrame(animate);
  }

  function update() {
    cancelAnimationFrame(frame);
    if (!width || !height) return;
    // Reduced motion draws the still frame at once, even off screen, so the waveform never shows a moving frame first.
    if (reduced()) return draw(0);
    if (visible && !document.hidden) frame = requestAnimationFrame(animate);
  }

  function resize(nextWidth, nextHeight) {
    const scale = Math.min(window.devicePixelRatio, 2);
    const pixels = [Math.round(nextWidth * scale), Math.round(nextHeight * scale)];
    width = nextWidth;
    height = nextHeight;
    // Setting the bitmap size clears it: only do it when the size really changed.
    if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) {
      canvas.width = pixels[0];
      canvas.height = pixels[1];
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (!reduced()) draw(performance.now() / 850);
    }
    update();
  }

  // The first frame is drawn right away: a freshly shown hero never flashes an empty canvas.
  const box = canvas.getBoundingClientRect();
  if (box.width && box.height) resize(box.width, box.height);
  const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width, entry.contentRect.height));
  observer.observe(canvas);
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
  intersection.observe(canvas);
  reducedMotion.addEventListener("change", update);
  const preference = new MutationObserver(update);
  preference.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  document.addEventListener("visibilitychange", update);
  return () => {
    preference.disconnect();
    cancelAnimationFrame(frame);
    observer.disconnect();
    intersection.disconnect();
    reducedMotion.removeEventListener("change", update);
    document.removeEventListener("visibilitychange", update);
  };
}
