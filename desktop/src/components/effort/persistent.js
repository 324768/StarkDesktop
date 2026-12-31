/**
 * Adapted from dsh-codex-effort-slider v2.0.8, MIT license.
 * Copyright (c) 2026 dsh-codex-effort-slider contributors
 */
import { isOffLevel, studioColor, wheelStep } from "./settings";
import "./persistent.css";

const infinityPath =
  "M16 16C12 10.8 10.2 9 7.4 9C.1 9 .1 23 7.4 23C13.4 23 18.6 9 24.6 9C31.9 9 31.9 23 24.6 23C21.8 23 20 21.2 16 16Z";
const template = `
  <span class="ces-p-lane"></span>
  <canvas class="ces-p-stars" aria-hidden="true"></canvas>
  <canvas class="ces-p-glass" aria-hidden="true"></canvas>
  <input class="ces-p-range" type="range" min="0">
  <button type="button" class="ces-p-button">
    <svg viewBox="0 0 32 32" stroke-linecap="round" stroke-width="2.8" fill="none" aria-hidden="true">
      <path class="ces-p-base" stroke="currentColor" d="${infinityPath}"/>
      <path class="ces-p-ink" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" d="${infinityPath}"/>
    </svg>
  </button>`;

function starHash01(index, salt) {
  const value = ((index + 1) * salt * 2654435761) % 4294967296;
  return ((value >>> 8) % 1000) / 1000;
}

// Cache only immutable geometry, never DOM nodes or session state.
let orbitGeometry;

