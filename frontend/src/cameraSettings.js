export const SHUTTER_SPEED_OPTIONS = [
  "auto",
  "1/1000",
  "1/500",
  "1/250",
  "1/125",
  "1/60",
  "1/30",
  "1/15",
  "1/8",
  "1/4",
];

export const ISO_OPTIONS = ["auto", 100, 200, 400, 800, 1600, 3200, 6400];

export const APERTURE_OPTIONS = [
  "auto",
  "f/1.8",
  "f/2.0",
  "f/2.8",
  "f/4.0",
  "f/5.6",
  "f/8.0",
  "f/11",
];

export const DEFAULT_CAMERA_SETTINGS = {
  exposureMode: "auto",
  exposureComp: 0,
  shutterSpeed: "auto",
  iso: "auto",
  aperture: "auto",
  whiteBalanceMode: "auto",
  whiteBalance: 5600,
  focusMode: "auto",
  brightness: 0,
  contrast: 0,
  saturation: 0,
  sharpness: 0,
};

const STORAGE_KEY = "photobooth_cam_settings_v1";

function clampNumber(value, min, max, fallback) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, numeric));
}

function validRangeOrFallback(value, min, max, fallback) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    return fallback;
  }
  return numeric;
}

export function normalizeCameraSettings(raw = {}) {
  const exposureMode = raw.exposureMode === "manual" ? "manual" : "auto";
  const whiteBalanceMode = raw.whiteBalanceMode === "manual" ? "manual" : "auto";
  const focusMode = raw.focusMode === "manual" ? "manual" : "auto";
  const shutterSpeed = SHUTTER_SPEED_OPTIONS.includes(raw.shutterSpeed)
    ? raw.shutterSpeed
    : "auto";
  const parsedIso = raw.iso === "auto" ? "auto" : Number(raw.iso);
  const iso = ISO_OPTIONS.includes(parsedIso) ? parsedIso : "auto";
  const aperture = APERTURE_OPTIONS.includes(raw.aperture) ? raw.aperture : "auto";

  return {
    exposureMode,
    exposureComp: clampNumber(raw.exposureComp, -3, 3, DEFAULT_CAMERA_SETTINGS.exposureComp),
    shutterSpeed,
    iso,
    aperture,
    whiteBalanceMode,
    whiteBalance: validRangeOrFallback(raw.whiteBalance, 2500, 10000, DEFAULT_CAMERA_SETTINGS.whiteBalance),
    focusMode,
    brightness: clampNumber(raw.brightness, -1, 1, DEFAULT_CAMERA_SETTINGS.brightness),
    contrast: clampNumber(raw.contrast, -1, 1, DEFAULT_CAMERA_SETTINGS.contrast),
    saturation: clampNumber(raw.saturation, -1, 1, DEFAULT_CAMERA_SETTINGS.saturation),
    sharpness: clampNumber(raw.sharpness, -1, 1, DEFAULT_CAMERA_SETTINGS.sharpness),
  };
}

export function loadStoredCameraSettings(storage) {
  if (!storage) {
    return { ...DEFAULT_CAMERA_SETTINGS };
  }
  try {
    const savedJson = storage.getItem(STORAGE_KEY);
    if (savedJson) {
      return normalizeCameraSettings(JSON.parse(savedJson));
    }
  } catch {
    // Fall back to legacy individual keys below.
  }

  return normalizeCameraSettings({
    brightness: storage.getItem("photobooth_cam_brightness"),
    contrast: storage.getItem("photobooth_cam_contrast"),
    saturation: storage.getItem("photobooth_cam_saturation"),
    sharpness: storage.getItem("photobooth_cam_sharpness"),
    exposureComp: storage.getItem("photobooth_cam_exposure"),
    whiteBalance: storage.getItem("photobooth_cam_wb"),
  });
}

export function saveStoredCameraSettings(storage, settings) {
  if (!storage) {
    return;
  }
  const normalized = normalizeCameraSettings(settings);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    storage.setItem("photobooth_cam_brightness", String(normalized.brightness));
    storage.setItem("photobooth_cam_contrast", String(normalized.contrast));
    storage.setItem("photobooth_cam_saturation", String(normalized.saturation));
    storage.setItem("photobooth_cam_sharpness", String(normalized.sharpness));
    storage.setItem("photobooth_cam_exposure", String(normalized.exposureComp));
    storage.setItem("photobooth_cam_wb", String(normalized.whiteBalance));
  } catch {
    // Ignore storage quota errors.
  }
}

export function shutterSpeedToExposureTime100Us(shutterSpeed) {
  if (!shutterSpeed || shutterSpeed === "auto") {
    return null;
  }
  const match = /^1\/(\d+)$/.exec(String(shutterSpeed).trim());
  if (!match) {
    return null;
  }
  const denom = Number(match[1]);
  if (!Number.isFinite(denom) || denom <= 0) {
    return null;
  }
  // WebRTC MediaTrackConstraints exposureTime is in 100-microsecond units (1s = 10000).
  return Math.max(1, Math.round(10000 / denom));
}

function clampToCapability(value, capability) {
  if (!capability || typeof capability !== "object") {
    return value;
  }
  const min = Number.isFinite(capability.min) ? capability.min : -Infinity;
  const max = Number.isFinite(capability.max) ? capability.max : Infinity;
  return Math.min(max, Math.max(min, value));
}

function mapNormalizedToCapability(normalized, capability) {
  if (
    !capability ||
    typeof capability !== "object" ||
    !Number.isFinite(capability.min) ||
    !Number.isFinite(capability.max)
  ) {
    return normalized;
  }
  const center = (capability.min + capability.max) / 2;
  const halfSpan = (capability.max - capability.min) / 2;
  const raw = center + normalized * halfSpan;
  return Number.isInteger(capability.step) && capability.step >= 1
    ? Math.round(raw)
    : Number(raw.toFixed(3));
}

