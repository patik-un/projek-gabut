import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBoothAppearance, boothAppearanceStyle, createBoothAppearanceController } from './boothAppearance.js';
import { createBoothScreenCopy } from './boothScreenText.js';
import { boothElementStyle } from './boothElementLayout.js';
import * as appearanceModule from './boothAppearance.js';

const image = '/watermark-files/booth_background_0123456789abcdef0123456789abcdef.jpg';
test('portrait and landscape designs resolve independently and preserve legacy settings', async () => {
  const screen_text = { 'start.title': { text: 'Sesi Foto', x: 30 } };
  const screen_elements = { 'header.logo': { style: { width: 120 } } };
  const portrait = { screen_text: { 'start.title': { text: 'Halo Portrait', x: 50 } }, screen_elements: {} };
  let saved;
  let sent;
  const controller = createBoothAppearanceController({
    request: async (_path, options) => {
      if (options?.body) { sent = JSON.parse(options.body); return { ...sent, screen_text, screen_elements }; }
      return { theme: 'default', screen_text, screen_elements };
    },
    onChange: value => { saved = value; },
  });
  await controller.load();
  assert.equal(await controller.save({ orientation_designs: { portrait } }), true);
  assert.deepEqual(sent.orientation_designs, { portrait });
  assert.deepEqual(appearanceModule.boothDesignFor(saved, 'portrait'), portrait);
  assert.deepEqual(appearanceModule.boothDesignFor(saved, 'landscape'), { screen_text, screen_elements });
});

test('saves text typography and element styling independently and turns them into safe styles', async () => {
  const text = { 'start.title': { style: { font: 'georgia', font_size: 42, font_weight: 700, color: '#ff5588', letter_spacing: 1.5 } } };
  const elements = { 'header.logo': { x: 72, y: 15, style: { width: 144, height: 50, opacity: 80, fit: 'contain' } } };
  let sent;
  const controller = createBoothAppearanceController({ request: async (_path, options) => (sent = JSON.parse(options.body)) });
  assert.equal(await controller.save({ screen_text: text, screen_elements: elements }), true);
  assert.deepEqual(sent.screen_text, text);
  assert.deepEqual(sent.screen_elements, elements);
  const heading = createBoothScreenCopy(sent.screen_text).position('start.title');
  assert.match(heading.fontFamily, /Georgia/);
  assert.equal(heading.fontSize, 42);
  assert.equal(heading.fontWeight, 700);
  assert.equal(heading.color, '#ff5588');
  const logo = boothElementStyle('header.logo', sent.screen_elements);
  assert.equal(logo.width, 144);
  assert.equal(logo.height, 50);
  assert.equal(logo.opacity, 0.8);
  assert.equal(logo['--booth-label-x'], 72);
  assert.equal(boothElementStyle('header.logo', { 'header.logo': { style: { background: 'url(https://example.com/)', opacity: 0 } } }), undefined);
});

test('screen text and position survive a save, while missing dynamic values use the default text', async () => {
  let request;
  const controller = createBoothAppearanceController({
    request: async (_path, options) => { request = JSON.parse(options.body); return request; },
  });
  const screen_text = { 'strip.continue': { text: 'Kamera untuk {count} foto', x: 8, y: 3 } };
  assert.equal(await controller.save({ screen_text }), true);
  assert.deepEqual(request.screen_text, screen_text);
  const copy = createBoothScreenCopy(screen_text);
  assert.equal(copy.text('strip.continue', { count: 3 }), 'Kamera untuk 3 foto');
  assert.equal(copy.position('strip.continue')['--booth-label-x'], 8);
  const invalid = createBoothScreenCopy({ 'strip.continue': { text: 'Kamera' } });
  assert.equal(invalid.text('strip.continue', { count: 4 }), 'Lanjut ke Kamera · 4 Foto ✨');
  assert.equal(invalid.position('strip.continue'), undefined);
});

