import { CURATED_PLANETS, getPlanet } from "./planets.js";
import { drawPlanet } from "./planetRenderer.js";
import { SpaceAudioEngine } from "./audio.js";
import { SpaceRenderer } from "./spaceCanvas.js";
import { loadState, saveState, exportLogsAsJson, createDefaultState } from "./storage.js";

const $ = (id) => document.getElementById(id);

const els = {
  spaceCanvas: $("space-canvas"),
  statusPill: $("status-pill"),
  statusText: $("status-text"),
  missionInput: $("mission-input"),
  telemetryDist: $("telemetry-dist"),
  telemetryStability: $("telemetry-stability"),

  btnChart: $("btn-chart"),
  btnLogbook: $("btn-logbook"),
  btnAudio: $("btn-audio"),
  btnZen: $("btn-zen"),
  zenHint: $("zen-hint"),

  driftBanner: $("drift-banner"),
  driftBannerText: $("drift-banner-text"),

  audioDrawer: $("audio-drawer"),
  audioMasterToggle: $("audio-master-toggle"),
  audioSfxToggle: $("audio-sfx-toggle"),
  volHum: $("vol-hum"),
  volWind: $("vol-wind"),
  volDrone: $("vol-drone"),

  routeFrom: $("route-from"),
  routeTo: $("route-to"),
  routeProgressLabel: $("route-progress-label"),
  timerDisplay: $("timer-display"),
  timerSub: $("timer-sub"),
  presetBtns: Array.from(document.querySelectorAll(".preset-btn")),
  btnPrimary: $("btn-primary"),
  btnAbort: $("btn-abort"),
  btnDriftToggle: $("btn-drift-toggle"),

  arrivalModal: $("arrival-modal"),
  arrivalPlanetCanvas: $("arrival-planet-canvas"),
  arrivalStamp: $("arrival-stamp"),
  arrivalCode: $("arrival-code"),
  arrivalName: $("arrival-name"),
  arrivalMeta: $("arrival-meta"),
  arrivalLore: $("arrival-lore"),
  arrivalStatDuration: $("arrival-stat-duration"),
  arrivalStatStability: $("arrival-stat-stability"),
  arrivalStatDistance: $("arrival-stat-distance"),
  arrivalNoteInput: $("arrival-note-input"),
  btnStartRest: $("btn-start-rest"),
  btnNextVoyage: $("btn-next-voyage"),

  chartModal: $("chart-modal"),
  chartProgressText: $("chart-progress-text"),
  chartCanvas: $("chart-canvas"),
  chartDetailCanvas: $("chart-detail-canvas"),
  chartDetailCode: $("chart-detail-code"),
  chartDetailName: $("chart-detail-name"),
  chartDetailEn: $("chart-detail-en"),
  chartDetailTags: $("chart-detail-tags"),
  chartDetailLore: $("chart-detail-lore"),
  chartDetailLogs: $("chart-detail-logs"),
  btnSetTarget: $("btn-set-target"),
  btnExploreFrontier: $("btn-explore-frontier"),

  logbookModal: $("logbook-modal"),
  logTotalTime: $("log-total-time"),
  logTotalPlanets: $("log-total-planets"),
  logTotalAu: $("log-total-au"),
  logAvgStability: $("log-avg-stability"),
  logbookList: $("logbook-list"),
  btnExportLogs: $("btn-export-logs"),
  btnClearLogs: $("btn-clear-logs")
};

const persisted = loadState();
const audio = new SpaceAudioEngine();
const space = new SpaceRenderer(els.spaceCanvas);

const runtime = {
  status: "IDLE", // IDLE | RUNNING | PAUSED | ARRIVED | RESTING
  totalSec: Math.round(persisted.presetMinutes * 60),
  remainingSec: Math.round(persisted.presetMinutes * 60),
  endTimeMs: 0,
  hiddenAtMs: null,
  driftTotalSec: 0,
  driftCount: 0,
  stability: 100,
  driftBannerTimer: null,
  pendingArrivalLogId: null,
  selectedChartIndex: persisted.targetPlanetIndex,
  chartNodes: [],
  chartHoverIndex: null
};

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function formatDurationLabel(minutes) {
  if (minutes < 1) {
    return `${Math.round(minutes * 60)}s`;
  }
  return `${minutes}m`;
}

