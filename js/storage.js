const STORAGE_KEY = "voyager_pomodoro_state_v1";

export function createDefaultState() {
  return {
    currentPlanetIndex: 0,
    targetPlanetIndex: 1,
    unlockedPlanets: [0],
    presetMinutes: 25,
    driftSensorEnabled: true,
    missionText: "",
    audio: {
      ambientEnabled: false,
      sfxEnabled: true,
      hum: 0.45,
      wind: 0.3,
      drone: 0.38
    },
    logs: []
  };
}

export function loadState() {
  const defaults = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);

    const unlocked = Array.isArray(parsed.unlockedPlanets)
      ? Array.from(new Set([0, ...parsed.unlockedPlanets.filter((n) => Number.isInteger(n) && n >= 0)]))
      : [0];

    const currentIdx = Number.isInteger(parsed.currentPlanetIndex) && parsed.currentPlanetIndex >= 0
      ? parsed.currentPlanetIndex
      : defaults.currentPlanetIndex;
    const targetIdx = Number.isInteger(parsed.targetPlanetIndex) && parsed.targetPlanetIndex >= 0
      ? parsed.targetPlanetIndex
      : defaults.targetPlanetIndex;

    return {
      ...defaults,
      ...parsed,
      currentPlanetIndex: currentIdx,
      targetPlanetIndex: targetIdx,
      unlockedPlanets: unlocked,
      audio: {
        ...defaults.audio,
        ...(parsed.audio || {})
      },
      logs: Array.isArray(parsed.logs) ? parsed.logs : []
    };
  } catch {
    return defaults;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function exportLogsAsJson(state) {
  const payload = {
    exportedAt: new Date().toISOString(),
    unlockedPlanets: state.unlockedPlanets,
    totalVoyages: state.logs.length,
    logs: state.logs
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `voyager-logbook-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
