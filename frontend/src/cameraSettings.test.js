import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CAMERA_SETTINGS,
  buildBackendCameraSettingsPayload,
  buildMediaTrackConstraints,
  loadStoredCameraSettings,
  normalizeCameraSettings,
  saveStoredCameraSettings,
  shutterSpeedToExposureTime100Us,
} from "./cameraSettings.js";

test("normalizeCameraSettings clamps out-of-range values and preserves defaults", () => {
  const normalized = normalizeCameraSettings({
    exposureMode: "manual",
    exposureComp: 10,
    shutterSpeed: "1/250",
    iso: "800",
    aperture: "f/2.8",
    whiteBalanceMode: "manual",
    whiteBalance: 1200,
    focusMode: "manual",
    brightness: -5,
    contrast: 0.5,
  });

  assert.equal(normalized.exposureMode, "manual");
  assert.equal(normalized.exposureComp, 3);
  assert.equal(normalized.shutterSpeed, "1/250");
  assert.equal(normalized.iso, 800);
  assert.equal(normalized.aperture, "f/2.8");
  assert.equal(normalized.whiteBalanceMode, "manual");
  assert.equal(normalized.whiteBalance, 5600);
  assert.equal(normalized.focusMode, "manual");
  assert.equal(normalized.brightness, -1);
  assert.equal(normalized.contrast, 0.5);
});

test("shutterSpeedToExposureTime100Us converts fractions to 100us units", () => {
  assert.equal(shutterSpeedToExposureTime100Us("auto"), null);
  assert.equal(shutterSpeedToExposureTime100Us("1/1000"), 10);
  assert.equal(shutterSpeedToExposureTime100Us("1/125"), 80);
  assert.equal(shutterSpeedToExposureTime100Us("1/4"), 2500);
});

test("buildMediaTrackConstraints maps normalized sliders into hardware capability ranges", () => {
  const { constraints, supportedKeys } = buildMediaTrackConstraints(
    {
      ...DEFAULT_CAMERA_SETTINGS,
      exposureMode: "manual",
      shutterSpeed: "1/125",
      iso: 1600,
      whiteBalanceMode: "manual",
      whiteBalance: 6500,
      brightness: 0,
      contrast: 1,
    },
    {
      exposureMode: ["continuous", "manual"],
      exposureTime: { min: 10, max: 5000 },
      iso: { min: 100, max: 800 },
      whiteBalanceMode: ["continuous", "manual"],
      colorTemperature: { min: 2800, max: 6000 },
      brightness: { min: 0, max: 255, step: 1 },
      contrast: { min: 0, max: 255, step: 1 },
    }
  );

  assert.ok(constraints);
  const applied = constraints.advanced[0];
  assert.equal(applied.exposureMode, "manual");
  assert.equal(applied.exposureTime, 80);
  assert.equal(applied.iso, 800);
  assert.equal(applied.whiteBalanceMode, "manual");
  assert.equal(applied.colorTemperature, 6000);
  assert.equal(applied.brightness, 128);
  assert.equal(applied.contrast, 255);
  assert.deepEqual(supportedKeys.sort(), [
    "brightness",
    "colorTemperature",
    "contrast",
    "exposureMode",
    "exposureTime",
    "iso",
    "whiteBalanceMode",
  ]);
});

test("buildBackendCameraSettingsPayload emits OpenCV CAP_PROP and semantic fields", () => {
  const payload = buildBackendCameraSettingsPayload({
    ...DEFAULT_CAMERA_SETTINGS,
    exposureMode: "manual",
    shutterSpeed: "1/125",
    iso: 400,
    aperture: "f/2.8",
    whiteBalanceMode: "manual",
    whiteBalance: 4800,
    focusMode: "manual",
  });

  assert.equal(payload.CAP_PROP_AUTO_EXPOSURE, 1);
  assert.equal(payload.CAP_PROP_ISO_SPEED, 400);
  assert.equal(payload.CAP_PROP_AUTO_WB, 0);
  assert.equal(payload.CAP_PROP_WB_TEMPERATURE, 4800);
  assert.equal(payload.CAP_PROP_AUTOFOCUS, 0);
  assert.equal(payload.exposure_mode, "manual");
  assert.equal(payload.shutter_speed, "1/125");
  assert.equal(payload.iso, 400);
  assert.equal(payload.aperture, "f/2.8");
});

test("storage helpers roundtrip camera settings and read legacy keys", () => {
  const store = new Map();
  const mockStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };

  store.set("photobooth_cam_exposure", "-1.2");
  store.set("photobooth_cam_wb", "4200");
  const legacy = loadStoredCameraSettings(mockStorage);
  assert.equal(legacy.exposureComp, -1.2);
  assert.equal(legacy.whiteBalance, 4200);

  saveStoredCameraSettings(mockStorage, {
    ...DEFAULT_CAMERA_SETTINGS,
    exposureMode: "manual",
    iso: 800,
  });
  const roundtrip = loadStoredCameraSettings(mockStorage);
  assert.equal(roundtrip.exposureMode, "manual");
  assert.equal(roundtrip.iso, 800);
});
