import {
  APERTURE_OPTIONS,
  DEFAULT_CAMERA_SETTINGS,
  ISO_OPTIONS,
  SHUTTER_SPEED_OPTIONS,
} from "./cameraSettings.js";

const WEBCAM_COLOR_CONTROLS = [
  ["brightness", "Brightness"],
  ["contrast", "Contrast"],
  ["saturation", "Saturation"],
  ["sharpness", "Sharpness"],
];

export default function CameraSettingsControls({
  settings, onChange, onApply, provider, providerStatus, status, applying, capturing,
}) {
  const webcam = provider === "webcam";
  const canon = provider === "canon_edsdk" || provider === "canon_fcsdk";
  if (providerStatus?.capabilities?.settings === false) {
    return <p className="booth-setting-help">Atur exposure dan white balance dari bodi kamera.</p>;
  }
  const update = (key, value) => onChange((current) => ({ ...current, [key]: value }));
  const select = (key, label, options) => (
    <label className="camera-select-row">
      <span>{label}</span>
      <select value={String(settings[key])}
        onChange={(event) => {
          const value = event.target.value;
          update(key, key === "iso" && value !== "auto" ? Number(value) : value);
        }}>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
  );
  const slider = (key, label, min, max, step, readout, disabled = false) => (
    <label key={key}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={settings[key]}
        disabled={disabled} onChange={(event) => update(key, Number(event.target.value))} />
      <span className="slider-val">{readout}</span>
    </label>
  );

  return (
    <fieldset className="camera-settings-fields" disabled={applying || capturing}>
      {canon && <p className="booth-setting-help">
        Gunakan mode M pada bodi kamera untuk mengatur shutter speed dan aperture sekaligus.
      </p>}
      <div className="admin-camera-section">
        <h3 className="admin-camera-section-title">Exposure &amp; Pencahayaan</h3>
        <div className="camera-slider-grid">
          {webcam && select("exposureMode", "Mode Exposure", [["auto", "Otomatis"], ["manual", "Manual"]])}
          {webcam && slider("exposureComp", "Exposure Comp (EV)", -3, 3, 0.1, settings.exposureComp.toFixed(1))}
          {select("shutterSpeed", "Shutter Speed", SHUTTER_SPEED_OPTIONS.map((value) => [
            value, value === "auto" ? "Ikuti kamera" : `${value} dtk`,
          ]))}
          {select("iso", webcam ? "ISO / Gain" : "ISO", ISO_OPTIONS.map((value) => [
            value, value === "auto" ? "Auto" : `ISO ${value}`,
          ]))}
          {!webcam && select("aperture", "Aperture (f-stop)", APERTURE_OPTIONS.map((value) => [
            value, value === "auto" ? "Ikuti kamera" : value,
          ]))}
          {webcam && select("focusMode", "Mode Fokus", [["auto", "Autofokus"], ["manual", "Manual"]])}
        </div>
      </div>
      <div className="admin-camera-section">
        <h3 className="admin-camera-section-title">White Balance &amp; Warna</h3>
        <div className="camera-slider-grid">
          {select("whiteBalanceMode", "Mode White Balance", [["auto", "Otomatis"], ["manual", "Manual (Kelvin)"]])}
          {slider("whiteBalance", "White Balance Temp (K)", canon ? 2800 : 2500, 10000, 100,
            `${settings.whiteBalance}K`, settings.whiteBalanceMode !== "manual")}
          {webcam && WEBCAM_COLOR_CONTROLS.map(([key, label]) =>
            slider(key, label, -1, 1, 0.05, settings[key].toFixed(2)))}
        </div>
      </div>
      {status && <p className="booth-setting-help" role="status">{status}</p>}
      <div className="admin-action-row">
        <button type="button" className="upload-button compact" onClick={() => onApply()}>
          {applying ? "Menerapkan…" : "Terapkan ke Kamera"}
        </button>
        <button type="button" className="secondary-button compact" onClick={() => {
          const reset = { ...DEFAULT_CAMERA_SETTINGS };
          onChange(reset);
          onApply(reset);
        }}>
          Reset Default
        </button>
      </div>
    </fieldset>
  );
}
