import { drawPlanet } from "./planetRenderer.js";

function quadBezierPoint(p0, p1, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y
  };
}

function quadBezierTangent(p0, p1, p2, t) {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return Math.atan2(dy, dx);
}

export class SpaceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.nebulaCanvas = document.createElement("canvas");
    this.stars = [];
    this.shootingStars = [];
    this.particles = [];

    this.mouseNorm = { x: 0, y: 0 };
    this.parallax = { x: 0, y: 0 };

    // Flight state fed from app.js
    this.flight = {
      status: "IDLE",
      progress: 0,
      originPlanet: null,
      targetPlanet: null
    };

    this.ignitionEndTime = 0;
    this.driftStartTime = 0;
    this.driftEndTime = 0;
    this.driftSeverity = 1;
    this.nextShootingStarAt = performance.now() + 5000;

    this._initStars();
    this.resize();
    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener("resize", () => this.resize());
    window.visualViewport?.addEventListener("resize", () => this.resize());
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      this.mouseNorm.x = (e.clientX / Math.max(1, this.width) - 0.5) * 2;
      this.mouseNorm.y = (e.clientY / Math.max(1, this.height) - 0.5) * 2;
    });
  }

  _computeSafeSkyBand(W, H) {
    const isZen = document.body.classList.contains("zen-mode");
    const topHud = document.getElementById("top-hud");
    const bottomHud = document.getElementById("bottom-hud");

    let skyTop = isZen ? H * 0.08 : H * 0.14;
    let skyBottom = H * 0.68;

    if (!isZen && topHud) {
      const r = topHud.getBoundingClientRect();
      if (r.height > 0) skyTop = Math.max(skyTop, r.bottom + 12);
    }
    if (bottomHud) {
      const r = bottomHud.getBoundingClientRect();
      if (r.height > 0) skyBottom = Math.min(skyBottom, r.top - 12);
    }

    const skyH = Math.max(80, skyBottom - skyTop);
    return { skyTop, skyBottom: skyTop + skyH, skyH };
  }

  _initStars() {
    const tints = ["#EDE6D6", "#CFE0FF", "#F5D9AD", "#DFECFF"];
    this.stars = [];
    for (let i = 0; i < 260; i++) {
      const layer = i < 150 ? 1 : i < 230 ? 2 : 3;
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        layer,
        radius: layer === 1 ? 0.65 + Math.random() * 0.5 : layer === 2 ? 0.9 + Math.random() * 0.7 : 1.3 + Math.random() * 0.9,
        alpha: 0.25 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.4,
        color: tints[i % tints.length]
      });
    }
  }

  _buildNebulaCache() {
    const w = Math.max(1, Math.floor(this.width * 0.5));
    const h = Math.max(1, Math.floor(this.height * 0.5));
    this.nebulaCanvas.width = w;
    this.nebulaCanvas.height = h;
    const nctx = this.nebulaCanvas.getContext("2d");

    nctx.clearRect(0, 0, w, h);

    const clouds = [
      { x: w * 0.24, y: h * 0.34, r: w * 0.38, c1: "rgba(38, 62, 108, 0.20)", c2: "rgba(10, 15, 26, 0)" },
      { x: w * 0.76, y: h * 0.28, r: w * 0.35, c1: "rgba(116, 78, 42, 0.14)", c2: "rgba(10, 15, 26, 0)" },
      { x: w * 0.54, y: h * 0.68, r: w * 0.42, c1: "rgba(32, 76, 82, 0.12)", c2: "rgba(10, 15, 26, 0)" }
    ];

    for (const c of clouds) {
      const grad = nctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
      grad.addColorStop(0, c.c1);
      grad.addColorStop(1, c.c2);
      nctx.fillStyle = grad;
      nctx.fillRect(0, 0, w, h);
    }
  }

  resize(w, h) {
    const rect = this.canvas.getBoundingClientRect?.();
    this.width = Math.max(1, Math.round(w || rect?.width || window.innerWidth));
    this.height = Math.max(1, Math.round(h || rect?.height || window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._buildNebulaCache();
  }

  setFlightState(flight) {
    this.flight = { ...this.flight, ...flight };
  }

  triggerIgnition() {
    this.ignitionEndTime = performance.now() + 2200;
  }

  triggerDrift(severity = 1) {
    const now = performance.now();
    this.driftStartTime = now;
    this.driftEndTime = now + 4200;
    this.driftSeverity = Math.max(0.6, Math.min(1.8, severity));
  }

  _spawnExhaust(x, y, angle, isDriftCorrection) {
    if (this.particles.length > 140) return;
    const spread = (Math.random() - 0.5) * 0.45;
    const speed = isDriftCorrection ? 1.4 + Math.random() * 1.4 : 0.6 + Math.random() * 0.9;
    this.particles.push({
      x,
      y,
      vx: -Math.cos(angle + spread) * speed,
      vy: -Math.sin(angle + spread) * speed,
      life: 1,
      decay: isDriftCorrection ? 0.032 : 0.022,
      size: isDriftCorrection ? 1.8 : 1.4 + Math.random() * 1.2,
      color: isDriftCorrection ? "#d95d48" : "#f4c57d"
    });
  }

  _drawVessel(ctx, x, y, angle, isThrusting, isResting, timeSec) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Thruster flame
    if (isThrusting || isResting) {
      const flameLen = (isResting ? 10 : 18) + Math.sin(timeSec * 36) * 4;
      const grad = ctx.createLinearGradient(-12, 0, -12 - flameLen, 0);
      grad.addColorStop(0, isResting ? "rgba(89, 184, 168, 0.95)" : "rgba(244, 197, 125, 0.98)");
      grad.addColorStop(1, "rgba(244, 197, 125, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-11, -3.5);
      ctx.lineTo(-12 - flameLen, 0);
      ctx.lineTo(-11, 3.5);
      ctx.closePath();
      ctx.fill();
    }

    // Gold-foil solar wings
    ctx.fillStyle = "#d99d4c";
    ctx.strokeStyle = "rgba(255, 232, 188, 0.65)";
    ctx.lineWidth = 0.8;
    ctx.fillRect(-5, -16, 6, 9);
    ctx.strokeRect(-5, -16, 6, 9);
    ctx.fillRect(-5, 7, 6, 9);
    ctx.strokeRect(-5, 7, 6, 9);

    // Ceramic-white fuselage
    ctx.fillStyle = "#ede6d6";
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(2, -5.2);
    ctx.lineTo(-11, -4.2);
    ctx.lineTo(-12.5, 0);
    ctx.lineTo(-11, 4.2);
    ctx.lineTo(2, 5.2);
    ctx.closePath();
    ctx.fill();

    // Observatory viewport accent
    ctx.fillStyle = isResting ? "#59b8a8" : "#e6a756";
    ctx.beginPath();
    ctx.arc(4.5, 0, 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  render(nowMs) {
    const rect = this.canvas.getBoundingClientRect?.();
    const cw = Math.round(rect?.width || 0) || window.innerWidth;
    const ch = Math.round(rect?.height || 0) || window.innerHeight;
    if (cw > 0 && ch > 0 && (cw !== this.width || ch !== this.height)) {
      this.resize(cw, ch);
    }

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const timeSec = nowMs * 0.001;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Ease mouse parallax
    this.parallax.x += (this.mouseNorm.x * 10 - this.parallax.x) * 0.05;
    this.parallax.y += (this.mouseNorm.y * 8 - this.parallax.y) * 0.05;

    // Deep space background
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.nebulaCanvas, 0, 0, W, H);

    // Ignition warp factor
    const warpActive = nowMs < this.ignitionEndTime;
    const warpFactor = warpActive ? (this.ignitionEndTime - nowMs) / 2200 : 0;

    // Stars
    for (const s of this.stars) {
      const px = ((s.x * W - this.parallax.x * s.layer * 0.45) % W + W) % W;
      const py = ((s.y * H - this.parallax.y * s.layer * 0.45) % H + H) % H;
      const twinkle = 0.65 + 0.35 * Math.sin(timeSec * s.speed + s.phase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.color;

      if (warpActive && s.layer >= 2) {
        const streak = warpFactor * s.layer * 18;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.radius;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - streak, py + streak * 0.16);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Shooting stars
    if (nowMs > this.nextShootingStarAt) {
      this.shootingStars.push({
        x: W * (0.2 + Math.random() * 0.7),
        y: H * (0.08 + Math.random() * 0.3),
        vx: -8 - Math.random() * 6,
        vy: 3 + Math.random() * 3,
        life: 1
      });
      this.nextShootingStarAt = nowMs + 7000 + Math.random() * 9000;
    }

    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const st = this.shootingStars[i];
      st.x += st.vx;
      st.y += st.vy;
      st.life -= 0.025;
      if (st.life <= 0) {
        this.shootingStars.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = st.life * 0.65;
      ctx.strokeStyle = "#ede6d6";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x - st.vx * 3.5, st.y - st.vy * 3.5);
      ctx.stroke();
      ctx.restore();
    }

    // Orbital anchors (dynamically constrained to safe sky band between HUD bars)
    const { skyTop, skyBottom, skyH } = this._computeSafeSkyBand(W, H);
    const isPortrait = W < 760 || H > W * 1.15;
    const px = this.parallax.x * (isPortrait ? 0.25 : 0.45);
    const py = this.parallax.y * (isPortrait ? 0.25 : 0.45);

    const progress = Math.max(0, Math.min(1, this.flight.progress || 0));
    const basePlanetR = isPortrait
      ? Math.max(24, Math.min(46, Math.min(W * 0.105, skyH * 0.22)))
      : Math.max(36, Math.min(68, Math.min(W, H) * 0.085));
    const originR = basePlanetR * (1 - progress * 0.18);
    const targetR = basePlanetR * (0.86 + progress * 0.24);

    const pad = isPortrait
      ? Math.min(basePlanetR * 1.15, skyH * 0.28)
      : Math.min(basePlanetR * 1.1, skyH * 0.28);

    const p0 = {
      x: (isPortrait ? W * 0.24 : W * 0.15) + px,
      y: Math.max(skyTop + pad, Math.min(skyBottom - pad, skyTop + skyH * 0.64)) + py
    };
    const p1 = {
      x: (isPortrait ? W * 0.50 : W * 0.49) + px * 1.2,
      y: Math.max(skyTop + 14, skyTop + skyH * (isPortrait ? 0.10 : 0.08)) + py * 1.2
    };
    const p2 = {
      x: (isPortrait ? W * 0.76 : W * 0.84) + px,
      y: Math.min(skyBottom - pad, Math.max(skyTop + pad, skyTop + skyH * 0.34)) + py
    };

    // Draw Trajectory Curve
    ctx.save();
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = "rgba(237, 230, 214, 0.18)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tick marks along trajectory
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      const pt = quadBezierPoint(p0, p1, p2, t);
      const ang = quadBezierTangent(p0, p1, p2, t) + Math.PI * 0.5;
      ctx.strokeStyle = t <= progress ? "rgba(230, 167, 86, 0.52)" : "rgba(237, 230, 214, 0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pt.x - Math.cos(ang) * 4, pt.y - Math.sin(ang) * 4);
      ctx.lineTo(pt.x + Math.cos(ang) * 4, pt.y + Math.sin(ang) * 4);
      ctx.stroke();
    }

    // Illuminated traveled segment
    if (progress > 0.002) {
      const steps = Math.max(6, Math.floor(progress * 64));
      ctx.strokeStyle = this.flight.status === "RESTING" ? "rgba(89, 184, 168, 0.65)" : "rgba(230, 167, 86, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i <= steps; i++) {
        const pt = quadBezierPoint(p0, p1, p2, (i / steps) * progress);
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Draw Origin & Destination Planets
    if (this.flight.originPlanet) {
      drawPlanet(ctx, this.flight.originPlanet, p0.x, p0.y, originR, timeSec);
    }
    if (this.flight.targetPlanet) {
      drawPlanet(ctx, this.flight.targetPlanet, p2.x, p2.y, targetR, timeSec);
    }

    // Spacecraft Position
    let shipX, shipY, shipAngle;
    const isResting = this.flight.status === "RESTING" || this.flight.status === "ARRIVED";
    const isRunning = this.flight.status === "RUNNING";

    if (this.flight.status === "IDLE") {
      const orbitAngle = timeSec * 0.55;
      shipX = p0.x + Math.cos(orbitAngle) * (originR * 1.48);
      shipY = p0.y + Math.sin(orbitAngle) * (originR * 0.62);
      shipAngle = Math.atan2(
        Math.cos(orbitAngle) * (originR * 0.62),
        -Math.sin(orbitAngle) * (originR * 1.48)
      );
    } else if (isResting) {
      const orbitAngle = timeSec * 0.45;
      shipX = p2.x + Math.cos(orbitAngle) * (targetR * 1.52);
      shipY = p2.y + Math.sin(orbitAngle) * (targetR * 0.66);
      shipAngle = Math.atan2(
        Math.cos(orbitAngle) * (targetR * 0.66),
        -Math.sin(orbitAngle) * (targetR * 1.52)
      );
    } else {
      const nominal = quadBezierPoint(p0, p1, p2, progress);
      shipAngle = quadBezierTangent(p0, p1, p2, progress);
      shipX = nominal.x;
      shipY = nominal.y;

      // Course drift offset & vermilion correction vector
      if (nowMs < this.driftEndTime) {
        const elapsed = (nowMs - this.driftStartTime) / (this.driftEndTime - this.driftStartTime);
        const envelope = Math.sin(elapsed * Math.PI);
        const offset = 36 * this.driftSeverity * envelope;
        const perp = shipAngle - Math.PI * 0.5;
        shipX += Math.cos(perp) * offset;
        shipY += Math.sin(perp) * offset;

        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = "rgba(217, 93, 72, 0.78)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(nominal.x, nominal.y);
        ctx.lineTo(shipX, shipY);
        ctx.stroke();
        ctx.restore();

        if (Math.random() < 0.45) {
          this._spawnExhaust(shipX, shipY, shipAngle + Math.PI * 0.5, true);
        }
      }
    }

    if (isRunning && Math.random() < 0.55) {
      this._spawnExhaust(shipX - Math.cos(shipAngle) * 14, shipY - Math.sin(shipAngle) * 14, shipAngle, false);
    }

    // Update & render exhaust particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.life -= pt.decay;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = pt.life * 0.7;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * pt.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this._drawVessel(ctx, shipX, shipY, shipAngle, isRunning, isResting, timeSec);
  }
}