function getLegDistanceAU() {
  const origin = getPlanet(persisted.currentPlanetIndex);
  const target = getPlanet(persisted.targetPlanetIndex);
  const diff = Math.abs(target.distanceAU - origin.distanceAU);
  return Number(Math.max(0.28, diff).toFixed(2));
}

function getNextUnvisitedIndex(afterIndex) {
  for (let i = 1; i < CURATED_PLANETS.length; i++) {
    if (!persisted.unlockedPlanets.includes(i) && i !== afterIndex) {
      return i;
    }
  }
  return Math.max(afterIndex + 1, ...persisted.unlockedPlanets) + 1;
}

function syncAudioUI() {
  els.volHum.value = String(persisted.audio.hum);
  els.volWind.value = String(persisted.audio.wind);
  els.volDrone.value = String(persisted.audio.drone);

  audio.setChannelLevel("hum", persisted.audio.hum);
  audio.setChannelLevel("wind", persisted.audio.wind);
  audio.setChannelLevel("drone", persisted.audio.drone);
  audio.setSfxEnabled(persisted.audio.sfxEnabled);

  els.audioMasterToggle.textContent = persisted.audio.ambientEnabled ? "声景运行中" : "未开启";
  els.audioMasterToggle.classList.toggle("is-active", persisted.audio.ambientEnabled);
  els.audioMasterToggle.setAttribute("aria-pressed", String(persisted.audio.ambientEnabled));
  els.btnAudio.classList.toggle("is-playing", persisted.audio.ambientEnabled);

  els.audioSfxToggle.textContent = `仪表音效: ${persisted.audio.sfxEnabled ? "开" : "关"}`;
  els.audioSfxToggle.classList.toggle("is-active", persisted.audio.sfxEnabled);
  els.audioSfxToggle.setAttribute("aria-pressed", String(persisted.audio.sfxEnabled));
}

