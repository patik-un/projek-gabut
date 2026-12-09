import { useEffect, useState } from "react";
import { requestBackendJson } from "./backendRequest.js";
import "./GifWatermarkSettings.css";

const positions = {
  "top-left": "Kiri atas", "top-center": "Tengah atas", "top-right": "Kanan atas",
  "center-left": "Kiri tengah", center: "Tengah", "center-right": "Kanan tengah",
  "bottom-left": "Kiri bawah", "bottom-center": "Tengah bawah", "bottom-right": "Kanan bawah",
};
const imageTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export default function GifWatermarkSettings({ apiUrl, backendReady }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const endpoint = `${apiUrl}/photobooth/gif-watermark`;

  useEffect(() => {
    if (!backendReady) return;
    const controller = new AbortController();
    setError("");
    requestBackendJson(endpoint, { signal: controller.signal }).then(({ settings }) => {
      if (!controller.signal.aborted) setDraft(settings);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [backendReady, endpoint, loadAttempt]);

  const change = (patch) => {
    setDraft((current) => ({ ...current, ...patch }));
    setSaved(false);
    setError("");
  };

  const selectImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const type = file.type || imageTypes[file.name.split(".").at(-1).toLowerCase()];
    if (!Object.values(imageTypes).includes(type) || file.size > 4 * 1024 * 1024) {
      setError("Pilih gambar PNG, JPG, atau WebP maksimal 4 MB.");
      return;
    }
    setBusy(true);
    try {
      const imageData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Gambar tidak dapat dibaca"));
        reader.readAsDataURL(new Blob([file], { type }));
      });
      change({ image_data: imageData, enabled: draft.image_data ? draft.enabled : true });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const result = await requestBackendJson(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft), timeoutMs: 15000,
      });
      setDraft(result.settings);
      setSaved(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  let previewStyle;
  if (draft) {
    const [vertical, horizontal = "center"] = draft.position.split("-");
    const y = { top: 0, center: 50, bottom: 100 }[vertical];
    const x = { left: 0, center: 50, right: 100 }[horizontal];
    const offset = (anchor) => ({ 0: 3, 50: (100 - draft.scale) / 2, 100: 97 - draft.scale })[anchor];
    previewStyle = {
      width: `${draft.scale}%`, height: `${draft.scale}%`,
      opacity: draft.opacity / 100, objectPosition: `${x}% ${y}%`,
      left: `${offset(x)}%`, top: `${offset(y)}%`,
    };
  }

  return (
    <section className="admin-card gif-watermark-card">
      <div className="template-panel-header">
        <div><h2>Watermark GIF</h2><span>Tampilkan logo atau gambar di setiap frame GIF foto dan GIF strip.</span></div>
      </div>
      {draft && (
        <form onSubmit={save}>
          <fieldset className="gif-watermark-fields" disabled={!backendReady || busy}>
            <div className="gif-watermark-controls">
              <label className="admin-input-field">
                Logo atau gambar (PNG, JPG, WebP)
                <input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={selectImage} />
              </label>
              <label className="gif-watermark-toggle">
                <input type="checkbox" checked={draft.enabled} disabled={!draft.image_data}
                  onChange={(event) => change({ enabled: event.target.checked })} />
                Aktifkan watermark GIF
              </label>
              <label className="admin-input-field">Posisi
                <select value={draft.position} onChange={(event) => change({ position: event.target.value })}>
                  {Object.entries(positions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="admin-input-field">Ukuran {draft.scale}%
                <input type="range" min="5" max="60" value={draft.scale} onChange={(event) => change({ scale: Number(event.target.value) })} />
              </label>
              <label className="admin-input-field">Opasitas {draft.opacity}%
                <input type="range" min="1" max="100" value={draft.opacity} onChange={(event) => change({ opacity: Number(event.target.value) })} />
              </label>
              <div className="admin-action-row">
                <button className="upload-button compact" type="submit">Simpan watermark</button>
                {draft.image_data && (
                  <button className="secondary-button compact" type="button"
                    onClick={() => change({ image_data: null, enabled: false })}>Hapus gambar</button>
                )}
              </div>
            </div>
            <div className="gif-watermark-preview" aria-label="Pratinjau posisi watermark">
              {draft.enabled && draft.image_data && <img src={draft.image_data} alt="Watermark GIF" style={previewStyle} />}
              {!draft.enabled && <span>Watermark nonaktif</span>}
            </div>
          </fieldset>
        </form>
      )}
      {!draft && backendReady && !error && <p role="status">Memuat pengaturan watermark…</p>}
      {!backendReady && <p role="status">Menunggu backend tersambung.</p>}
      {error && <div role="alert" className="auth-error">{error}</div>}
      {!draft && error && <button type="button" className="secondary-button compact"
        onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Muat ulang</button>}
      {saved && <p role="status">Watermark GIF tersimpan.</p>}
    </section>
  );
}
