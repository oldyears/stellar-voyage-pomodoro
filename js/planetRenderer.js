function seededRandom(seed) {
  let t = (seed + 1) >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRingHalf(ctx, cx, cy, radius, visual, isFront) {
  if (!visual.hasRings) return;
  const rx = radius * (visual.ringWidth || 1.95);
  const ry = radius * 0.34;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(visual.ringTilt || -0.28);

  // Clip either top (back) half or bottom (front) half
  ctx.beginPath();
  if (isFront) {
    ctx.rect(-rx - 10, 0, (rx + 10) * 2, ry + 20);
  } else {
    ctx.rect(-rx - 10, -ry - 20, (rx + 10) * 2, ry + 20);
  }
  ctx.clip();

  const innerR = radius * 1.24;
  const outerR = rx;
  const bands = [
    { start: 0.0, end: 0.34, alpha: 0.36, width: 1.8 },
    { start: 0.38, end: 0.44, alpha: 0.08, width: 1.0 }, // Cassini division gap
    { start: 0.48, end: 0.86, alpha: 0.56, width: 2.2 },
    { start: 0.9, end: 1.0, alpha: 0.24, width: 1.2 }
  ];

  for (const band of bands) {
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const t = band.start + ((band.end - band.start) * (i + 0.5)) / steps;
      const bandRx = innerR + (outerR - innerR) * t;
      const bandRy = bandRx * (ry / outerR);
      ctx.beginPath();
      ctx.ellipse(0, 0, bandRx, bandRy, 0, 0, Math.PI * 2);
      ctx.strokeStyle = visual.ringColor || "rgba(235, 214, 173, 0.52)";
      ctx.globalAlpha = band.alpha;
      ctx.lineWidth = Math.max(1, radius * 0.032 * band.width);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawSurfaceDetails(ctx, cx, cy, radius, visual, timeSec) {
  const rand = seededRandom(visual.seed || 77);
  const style = visual.surfaceStyle || "craters";
  const drift = ((timeSec * 0.018) % 1) * radius * 0.55;

  ctx.save();
  ctx.globalAlpha = 0.28;

  if (style === "bands") {
    for (let i = -4; i <= 4; i++) {
      const y = cy + (i / 4.8) * radius;
      const bandH = radius * (0.09 + rand() * 0.08);
      ctx.fillStyle = i % 2 === 0 ? visual.accentColor : visual.baseColor;
      ctx.globalAlpha = 0.14 + rand() * 0.16;
      ctx.beginPath();
      ctx.ellipse(cx + Math.sin(timeSec * 0.2 + i) * 3, y, radius * 1.15, bandH, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Subtle storm eye
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = visual.accentColor;
    ctx.beginPath();
    ctx.ellipse(cx + radius * 0.22, cy + radius * 0.18, radius * 0.17, radius * 0.09, -0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === "craters") {
    for (let i = 0; i < 11; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * radius * 0.72;
      const cr = radius * (0.06 + rand() * 0.12);
      const px = cx + Math.cos(angle) * dist;
      const py = cy + Math.sin(angle) * dist;

      ctx.globalAlpha = 0.24;
      ctx.fillStyle = visual.darkColor;
      ctx.beginPath();
      ctx.arc(px, py, cr, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = visual.rimColor;
      ctx.lineWidth = Math.max(0.8, radius * 0.015);
      ctx.beginPath();
      ctx.arc(px, py, cr, Math.PI * 0.85, Math.PI * 1.85);
      ctx.stroke();
    }
  } else if (style === "fractures") {
    ctx.strokeStyle = visual.accentColor;
    ctx.lineWidth = Math.max(0.9, radius * 0.018);
    ctx.globalAlpha = 0.36;
    for (let i = 0; i < 8; i++) {
      let px = cx + (rand() - 0.5) * radius * 1.3;
      let py = cy + (rand() - 0.5) * radius * 1.3;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let s = 0; s < 4; s++) {
        px += (rand() - 0.45) * radius * 0.48;
        py += (rand() - 0.45) * radius * 0.48;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (style === "earth" || style === "oceans") {
    // Organic landmass / cloud ribbons
    ctx.fillStyle = visual.accentColor;
    ctx.globalAlpha = 0.34;
    for (let i = 0; i < 6; i++) {
      const px = cx + ((rand() - 0.5) * radius * 1.2 + drift * 0.2) % (radius * 1.1);
      const py = cy + (rand() - 0.5) * radius * 1.15;
      ctx.beginPath();
      ctx.ellipse(px, py, radius * (0.24 + rand() * 0.22), radius * (0.1 + rand() * 0.12), rand() * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate atmospheric cloud wisps
    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 4; i++) {
      const py = cy + (rand() - 0.5) * radius * 1.3;
      ctx.beginPath();
      ctx.ellipse(cx - radius * 0.1 + drift * 0.3, py, radius * 0.62, radius * 0.06, -0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === "twilight") {
    // Luminous meridian band
    const grad = ctx.createLinearGradient(cx - radius * 0.3, cy - radius, cx + radius * 0.3, cy + radius);
    grad.addColorStop(0, "transparent");
    grad.addColorStop(0.5, visual.accentColor);
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    // Dreamy layered clouds
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 === 0 ? visual.accentColor : visual.baseColor;
      ctx.globalAlpha = 0.18;
      const py = cy + (rand() - 0.5) * radius * 1.4;
      ctx.beginPath();
      ctx.ellipse(cx + (rand() - 0.5) * radius * 0.4, py, radius * 0.88, radius * 0.11, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function drawPlanet(ctx, planet, cx, cy, baseRadius, timeSec = 0, options = {}) {
  const visual = planet.visual;
  const radius = baseRadius * (options.ignoreScale ? 1 : visual.radiusScale || 1);
  const locked = Boolean(options.locked);

  ctx.save();
  if (locked) {
    ctx.filter = "grayscale(0.85) brightness(0.45)";
  }

  // Orbiting moon behind planet
  const moonAngle = timeSec * 0.55 + (visual.seed || 0);
  const moonBehind = Math.sin(moonAngle) < 0;
  const drawMoon = () => {
    if (!visual.hasMoon || options.hideMoon) return;
    const mx = cx + Math.cos(moonAngle) * radius * 1.62;
    const my = cy + Math.sin(moonAngle) * radius * 0.46 - radius * 0.12;
    const mr = Math.max(2.6, radius * 0.11);

    ctx.save();
    const mg = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.1, mx, my, mr);
    mg.addColorStop(0, visual.moonColor || "#dfd9cc");
    mg.addColorStop(1, "#181a22");
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (moonBehind) drawMoon();

  // Back half of planetary rings
  drawRingHalf(ctx, cx, cy, radius, visual, false);

  // Outer atmospheric halo
  const halo = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.65);
  halo.addColorStop(0, visual.glowColor || "rgba(230, 167, 86, 0.22)");
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Sphere clip
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  // 3D directional lighting from top-left
  const sphereGrad = ctx.createRadialGradient(
    cx - radius * 0.36,
    cy - radius * 0.34,
    radius * 0.08,
    cx + radius * 0.15,
    cy + radius * 0.18,
    radius * 1.25
  );
  sphereGrad.addColorStop(0, visual.baseColor);
  sphereGrad.addColorStop(0.54, visual.midColor);
  sphereGrad.addColorStop(1, visual.darkColor);
  ctx.fillStyle = sphereGrad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Surface texture layer
  drawSurfaceDetails(ctx, cx, cy, radius, visual, timeSec);

  // Terminator shadow on bottom-right
  const shadowGrad = ctx.createRadialGradient(
    cx - radius * 0.35,
    cy - radius * 0.35,
    radius * 0.45,
    cx + radius * 0.35,
    cy + radius * 0.35,
    radius * 1.15
  );
  shadowGrad.addColorStop(0, "rgba(4, 6, 12, 0)");
  shadowGrad.addColorStop(0.68, "rgba(4, 6, 12, 0.25)");
  shadowGrad.addColorStop(1, "rgba(4, 6, 12, 0.86)");
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Luminous atmospheric rim arc
  ctx.strokeStyle = visual.rimColor || "rgba(255, 244, 224, 0.65)";
  ctx.lineWidth = Math.max(1.2, radius * 0.036);
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - ctx.lineWidth * 0.35, Math.PI * 0.82, Math.PI * 1.62);
  ctx.stroke();

  ctx.restore();

  // Front half of planetary rings
  drawRingHalf(ctx, cx, cy, radius, visual, true);

  if (!moonBehind) drawMoon();
  ctx.restore();
}