function updateHUD() {
  const origin = getPlanet(persisted.currentPlanetIndex);
  const target = getPlanet(persisted.targetPlanetIndex);
  const legAU = getLegDistanceAU();
  const progress =
    runtime.status === "IDLE"
      ? 0
      : runtime.status === "RESTING" || runtime.status === "ARRIVED"
      ? 1
      : Math.max(0, Math.min(1, 1 - runtime.remainingSec / Math.max(1, runtime.totalSec)));

  const coveredAU = (legAU * progress).toFixed(2);
  const pct = (progress * 100).toFixed(1);

  els.routeFrom.textContent = origin.name;
  els.routeTo.textContent = `${target.name} · ${target.code}`;
  els.routeProgressLabel.textContent = `${pct}% · ${coveredAU} / ${legAU.toFixed(2)} AU`;

  els.timerDisplay.textContent = formatClock(runtime.remainingSec);
  els.telemetryDist.textContent = `${coveredAU} AU`;
  els.telemetryStability.textContent = `${runtime.stability}%`;

  els.statusPill.dataset.state = runtime.status;
  document.body.classList.toggle("state-resting", runtime.status === "RESTING");

  if (runtime.status === "IDLE") {
    els.statusText.textContent = "船坞待命 / DOCKED";
    els.timerSub.textContent = `待命就绪 · 目标 ${target.name}`;
    els.btnPrimary.textContent = "点火启航";
    els.btnAbort.hidden = true;
    document.title = `VOYAGER · ${target.name}`;
  } else if (runtime.status === "RUNNING") {
    els.statusText.textContent = "深空推进 / CRUISING";
    const eta = new Date(runtime.endTimeMs);
    const etaStr = `${String(eta.getHours()).padStart(2, "0")}:${String(eta.getMinutes()).padStart(2, "0")}`;
    els.timerSub.textContent = `ETA ${etaStr} · 巡航速度 0.042 c`;
    els.btnPrimary.textContent = "暂停推进";
    els.btnAbort.hidden = false;
    document.title = `${formatClock(runtime.remainingSec)} · 航向 ${target.name}`;
  } else if (runtime.status === "PAUSED") {
    els.statusText.textContent = "推进暂停 / HOLD";
    els.timerSub.textContent = "引擎已切换至待机惯性滑行";
    els.btnPrimary.textContent = "继续航行";
    els.btnAbort.hidden = false;
    document.title = `暂停 ${formatClock(runtime.remainingSec)} · VOYAGER`;
  } else if (runtime.status === "RESTING") {
    els.statusText.textContent = "轨道休整 / REST";
    els.timerSub.textContent = `环绕 ${origin.name} · 船员休整阶段`;
    els.btnPrimary.textContent = "结束休整";
    els.btnAbort.hidden = true;
    document.title = `休整 ${formatClock(runtime.remainingSec)} · VOYAGER`;
  } else if (runtime.status === "ARRIVED") {
    els.statusText.textContent = "已入轨 / ARRIVED";
    els.timerSub.textContent = `成功抵达 ${target.name}`;
    els.btnPrimary.textContent = "准备下一航段";
    els.btnAbort.hidden = true;
    document.title = `已抵达 ${target.name} · VOYAGER`;
  }

  // Preset lock while in flight
  const lockedPresets = runtime.status !== "IDLE";
  els.presetBtns.forEach((btn) => {
    const mins = Number(btn.dataset.minutes);
    btn.disabled = lockedPresets;
    btn.classList.toggle("is-active", mins === persisted.presetMinutes);
  });

  els.btnDriftToggle.textContent = `偏航监测: ${persisted.driftSensorEnabled ? "开" : "关"}`;
  els.btnDriftToggle.classList.toggle("is-off", !persisted.driftSensorEnabled);
  els.btnDriftToggle.setAttribute("aria-pressed", String(persisted.driftSensorEnabled));

  space.setFlightState({
    status: runtime.status,
    progress,
    originPlanet: origin,
    targetPlanet: target
  });
}

function showDriftBanner(awaySec) {
  els.driftBannerText.textContent = `偏航监测：离开驾驶舱 ${awaySec}s，飞船已自动修正航向`;
  els.driftBanner.hidden = false;
  els.statusPill.dataset.state = "DRIFT";
  els.statusText.textContent = "偏航修正 / DRIFT";

  clearTimeout(runtime.driftBannerTimer);
  runtime.driftBannerTimer = setTimeout(() => {
    els.driftBanner.hidden = true;
    if (runtime.status === "RUNNING") {
      updateHUD();
    }
  }, 5000);
}

function startVoyage() {
  audio.playIgnite();
  space.triggerIgnition();

  runtime.status = "RUNNING";
  runtime.totalSec = Math.max(5, Math.round(persisted.presetMinutes * 60));
  runtime.remainingSec = runtime.totalSec;
  runtime.endTimeMs = Date.now() + runtime.totalSec * 1000;
  runtime.driftTotalSec = 0;
  runtime.driftCount = 0;
  runtime.stability = 100;
  runtime.hiddenAtMs = null;

  updateHUD();
}

function pauseVoyage() {
  audio.playClick();
  runtime.remainingSec = Math.max(1, (runtime.endTimeMs - Date.now()) / 1000);
  runtime.status = "PAUSED";
  updateHUD();
}

function resumeVoyage() {
  audio.playClick();
  runtime.endTimeMs = Date.now() + runtime.remainingSec * 1000;
  runtime.status = "RUNNING";
  updateHUD();
}

function abortVoyage() {
  audio.playClick();
  runtime.status = "IDLE";
  runtime.totalSec = Math.round(persisted.presetMinutes * 60);
  runtime.remainingSec = runtime.totalSec;
  runtime.driftTotalSec = 0;
  runtime.driftCount = 0;
  runtime.stability = 100;
  els.driftBanner.hidden = true;
  updateHUD();
}