export function mountPersistent(pad, levels, index, on, settings, api) {
  const events = new AbortController();
  const listen = (node, type, cb, opts = {}) =>
    node.addEventListener(type, cb, { ...opts, signal: events.signal });
  const translate = api.t || ((text) => text);
  pad.innerHTML = template;
  const $ = (sel) => pad.querySelector(sel),
    range = $(".ces-p-range"),
    goal = $(".ces-p-button"),
    ink = $(".ces-p-ink"),
    base = $(".ces-p-base");
  const stars = $(".ces-p-stars"),
    glass = $(".ces-p-glass"),
    g = stars.getContext("2d"),
    kn = glass.getContext("2d");
  if (!g || !kn) throw Error("Canvas 2D unavailable");
  const last = levels.length - 1,
    marks = levels.map(() => 0),
    off = isOffLevel(levels[0]);
  // The renderer uses 44 vertical design units. Convert pointer and viewport
  // coordinates to the same space even during the popover scale animation.
  const unitScale = 1.5,
    gesture = {};
  range.max = String(last);
  range.setAttribute("aria-label", translate("推理强度"));
  let disposed = false,
    locked = false,
    ring = 0,
    cloud = 0,
    goalScale = 0,
    fusion = 1,
    colors = [],
    palette;
  let burstAt = -10,
    starTime = 0.5;

  let stops = [],
    gradientCache;
  const colorAt = (v) => (v > last ? colors[3] : stops[v] || colors[0]);
  const { abs, min, max, pow, exp, cos, sin, PI, round, sqrt } = Math;
  const tau = 2 * PI,
    rad = PI / 180,
    clamp = (x, b = 1) => min(b, max(0, x)),
    lerp = (a, b, t) => a + (b - a) * t;
  const ease = (x) => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
  const smooth = (v, target, ms, lag) => (abs(v - target) < 0.0003 ? target : lerp(v, target, 1 - exp(-ms / lag)));
  const R = 21,
    interval = 54;
  let W = 0,
    end = 0,
    top = 0,
    step = 0,
    dpr = 1,
    selected = index,
    enabled = on,
    view = index,
    down = null;
  let x = 0,
    dest = 0,
    spring = null,
    over = 0,
    charge = null,
    armed = false,
    load = 0,
    hit = -1,
    hover = -100;
  let raf = 0,
    prev = 0,
    onscreen = true,
    phase = "",
    lastView = -1,
    lastLoad = -1,
    handleX = -1,
    handleA = 0,
    handleB = 0,
    headScale = 0;
  let tint = 0,
    lit = 1,
    gather = 0,
    flow = 0.12,
    clock = 0,
    anticipation = 0,
    travel = 0,
    age = 2,
    plan = false;
  let railColor = "",
    lastScene = -1;
  function syncTheme() {
    railColor = document.documentElement.dataset.theme === "dark" ? "#787884" : "#999ba9";
    dirty = true;
    wake();
  }
  const at = (i) => (last ? R + i * step : top),
    detent = (z) => (last ? round(last * clamp((z - R) / (top - R))) : 0);
  const active = () => enabled || armed;
  const pos = () => (enabled ? end : at(selected));

  let lastDrag = false,
    frameSpacing = 16.67,
    skipped = 0,
    lastX = -1,
    dirty = true;
  function feedback(force = false) {
    const state = armed ? "ready" : charge !== null ? "hold" : over > 0 ? "pull" : enabled ? "on" : "manual";
    const v = enabled ? last + 1 : view;
    if (force || phase !== state || lastView !== v || lastDrag !== !!down) {
      phase = state;
      pad.dataset.phase = state;
      lastDrag = !!down;
      if (settings.effectBurst && lastView >= 0 && lastView < last && v === last && settings.playMotion)
        burstAt = clock;
      if (v !== last) burstAt = -10;
      lastView = v;
      const text = armed
        ? translate("松手启用")
        : charge !== null
          ? translate("继续按住")
          : over > 0
            ? translate("继续右拉")
            : enabled
              ? "Persistent"
              : levels[view].name;
      pad.style.setProperty("--ces-tone", colorAt(v));
      range.value = String(min(last, v));
      range.setAttribute("aria-valuetext", text);
      goal.setAttribute("aria-pressed", String(enabled));
      goal.setAttribute("aria-label", translate(enabled ? "退出 Persistent" : "启用 Persistent"));
      api.paint(view, enabled, !!down, text);
    }
    const p = active() ? 1 : load;
    if (p !== lastLoad) {
      ink.style.strokeDashoffset = String(100 * (1 - p));
      base.style.opacity = String(1 - 0.7 * clamp(p / 0.18));
      lastLoad = p;
    }
  }
  // Use a low-resolution color field and separate full-resolution particles.
  const small = document.createElement("canvas"),
    bg = small.getContext("2d");
  small.width = 100;
  small.height = 13;
  const pixels = bg.createImageData(small.width, small.height);
  const pigments = [
    [151, 98, 242, 0.18, 0.36, 0.18, 0.42, 0.42, 0.5],
    [211, 180, 244, 0.34, 0.62, 0.24, 0.38, 0.62, 0.47],
    [76, 3, 105, 0.52, 0.3, 0.28, 0.36, 0.38, 0.58],
    [36, 14, 123, 0.7, 0.68, 0.24, 0.4, 0.54, 0.41],
    [151, 0, 253, 0.88, 0.36, 0.16, 0.42, 0.74, 0.64],
    [200, 118, 234, 0.12, 0.72, 0.2, 0.3, 0.48, 0.7],
    [186, 148, 255, 0.3, 0.44, 0.22, 0.42, 0.58, 0.52],
    [101, 54, 210, 0.46, 0.72, 0.26, 0.32, 0.68, 0.56],
    [225, 176, 255, 0.6, 0.26, 0.28, 0.38, 0.44, 0.6],
    [127, 87, 245, 0.76, 0.54, 0.22, 0.4, 0.5, 0.66],
    [169, 72, 232, 0.92, 0.66, 0.15, 0.3, 0.7, 0.46],
    [55, 17, 104, 0.06, 0.32, 0.14, 0.4, 0.4, 0.6],
  ].map((p, i) => ({
    p,
    wx: new Float32Array(small.width),
    wy: new Float32Array(small.height),
    f: 0.72 + ((0.19 + i * 0.24) % 0.61),
  }));
  const grain = document.createElement("canvas");
  grain.width = grain.height = 96;
  const ng = grain.getContext("2d"),
    noise = ng.createImageData(96, 96);
  for (let j = 0; j < noise.data.length; j += 4) {
    const n = starHash01(j, 71),
      b = n < 0.5 ? 0 : 255;
    noise.data[j] = noise.data[j + 1] = noise.data[j + 2] = b;
    noise.data[j + 3] = Math.abs(n - 0.5) * 16;
  }
  ng.putImageData(noise, 0, 0);
  let dust;
  const rgbOf = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const mix = (a, b, z) => a.map((v, i) => lerp(v, b[i], z));
  const rgb = (a) => "rgb(" + a.map(round).join(",") + ")";
  function setPalette() {
    palette = colors.map(rgbOf);
    // A cyclic palette avoids a seam when a coloured patch passes the starting angle.
    for (let i = 0; i < 1024; i++) {
      const j = i >> 8,
        t = (i & 255) / 256,
        blend = 0.32 * t + 0.68 * ease(t);
      for (let c = 0; c < 3; c++) wheel[3 * i + c] = lerp(palette[j][c], palette[(j + 1) & 3][c], blend);
    }
    const white = [255, 255, 255];
    ink.setAttribute("stroke", colorAt(last + 1));
    light = [0, 1, 3, 2, 0].map((n, i) =>
      stamp(
        "#" +
          mix(palette[n], white, i === 0 ? 0.73 : 0.42)
            .map((c) => round(c).toString(16).padStart(2, "0"))
            .join(""),
      ),
    );
    lastView = -1;
    lastScene = fieldAt = -1;
    feedback();
    wake();
  }
  function gradient(right) {
    if (tint === 1 && fusion === 0) return colors[3];
    if (
      gradientCache &&
      gradientCache.view === view &&
      gradientCache.right === right &&
      gradientCache.tint === tint &&
      gradientCache.fusion === fusion
    )
      return gradientCache.paint;
    const k = clamp(((view - Number(off)) * 2) / max(1, last - Number(off)));
    const [lo, hi, mx, inf] = palette,
      front = rgbOf(colorAt(view));
    const middle = mix(mix(lo, hi, k), front, 0.56);
    const paint = g.createLinearGradient(0, 0, max(1, right - R), 0);
    gradientCache = { view, right, tint, fusion, paint };
    if (!tint) {
      paint.addColorStop(0, rgb(lo));
      paint.addColorStop(0.53, rgb(middle));
      paint.addColorStop(1, colorAt(view));
      return paint;
    }
    const colorsAt = (t, c) => {
      const normal = t < 0.53 ? mix(lo, middle, t / 0.53) : mix(middle, front, (t - 0.53) / 0.47);
      paint.addColorStop(t, rgb(mix(normal, mix(inf, c, fusion), tint)));
    };
    colorsAt(0, lo);
    colorsAt(0.3, hi);
    colorsAt(0.62, mx);
    colorsAt(0.96, inf);
    colorsAt(1, inf);
    return paint;
  }
  function texture() {
    const t = 1.25 * clock;
    for (let i = 0; i < 12; i++) {
      const { p, wx, wy, f } = pigments[i],
        a = ((i % 2) * PI) / 2;
      const cx = p[3] + p[5] * sin(t * p[7] + a),
        cy = p[4] + p[6] * cos(t * p[8] - a),
        power = 0.7 + 0.3 * sin(f * clock + a);
      for (let u = 0; u < 100; u++) wx[u] = power * exp(-28.83 * ((u + 0.5) / 100 - cx) ** 2);
      for (let v = 0; v < 13; v++) wy[v] = exp(-12 * (0.4 + 0.18 * (1 - (v + 0.5) / 13) - cy) ** 2);
    }
    const rgb = pixels.data;
    for (let v = 0, n = 0; v < 13; v++)
      for (let u = 0; u < 100; u++) {
        let a = 0,
          r = 0,
          b = 0,
          c = 0;
        for (const dot of pigments) {
          const f = dot.wx[u] * dot.wy[v];
          a += f;
          r += f * dot.p[0];
          c += f * dot.p[1];
          b += f * dot.p[2];
        }
        const lightness = clamp((0.4 * r + 0.5 * c + 0.1 * b) / (a * 255));
        const tone = lightness > 0.46 ? 255 : 0;
        rgb[n++] = tone;
        rgb[n++] = tone;
        rgb[n++] = tone;
        rgb[n++] = min(126, 360 * abs(lightness - 0.46));
      }
    bg.putImageData(pixels, 0, 0);
  }
  const wheel = new Float32Array(1024 * 3),
    unit = 1024 / tau;
  const paintLayer = document.createElement("canvas"),
    paintCtx = paintLayer.getContext("2d");
  const pw = (paintLayer.width = 176),
    ph = (paintLayer.height = 34);
  const colorFrame = paintCtx.createImageData(pw, ph);
  // Store the projected angle and falloff once per point, independent of the animation clock.
  function geometry(tilt) {
    const grid = new Float32Array(pw * ph * 4);
    for (let j = 0, k = 0; j < ph; j++)
      for (let i = 0; i < pw; i++) {
        const xx = (2 * (i + 0.5)) / pw - 1,
          yy = 42 * ((j + 0.5) / ph - 0.5);
        const y = tilt ? (yy + 5 * xx) / 14.25 : yy / 13.8;
        const x = tilt ? xx / (0.92 + 0.08 * clamp((1 + y) * 0.5)) : xx;
        const r = sqrt(x * x + y * y),
          a = Math.atan2(y, x);
        const center = 1 - ease((r - 0.035) / (tilt ? 0.57 : 0.51));
        const rim = exp(-(((r - 0.86) / (tilt ? 0.255 : 0.41)) ** 2));
        const depth = clamp(0.5 + 0.5 * y);
        const twist = tilt ? 0.39 * (r - 0.85) + 0.06 * sin(2 * a) : 1.52 * (r - 0.75) + 0.12 * sin(2 * a + r);
        grid[k++] = (a + twist) * unit;
        grid[k++] = center;
        grid[k++] = tilt ? 0.55 + 0.33 * rim + 0.12 * depth : 0.68 + 0.22 * rim;
        grid[k++] = tilt ? rim * (0.055 + 0.172 * depth) : 0.045 * rim;
      }
    return grid;
  }
  let natural, inclined;
  function orbitColor(width, amount) {
    if (amount <= 0.001 || width <= 0) return;
    if (!natural) {
      if (!orbitGeometry) orbitGeometry = [geometry(false), geometry(true)];
      [natural, inclined] = orbitGeometry;
    }
    const data = colorFrame.data,
      core = palette[3];
    const plainPhase = (0.925 * travel + 0.45 * anticipation) * unit;
    const ringPhase = (1.135 * travel + 0.65 * anticipation) * unit;
    for (let i = 0; i < data.length; i += 4) {
      const p = 3 * ((natural[i] - plainPhase) & 1023),
        q = 3 * ((inclined[i] - ringPhase) & 1023);
      const middle = lerp(natural[i + 1], inclined[i + 1], ring);
      const shade = lerp(natural[i + 2], inclined[i + 2], ring);
      const glow = lerp(natural[i + 3], inclined[i + 3], ring);
      for (let c = 0; c < 3; c++) {
        const hue = lerp(wheel[p + c], wheel[q + c], ring);
        data[i + c] = lerp(lerp(hue, core[c], middle) * shade, 255, glow);
      }
      data[i + 3] = 255;
    }
    paintCtx.putImageData(colorFrame, 0, 0);
    g.globalAlpha = amount;
    g.drawImage(paintLayer, 0, 1, width, 42);
    // Extend the final colour under the rounded corners of the handle.
    g.drawImage(paintLayer, pw - 1, 0, 1, ph, width - 0.45, 1, W - width + 1, 42);
    g.globalAlpha = 1;
  }
  const dots = Array.from({ length: 29 + levels.length }, (_, i) => {
    const tick = i >= 29,
      n = tick ? i - 29 : i,
      p = (n * 0.38196601125) % 1,
      y = sin(n * 75 * rad);
    return {
      i,
      n,
      p,
      tick,
      angle: 0,
      homeY: y * 9.9,
      r: tick ? 1.68 : 1.32 + 0.56 * sin(3.2 * tau * p),
      speed: rad * (tick ? 49 + n * 3 : 53 + 18 * y),
      rx: tick ? 0.82 + 0.11 * cos(104 * n * rad) : 0.72 + 0.245 * cos(n * 251 * rad),
      ry: 1.48 * (tick ? 8 + 1.6 * sin(105 * n * rad) : 8.4 + 2.8 * y),
      jitter: 0.38 * cos(p * tau * 1.37),
      drift: rad * (26 + 7 * sin(tau * p + 0.7156)),
    };
  });
  function home(d) {
    return d.tick ? at(d.n) : top * (1 - ((d.p + flow) % 1));
  }
  function pairOrbits() {
    const angles = dots
      .map((d) => (tau * (d.i + 0.25 + 0.38 * sin(d.p * tau))) / dots.length)
      .sort((a, b) => cos(a) - cos(b));
    [...dots].sort((a, b) => home(a) - home(b)).forEach((d, i) => (d.angle = angles[i]));
    plan = true;
  }
  function dotAt(px, py, r, alpha) {
    if (alpha < 0.003 || r < 0.1) return;
    g.globalAlpha = min(1, alpha);
    g.beginPath();
    g.arc(px, 22 + py, r, 0, tau);
    g.fill();
  }
  // Radial stamps keep the luminous dust off the knob and avoid a blur filter per star.
  function stamp(color) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d"),
      r = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    r.addColorStop(0, color);
    r.addColorStop(0.26, color + "a0");
    r.addColorStop(0.57, color + "38");
    r.addColorStop(1, color + "00");
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, 96, 96);
    return c;
  }
  let light = [];
  function haze(id, x, y, w, h, a) {
    if (a < 0.001 || w <= 0) return;
    const single = tint * (1 - fusion);
    if (single < 1) {
      g.globalAlpha = min(1, a) * (1 - single);
      g.drawImage(light[id], x - w, 22 + y - h, 2 * w, 2 * h);
    }
    if (single > 0) {
      g.globalAlpha = min(1, a) * single;
      g.drawImage(light[2], x - w, 22 + y - h, 2 * w, 2 * h);
    }
  }
  function sparkle(x, y, r, alpha) {
    g.globalAlpha = clamp(alpha);
    g.beginPath();
    g.moveTo(x, 22 + y - r * 2);
    for (let k = 0; k < 4; k++) {
      const a = (k * PI) / 2;
      g.quadraticCurveTo(
        x + 0.17 * r * (cos(a) + sin(a)),
        22 + y + 0.17 * r * (sin(a) - cos(a)),
        x + 1.6 * r * cos(a),
        22 + y + 2 * r * sin(a),
      );
    }
    g.fill();
  }
  // Sample a continuous field across the entire rail. Changing effort reveals
  // more of the same moving gas, without rescaling the visible part.
  const gas = document.createElement("canvas"),
    pg = gas.getContext("2d");
  const gw = (gas.width = 136),
    gh = (gas.height = 24),
    field = pg.createImageData(gw, gh);
  // Cache screen-space polar geometry only for the soft fog, never downsample stars.
  let fogGrid = null,
    geometryWidth = 0;
  function fogGeometry() {
    if (geometryWidth === W && fogGrid) return fogGrid;
    geometryWidth = W;
    const grid = (fogGrid = new Float32Array(gw * gh * 10)),
      scale = W / (end - R);
    for (let j = 0, q = 0; j < gh; j++)
      for (let n = 0; n < gw; n++) {
        const u = ((n + 0.5) / gw) * scale,
          v = (j + 0.5) / gh - 0.5,
          xx = 2.06 * (u - 0.5),
          yy = 2.02 * v + 0.195 * xx;
        const r2 = xx * xx + yy * yy,
          r = sqrt(r2);
        grid[q++] = u;
        grid[q++] = v * 0.23 * 3.65;
        grid[q++] = xx;
        grid[q++] = yy;
        grid[q++] = r;
        grid[q++] = 1 / (1 + 3.9 * r2);
        grid[q++] = exp(-8.5 * r2);
        grid[q++] = 1 - ease((r - 0.58) / 0.62);
        grid[q++] = 1 - ease((r - 0.04) / 0.37);
        grid[q++] = Math.atan2(yy, xx) + 0.84 * (r - 0.56);
      }
    return grid;
  }
  let mistPhase = 0;
  let cloudTime = 1.3,
    turn = 0,
    curl = 0,
    pressure = 0,
    fieldAt = -1,
    wind = 0;
  let high = 0,
    peak = 0;
  const powerAt = (p) => 0.21 * ease(p * 3) + 0.33 * ease((p - 0.35) * 3.2) + 0.34 * ease((p - 0.69) * 3.23);
  const cells = Float32Array.from({ length: 4096 }, (_, i) => {
    const h = sin(i * 32.193 + 7.05) * 13687.31;
    return h - Math.floor(h);
  });
  function noise2(x, y) {
    const a = Math.floor(x),
      b = Math.floor(y),
      i = a & 63,
      j = (a + 1) & 63,
      u = (b & 63) * 64,
      v = ((b + 1) & 63) * 64;
    const s = ease(x - a),
      t = ease(y - b);
    return lerp(lerp(cells[u + i], cells[u + j], s), lerp(cells[v + i], cells[v + j], s), t);
  }
  function vapor() {
    const t = cloudTime,
      buf = field.data,
      grid = fogGeometry();
    const gatherFog = ease(curl),
      drift = 0.055 * sin(0.63 * t),
      sway = 0.26 * sin(t * 0.56);
    const twist = curl * (4.85 + 0.24 * sin(t * 0.8)),
      dye = settings.particleStyle === "classic" ? 0 : tint * fusion;
    for (let q = 0, i = 0; q < grid.length;) {
      const u = grid[q++],
        flatY = grid[q++],
        xx = grid[q++],
        yy = grid[q++];
      const radius = grid[q++],
        spin = twist * grid[q++],
        nucleus = grid[q++];
      const falloff = grid[q++],
        core = grid[q++],
        polar = grid[q++];
      const a = cos(spin),
        b = sin(spin);
      const h = xx * a + yy * b,
        k = yy * a - xx * b;
      const sx = lerp((u - 0.5) * 4.6, h * 1.58, curl) + 7.2 + t * 0.19;
      const sy = lerp(flatY, k * 1.12, curl) + 1.24;
      const mass = noise2(sx, sy + sway) - 0.5;
      const swell = noise2(sx * 1.6 - t * 0.4 + 0.44 * mass, sy * 1.72 + t * 0.14) - 0.5;
      const soft = noise2(sx * 3.25 + 0.55 * swell, sy * 3.31 - 0.22 * t) - 0.5;
      const fog = ease(0.51 + 0.78 * mass + 0.46 * swell + 0.17 * soft);
      const angle = mistPhase + drift + 0.33 * swell + 0.18 * mass;
      const armX = h * cos(angle) + k * sin(angle),
        armY = k * cos(angle) - h * sin(angle);
      const hazeWidth = 0.29 + 0.16 * radius + 0.11 * mass;
      const arms = exp(-(armY * armY) / (hazeWidth * hazeWidth)) * falloff;
      const density = lerp(
        0.14 + 0.86 * fog,
        0.075 + 0.43 * fog + arms * (0.51 + 0.2 * mass) + 0.24 * nucleus,
        gatherFog,
      );
      const warm =
        dye === 1
          ? 0
          : lerp(
              ease(0.49 + 0.32 * sin(8 * u - 0.46 * t) + 0.42 * swell + 0.22 * peak),
              ease(0.5 + 0.94 * armX + 0.25 * swell),
              gatherFog,
            );
      const opacity = clamp(density * (0.42 + 0.48 * pressure) * settings.cloudDensity);
      const brightness = 0.36 + 0.14 * fog + 0.22 * gatherFog * nucleus - 0.16 * tint * fusion;
      if (tint === 1 && fusion === 0) {
        for (let ch = 0; ch < 3; ch++) buf[i++] = lerp(palette[3][ch], 255, brightness);
        buf[i++] = 255 * opacity;
        continue;
      }
      // The same warped coordinates form the two arms and carry their pigments.
      const ribbon = dye > 0 ? 3 * (((polar - spin - angle + 0.23 * mass) * unit + 32) & 1023) : 0;
      const filaments = clamp(settings.cloudDensity * (0.09 + 0.43 * arms + 0.25 * fog + 0.16 * nucleus));
      const illumination = 0.44 + 0.16 * fog + 0.32 * filaments;
      const luminous = clamp(0.24 * filaments * filaments + 0.12 * nucleus + 0.09 * arms * fog);
      for (let ch = 0; ch < 3; ch++) {
        const hue = lerp(wheel[ribbon + ch], palette[3][ch], core);
        const dyed = lerp(hue * illumination, 255, luminous);
        if (dye === 1) {
          buf[i++] = dyed;
          continue;
        }
        const normal = lerp(palette[0][ch], palette[1][ch], warm * high);
        const vaporColor = lerp(normal, palette[2][ch], peak * ease((u - 0.24) / 0.53) * 0.82);
        const base = lerp(vaporColor, palette[3][ch], gatherFog * 0.57);
        const mistColor = lerp(lerp(base, palette[3][ch], tint), 255, brightness);
        buf[i++] = lerp(mistColor, dyed, dye);
      }
      buf[i++] = 255 * lerp(opacity, 1, dye);
    }
    pg.putImageData(field, 0, 0);
  }
  const mist = Array.from({ length: 86 }, (_, i) => ({
    seed: cells[5 * i],
    depth: cells[5 * i + 1],
    y: (cells[5 * i + 2] - 0.5) * 34,
    radius: 0.42 + 0.55 * cells[5 * i + 3],
    phase: tau * cells[5 * i + 4],
  }));
  function nebula(now, weight) {
    const width = end - R,
      t = cloudTime;
    if (now - fieldAt >= (curl > 0.01 ? 10 : 24) || fieldAt < 0 || !settings.playMotion) {
      vapor();
      fieldAt = now;
    }
    g.save();
    // Only the particle centers stop at the knob. Fog extends under both rounded corners.
    g.globalAlpha = weight;
    g.drawImage(gas, 0, 1, W, 42);
    g.globalCompositeOperation = "lighter";
    const glow = weight * settings.cloudDensity * (0.042 + 0.095 * pressure) * (1 - 0.76 * tint * fusion);
    haze(4, width * (0.147 + 0.078 * sin(0.67 * t)), 12 * cos(0.73 * t), width * 0.32, 41, glow);
    haze(2, width * (0.7 + 0.16 * cos(0.48 * t)), 16 * sin(0.63 * t), width * 0.36, 48, glow);
    haze(1, width * 0.5, 0, width * 0.45, 38, glow * curl);
    haze(2, width * 0.5, 0, width * 0.165, 11, 0.17 * curl * weight);
    if (tint * fusion > 0.001) {
      const phase = mistPhase + 0.055 * sin(0.63 * t) + (4.85 + 0.24 * sin(t * 0.8)) / (1 + 3.9 * 0.55 * 0.55);
      for (let j = 0; j < 2; j++) {
        const theta = phase + PI * j;
        haze(
          j ? 3 : 4,
          width * (0.5 + 0.27 * cos(theta)),
          11.5 * sin(theta) - 2.25 * cos(theta),
          width * 0.19,
          11,
          0.19 * weight * tint * fusion * settings.cloudDensity,
        );
      }
    }
    for (const d of mist) {
      const strength = ease((pressure - d.depth + 0.12) * 3.6);
      if (strength < 0.001) continue;
      const u = 1 - ((d.seed + wind * (0.6 + d.depth)) % 1);
      const w = 0.12 + 0.84 * d.depth;
      const spiral =
        mistPhase + 4.85 / (1 + 3.9 * w * w) + (d.phase > PI ? PI : 0) + 0.45 * sin(d.phase * 3 + turn);
      const a = d.depth < 0.62 ? spiral : d.phase + turn * (1.3 - 0.61 * d.depth);
      const px = width * lerp(u, 0.5 + 0.48 * w * cos(a), curl);
      const py = lerp(d.y + 2 * sin(t + d.phase), 18 * w * sin(a) - 3.7 * w * cos(a), curl);
      const opacity = weight * strength * (0.39 + 0.18 * sin(d.phase + 1.28 * t)) * ease(13 * min(u, 1 - u));
      g.fillStyle = "#ecebff";
      dotAt(px, py, d.radius * settings.starSize, opacity);
      if (curl > 0.005) haze(d.depth > 0.45 ? 1 : 2, px, py, 17, 10, opacity * 0.09 * curl);
    }
    g.restore();
  }
  function ringPoint(i, angle, width, weight, radius) {
    const near = (sin(angle) + 1) / 2;
    const depth = 0.86 + 0.14 * near;
    const xx = width * 0.5 * (1 + radius * depth * cos(angle)),
      yy = radius * (14.2 * sin(angle) - 5 * cos(angle));
    const alpha = weight * (0.27 + 0.67 * near);
    const size = settings.starSize * (0.62 + 1.12 * near) * (0.86 + 0.18 * cos(i * 1.2));
    if (near > 0.53) haze(0, xx, yy, 4 * size, 3 * size, 0.28 * alpha);
    starAt(xx, yy, size, alpha * twinkle(i));
  }
  function starAt(px, py, r, a) {
    if (a < 0.006 || r < 0.1) return;
    if (settings.particleShape === "dot") {
      dotAt(px, py, r, a);
      return;
    }
    if (settings.particleShape === "spark") {
      sparkle(px, py, r * 1.64, a);
      return;
    }
    g.globalAlpha = clamp(a);
    if (settings.particleShape === "diamond") {
      const y = 22 + py;
      g.beginPath();
      g.moveTo(px, y - 2 * r);
      g.lineTo(px + r * 1.5, y);
      g.lineTo(px, y + 2 * r);
      g.lineTo(px - r * 1.5, y);
      g.closePath();
      g.fill();
      return;
    }
    g.font = round(max(7, 6.3 * r + 2)) + 'px "Segoe UI Symbol",sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(settings.particleGlyph, px, 22 + py);
  }
  function twinkle(i) {
    return settings.effectTwinkle
      ? 0.18 + 1.12 * pow(0.5 + 0.5 * sin(clock * (3.3 + cells[i] * 3) + i * 4.27), 1.6)
      : 1;
  }
  function extras(width) {
    if (width < 5) return;
    const orbit = settings.particleStyle === "classic" ? 0 : gather;
    if (settings.effectDepth) {
      for (let i = 0; i < 32; i++) {
        const j = 6 * i,
          angle = cells[j] * tau + starTime * 2.55;
        const u = 1 - ((cells[j] + starTime * (0.34 + 0.25 * cells[j + 2])) % 1);
        const px = width * lerp(u, 0.5 + 0.48 * cos(angle), orbit);
        const py = lerp(33 * (cells[j + 1] - 0.5), 15 * sin(angle) - 3 * cos(angle), orbit);
        dotAt(
          px,
          py,
          0.45 + 0.51 * cells[j + 3],
          (0.42 + 0.34 * cells[j + 4]) * twinkle(i + 54) * ease(min(px, width - px) / 7),
        );
      }
    }
    if (!settings.playMotion) return;
    if (settings.effectMeteor) {
      const age = clock % 3.2;
      if (age < 0.8) {
        const p = age / 0.8,
          alpha = ease(p * 6) * ease((1 - p) * 5);
        for (let i = 14; i >= 0; i--) {
          const t = p - i * 0.016,
            a = t * 3.4 - 1.45;
          const px = width * lerp(0.99 - t, 0.5 + 0.46 * cos(a + 1.2), orbit);
          const py = lerp(-14 + 28 * t, 16 * sin(a + 1.2), orbit);
          const s = alpha * (1 - i / 15) ** 2 * ease((width - px) / 6);
          if (!i) {
            haze(0, px, py, 10, 7, s * 0.76);
            sparkle(px, py, 2.3, s);
          } else dotAt(px, py, 1.35 - i * 0.063, s * 0.71);
        }
      }
    }
    const b = (clock - burstAt) / 0.84;
    if (settings.effectBurst && b >= 0 && b < 1) {
      const q = 1 - (1 - b) ** 3,
        f = ease(b * 12) * (1 - b * b);
      haze(0, width - 10, 0, 52, 28, 0.63 * f * (1 - b));
      for (let i = 0; i < 23; i++) {
        const px = width - q * (9 + 90 * cells[i * 5 + 1]),
          py = (cells[i * 5 + 2] - 0.5) * q * 39;
        if (i % 5 === 0) sparkle(px, py, (1.75 + cells[5 * i]) * (1 - 0.3 * b), f);
        else dotAt(px, py, 0.5 + cells[5 * i], f);
      }
    }
  }
  // Preserve the chosen endpoint after shading the rail, before drawing sparks.
  let edgeCache = null;
  function paintEdge(right) {
    const extent = right - R;
    if (extent < 1 || (!view && !active())) return;
    const color = colorAt(active() ? last + 1 : view);
    if (!edgeCache || edgeCache.color !== color || edgeCache.extent !== extent) {
      const end = max(0.25, extent - 12),
        start = max(0, end - min(48, extent * 0.55));
      const fade = g.createLinearGradient(start, 0, end, 0);
      fade.addColorStop(0, color + "00");
      fade.addColorStop(0.28, color + "26");
      fade.addColorStop(0.74, color + "d7");
      fade.addColorStop(1, color);
      edgeCache = { color, extent, fade, start };
    }
    g.globalAlpha = 1;
    g.fillStyle = edgeCache.fade;
    g.fillRect(edgeCache.start, 1, right - edgeCache.start, 42);
  }
  function scene(now) {
    g.clearRect(0, 0, W, 44);
    const right = clamp(x, W),
      clear = max(0, x - R * (1.12 + max(0, impact(now))));
    if (right > R + 0.1) {
      g.save();
      g.beginPath();
      g.roundRect(0, 1, W, 2 * R, R);
      g.clip();
      g.beginPath();
      g.rect(0, 0, right, 44);
      g.clip();
      const orbit = settings.particleStyle === "classic" ? 0 : tint * fusion;
      if (orbit < 1 || cloud === 1) {
        g.fillStyle = orbit === 1 ? colors[3] : gradient(right);
        g.fillRect(0, 1, right, 42);
      }
      if (cloud < 1) orbitColor(clear, orbit);
      g.fillStyle = "#0d0a19";
      g.globalAlpha = 0.11 + 0.13 * ring * gather + 0.14 * cloud + 0.2 * curl * cloud;
      g.fillRect(0, 1, right, 42);
      if (lit > 0.001 && cloud < 0.999 && settings.particleStyle !== "classic") {
        if (now - lastScene >= 15 || lastScene < 0 || !settings.playMotion) {
          texture();
          lastScene = now;
        }
        g.globalAlpha = lit * (1 - cloud) * (1 - 0.59 * orbit);
        g.drawImage(small, 0, 1, W, 42);
        if (ring > 0.001) {
          const a = 1.135 * travel + 0.65 * anticipation - 1.57;
          haze(
            4,
            clear * lerp(0.74, 0.5 + 0.41 * cos(a), orbit),
            lerp(9, 12.5 * sin(a) - 4 * cos(a), orbit),
            clear * 0.44,
            23,
            lit * ring * 0.22,
          );
        }
      }
      if (cloud > 0.001 && pressure > 0.001) {
        nebula(now, cloud);
      }
      g.globalAlpha = 0.7;
      g.fillStyle = dust;
      g.fillRect(0, 1, right, 42);
      paintEdge(right);
      g.fillStyle = "#fff";
      extras(clear);
      if (settings.particleStyle !== "classic" && ring * gather > 0.001) {
        for (let i = 0; i < 19; i++)
          ringPoint(
            i,
            (i * tau) / 19 + travel * 1.17 + anticipation * 0.75,
            clear,
            gather * ring,
            0.73 + 0.023 * cos(i * 1.07),
          );
      }
      for (const d of dots) {
        const phi = tau * d.p,
          wiggle = phi + (clock * tau) / 3;
        const blend = settings.particleStyle === "classic" ? 0 : gather + d.jitter * gather * (1 - gather);
        const a = d.angle + anticipation * d.drift + travel * d.speed;
        let px = home(d),
          py = d.homeY,
          r = d.r,
          alpha;
        if (d.tick) {
          if (!settings.showTicks || settings.reachedTicks === "hidden") continue;
          py = 0;
          r = 2.35 * (1 + 0.61 * marks[d.n] * settings.hoverScale);
          g.fillStyle = settings.reachedTicks === "dim" ? railColor : "#fff";
          dotAt(px, py, r, 0.89 * (1 - blend) * ease((clear - px) / 9));
          g.fillStyle = "#fff";
          continue;
        }
        if (settings.particleStyle === "classic") {
          px = (end - R) * (1 - ((d.p + starTime * (0.68 + 0.64 * cells[d.i])) % 1));
          py = (cells[13 + d.i] - 0.5) * 31;
        }
        alpha =
          clamp((15 + 4 * peak + 4 * gather) * settings.starDensity - d.i) *
          (0.74 + 0.11 * sin(phi + clock * 2.46));
        const b = d.angle + anticipation * 0.58 + travel * (1.11 + 0.048 * cos(d.i * 5));
        const near = 0.5 + 0.5 * sin(b);
        const plane = 0.96 + 0.018 * cos(2 * phi);
        const galaxyRadius = 0.23 + 0.73 * ((d.i * 0.618 + 0.06) % 1);
        const c = d.angle + anticipation * d.drift + travel * (1.46 - 0.69 * galaxyRadius);
        const ax = d.rx * cos(a),
          ay = d.ry * sin(a);
        const bx = plane * (0.84 + 0.16 * near) * cos(b),
          by = plane * (14.25 * sin(b) - 5 * cos(b));
        const cx = galaxyRadius * cos(c),
          cy = galaxyRadius * (14 * sin(c) - 4 * cos(c));
        px = lerp(px, clear * 0.5 * (1 + ax + ring * (bx - ax) + cloud * (cx - ax)), blend);
        py = lerp(py, ay + ring * (by - ay) + cloud * (cy - ay), blend);
        r *= settings.starSize;
        r *= 1 + ring * blend * ((0.6 + near * 1.56) / d.r - 1) + cloud * blend * (0.23 * cos(phi * 3) - 0.1);
        alpha *= lerp(1, 0.48 + 0.78 * near, ring * blend) * twinkle(d.i);
        if (settings.particleStyle === "classic" && gather > 0.01) alpha *= 1 - 0.19 * gather;
        const wave = clamp(1 - abs(age - 0.31 * (1 - px / W) - 0.055) / 0.093);
        px -= wave * 5.85;
        r *= 1 + 0.38 * wave;
        alpha = min(1, alpha + wave * 0.29);
        alpha *= ease((clear - px - r - 1) / 10) * ease(px / 7.5) * ease((18.75 - abs(py) - 0.55 * r) / 1.5);
        if (ring * blend > 0.001 || cloud * blend > 0.001)
          haze(
            cloud > 0.5 ? (d.i % 2) + 1 : 0,
            px,
            py,
            r * 4,
            r * 3.6,
            alpha * blend * (ring * 0.46 * near + cloud * 0.52),
          );
        starAt(px, py, r, alpha);
      }
      g.restore();
    }
    if (settings.showTicks) {
      g.fillStyle = railColor;
      for (let i = 0; i <= last; i++)
        if (at(i) > x + R - 1) dotAt(at(i), 0, 2.4 * (1 + 0.68 * marks[i] * settings.hoverScale), 1);
    }
    g.globalAlpha = 1;
  }
  function pulse(t, period, damping) {
    if (t <= 0) return 0;
    const z = (t * tau) / period,
      k = sqrt(1 - damping * damping);
    return 1 - exp(-damping * z) * (cos(k * z) + (damping * sin(k * z)) / k);
  }
  function impact(now) {
    if (hit < 0 || now - hit > 510 || !settings.playMotion) return 0;
    const t = now - hit;
    return 0.245 * (pulse(t, 218, 0.52) - pulse(t - 81, 218, 0.52));
  }
  // Keep the thumb and infinity button circular outside the pull transition.
  function silhouette(cx, a, b) {
    const gap = abs(end - cx);
    const path = new Path2D();
    const circle = (c, r) => {
      path.moveTo(c + r, 0);
      path.arc(c, 0, r, 0, tau);
      path.closePath();
    };
    if (gap >= a + b + 12) {
      circle(cx, a);
      circle(end, b);
      return path;
    }
    if (gap < 0.15) {
      circle(end, max(a, b));
      return path;
    }
    // Smoothly join the squared half-heights of the two circles during a pull.
    const k = 2 * R * 16 * ease(gap / 45),
      left = min(cx - a, end - b),
      right = max(cx + a, end + b),
      count = Math.ceil((right - left) * 2.4),
      rows = [];
    function close() {
      if (!rows.length) return;
      path.moveTo(rows[0][0], 0);
      for (const [z, h] of rows) path.lineTo(z, -h);
      for (let i = rows.length - 1; i >= 0; i--) path.lineTo(rows[i][0], rows[i][1]);
      path.closePath();
      rows.length = 0;
    }
    for (let i = 0; i <= count; i++) {
      const z = lerp(left, right, i / count),
        u = a * a - (z - cx) ** 2,
        v = b * b - (z - end) ** 2,
        h2 = max(u, v) + max(0, k - abs(u - v)) ** 2 / (4 * k);
      if (h2 < 0) {
        close();
        continue;
      }
      rows.push([z, sqrt(h2)]);
    }
    close();
    return path;
  }
  function handle(now) {
    const dist = abs(x - end),
      hitSize = impact(now),
      pull = clamp((x - top) / 6) * (1 - tint) * clamp(dist / 30);
    const a = R * (1 + 0.12 * pull + hitSize + 0.09 * headScale * settings.hoverScale * (enabled ? 0 : 1));
    const b =
      R *
      (1 -
        0.095 * pull * ease((interval - dist - 5) / 12) * clamp(1 - load / 0.18) ** 3 +
        hitSize +
        0.065 * goalScale * settings.hoverScale);
    if (x === handleX && abs(a - handleA) < 0.005 && abs(b - handleB) < 0.005) return;
    handleX = x;
    handleA = a;
    handleB = b;
    kn.clearRect(-12, -34, W + 24, 68);
    kn.fillStyle = "#fff";
    kn.shadowColor = "rgba(15,5,40,.29)";
    kn.shadowBlur = 4 * dpr;
    kn.shadowOffsetY = 1.3 * dpr;
    kn.fill(silhouette(x, a, b));
  }
  function to(z, mode = "settle") {
    dest = z;
    if (mode === "follow" || !settings.playMotion || abs(z - x) < 0.01) {
      x = z;
      spring = null;
    } else spring = { from: x, time: performance.now(), mode };
    wake();
  }
  function activate(now) {
    hit = now;
    age = 0;
    if (!plan) pairOrbits();
    to(end, "snap");
  }
  function arm(now) {
    if (armed) return;
    armed = true;
    load = 1;
    activate(now);
    feedback();
  }
  function discharge() {
    if (armed) hit = -1;
    armed = false;
    charge = null;
    load = 0;
  }
  // Physics, charge timer, and particle clocks share one frame. With motion
  // disabled the charge timer still runs, but decorative clocks remain frozen.
  function frame(now) {
    raf = 0;
    if (disposed || !W || !onscreen || document.hidden || !pad.isConnected) return;
    const ms = prev ? clamp(now - prev, 50) : 16.67,
      dt = !settings.playMotion ? 0 : ms / 1000;
    prev = now;
    if (charge !== null && !armed) {
      load = clamp((now - charge) / down.duration);
      if (load >= 1) arm(now);
    }
    if (spring) {
      const t = max(0, now - spring.time),
        snap = spring.mode === "snap";
      const full = settings.motion === "full",
        duration = settings.motion === "fast" ? 92 : full ? 280 : 205;
      const mix = snap ? pulse(t, 177, 0.7) : full ? pulse(t, 182, 0.77) : 1 - (1 - clamp(t / duration)) ** 3.6;
      x = lerp(spring.from, dest, mix);
      if (t >= (snap ? 300 : duration) || !settings.playMotion) {
        x = dest;
        spring = null;
      }
    }
    const lock = active(),
      shine = lock || view === last || over > 0;
    const rise = lock ? 1 : 0;
    tint += Math.sign(rise - tint) * min(abs(rise - tint), ms / 140);
    const blendTarget = Number(settings.mixStages);
    fusion = !settings.playMotion || !tint ? blendTarget : smooth(fusion, blendTarget, ms, 54);
    lit += Math.sign(Number(shine) - lit) * min(abs(Number(shine) - lit), ms / 140);
    const touching = clamp((x - top - 4.6) / 19.36);
    const hold = (1 - cos(load * PI)) / 2;
    const target = lock ? 1 : over > 0 ? hold + (1 - hold) * 0.42 * touching : 0;
    if (target > 0 && !plan) pairOrbits();
    if (target > 0) gather = smooth(gather, target, ms, 90);
    else gather = max(0, pow(gather, 0.25) - ms / 280) ** 4;
    const hoverTarget = Number(!down && abs(hover - x) < R),
      goalTarget = Number(!down && abs(hover - end) < R + 1);
    const ringTarget = Number(settings.particleStyle === "ring"),
      cloudTarget = Number(settings.particleStyle === "cloud");
    ring = !settings.playMotion ? ringTarget : smooth(ring, ringTarget, ms, 80);
    cloud = !settings.playMotion ? cloudTarget : smooth(cloud, cloudTarget, ms, 80);
    goalScale = !settings.playMotion ? goalTarget : smooth(goalScale, goalTarget, ms, 45);
    let marksMoving = false;
    for (let i = 0; settings.showTicks && i <= last; i++) {
      const near = Number(!down && !enabled && abs(hover - at(i)) < 15);
      marks[i] = !settings.playMotion ? near : smooth(marks[i], near, ms, 42);
      marksMoving ||= near !== marks[i];
    }
    headScale = smooth(headScale, hoverTarget, ms, 45);
    if (!settings.playMotion) {
      gather = target;
      tint = rise;
      lit = Number(shine);
      headScale = hoverTarget;
      age = 2;
    }
    clock += dt;
    const extension = clamp((x - R) / (top - R));
    const levelFog = clamp(powerAt(extension) + 0.12 * gather);
    pressure = !settings.playMotion ? levelFog : smooth(pressure, levelFog, ms, 63);
    high = ease((pressure - 0.22) / 0.32);
    peak = ease((pressure - 0.55) / 0.32);
    curl = !settings.playMotion ? gather : smooth(curl, gather, ms, gather > curl ? 108 : 157);
    const gasStep = dt * settings.cloudDrift;
    cloudTime += gasStep * (0.33 + 0.29 * high + 0.3 * peak);
    wind += gasStep * (0.012 + 0.027 * high + 0.042 * peak);
    turn += gasStep * (0.12 + 0.82 * curl) * (0.6 + 0.4 * settings.orbitSpeed);
    mistPhase += gasStep * curl * (0.36 + 0.25 * settings.orbitSpeed);
    starTime += dt * (0.04 + 0.064 * high + 0.08 * peak + 0.12 * gather) * settings.orbitSpeed * 0.5;
    if (!gather && !target) {
      plan = false;
      anticipation = travel = 0;
      flow =
        (flow +
          dt *
            lerp(0.05 + 0.056 * high + 0.044 * peak, 0.025 + 0.049 * high + 0.065 * peak, cloud) *
            settings.orbitSpeed *
            0.5) %
        1;
    } else if (lock) {
      age = min(2, age + dt * 0.82);
      travel += dt * 0.82 * settings.orbitSpeed * (1 - 0.35 * clamp((age - 0.62) / 0.44));
    } else if (over > 0) anticipation += dt;
    feedback();
    // Use whole refresh intervals for idle particles. Track motion at native refresh.
    if (ms > 0 && ms < 24) frameSpacing = lerp(frameSpacing, ms, 0.1);
    const stride = max(1, round(12 / frameSpacing));
    if (
      ++skipped >= stride ||
      spring ||
      x !== lastX ||
      dirty ||
      !settings.playMotion ||
      marksMoving ||
      (hit >= 0 && now - hit < 550)
    ) {
      scene(now);
      skipped = 0;
      lastX = x;
      dirty = false;
    }
    handle(now);
    if (
      spring ||
      (charge !== null && !armed) ||
      (settings.playMotion &&
        (extension > 0.001 ||
          lit > 0 ||
          gather > 0 ||
          marksMoving ||
          headScale !== hoverTarget ||
          goalScale !== goalTarget ||
          ring !== ringTarget ||
          cloud !== cloudTarget ||
          (hit >= 0 && now - hit < 550)))
    )
      wake();
  }
  function wake() {
    if (W && !raf && onscreen && !disposed && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function updateVisibility() {
    if (!onscreen || disposed || document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      prev = 0;
      finish(false);
    } else wake();
  }
  function save() {
    api.commit(selected, enabled, false);
  }
  function toggle() {
    discharge();
    over = 0;
    hover = -100;
    enabled = !enabled;
    view = selected;
    if (enabled) activate(performance.now());
    else {
      hit = -1;
      to(pos());
    }
    feedback();
    save();
  }
  function choose(i) {
    enabled = false;
    selected = view = i;
    hit = -1;
    to(pos());
    feedback();
    save();
  }
  // Preview only while dragging. A cancelled pointer restores both the manual
  // level and Persistent state, without changing the model's effort.
  function drag(e) {
    const d = down;
    if (!d || d.id !== e.pointerId) return;
    const dx = (e.clientX - d.client) / d.zoom;
    if (abs(dx) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.button && !d.on) return;
    if (d.button && enabled) {
      if (dx > -15) {
        to(end - 8.9 * clamp(-dx / 15), "follow");
        return;
      }
      enabled = false;
      hit = -1;
      d.released = true;
      d.origin = end;
      d.distance = min(d.distance, interval - 2);
      d.minX = 0;
    }
    if (d.released && !d.returning) {
      d.minX = min(d.minX, dx);
      if (dx <= -interval || dx - d.minX >= 2) {
        d.returning = true;
        d.resumeFrom = x;
        d.resumeDx = dx;
      } else {
        const p = clamp((-dx - 15) / (interval - 15));
        over = 0;
        discharge();
        view = last;
        to(end - 8.9 - (interval - 8.9) * p, "follow");
        feedback();
        return;
      }
    }
    const raw = d.origin + dx;
    over = max(0, raw - top);
    const distancePx = round(over);
    if (distancePx <= d.distance - 7) discharge();
    else if (distancePx >= d.distance && charge === null) charge = performance.now();
    const u = clamp(over / d.distance);
    view = detent(raw);
    if (!armed) {
      const follow = max(R, min(top, raw) + (interval / 35) * 26 * u * (1 - 0.44 * u));
      const blend =
        d.returning && d.resumeDx > -interval && d.resumeDx < -2 && dx >= d.resumeDx
          ? ease((dx - d.resumeDx) / max(1, -d.resumeDx - 2))
          : 1;
      if (over === 0 && (settings.motion === "fast" || settings.motion === "smooth")) {
        if (dest !== at(view)) to(at(view));
      } else to(blend < 1 ? lerp(d.resumeFrom, follow, blend) : follow, "follow");
    }
    feedback();
    wake();
  }
  listen(pad, "pointerdown", (e) => {
    if (locked || !W || down || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    hover = -100;
    const box = pad.getBoundingClientRect(),
      zoom = abs(box.width - W) < 0.51 ? 1 : box.width / W,
      local = (e.clientX - box.left) / zoom;
    const button = goal.contains(e.target),
      el = button ? goal : range,
      thumb = abs(local - x) <= R + 1;
    const distance = round(
      min(
        settings.pullDistance * unitScale,
        max(35, (innerWidth - box.left) / zoom - top - 4 - max(0, local - top)),
      ),
    );
    down = {
      id: e.pointerId,
      client: e.clientX,
      el,
      zoom,
      distance,
      duration: settings.holdMs,
      button,
      on: enabled,
      origin: thumb ? x : local,
      moved: false,
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      down = null;
      return;
    }
    // The custom drag prevents the range's native pointer handling. Keep its
    // keyboard controls available immediately after a mouse click.
    if (e.pointerType === "mouse") el.focus({ preventScroll: true });
    api.start();
    pad.setAttribute("data-grab", "");
    if (!button && (!thumb || enabled)) {
      enabled = false;
      hit = -1;
      view = detent(local);
      to(at(view));
    }
    feedback();
    wake();
  });
  listen(pad, "pointermove", (e) => {
    if (down) drag(e);
    else if (e.pointerType === "mouse") {
      const rect = pad.getBoundingClientRect();
      hover = ((e.clientX - rect.left) * W) / rect.width;
      wake();
    }
  });
  listen(pad, "pointerleave", () => {
    hover = -100;
    wake();
  });
  function finish(commit) {
    const d = down;
    if (!d) return;
    if (commit && charge !== null && performance.now() - charge >= d.duration && !armed) arm(performance.now());
    down = null;
    pad.removeAttribute("data-grab");
    hover = -100;
    over = 0;
    if (d.el.hasPointerCapture(d.id)) d.el.releasePointerCapture(d.id);
    if (!commit) {
      discharge();
      enabled = d.on;
      view = selected;
      hit = -1;
      to(pos());
      feedback();
      return;
    }
    if (d.button && !d.released) {
      if (!d.moved) toggle();
      else {
        to(pos());
        feedback();
      }
      return;
    }
    if (armed) {
      enabled = true;
      armed = false;
      view = selected;
    } else {
      enabled = false;
      selected = view;
      if (abs(dest - pos()) > 0.01) to(pos());
    }
    discharge();
    feedback();
    wake();
    save();
  }
  listen(pad, "pointerup", (e) => {
    if (down?.id === e.pointerId) {
      drag(e);
      finish(true);
    }
  });
  for (const name of ["pointercancel", "lostpointercapture"])
    listen(pad, name, (e) => {
      if (down?.id === e.pointerId) finish(false);
    });

  listen(goal, "click", (e) => {
    if (!locked && !down && e.detail === 0) toggle();
  });
  listen(range, "input", () => {
    if (!locked && !down) choose(+range.value);
  });
  listen(range, "keydown", (e) => {
    if (!locked && !down && enabled && ["Home", "End", "ArrowLeft", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      choose(e.key === "Home" ? 0 : last);
    }
  });
  listen(
    pad,
    "wheel",
    (e) => {
      if (!settings.wheelTrack || locked || down || !pad.isConnected) return;
      const step = wheelStep(e, gesture, performance.now());
      if (!step) return;
      const next = (enabled ? last + 1 : selected) + step;
      if (next < 0 || next > last) return;
      enabled = false;
      selected = view = next;
      hit = -1;
      to(pos());
      api.commit(selected, false, true);
      feedback(true);
    },
    { passive: false },
  );
  listen(window, "blur", () => finish(false));
  listen(window, "keydown", (e) => {
    if (e.key === "Escape") finish(false);
  });
  listen(document, "visibilitychange", updateVisibility);
  function measure() {
    const size = pad.clientWidth * unitScale;
    if (size <= R + interval + 22 || W === size || disposed) return;
    finish(false);
    W = size;
    end = W - 22;
    top = end - interval;
    step = (top - R) / max(1, last);
    dpr = min((devicePixelRatio || 1) / unitScale, 2);
    stars.width = round(W * dpr);
    stars.height = round(44 * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    glass.width = round((W + 24) * dpr);
    glass.height = round(68 * dpr);
    kn.setTransform(dpr, 0, 0, dpr, 12 * dpr, 34 * dpr);
    dust = g.createPattern(grain, "repeat");
    handleX = -1;
    lastScene = fieldAt = -1;
    spring = null;
    x = dest = pos();
    dirty = true;
    wake();
  }
  function configure(s) {
    settings = s;
    pad.dataset.motion = s.playMotion ? "on" : "off";
    const next = [s.startColor, s.midColor, s.endColor, s.persistentColor];
    if (next.some((c, i) => c !== colors[i])) {
      stops = levels.map((_, i) => studioColor(levels, i, s));
      colors = next;
      gradientCache = null;
      setPalette();
    }
    fieldAt = -1;
    dirty = true;
    wake();
  }
  function sync(s, i, on, lock = false, pending = false) {
    locked = lock;
    range.disabled = goal.disabled = locked;
    if (locked && down) finish(false);
    if (settings !== s) configure(s);
    if (down || pending) return;
    if (i !== selected || enabled !== on) {
      selected = view = i;
      enabled = on;
      to(pos());
      feedback(true);
    }
  }
  configure(settings);
  ring = Number(settings.particleStyle === "ring");
  cloud = Number(settings.particleStyle === "cloud");
  fusion = Number(settings.mixStages);
  pressure = on ? 1 : powerAt(last ? index / last : 1);
  curl = tint = gather = Number(on);
  lit = Number(on || index === last);
  syncTheme();
  measure();
  const theme = new MutationObserver(syncTheme);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const resize = new ResizeObserver(measure);
  resize.observe(pad);
  const visibility = new IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
    updateVisibility();
  });
  visibility.observe(pad);
  return {
    sync,
    cancel: () => finish(false),
    dispose() {
      disposed = true;
      events.abort();
      resize.disconnect();
      visibility.disconnect();
      theme.disconnect();
      cancelAnimationFrame(raf);
      down = null;
      delete pad.dataset.grab;
      delete pad.dataset.motion;
      delete pad.dataset.phase;
      pad.style.removeProperty("--ces-tone");
      pad.replaceChildren();
    },
  };
}
