// A 12-second ribbon cycle converges on the mark before splitting three ways.
const lightColors = ["#61dcff", "#4793ff", "#4d3bff", "#682dff", "#ad81ff"];
const darkColors = ["#82e5ff", "#80baff", "#9d91ff", "#b28cff", "#d0b1ff"];

function mixColor(from, to, amount) {
  const channel = (index) =>
    Math.round(
      parseInt(from.slice(index, index + 2), 16) * (1 - amount) +
        parseInt(to.slice(index, index + 2), 16) * amount,
    )
      .toString(16)
      .padStart(2, "0");
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

export function drawFlow(
  canvas,
  seconds,
  themeMix = 0,
  pointer = { x: 0, y: 0 },
  pulse = null,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const mix = Math.max(0, Math.min(1, themeMix));
  const p = (seconds * Math.PI) / 6;
  ctx.setTransform(canvas.width / 1200, 0, 0, canvas.height / 630, 0, 0);
  ctx.clearRect(0, 0, 1200, 630);
  const grad = ctx.createLinearGradient(0, 0, 1200, 0);
  for (const [pos, index] of [
    [0, 0],
    [0.37, 1],
    [0.65, 2],
    [0.8, 3],
    [1, 4],
  ])
    grad.addColorStop(
      pos,
      mixColor(lightColors[index], darkColors[index], mix),
    );
  ctx.strokeStyle = grad;
  const lights = [];
  const small = canvas.clientWidth <= 800;
  const count = small ? 72 : 126;
  const center = small ? 638 : 925;
  for (let n = 0; n < count; n++) {
    const t = n / (count - 1);
    const branch = (n % 3) - 1;
    const twist = Math.sin(p + t * 3.8);
    const a = [-60, (small ? 260 : 690) + 300 * t + 45 * Math.sin(p + 2 * t)];
    const b = [
      center * 0.48 - 170 * t + 55 * Math.sin(p),
      (small ? 525 : 920) - 345 * t + 40 * twist + pointer.y * 42,
    ];
    const c = [
      center * 0.72 + 120 * t + pointer.x * 45,
      630 - 285 * t + 42 * twist,
    ];
    const d = [center, 320 + 32 * (t - 0.5)];
    const e = [center + 120, 310 + branch * 28 + 38 * (0.5 - t)];
    const f = [
      1100 + 35 * twist,
      320 +
        branch * (small ? 295 : 225) +
        120 * (t - 0.5) +
        35 * Math.sin(p + t) +
        pointer.y * 30,
    ];
    const h = [
      1310,
      300 + branch * 205 + 135 * (t - 0.5) + 55 * Math.cos(p + t),
    ];
    ctx.globalAlpha = (0.42 + 0.34 * t) * (1 - 0.06 * mix);
    ctx.lineWidth = n % 14 === 0 ? 1.7 : 0.88;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.bezierCurveTo(...b, ...c, ...d);
    ctx.bezierCurveTo(...e, ...f, ...h);
    ctx.stroke();
    if (n >= count / 2 && n < count / 2 + 3) {
      const u = pulse ?? (seconds / 6) % 1;
      const q = u < 0.65 ? [a, b, c, d] : [d, e, f, h];
      const r = u < 0.65 ? u / 0.65 : (u - 0.65) / 0.35,
        v = 1 - r;
      const xy = [0, 1].map(
        (i) =>
          v * v * v * q[0][i] +
          3 * v * v * r * q[1][i] +
          3 * v * r * r * q[2][i] +
          r * r * r * q[3][i],
      );
      lights.push(xy);
    }
  }
  ctx.globalAlpha = 1;
  for (const [x, y] of lights) {
    for (const [size, alpha] of [
      [10, 0.14],
      [5, 0.34],
      [2.4, 1],
    ]) {
      ctx.globalAlpha = alpha * (1 - 0.2 * mix);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, pulse === null ? size : size * 2, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function mountFlow(
  canvas,
  pointer = { x: 0, y: 0 },
  pulse = { current: null },
) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let themeMix = document.documentElement.dataset.theme === "dark" ? 1 : 0;
  let themeFrom = themeMix;
  let themeTarget = themeMix;
  let themeStarted = null;
  let frame = 0,
    visible = false,
    elapsed = 0,
    previous = null;
  function tick(now) {
    if (previous !== null) elapsed += Math.min(100, now - previous);
    previous = now;
    if (themeStarted !== null) {
      const progress = Math.min(1, (now - themeStarted) / 280);
      const eased = progress * progress * (3 - 2 * progress);
      themeMix = themeFrom + (themeTarget - themeFrom) * eased;
      if (progress === 1) themeStarted = null;
    }
    const age =
      pulse.current === null ? Infinity : Math.max(0, now - pulse.current);
    drawFlow(
      canvas,
      elapsed / 1000,
      themeMix,
      pointer,
      age < 1200 ? 0.35 + (age / 1200) * 0.65 : null,
    );
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous = null;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      2,
      2400 / Math.max(1, canvas.clientWidth),
    );
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (reduce.matches || !visible || document.hidden) {
      themeMix = themeTarget;
      themeStarted = null;
    }
    drawFlow(canvas, elapsed / 1000, themeMix, pointer);
    if (!reduce.matches && visible && !document.hidden)
      frame = requestAnimationFrame(tick);
  }
  const themeObserver = new MutationObserver(() => {
    const next = document.documentElement.dataset.theme === "dark" ? 1 : 0;
    if (next === themeTarget) return;
    themeFrom = themeMix;
    themeTarget = next;
    themeStarted = performance.now();
    sync();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  const ro = new ResizeObserver(sync);
  ro.observe(canvas);
  io.observe(canvas);
  reduce.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  sync();
  return () => {
    cancelAnimationFrame(frame);
    io.disconnect();
    ro.disconnect();
    themeObserver.disconnect();
    reduce.removeEventListener("change", sync);
    document.removeEventListener("visibilitychange", sync);
  };
}