test('display orientation defaults to landscape and is saved with booth appearance', async () => {
  assert.equal(normalizeBoothAppearance({ display_orientation: 'invalid' }).display_orientation, 'landscape');
  assert.equal(normalizeBoothAppearance({ display_orientation: 'portrait' }).display_orientation, 'portrait');
  const controller = createBoothAppearanceController({
    request: async (_path, options) => JSON.parse(options.body),
    onChange: value => { assert.equal(value.display_orientation, 'portrait'); },
  });
  assert.equal(await controller.save({ display_orientation: 'portrait' }), true);
});
test('appearance defaults preserve original UI and accept only controlled preset values and image paths', () => {
  assert.deepEqual(normalizeBoothAppearance(null), { theme: 'default', dim: 35, image_url: null, has_image: false, display_orientation: 'landscape' });
  assert.equal(normalizeBoothAppearance({ theme: 'pink', dim: 0 }).dim, 0);
  assert.equal(normalizeBoothAppearance({ theme: 'floral', dim: 100 }).dim, 35);
  assert.equal(normalizeBoothAppearance({ theme: 'custom', image_url: 'https://example.com/private.jpg', has_image: true }).theme, 'default');
  assert.equal(normalizeBoothAppearance({ theme: 'custom', image_url: image, has_image: true }).theme, 'custom');
});
test('custom backdrop resolves only trusted local asset paths and darkness is independent of photo output', () => {
  const style = boothAppearanceStyle({ theme: 'custom', dim: 42, image_url: image, has_image: true }, 'http://127.0.0.1:8000');
  assert.equal(style['--booth-dim-opacity'], 0.42);
  assert.equal(style['--booth-background'], `url("http://127.0.0.1:8000${image}")`);
  assert.match(boothAppearanceStyle({ theme: 'floral' })['--booth-background'], /gradient|svg/);
  assert.doesNotMatch(boothAppearanceStyle({ theme: 'custom', image_url: '/../../secret' })['--booth-background'], /secret/);
});
test('slow initial GET cannot overwrite a newly saved wedding theme', async () => {
  let finishLoad; const changes = [];
  const controller = createBoothAppearanceController({ onChange: value => changes.push(value),
    request: (_path, options) => options?.method === 'POST' ? Promise.resolve({ theme: 'pink', dim: 25 })
      : new Promise(resolve => { finishLoad = resolve; }) });
  const loading = controller.load();
  assert.equal(await controller.save({ theme: 'pink', dim: 25 }), true);
  finishLoad({ theme: 'default', dim: 35 }); await loading;
  assert.deepEqual(changes.map(value => value.theme), ['pink']);
});
test('save/upload failures retain the current appearance, report errors, and unlock retry', async () => {
  const changes = [], errors = [], busy = [];
  let fail = false;
  const controller = createBoothAppearanceController({ onChange: value => changes.push(value), onError: value => errors.push(value), onBusy: value => busy.push(value),
    request: async () => { if (fail) throw Error('Offline'); return { theme: 'elegant', dim: 30 }; } });
  await controller.load(); fail = true;
  assert.equal(await controller.save({ theme: 'pink', dim: 40 }), false);
  assert.equal(await controller.upload('image-bytes', 40), false);
  assert.deepEqual(changes.map(value => value.theme), ['elegant']);
  assert.match(errors.at(-1), /Offline/);
  assert.deepEqual(busy, [true, false, true, false]);
});
test('a second mutation cannot replace an in-flight save or submit another upload', async () => {
  let finish; let requests = 0;
  const controller = createBoothAppearanceController({ request: () => { requests++; return new Promise(resolve => { finish = resolve; }); } });
  const saving = controller.save({ theme: 'pink', dim: 20 });
  assert.equal(await controller.upload('image-bytes', 30), false);
  assert.equal(requests, 1);
  finish({ theme: 'pink', dim: 20 }); assert.equal(await saving, true);
});
test('custom upload sends only image bytes/darkness and applies server-managed asset response', async () => {
  let sent, state;
  const controller = createBoothAppearanceController({ request: async (path, options) => {
    sent = { path, body: JSON.parse(options.body) }; return { theme: 'custom', dim: 15, image_url: image, has_image: true };
  }, onChange: value => { state = value; } });
  assert.equal(await controller.upload('encoded-image', 15), true);
  assert.deepEqual(sent, { path: '/photobooth/appearance/image', body: { data_base64: 'encoded-image', dim: 15 } });
  assert.equal(state.image_url, image);
});
test('disposed requests cannot update a different page', async () => {
  let finish;
  const controller = createBoothAppearanceController({ request: () => new Promise(resolve => { finish = resolve; }), onChange() { assert.fail('Stale update'); } });
  const loading = controller.load(); controller.dispose(); finish({ theme: 'pink' });
  assert.equal(await loading, false);
});
