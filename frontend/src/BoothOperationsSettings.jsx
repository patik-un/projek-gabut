import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { requestBackendJson } from './backendRequest.js';
import { normalizeCaptureReview } from './captureReview.js';
import { normalizeBoothOperations } from './boothOperations.js';

export const ADMIN_TABS = [['photobooth', 'Photobooth'], ['text-layout', 'Desain Photobooth'], ['strip', 'Strip'], ['camera', 'Kamera'], ['print', 'Cetak'], ['timing', 'Waktu'], ['system', 'Sistem']];
export function AdminOperationsTabs({ value, onChange }) {
  return <nav className="admin-operations-tabs" aria-label="Pengaturan admin">
    {ADMIN_TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={value === id}
      className={value === id ? 'active' : ''} onClick={() => onChange(id)}>{label}</button>)}
  </nav>;
}

export function PhotoboothStorageSettings({ apiUrl, backendReady }) {
  const [saved, setSaved] = useState(null);
  const [folder, setFolder] = useState('');
  const [draft, setDraft] = useState('');
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const endpoint = `${apiUrl}/photobooth/storage-settings`;

  useEffect(() => {
    if (!backendReady) return;
    const controller = new AbortController();
    setError('');
    requestBackendJson(endpoint, { signal: controller.signal }).then(({ keep_results, folder_path }) => {
      setSaved({ limit: keep_results, folder: folder_path || '' });
      setFolder(folder_path || '');
      setDraft(String(keep_results));
    }).catch((loadError) => {
      if (!controller.signal.aborted) setError(loadError.message);
    });
    return () => controller.abort();
  }, [backendReady, endpoint, reload]);

  const limit = /^\d+$/.test(draft) ? Number(draft) : NaN;
  const canPick = backendReady && saved !== null && !saving && !picking;
  const editable = canPick && Boolean(folder.trim());
  const canSave = editable && Number.isSafeInteger(limit) &&
    (limit !== saved.limit || folder.trim() !== saved.folder);

  const pickFolder = async () => {
    setPicking(true);
    setStatus('');
    setError('');
    try {
      const path = await invoke('pick_folder_path');
      if (path) setFolder(path);
    } catch (pickError) {
      const message = String(pickError);
      if (!message.includes('dibatalkan')) setError(message);
    } finally {
      setPicking(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setStatus('');
    setError('');
    try {
      const { keep_results, folder_path } = await requestBackendJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keep_results: limit, folder_path: folder.trim() }),
      });
      setSaved({ limit: keep_results, folder: folder_path });
      setFolder(folder_path);
      setDraft(String(keep_results));
      setStatus('Pengaturan penyimpanan tersimpan.');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  return <form className="admin-card sparse admin-col-left" onSubmit={save}>
    <div className="template-panel-header"><h2>Penyimpanan Sementara</h2></div>
    <label className="admin-input-field">
      Folder penyimpanan hasil
      <input type="text" value={folder} placeholder="Pilih folder terlebih dahulu"
        readOnly={isTauri()} disabled={!canPick}
        onChange={(event) => { setFolder(event.target.value); setStatus(''); setError(''); }} />
    </label>
    {isTauri() && <div className="admin-action-row">
      <button type="button" className="secondary-button compact" disabled={!canPick} onClick={pickFolder}>
        {picking ? 'Membuka folder…' : 'Pilih Folder'}
      </button>
    </div>}
    <label className="admin-input-field">
      Jumlah hasil terbaru yang disimpan
      <input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" required
        aria-describedby="photobooth-storage-help" disabled={!editable} value={draft}
        onChange={(event) => { setDraft(event.target.value); setStatus(''); setError(''); }} />
    </label>
    <p className="booth-setting-help" id="photobooth-storage-help">
      Pilih folder untuk mengatur jumlah hasil. Satu hasil mencakup strip JPG dan GIF dari satu sesi. Saat batas terlampaui, hasil tertua
      dihapus dari perangkat setelah semua file sesi itu berhasil diunggah. Isi 0 untuk menonaktifkan penghapusan otomatis.
    </p>
    <div className="admin-action-row">
      <button type="submit" className="upload-button compact" disabled={!canSave}>
        {saving ? 'Menyimpan…' : 'Simpan Pengaturan'}
      </button>
      {backendReady && saved === null && error && <button type="button" className="secondary-button compact"
        onClick={() => setReload((current) => current + 1)}>Muat Ulang</button>}
    </div>
    {!backendReady && <p className="booth-setting-help" role="status">Menunggu koneksi ke sistem Photobooth.</p>}
    {status && <p className="booth-setting-help" role="status">{status}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
  </form>;
}

export function PrintOperationsSettings({ settings, onChange, onTest, disabled, printing = false }) {
  const update = patch => onChange(current => ({ ...current, ...patch, ...normalizeBoothOperations({ ...current, ...patch }) }));
  return <div className="booth-settings-fields">
    <label>Ukuran kertas awal / tes cetak<select value={settings.paperSize} onChange={e => update({ paperSize: e.target.value })}>
      <option value="3r">3R — 88,9 × 127 mm</option><option value="4r">4R — 101,6 × 152,4 mm</option>
    </select></label>
    <p className="booth-setting-help">Cetak hasil sesi mengikuti kertas pada tab Strip. Pilihan ini menjadi ukuran awal strip baru dan kertas untuk tes cetak.</p>
    <label>Orientasi<select value={settings.printOrientation} onChange={e => update({ printOrientation: e.target.value })}>
      <option value="portrait">Portrait (tegak)</option><option value="landscape">Landscape (mendatar)</option>
    </select></label>
    <label>Salinan per sesi<input type="number" min="1" max="10" step="1" value={settings.printCopies}
      onChange={e => update({ printCopies: Math.round(Math.max(1, Math.min(10, Number(e.target.value) || 1))) })} /></label>
    <label>Penyesuaian gambar<select value={settings.printFit} onChange={e => update({ printFit: e.target.value })}>
      <option value="fit">Utuh — seluruh gambar terlihat</option><option value="fill">Penuhi area — tepi gambar dapat terpotong</option>
    </select></label>
    <p className="booth-setting-help">Borderless dan kualitas tinta diatur melalui Printing Preferences printer. Area cetak mengikuti kemampuan driver.</p>
    <button type="button" className="secondary-button compact" disabled={disabled || !settings.printerName.trim()} onClick={onTest}>
      {printing ? 'Sedang mencetak…' : 'Cetak tes (1 lembar)'}
    </button>
  </div>;
}
export function TimingOperationsSettings({ settings, onChange }) {
  const review = normalizeCaptureReview(settings.captureReview);
  const updateReview = patch => onChange(current => ({ ...current,
    captureReview: normalizeCaptureReview({ ...normalizeCaptureReview(current.captureReview), ...patch }) }));
  const fields = [['initialCountdown', 'Hitungan mundur foto pertama', 1, 30], ['nextCountdown', 'Hitungan mundur foto berikutnya', 1, 30],
    ['sessionSeconds', 'Batas sesi foto dan edit', 0, 3600], ['selectionSeconds', 'Waktu memilih strip', 0, 600], ['editSeconds', 'Waktu mengedit foto', 0, 600]];
  return <section className="admin-card booth-timing-card">
    <h2>Waktu Photobooth</h2><p className="booth-setting-help">Disimpan otomatis. Pengaturan baru berlaku mulai sesi berikutnya. Isi 0 pada batas waktu untuk menonaktifkannya.</p>
    <div className="booth-settings-fields">{fields.map(([key, label, min, max]) => <label key={key}>{label} (detik)
      <input type="number" min={min} max={max} step="1" value={settings.timing[key]} onChange={e => {
        const value = Math.round(Math.max(min, Math.min(max, Number(e.target.value) || min)));
        onChange(current => ({ ...current, timing: { ...current.timing, [key]: value } }));
      }} /></label>)}</div>
    <h3>Pratinjau dan Ulang Foto</h3>
    <div className="booth-settings-fields">
      <label>Tampilkan hasil setelah setiap foto<select value={String(review.enabled)} onChange={e => updateReview({ enabled: e.target.value === 'true' })}>
        <option value="true">Aktif</option><option value="false">Nonaktif</option>
      </select></label>
      <label>Durasi pratinjau (detik)<input type="number" min="2" max="30" step="1" value={review.seconds} disabled={!review.enabled}
        onChange={e => updateReview({ seconds: Math.max(2, Math.min(30, Math.round(Number(e.target.value) || 2))) })} /></label>
      <label>Izinkan ulang foto<select value={String(review.allowRetake)} disabled={!review.enabled} onChange={e => updateReview({ allowRetake: e.target.value === 'true' })}>
        <option value="true">Ya</option><option value="false">Tidak</option>
      </select></label>
      <label>Batas ulang per foto<input type="number" min="1" max="5" step="1" value={review.maxRetakes} disabled={!review.enabled || !review.allowRetake}
        onChange={e => updateReview({ maxRetakes: Math.max(1, Math.min(5, Math.round(Number(e.target.value) || 1))) })} /></label>
    </div>
    <p className="booth-setting-help">Saat pratinjau habis, foto otomatis dipakai. Foto lama tetap aman bila pengambilan ulang gagal. Berlaku mulai sesi berikutnya.</p>
    <ul className="booth-setting-help"><li>Waktu pilih strip habis: mulai dengan strip terpilih ketika sistem siap.</li>
      <li>Waktu edit habis: lanjut ke halaman hasil; cetak dan simpan tetap memerlukan tindakan pengguna.</li>
      <li>Batas sesi habis: sesi dijeda dan foto tetap tersedia sampai sesi dilanjutkan atau diakhiri.</li>
      <li>Timer dijeda saat sistem memproses foto/cetak, aplikasi tidak terlihat, atau pengguna berada di menu lain.</li></ul>
  </section>;
}