export function buildMediaTrackConstraints(settings, capabilities = null) {
  const normalized = normalizeCameraSettings(settings);
  const caps = capabilities && typeof capabilities === "object" ? capabilities : {};
  const hasCaps = Object.keys(caps).length > 0;
  const constraint = {};

  if (!hasCaps) {
    if (normalized.brightness !== 0) constraint.brightness = normalized.brightness;
    if (normalized.contrast !== 0) constraint.contrast = normalized.contrast;
    if (normalized.saturation !== 0) constraint.saturation = normalized.saturation;
    if (normalized.sharpness !== 0) constraint.sharpness = normalized.sharpness;
    if (normalized.exposureComp !== 0) constraint.exposureCompensation = normalized.exposureComp;
    if (normalized.whiteBalanceMode === "manual" || normalized.whiteBalance !== 5600) {
      constraint.colorTemperature = normalized.whiteBalance;
    }
    const keys = Object.keys(constraint);
    return {
      constraints: keys.length ? { advanced: [constraint] } : null,
      supportedKeys: keys,
    };
  }

  if (Array.isArray(caps.exposureMode)) {
    const mode = normalized.exposureMode === "manual" ? "manual" : "continuous";
    if (caps.exposureMode.includes(mode)) {
      constraint.exposureMode = mode;
    }
  }

  if (caps.exposureCompensation && (normalized.exposureMode === "auto" || normalized.exposureComp !== 0)) {
    constraint.exposureCompensation = clampToCapability(
      normalized.exposureComp,
      caps.exposureCompensation
    );
  }

  if (normalized.exposureMode === "manual" && caps.exposureTime) {
    const expTime = shutterSpeedToExposureTime100Us(normalized.shutterSpeed);
    if (expTime !== null) {
      constraint.exposureTime = clampToCapability(expTime, caps.exposureTime);
    }
  }

  if (normalized.iso !== "auto" && caps.iso) {
    constraint.iso = clampToCapability(Number(normalized.iso), caps.iso);
  }

  if (Array.isArray(caps.whiteBalanceMode)) {
    const wbMode = normalized.whiteBalanceMode === "manual" ? "manual" : "continuous";
    if (caps.whiteBalanceMode.includes(wbMode)) {
      constraint.whiteBalanceMode = wbMode;
    }
  }

  if (caps.colorTemperature && normalized.whiteBalanceMode === "manual") {
    constraint.colorTemperature = clampToCapability(
      normalized.whiteBalance,
      caps.colorTemperature
    );
  }

  if (Array.isArray(caps.focusMode)) {
    const focus = normalized.focusMode === "manual" ? "manual" : "continuous";
    if (caps.focusMode.includes(focus)) {
      constraint.focusMode = focus;
    }
  }

  if (caps.brightness) {
    constraint.brightness = mapNormalizedToCapability(normalized.brightness, caps.brightness);
  }
  if (caps.contrast) {
    constraint.contrast = mapNormalizedToCapability(normalized.contrast, caps.contrast);
  }
  if (caps.saturation) {
    constraint.saturation = mapNormalizedToCapability(normalized.saturation, caps.saturation);
  }
  if (caps.sharpness) {
    constraint.sharpness = mapNormalizedToCapability(normalized.sharpness, caps.sharpness);
  }

  const supportedKeys = Object.keys(constraint);
  return {
    constraints: supportedKeys.length ? { advanced: [constraint] } : null,
    supportedKeys,
  };
}

export function buildBackendCameraSettingsPayload(settings) {
  const normalized = normalizeCameraSettings(settings);
  const expTime100Us = shutterSpeedToExposureTime100Us(normalized.shutterSpeed);

  const payload = {
    CAP_PROP_AUTO_EXPOSURE: normalized.exposureMode === "auto" ? 3 : 1,
    CAP_PROP_EXPOSURE:
      normalized.exposureMode === "manual" && expTime100Us !== null
        ? -Math.round(Math.log2(10000 / expTime100Us))
        : normalized.exposureComp,
    CAP_PROP_AUTO_WB: normalized.whiteBalanceMode === "auto" ? 1 : 0,
    CAP_PROP_WB_TEMPERATURE: normalized.whiteBalance,
    CAP_PROP_WHITE_BALANCE_BLUE_U: normalized.whiteBalance,
    CAP_PROP_AUTOFOCUS: normalized.focusMode === "auto" ? 1 : 0,
    CAP_PROP_BRIGHTNESS: Math.round((normalized.brightness + 1) * 127),
    CAP_PROP_CONTRAST: Math.round((normalized.contrast + 1) * 127),
    CAP_PROP_SATURATION: Math.round((normalized.saturation + 1) * 127),
    CAP_PROP_SHARPNESS: Math.round((normalized.sharpness + 1) * 127),
    exposure_mode: normalized.exposureMode,
    exposure_compensation: normalized.exposureComp,
    shutter_speed: normalized.shutterSpeed,
    iso: normalized.iso,
    aperture: normalized.aperture,
    white_balance_mode: normalized.whiteBalanceMode,
    white_balance_kelvin: normalized.whiteBalance,
    focus_mode: normalized.focusMode,
  };

  if (normalized.iso !== "auto") {
    payload.CAP_PROP_ISO_SPEED = Number(normalized.iso);
    payload.CAP_PROP_GAIN = Number(normalized.iso);
  }

  return payload;
}
