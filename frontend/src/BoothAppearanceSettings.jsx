import { useEffect, useState } from 'react';
import { BOOTH_APPEARANCE_THEMES, boothAppearanceStyle } from './boothAppearance.js';
import './BoothAppearance.css';

export default function BoothAppearanceSettings({ apiUrl, backendReady, appearanceState, onOpenTextLayout }) {
  const { appearance, loading, busy, error, save, reload, uploadFile } = appearanceState;
  const [draft, setDraft] = useState(appearance), [message, setMessage] = useState('');
  useEffect(() => { setDraft(appearance); }, [appearance]);
  const locked = busy || loading || !backendReady;
  const select = patch => { setDraft(current => ({ ...current, ...patch })); setMessage(''); };
  return <section className="admin-card booth-appearance-card">
    <div className="template-panel-header"><div><h2>Tampilan Photobooth</h2>
      <span>Pilih suasana untuk acara pernikahan Anda.</span></div>
      <button className="secondary-button compact" type="button" onClick={onOpenTextLayout}>Buka editor desain</button>
    </div>
    <p className="booth-appearance-help">Orientasi layar berlaku di seluruh aplikasi. Tema berlaku selama sesi photobooth, termasuk fullscreen.</p>
    <fieldset className="booth-appearance-fields" disabled={locked}>
      <legend className="booth-appearance-legend">Orientasi & tema</legend>
      <label className="booth-display-control">Orientasi layar aplikasi
        <select value={draft.display_orientation} onChange={event => select({ display_orientation: event.target.value })}>
          <option value="landscape">Landscape (mendatar)</option>
          <option value="portrait">Portrait (tegak)</option>
        </select>
      </label>
      <div className="booth-theme-choices">
        {BOOTH_APPEARANCE_THEMES.map(theme => <button key={theme.id} type="button" aria-pressed={draft.theme === theme.id}
          className={`booth-theme-choice${draft.theme === theme.id ? ' selected' : ''}`} onClick={() => select({ theme: theme.id })}>
          <span className="booth-theme-swatch" aria-hidden="true" style={{ backgroundImage: theme.background }} />
          <strong>{theme.label}</strong><small>{theme.description}</small>
        </button>)}
        {appearance.has_image && <button type="button" className={`booth-theme-choice${draft.theme === 'custom' ? ' selected' : ''}`}
          aria-pressed={draft.theme === 'custom'} onClick={() => select({ theme: 'custom' })}>
          <img className="booth-theme-swatch" src={`${apiUrl}${appearance.image_url}`} alt="Background upload tersimpan" />
          <strong>Gambar sendiri</strong><small>Gunakan kembali gambar tersimpan</small>
        </button>}
      </div>
      <div className="booth-appearance-bottom">
        <div className="booth-appearance-controls">
          <label className="booth-dim-control">Tingkat gelap <strong>{draft.dim}%</strong>
            <input type="range" min="0" max="85" step="1" disabled={draft.theme === 'default'} value={draft.dim}
              onChange={event => select({ dim: Number(event.target.value) })} /></label>
          <p className="booth-appearance-help">Atur agar tulisan tetap terbaca. Tingkat gelap berlaku saat tema atau gambar dipakai.</p>
          <label className="booth-background-upload">Unggah background JPG / PNG
            <input type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={async event => {
              const file = event.target.files?.[0]; event.target.value = ''; setMessage('');
              if (await uploadFile(file, draft.dim)) setMessage('Gambar tersimpan dan sudah dipakai di photobooth.');
            }} /></label>
          <p className="booth-appearance-help">Maksimal 8 MB. Sesuaikan bentuk gambar dengan orientasi layar. Gambar yang berhasil diunggah langsung disimpan dan diterapkan.</p>
          <button type="button" className="upload-button compact" onClick={async () => {
            setMessage(''); if (await save(draft)) setMessage('Tampilan photobooth tersimpan.');
          }}>Gunakan tampilan</button>
        </div>
        <div className="booth-appearance-preview" data-booth-orientation={draft.display_orientation}
          style={boothAppearanceStyle(draft, apiUrl)} aria-label="Pratinjau tampilan photobooth">
          <div className="booth-preview-dim" />
          <div className="booth-preview-card"><span>WEDDING PHOTOBOOTH</span><strong>Rayakan momen bahagia</strong><span className="booth-preview-button">Mulai Foto</span></div>
        </div>
      </div>
    </fieldset>
    {loading && <p role="status" className="booth-appearance-help">Memuat tampilan tersimpan…</p>}
    {busy && <p role="status" className="booth-appearance-help">Menyimpan tampilan…</p>}
    {!backendReady && <p className="booth-appearance-help">Hubungkan backend untuk memuat atau menyimpan tampilan.</p>}
    {error && <div className="booth-appearance-error" role="alert"><span>{error}</span>
      <button type="button" className="secondary-button compact" disabled={locked} onClick={reload}>Muat ulang tampilan</button></div>}
    {message && <p role="status" className="booth-appearance-help">{message}</p>}
  </section>;
}