function startRestPhase() {
  closeModal("arrival-modal");
  audio.playClick();
  const isDemo = persisted.presetMinutes < 1;
  const restSec = isDemo ? 10 : 5 * 60;
  runtime.status = "RESTING";
  runtime.totalSec = restSec;
  runtime.remainingSec = restSec;
  runtime.endTimeMs = Date.now() + restSec * 1000;
  updateHUD();
}

function finishRestToIdle() {
  runtime.status = "IDLE";
  runtime.totalSec = Math.round(persisted.presetMinutes * 60);
  runtime.remainingSec = runtime.totalSec;
  runtime.stability = 100;
  updateHUD();
}

function completeVoyage() {
  const origin = getPlanet(persisted.currentPlanetIndex);
  const target = getPlanet(persisted.targetPlanetIndex);
  const legAU = getLegDistanceAU();
  const isNew = !persisted.unlockedPlanets.includes(target.index);

  if (isNew) {
    persisted.unlockedPlanets.push(target.index);
  }

  const logId = `log_${Date.now()}`;
  const entry = {
    id: logId,
    timestamp: new Date().toISOString(),
    originIndex: origin.index,
    originName: origin.name,
    planetIndex: target.index,
    planetName: target.name,
    planetCode: target.code,
    mission: els.missionInput.value.trim() || "静默巡航任务",
    note: "",
    durationMinutes: persisted.presetMinutes,
    distanceAU: legAU,
    stability: runtime.stability,
    driftCount: runtime.driftCount
  };
  persisted.logs.unshift(entry);
  runtime.pendingArrivalLogId = logId;

  // Advance route to newly reached planet and queue next frontier
  persisted.currentPlanetIndex = target.index;
  persisted.targetPlanetIndex = getNextUnvisitedIndex(target.index);
  saveState(persisted);

  runtime.status = "ARRIVED";
  runtime.remainingSec = 0;
  updateHUD();

  audio.playArrival();
  openArrivalModal(target, entry, isNew);
}

function openArrivalModal(planet, entry, isNew) {
  els.arrivalStamp.textContent = isNew ? "NEW ENTRY · 星图已收录" : "REVISIT · 再次抵达";
  els.arrivalCode.textContent = `${planet.code} · ${planet.coords}`;
  els.arrivalName.textContent = planet.name;
  els.arrivalMeta.innerHTML = [
    `<span class="meta-tag">${planet.classification}</span>`,
    `<span class="meta-tag">重力 ${planet.gravity}</span>`,
    `<span class="meta-tag">${planet.english}</span>`
  ].join("");
  els.arrivalLore.textContent = planet.lore;

  els.arrivalStatDuration.textContent = formatDurationLabel(entry.durationMinutes);
  els.arrivalStatStability.textContent = `${entry.stability}%`;
  els.arrivalStatDistance.textContent = `${entry.distanceAU.toFixed(2)} AU`;
  els.arrivalNoteInput.value = "";

  els.btnStartRest.textContent = entry.durationMinutes < 1 ? "进入轨道休整 10s" : "进入轨道休整 5m";
  els.arrivalModal.hidden = false;

  const ctx = els.arrivalPlanetCanvas.getContext("2d");
  ctx.clearRect(0, 0, 240, 240);
  drawPlanet(ctx, planet, 120, 120, 64, performance.now() * 0.001, { ignoreScale: true });
}

function savePendingNote() {
  if (!runtime.pendingArrivalLogId) return;
  const note = els.arrivalNoteInput.value.trim();
  if (!note) return;
  const found = persisted.logs.find((l) => l.id === runtime.pendingArrivalLogId);
  if (found) {
    found.note = note;
    saveState(persisted);
  }
}

function closeModal(id) {
  if (id === "arrival-modal") {
    savePendingNote();
    if (runtime.status === "ARRIVED") {
      finishRestToIdle();
    }
  }
  const modal = $(id);
  if (modal) modal.hidden = true;
}

