import { BOOTH_FONTS, BOOTH_STYLE_LIMITS } from './boothElementLayout.js';

const numberLabels = {
  font_size: ['Ukuran font (px)', 28, 1], letter_spacing: ['Jarak huruf (px)', 0, 0.1],
  line_height: ['Jarak baris', 1.3, 0.1], width: ['Lebar (px)', 240, 1],
  height: ['Tinggi (px)', 100, 1], padding: ['Jarak dalam (px)', 0, 1],
  opacity: ['Opasitas (%)', 100, 1], border_width: ['Tebal garis (px)', 0, 1],
  border_radius: ['Sudut (px)', 12, 1],
};
const fontOptions = Object.entries(BOOTH_FONTS).map(([id, [name]]) => [id, name]);
const alignment = [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']];

export default function BoothStyleControls({ style, capabilities, onChange }) {
  const number = key => {
    const [label, placeholder, step] = numberLabels[key];
    const [min, max] = BOOTH_STYLE_LIMITS[key];
    return <label>{label}
      <input type="number" min={min} max={max} step={step} placeholder={String(placeholder)}
        value={style[key] ?? ''} aria-invalid={style[key] != null && (style[key] < min || style[key] > max)}
        onChange={event => onChange(key, event.target.value === '' ? undefined : Number(event.target.value))} />
    </label>;
  };
  const select = (key, label, options) => <label>{label}
    <select value={style[key] ?? ''} onChange={event => {
      const value = event.target.value;
      onChange(key, value === '' ? undefined : key === 'font_weight' ? Number(value) : value);
    }}>
      <option value="">Ikuti tampilan awal</option>
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>;
  const color = (key, label, fallback) => <div className="booth-style-color">
    <label>{label}<input type="color" value={style[key]?.startsWith('#') ? style[key] : fallback}
      onChange={event => onChange(key, event.target.value)} /></label>
    <select aria-label={`Mode ${label.toLowerCase()}`} value={style[key] === 'transparent' ? 'transparent' : style[key] ? 'custom' : 'default'}
      onChange={event => onChange(key, event.target.value === 'custom' ? fallback : event.target.value === 'transparent' ? 'transparent' : undefined)}>
      <option value="default">Awal</option><option value="custom">Warna</option>
      {key === 'background_color' && <option value="transparent">Transparan</option>}
    </select>
  </div>;

  return <div className="booth-style-settings">
    {capabilities.typography && <fieldset className="booth-style-group">
      <legend>Gaya teks</legend>
      <div className="booth-style-grid">
        {select('font', 'Font', fontOptions)}
        {number('font_size')}
        {select('font_weight', 'Ketebalan', [[300, 'Tipis'], [400, 'Normal'], [500, 'Medium'], [600, 'Semibold'], [700, 'Tebal'], [800, 'Ekstra tebal'], [900, 'Black']])}
        {select('font_style', 'Kemiringan', [['normal', 'Normal'], ['italic', 'Miring']])}
        {select('align', 'Rata teks', alignment)}
        {select('text_case', 'Huruf', [['none', 'Sesuai isi'], ['uppercase', 'Huruf besar'], ['lowercase', 'Huruf kecil'], ['capitalize', 'Kapital tiap kata']])}
        {select('decoration', 'Garis teks', [['none', 'Tanpa garis'], ['underline', 'Garis bawah'], ['line-through', 'Coret']])}
        {number('letter_spacing')}
        {number('line_height')}
        {color('color', 'Warna teks', '#ffffff')}
      </div>
    </fieldset>}
    <fieldset className="booth-style-group">
      <legend>Ukuran & tampilan</legend>
      <div className="booth-style-grid">
        {!capabilities.fixed && number('width')}
        {!capabilities.fixed && number('height')}
        {!capabilities.fixed && number('padding')}
        {number('opacity')}
        {number('border_radius')}
        {!capabilities.fixed && number('border_width')}
        {!capabilities.swatch && color('background_color', 'Warna latar', '#222a37')}
        {color('border_color', 'Warna garis', '#ffffff')}
        {capabilities.media && !capabilities.qr && select('fit', 'Paskan gambar', [['contain', 'Tampilkan utuh'], ['cover', 'Penuhi bingkai'], ['fill', 'Bentangkan'], ['scale-down', 'Perkecil bila perlu']])}
      </div>
      {capabilities.optional && <label className="booth-style-visibility">
        <input type="checkbox" checked={style.hidden !== true} onChange={event => onChange('hidden', event.target.checked ? undefined : true)} />
        Tampilkan elemen
      </label>}
    </fieldset>
  </div>;
}
