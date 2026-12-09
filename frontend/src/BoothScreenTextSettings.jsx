import { useEffect, useRef, useState } from 'react';
import { boothAppearanceStyle, boothDesignFor } from './boothAppearance.js';
import { BOOTH_TEXT_SCREENS, boothTextTokens, createBoothScreenCopy, normalizeBoothScreenText, validBoothText } from './boothScreenText.js';
import { BOOTH_ELEMENTS, boothCssStyle, normalizeBoothElements, normalizeBoothStyle } from './boothElementLayout.js';
import BoothStyleControls from './BoothStyleControls.jsx';

const previews = {
  header: [['brand', 26, 17], ['subtitle', 26, 27], ['capture', 55, 17], ['fullscreen', 81, 17]],
  start: [['brand', 50, 30], ['title', 50, 42], ['instructions', 50, 55], ['action', 50, 73]],
  strip: [['step', 50, 14], ['title', 50, 24], ['instructions', 50, 35], ['back', 19, 85], ['continue', 71, 85]],
  capture: [['title', 28, 16], ['instructions', 66, 23], ['ready', 50, 48], ['back', 20, 86], ['edit', 77, 86]],
  edit: [['title', 30, 17], ['instructions', 57, 28], ['filter', 73, 47], ['back', 23, 85], ['continue', 72, 85]],
  result: [['title', 25, 16], ['digital', 73, 16], ['qr_title', 73, 38], ['finish', 68, 86]],
  timeout: [['title', 50, 33], ['message', 50, 49], ['resume', 33, 72], ['finish', 73, 72]],
  notice: [['camera_pending', 75, 20]],
};
const portraitLabels = {
  header: [['brand', 47, 12], ['subtitle', 47, 19], ['capture', 63, 28], ['fullscreen', 88, 12]],
  start: [['brand', 50, 27], ['title', 50, 38], ['instructions', 50, 50], ['action', 50, 81]],
  strip: [['step', 50, 11], ['title', 50, 19], ['instructions', 50, 28], ['back', 23, 89], ['continue', 69, 89]],
  capture: [['title', 41, 13], ['instructions', 50, 23], ['ready', 50, 51], ['back', 24, 88], ['edit', 73, 88]],
  edit: [['title', 50, 14], ['instructions', 50, 23], ['filter', 50, 65], ['back', 26, 90], ['continue', 72, 90]],
  result: [['title', 50, 12], ['digital', 50, 53], ['qr_title', 52, 62], ['finish', 53, 90]],
  timeout: [['title', 50, 37], ['message', 50, 49], ['resume', 50, 63], ['finish', 50, 74]],
  notice: [['camera_pending', 50, 20]],
};
const portraitElements = {
  header: { bar: [50, 16, 95, 28], logo: [16, 12, 20, 12], steps: [45, 28, 39, 7], navigation: [50, 37, 90, 10] },
  start: { welcome: [50, 50, 88, 67] },
  strip: { carousel: [50, 54, 93, 43], card: [50, 55, 42, 37], footer: [50, 89, 91, 13] },
  capture: { camera_frame: [50, 50, 87, 34], footer: [50, 88, 92, 14] },
  edit: { canvas_area: [50, 43, 74, 37], tools: [50, 72, 90, 23], footer: [50, 90, 92, 12] },
  result: { preview_card: [50, 29, 88, 42], image: [50, 32, 40, 30], digital_card: [50, 69, 88, 32], qr_image: [50, 74, 34, 17], footer: [50, 90, 92, 12] },
  timeout: { dialog: [50, 51, 86, 52] },
  notice: { toast: [50, 20, 77, 15] },
};
const selection = { header: 'brand', start: 'title', strip: 'title', capture: 'title', edit: 'title', result: 'title', timeout: 'title', notice: 'camera_pending' };
const sampleValues = { count: 3, seconds: 5, time: '01:30', strips: '1 Strip', size: 120, strip: 'Strip 4R',
  name: 'GIF foto', folder: 'Job 01', paper: '4R', printer: 'Printer Booth' };
const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const roundOffset = value => Math.round(value * 10) / 10;