/* ---------------- Star Chart Modal ---------------- */
function openChartModal() {
  runtime.selectedChartIndex = persisted.targetPlanetIndex;
  const maxUnlocked = Math.max(...persisted.unlockedPlanets, persisted.targetPlanetIndex, CURATED_PLANETS.length - 1);
  const unlockedCurated = persisted.unlockedPlanets.filter((i) => i < CURATED_PLANETS.length).length;
  els.chartProgressText.textContent = `已点亮 ${unlockedCurated} / ${CURATED_PLANETS.length} 颗星体`;

  els.chartModal.hidden = false;
  renderChartCanvas(maxUnlocked + 1);
  renderChartDetail(runtime.selectedChartIndex);
}

function renderChartCanvas(totalCount) {
  const canvas = els.chartCanvas;
  const wrap = canvas.parentElement;
  const wrapRect = wrap ? wrap.getBoundingClientRect() : { width: 600, height: 380 };
  const W = Math.max(240, Math.floor(wrapRect.width - 20));
  const H = Math.max(170, Math.floor(wrapRect.height - 40));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.floor(W * dpr);
  canvas.height = Math.floor(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  runtime.chartNodes = [];
  const count = Math.max(CURATED_PLANETS.length, totalCount);
  const isCompact = W < 520;

  if (isCompact) {
    const topCount = Math.ceil(count / 2);
    const botCount = count - topCount;
    const padX = 28;
    const usableW = Math.max(60, W - padX * 2);

    for (let i = 0; i < count; i++) {
      if (i < topCount) {
        const t = topCount <= 1 ? 0.5 : i / (topCount - 1);
        runtime.chartNodes.push({
          index: i,
          x: padX + t * usableW,
          y: H * 0.28 + Math.sin(i * 0.7) * 8
        });
      } else {
        const j = i - topCount;
        const t = botCount <= 1 ? 0.5 : 1 - j / (botCount - 1);
        runtime.chartNodes.push({
          index: i,
          x: padX + t * usableW,
          y: H * 0.72 + Math.sin(j * 0.7) * 8
        });
      }
    }
  } else {
    const padX = 52;
    const usableW = Math.max(100, W - padX * 2);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1);
      const x = padX + t * usableW;
      const y = H * 0.5 + Math.sin(i * 0.92 + 0.4) * (H * 0.24);
      runtime.chartNodes.push({ index: i, x, y });
    }
  }

  // Constellation spline
  ctx.save();
  ctx.strokeStyle = "rgba(237, 230, 214, 0.16)";
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  runtime.chartNodes.forEach((n, idx) => {
    if (idx === 0) ctx.moveTo(n.x, n.y);
    else ctx.lineTo(n.x, n.y);
  });
  ctx.stroke();
  ctx.restore();

  // Draw planet nodes
  const nowSec = performance.now() * 0.001;
  const nodeR = isCompact ? 10 : 12;
  const ringR = isCompact ? 16 : 20;
  for (const node of runtime.chartNodes) {
    const planet = getPlanet(node.index);
    const unlocked = persisted.unlockedPlanets.includes(node.index);
    const isTarget = node.index === persisted.targetPlanetIndex;
    const isSelected = node.index === runtime.selectedChartIndex;
    const isCurrent = node.index === persisted.currentPlanetIndex;

    if (isSelected || isTarget) {
      ctx.save();
      ctx.strokeStyle = isTarget ? "rgba(89, 184, 168, 0.8)" : "rgba(230, 167, 86, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawPlanet(ctx, planet, node.x, node.y, nodeR, nowSec, {
      locked: !unlocked,
      hideMoon: true,
      ignoreScale: true
    });

    ctx.save();
    ctx.font = `${isCompact ? 9.5 : 11}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = unlocked ? "#ede6d6" : "rgba(237, 230, 214, 0.42)";
    ctx.fillText(planet.code, node.x, node.y + (isCompact ? 22 : 28));
    if (isCurrent) {
      ctx.fillStyle = "#e6a756";
      ctx.fillText(isCompact ? "◆" : "◆ 舰船", node.x, node.y - (isCompact ? 17 : 22));
    }
    ctx.restore();
  }
}

function renderChartDetail(index) {
  const planet = getPlanet(index);
  const unlocked = persisted.unlockedPlanets.includes(index);

  const ctx = els.chartDetailCanvas.getContext("2d");
  ctx.clearRect(0, 0, 140, 140);
  drawPlanet(ctx, planet, 70, 70, 38, performance.now() * 0.001, {
    locked: !unlocked,
    ignoreScale: true
  });

  els.chartDetailCode.textContent = `${planet.code} · ${planet.coords}`;
  els.chartDetailName.textContent = unlocked ? planet.name : `${planet.name}（未抵达）`;
  els.chartDetailEn.textContent = planet.english;
  els.chartDetailTags.innerHTML = [
    `<span class="meta-tag">${planet.classification}</span>`,
    `<span class="meta-tag">${planet.distanceAU.toFixed(2)} AU</span>`,
    `<span class="meta-tag">${planet.gravity}</span>`
  ].join("");

  els.chartDetailLore.textContent = unlocked
    ? planet.lore
    : "该星体尚未完成实地勘测。将它设为下一航程目标并完成一次专注航行，即可点亮完整星图档案。";

  const logs = persisted.logs.filter((l) => l.planetIndex === index);
  if (logs.length === 0) {
    els.chartDetailLogs.innerHTML = `<div class="detail-log-item">尚无抵达此星体的航海手记。</div>`;
  } else {
    els.chartDetailLogs.innerHTML = logs
      .slice(0, 4)
      .map(
        (l) => `<div class="detail-log-item">
          <small>${new Date(l.timestamp).toLocaleString()} · ${formatDurationLabel(l.durationMinutes)} · 稳定度 ${l.stability}%</small>
          ${escapeHtml(l.note || l.mission)}
        </div>`
      )
      .join("");
  }

  els.btnSetTarget.disabled = index === persisted.currentPlanetIndex || runtime.status !== "IDLE";
  els.btnSetTarget.textContent =
    index === persisted.currentPlanetIndex
      ? "当前停泊星体"
      : runtime.status !== "IDLE"
      ? "航行中不可切换目标"
      : "设为下一航程目标";
}

/* ---------------- Logbook Modal ---------------- */
function openLogbookModal() {
  const logs = persisted.logs;
  const totalMin = logs.reduce((acc, l) => acc + l.durationMinutes, 0);
  const totalAU = logs.reduce((acc, l) => acc + l.distanceAU, 0);
  const avgStability =
    logs.length > 0
      ? Math.round(logs.reduce((acc, l) => acc + l.stability, 0) / logs.length)
      : 100;

  els.logTotalTime.textContent = totalMin < 1 && totalMin > 0 ? `${Math.round(totalMin * 60)} 秒` : `${Math.round(totalMin)} 分钟`;
  els.logTotalPlanets.textContent = `${persisted.unlockedPlanets.length} 颗`;
  els.logTotalAu.textContent = `${totalAU.toFixed(2)} AU`;
  els.logAvgStability.textContent = `${avgStability}%`;

  if (logs.length === 0) {
    els.logbookList.innerHTML = `<div class="empty-state">尚未记录任何深空航程。<br />点击底部「点火启航」，完成你的第一次宇宙航行。</div>`;
  } else {
    els.logbookList.innerHTML = logs
      .map(
        (l) => `<article class="log-entry">
          <div class="log-entry-top">
            <span class="log-route">${escapeHtml(l.originName)} → ${escapeHtml(l.planetName)} (${escapeHtml(l.planetCode)})</span>
            <span class="log-meta">${formatDurationLabel(l.durationMinutes)} · ${l.distanceAU.toFixed(2)} AU · 稳定度 ${l.stability}%</span>
          </div>
          <div class="log-mission">任务：${escapeHtml(l.mission)}</div>
          ${l.note ? `<div class="log-note">${escapeHtml(l.note)}</div>` : ""}
          <div class="log-time">${new Date(l.timestamp).toLocaleString()}</div>
        </article>`
      )
      .join("");
  }

  els.logbookModal.hidden = false;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function toggleZenMode(force) {
  const next = typeof force === "boolean" ? force : !document.body.classList.contains("zen-mode");
  document.body.classList.toggle("zen-mode", next);
  els.zenHint.hidden = !next;
  if (next) {
    els.audioDrawer.hidden = true;
    els.btnAudio.classList.remove("is-active");
  }
}

/* ---------------- Event Wiring ---------------- */
function bindEvents() {
  els.missionInput.value = persisted.missionText || "";
  els.missionInput.addEventListener("input", () => {
    persisted.missionText = els.missionInput.value;
    saveState(persisted);
  });

  els.presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (runtime.status !== "IDLE") return;
      audio.playClick();
      const mins = Number(btn.dataset.minutes);
      persisted.presetMinutes = mins;
      saveState(persisted);
      runtime.totalSec = Math.round(mins * 60);
      runtime.remainingSec = runtime.totalSec;
      updateHUD();
    });
  });

  els.btnPrimary.addEventListener("click", () => {
    if (runtime.status === "IDLE") startVoyage();
    else if (runtime.status === "RUNNING") pauseVoyage();
    else if (runtime.status === "PAUSED") resumeVoyage();
    else if (runtime.status === "RESTING") finishRestToIdle();
    else if (runtime.status === "ARRIVED") closeModal("arrival-modal");
  });

  els.btnAbort.addEventListener("click", abortVoyage);

  els.btnDriftToggle.addEventListener("click", () => {
    audio.playClick();
    persisted.driftSensorEnabled = !persisted.driftSensorEnabled;
    saveState(persisted);
    updateHUD();
  });

  // Audio Drawer
  els.btnAudio.addEventListener("click", () => {
    audio.playClick();
    const opening = els.audioDrawer.hidden;
    els.audioDrawer.hidden = !opening;
    els.btnAudio.classList.toggle("is-active", opening);
  });

  els.audioMasterToggle.addEventListener("click", () => {
    const next = !persisted.audio.ambientEnabled;
    persisted.audio.ambientEnabled = next;
    audio.setAmbientEnabled(next);
    saveState(persisted);
    syncAudioUI();
  });

  els.audioSfxToggle.addEventListener("click", () => {
    persisted.audio.sfxEnabled = !persisted.audio.sfxEnabled;
    saveState(persisted);
    syncAudioUI();
    if (persisted.audio.sfxEnabled) audio.playClick();
  });

  [
    ["hum", els.volHum],
    ["wind", els.volWind],
    ["drone", els.volDrone]
  ].forEach(([ch, input]) => {
    input.addEventListener("input", () => {
      persisted.audio[ch] = Number(input.value);
      audio.setChannelLevel(ch, persisted.audio[ch]);
      saveState(persisted);
    });
  });

  // Zen mode
  els.btnZen.addEventListener("click", () => {
    audio.playClick();
    toggleZenMode();
  });
  els.zenHint.addEventListener("click", () => toggleZenMode(false));

  // Modals
  els.btnChart.addEventListener("click", () => {
    audio.playClick();
    openChartModal();
  });
  els.btnLogbook.addEventListener("click", () => {
    audio.playClick();
    openLogbookModal();
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  [els.arrivalModal, els.chartModal, els.logbookModal].forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  els.btnStartRest.addEventListener("click", startRestPhase);
  els.btnNextVoyage.addEventListener("click", () => closeModal("arrival-modal"));

  // Star chart canvas interaction (CSS-pixel coordinates match HiDPI transform)
  els.chartCanvas.addEventListener("click", (e) => {
    const rect = els.chartCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hitRadius = rect.width < 520 ? 28 : 24;

    let hit = null;
    let bestDist = hitRadius;
    for (const node of runtime.chartNodes) {
      const dist = Math.hypot(mx - node.x, my - node.y);
      if (dist <= bestDist) {
        bestDist = dist;
        hit = node.index;
      }
    }
    if (hit !== null) {
      audio.playClick();
      runtime.selectedChartIndex = hit;
      renderChartCanvas(runtime.chartNodes.length);
      renderChartDetail(hit);
    }
  });

  window.addEventListener("resize", () => {
    if (!els.chartModal.hidden) {
      const maxUnlocked = Math.max(...persisted.unlockedPlanets, persisted.targetPlanetIndex, CURATED_PLANETS.length - 1);
      renderChartCanvas(maxUnlocked + 1);
    }
  });

  els.btnSetTarget.addEventListener("click", () => {
    if (runtime.status !== "IDLE") return;
    audio.playClick();
    persisted.targetPlanetIndex = runtime.selectedChartIndex;
    saveState(persisted);
    updateHUD();
    closeModal("chart-modal");
  });

  els.btnExploreFrontier.addEventListener("click", () => {
    if (runtime.status !== "IDLE") return;
    audio.playClick();
    const nextIdx = getNextUnvisitedIndex(persisted.currentPlanetIndex);
    persisted.targetPlanetIndex = nextIdx;
    saveState(persisted);
    updateHUD();
    closeModal("chart-modal");
  });

  // Logbook actions
  els.btnExportLogs.addEventListener("click", () => {
    audio.playClick();
    exportLogsAsJson(persisted);
  });

  els.btnClearLogs.addEventListener("click", () => {
    if (!confirm("确定清空所有航海日志与星图解锁进度吗？")) return;
    const fresh = createDefaultState();
    Object.assign(persisted, fresh);
    saveState(persisted);
    abortVoyage();
    openLogbookModal();
  });

  // Drift detection on tab switch
  document.addEventListener("visibilitychange", () => {
    if (runtime.status !== "RUNNING" || !persisted.driftSensorEnabled) return;
    if (document.hidden) {
      runtime.hiddenAtMs = Date.now();
    } else if (runtime.hiddenAtMs) {
      const awaySec = Math.round((Date.now() - runtime.hiddenAtMs) / 1000);
      runtime.hiddenAtMs = null;
      if (awaySec >= 5) {
        runtime.driftTotalSec += awaySec;
        runtime.driftCount += 1;
        runtime.stability = Math.max(
          25,
          Math.round(100 - (runtime.driftTotalSec / Math.max(15, runtime.totalSec)) * 100)
        );
        space.triggerDrift(Math.min(1.6, 0.7 + awaySec / 25));
        audio.playDriftAlert();
        showDriftBanner(awaySec);
        updateHUD();
      }
    }
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "Escape") {
      if (!els.arrivalModal.hidden) closeModal("arrival-modal");
      else if (!els.chartModal.hidden) closeModal("chart-modal");
      else if (!els.logbookModal.hidden) closeModal("logbook-modal");
      else if (!els.audioDrawer.hidden) {
        els.audioDrawer.hidden = true;
        els.btnAudio.classList.remove("is-active");
      } else if (document.body.classList.contains("zen-mode")) {
        toggleZenMode(false);
      }
      return;
    }

    if (e.code === "Space") {
      e.preventDefault();
      els.btnPrimary.click();
    } else if (e.key.toLowerCase() === "z") {
      toggleZenMode();
    } else if (e.key.toLowerCase() === "m") {
      els.btnAudio.click();
    } else if (e.key.toLowerCase() === "s") {
      if (els.chartModal.hidden) openChartModal();
      else closeModal("chart-modal");
    } else if (e.key.toLowerCase() === "l") {
      if (els.logbookModal.hidden) openLogbookModal();
      else closeModal("logbook-modal");
    }
  });
}

/* ---------------- Main Animation & Timer Loop ---------------- */
let lastHudTick = 0;

function tick(nowMs) {
  if (runtime.status === "RUNNING" || runtime.status === "RESTING") {
    const rem = (runtime.endTimeMs - Date.now()) / 1000;
    runtime.remainingSec = Math.max(0, rem);

    if (rem <= 0) {
      if (runtime.status === "RUNNING") {
        completeVoyage();
      } else {
        finishRestToIdle();
      }
    } else if (nowMs - lastHudTick > 200) {
      lastHudTick = nowMs;
      updateHUD();
    }
  }

  space.render(nowMs);
  requestAnimationFrame(tick);
}

syncAudioUI();
bindEvents();
updateHUD();
requestAnimationFrame(tick);