export default function BoothScreenTextSettings({ appearanceState, apiUrl, backendReady }) {
  const { appearance, loading, busy, error, reload, save } = appearanceState;
  const disabled = loading || busy || !backendReady;
  const [previewOrientation, setPreviewOrientation] = useState(null);
  const orientation = previewOrientation ?? appearance.display_orientation;
  const savedDesign = boothDesignFor(appearance, orientation);
  const [drafts, setDrafts] = useState({});
  const draft = drafts[orientation] ?? savedDesign;
  const [screenId, setScreen] = useState('start');
  const [choice, setChoice] = useState('text:title');
  const [notice, setNotice] = useState('');
  const [previewWidth, setPreviewWidth] = useState(0);
  const canvas = useRef(null);
  const drag = useRef(null);
  useEffect(() => {
    const area = canvas.current;
    if (!area) return undefined;
    const observer = new ResizeObserver(([entry]) => setPreviewWidth(entry.contentRect.width));
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  const screen = BOOTH_TEXT_SCREENS.find(item => item.id === screenId);
  const catalog = BOOTH_ELEMENTS[screenId];
  const [kind, key] = choice.split(':');
  const id = `${screenId}.${key}`;
  const isText = kind === 'text';
  const field = isText ? 'screen_text' : 'screen_elements';
  const original = screen.labels[key];
  const selected = draft[field][id] || {};
  const capabilities = isText ? { typography: true } : catalog[key];
  const movable = !capabilities.fixed && !capabilities.repeated;
  const tokens = isText ? boothTextTokens(original) : [];
  const copy = createBoothScreenCopy(draft.screen_text);
  const invalidText = Object.entries(draft.screen_text).some(([key, item]) => Object.hasOwn(item, 'text') && !validBoothText(key, item.text));
  const invalidStyle = Object.entries(draft).some(([group, items]) => Object.entries(items).some(([key, item]) => {
    if (!item.style) return false;
    const [screenKey, elementKey] = key.split('.');
    const options = group === 'screen_text' ? { typography: true } : BOOTH_ELEMENTS[screenKey]?.[elementKey];
    return Object.keys(item.style).length !== Object.keys(normalizeBoothStyle(item.style, options)).length;
  }));
  const changed = JSON.stringify(draft) !== JSON.stringify(savedDesign);
  const portrait = orientation === 'portrait';
  const previewScale = previewWidth / (portrait ? 1080 : 1280) || 0.45;
  const preview = [
    ...Object.entries(catalog).filter(([, item]) => item.preview).map(([key, item]) => ({
      kind: 'element', key, geometry: (portrait ? portraitElements[screenId]?.[key] : null) ?? item.preview,
    })),
    ...(portrait ? portraitLabels : previews)[screenId].map(([key, ...geometry]) => ({ kind: 'text', key, geometry })),
  ];
  if (!preview.some(item => item.kind === kind && item.key === key)) {
    preview.push({ kind, key, geometry: isText ? [50, 51] : [50, 51, 32, 23] });
  }

  function update(group, key, edit) {
    setNotice('');
    setDrafts(current => {
      const design = current[orientation] ?? savedDesign;
      const items = { ...design[group] };
      const item = edit(items[key] || {});
      if (Object.keys(item).length) items[key] = item;
      else delete items[key];
      return { ...current, [orientation]: { ...design, [group]: items } };
    });
  }

  function removeFields(fields) {
    update(field, id, item => {
      const next = { ...item };
      for (const key of fields) delete next[key];
      return next;
    });
  }

  function updateStyle(key, value) {
    update(field, id, item => {
      const next = { ...item };
      const style = { ...item.style };
      if (value === undefined) delete style[key];
      else style[key] = value;
      if (Object.keys(style).length) next.style = style;
      else delete next.style;
      return next;
    });
  }

  function move(group, key, x, y, element) {
    const area = canvas.current.getBoundingClientRect();
    if (!area.width || !area.height) return;
    const bounds = element.getBoundingClientRect();
    const h = Math.min(49, (bounds.width / 2 + 4) / area.width * 100);
    const v = Math.min(49, (bounds.height / 2 + 4) / area.height * 100);
    update(group, key, current => ({ ...current,
      x: roundOffset(clamp(x, h, 100 - h)),
      y: roundOffset(clamp(y, v, 100 - v)),
    }));
  }

  async function saveDesign(activate = false) {
    const settings = { screen_text: normalizeBoothScreenText(draft.screen_text), screen_elements: normalizeBoothElements(draft.screen_elements) };
    const design = Object.fromEntries(Object.entries(settings).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(savedDesign[key])));
    const changes = {
      ...(Object.keys(design).length ? { orientation_designs: { [orientation]: design } } : {}),
      ...(activate ? { display_orientation: orientation } : {}),
    };
    if (Object.keys(changes).length && !await save(changes)) return;
    setDrafts(current => {
      const next = { ...current };
      delete next[orientation];
      return next;
    });
    setNotice(activate ? 'Orientasi ini sekarang dipakai di Photobooth.' : `Desain ${portrait ? 'portrait' : 'landscape'} tersimpan.`);
  }

  return (
    <section className="admin-card booth-text-designer">
      <div className="template-panel-header"><h2>Desain Photobooth</h2>
        <button className="upload-button compact" type="button" disabled={disabled || !changed || invalidText || invalidStyle}
          onClick={() => saveDesign()}>Simpan desain</button>
      </div>
      {!backendReady && <p role="status" className="booth-appearance-help">Hubungkan backend untuk memuat dan menyimpan pengaturan.</p>}
      {loading && <p role="status" className="booth-appearance-help">Memuat desain…</p>}
      {busy && <p role="status" className="booth-appearance-help">Menyimpan desain…</p>}
      {error && <div className="booth-appearance-error" role="alert"><span>{error}</span>
        <button className="secondary-button compact" type="button" disabled={disabled} onClick={reload}>Muat ulang pengaturan</button>
      </div>}
      <fieldset className="booth-text-fields" disabled={disabled}>
        <legend className="booth-appearance-legend">Edit per layar</legend>
        <div className="booth-text-controls">
          <label>Layar
            <select value={screenId} onChange={event => {
              const next = event.target.value;
              drag.current = null;
              setScreen(next);
              setChoice(`text:${selection[next]}`);
            }}>
              {BOOTH_TEXT_SCREENS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>Tulisan atau elemen
            <select value={choice} onChange={event => setChoice(event.target.value)}>
              <optgroup label="Tulisan">
                {Object.entries(screen.labels).map(([key, text]) => <option key={key} value={`text:${key}`}>{text}</option>)}
              </optgroup>
              <optgroup label="Elemen dan panel">
                {Object.entries(catalog).map(([key, item]) => <option key={key} value={`element:${key}`}>{item.label}</option>)}
              </optgroup>
            </select>
          </label>
          {isText && <label>Isi tulisan
            <textarea value={selected.text ?? original} maxLength={300} rows={3}
              aria-invalid={Object.hasOwn(selected, 'text') && !validBoothText(id, selected.text)}
              onChange={event => update(field, id, current => ({ ...current, text: event.target.value }))} />
          </label>}
          {tokens.length > 0 && <p className="booth-appearance-help">Pertahankan isian otomatis {tokens.join(', ')}.</p>}
          {!movable && <p className="booth-appearance-help">{capabilities.repeated
            ? 'Gaya ini berlaku untuk semua item sejenis. Geser panel induknya untuk mengatur susunan.'
            : 'Posisi dan ukuran mengikuti elemen induknya.'}</p>}
          <BoothStyleControls style={selected.style || {}} capabilities={capabilities} onChange={updateStyle} />
          {invalidText && <p role="alert" className="booth-appearance-error">Isi semua tulisan yang diubah dan pertahankan isian otomatisnya.</p>}
          {invalidStyle && <p role="alert" className="booth-appearance-error">Periksa isian gaya yang berada di luar rentang.</p>}
          <div className="booth-text-actions">
            {isText && <button className="secondary-button compact" type="button" disabled={selected.text === undefined} onClick={() => removeFields(['text'])}>Teks awal</button>}
            {movable && <button className="secondary-button compact" type="button" disabled={selected.x === undefined && selected.y === undefined}
              onClick={() => removeFields(['x', 'y'])}>Posisi awal</button>}
            <button className="secondary-button compact" type="button" disabled={!selected.style} onClick={() => removeFields(['style'])}>Gaya awal</button>
          </div>
          {notice && <p role="status" className="booth-appearance-help">{notice}</p>}
        </div>
        <div className="booth-text-preview-panel">
          <div className="booth-preview-orientation">
            <label>Orientasi pratinjau
              <select value={orientation} onChange={event => {
                drag.current = null;
                setNotice('');
                setPreviewOrientation(event.target.value);
              }}>
                <option value="landscape">Landscape · 16:9</option>
                <option value="portrait">Portrait · 9:16</option>
              </select>
            </label>
            {orientation === appearance.display_orientation
              ? <span className="booth-appearance-help">Aktif di Photobooth</span>
              : <button className="secondary-button compact" type="button" disabled={disabled || invalidText || invalidStyle}
                  onClick={() => saveDesign(true)}>{changed ? 'Simpan dan gunakan' : 'Gunakan di Photobooth'}</button>}
          </div>
          <div ref={canvas} className="booth-appearance-preview booth-text-preview" data-booth-orientation={orientation}
            style={boothAppearanceStyle(appearance, apiUrl)} aria-label={`Pratinjau ${screen.name} ${orientation}`}>
            <div className="booth-preview-dim" />
            {preview.map(({ key, kind, geometry: [x, y, width, height] }) => {
              const copyId = `${screenId}.${key}`;
              const itemChoice = `${kind}:${key}`;
              const label = kind === 'text';
              const group = label ? 'screen_text' : 'screen_elements';
              const position = draft[group][copyId] || {};
              const definition = label ? { typography: true } : catalog[key];
              const canMove = !definition.fixed && !definition.repeated;
              const left = position.x ?? x;
              const top = position.y ?? y;
              const style = normalizeBoothStyle(position.style, definition);
              return <button key={itemChoice} type="button" aria-pressed={itemChoice === choice} data-booth-preview={itemChoice}
                className={`booth-text-preview-item${label ? '' : ' is-element'}${itemChoice === choice ? ' is-selected' : ''}${style.hidden ? ' is-hidden' : ''}`}
                style={{ left: `${left}%`, top: `${top}%`,
                  ...(label ? {} : { width: `${width}%`, height: `${height}%` }),
                  ...boothCssStyle(style, previewScale, true) }}
                onClick={() => setChoice(itemChoice)}
                onPointerDown={event => {
                  if (event.button !== 0 || drag.current || !canMove) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setChoice(itemChoice);
                  drag.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, x: left, y: top };
                }}
                onPointerMove={event => {
                  const origin = drag.current;
                  if (origin?.pointerId !== event.pointerId) return;
                  const { width, height } = canvas.current.getBoundingClientRect();
                  if (width && height) move(group, copyId,
                    origin.x + (event.clientX - origin.clientX) / width * 100,
                    origin.y + (event.clientY - origin.clientY) / height * 100, event.currentTarget);
                }}
                onLostPointerCapture={event => {
                  if (drag.current?.pointerId === event.pointerId) drag.current = null;
                }}
                onPointerCancel={event => {
                  if (drag.current?.pointerId === event.pointerId) drag.current = null;
                }}
                onKeyDown={event => {
                  const direction = directions[event.key];
                  if (!direction || !canMove) return;
                  event.preventDefault();
                  setChoice(itemChoice);
                  const step = event.shiftKey ? 5 : 1;
                  move(group, copyId, left + direction[0] * step, top + direction[1] * step, event.currentTarget);
                }}>
                {label ? copy.text(copyId, sampleValues) : definition.label}
              </button>;
            })}
          </div>
          <p className="booth-appearance-help">Klik untuk memilih tulisan atau elemen. Geser di pratinjau atau gunakan tombol panah untuk pindah posisi.</p>
        </div>
      </fieldset>
    </section>
  );
}
