export const BOOTH_FONTS = {
  system: ['Sans sistem', 'system-ui, sans-serif'],
  arial: ['Arial', 'Arial, Helvetica, sans-serif'],
  verdana: ['Verdana', 'Verdana, Geneva, sans-serif'],
  trebuchet: ['Trebuchet MS', '"Trebuchet MS", Arial, sans-serif'],
  georgia: ['Georgia', 'Georgia, "Times New Roman", serif'],
  times: ['Times New Roman', '"Times New Roman", Times, serif'],
  palatino: ['Palatino', 'Palatino, "Palatino Linotype", Georgia, serif'],
  courier: ['Courier New', '"Courier New", Courier, monospace'],
  impact: ['Impact', 'Impact, "Arial Black", sans-serif'],
  script: ['Script', '"Segoe Script", "Brush Script MT", cursive'],
};

// Only the guest-facing containers, media and controls are exposed here.
// The final photo composition keeps its separate strip template geometry.
export const BOOTH_ELEMENTS = {
  header: {
    bar: { label: 'Bilah atas', preview: [50, 13, 93, 18] },
    branding: { label: 'Grup logo dan identitas' },
    logo: { label: 'Logo', media: true, optional: true, preview: [13, 13, 18, 13] },
    steps: { label: 'Grup angka langkah', optional: true, preview: [52, 13, 24, 11] },
    step_dot: { label: 'Tombol angka langkah', repeated: true },
    navigation: { label: 'Grup tombol navigasi', preview: [80, 13, 32, 12] },
  },
  start: {
    panel: { label: 'Panel layar mulai' },
    welcome: { label: 'Kartu mulai otomatis', preview: [50, 49, 67, 65] },
    welcome_admin: { label: 'Kartu mulai mode Admin' },
    intro: { label: 'Grup judul dan instruksi mulai' },
    photo_count: { label: 'Kartu ringkasan jumlah foto', optional: true },
    session_meta: { label: 'Grup ukuran kertas, strip, dan cetak', optional: true },
  },
  strip: {
    panel: { label: 'Panel pemilihan strip' },
    heading: { label: 'Grup judul dan petunjuk strip' },
    picker: { label: 'Area pemilih strip' },
    carousel: { label: 'Deretan kartu strip', preview: [50, 56, 88, 42] },
    previous: { label: 'Panah strip sebelumnya' },
    next: { label: 'Panah strip berikutnya' },
    card: { label: 'Kartu pilihan strip', preview: [50, 56, 23, 42], flexWidth: true, repeated: true },
    badge_row: { label: 'Grup badge kartu strip', optional: true },
    artboard: { label: 'Bingkai gambar strip' },
    image: { label: 'Gambar template strip', media: true },
    card_info: { label: 'Grup informasi kartu strip' },
    template_name: { label: 'Nama template pada kartu', typography: true },
    dots: { label: 'Grup titik pilihan', optional: true },
    dot: { label: 'Tombol titik pilihan', repeated: true },
    footer: { label: 'Bilah tombol strip', preview: [50, 86, 90, 14] },
    summary: { label: 'Grup ringkasan strip terpilih' },
    chosen_name: { label: 'Nama strip terpilih', typography: true },
  },
  capture: {
    panel: { label: 'Panel pengambilan foto' },
    camera_panel: { label: 'Panel kamera dan progres' },
    heading: { label: 'Bilah judul dan penghitung foto' },
    instructions: { label: 'Grup petunjuk kamera' },
    counter: { label: 'Penghitung nomor foto', typography: true, optional: true },
    progress: { label: 'Jalur progres foto', optional: true },
    progress_fill: { label: 'Isian progres foto', fixed: true },
    camera_area: { label: 'Area tampilan kamera' },
    strip_preview: { label: 'Ilustrasi strip di belakang kamera', optional: true },
    camera_frame: { label: 'Bingkai kamera', preview: [50, 50, 67, 52] },
    live_feed: { label: 'Gambar live view', media: true },
    captured_photo: { label: 'Pratinjau setelah kamera memotret', media: true },
    ready_overlay: { label: 'Kartu siap berfoto' },
    countdown_overlay: { label: 'Kartu hitung mundur' },
    countdown: { label: 'Angka hitung mundur', typography: true },
    session_actions: { label: 'Panel kontrol pengambilan foto' },
    camera_settings: { label: 'Panel pengaturan kamera' },
    review: { label: 'Bilah ulasan hasil foto' },
    footer: { label: 'Bilah bawah kamera', preview: [50, 87, 90, 15] },
    footer_counter: { label: 'Grup hitungan di bilah bawah' },
    footer_actions: { label: 'Grup tombol di bilah bawah' },
  },
  edit: {
    panel: { label: 'Panel editor foto' },
    heading: { label: 'Bilah judul editor' },
    badges: { label: 'Grup badge strip di editor', optional: true },
    workspace: { label: 'Area kerja editor' },
    canvas_area: { label: 'Panel kanvas', preview: [32, 52, 43, 60] },
    canvas: { label: 'Bingkai kanvas strip' },
    photo_slot: { label: 'Bingkai kotak foto di kanvas', fixed: true },
    template_overlay: { label: 'Lapisan template di pratinjau', fixed: true, optional: true },
    tools: { label: 'Panel alat editor', preview: [74, 52, 33, 60] },
    tool_tabs: { label: 'Grup tab alat' },
    more_tools: { label: 'Panel alat tambahan' },
    selection_tools: { label: 'Bilah alat elemen terpilih' },
    filter_panel: { label: 'Panel filter foto' },
    photo_size: { label: 'Grup pengatur ukuran foto' },
    filter_grid: { label: 'Grup pilihan filter' },
    filter_card: { label: 'Kartu filter', repeated: true },
    filter_image: { label: 'Gambar contoh filter', media: true, backgroundMedia: true },
    decorations_panel: { label: 'Panel stiker dan teks' },
    decorations_grid: { label: 'Grup pilihan hiasan' },
    sticker: { label: 'Tombol stiker', repeated: true },
    text_decoration: { label: 'Tombol hiasan teks', repeated: true },
    doodle_panel: { label: 'Panel coretan' },
    doodle_colors: { label: 'Grup warna kuas' },
    doodle_color: { label: 'Tombol pilihan warna kuas', fixed: true, swatch: true },
    brush_tools: { label: 'Grup ukuran kuas' },
    adjust_panel: { label: 'Panel penyesuaian foto' },
    frame_colors: { label: 'Grup warna bingkai' },
    frame_color: { label: 'Tombol pilihan warna bingkai', fixed: true, swatch: true },
    photo_picker: { label: 'Grup pemilih foto' },
    photo_choice: { label: 'Tombol pilihan foto', repeated: true },
    photo_actions: { label: 'Grup kontrol foto terpilih' },
    footer: { label: 'Bilah bawah editor', preview: [50, 88, 90, 14] },
  },
  result: {
    panel: { label: 'Panel hasil Photobooth' },
    preview_card: { label: 'Panel pratinjau hasil', preview: [29, 46, 48, 68] },
    preview_heading: { label: 'Grup judul hasil' },
    gallery: { label: 'Galeri strip dan GIF' },
    tabs: { label: 'Grup tab format hasil' },
    image_frame: { label: 'Bingkai foto hasil' },
    image: { label: 'Gambar strip atau GIF', media: true, preview: [29, 49, 29, 42] },
    downloads: { label: 'Grup tautan unduh' },
    gif_error: { label: 'Kartu pemberitahuan GIF' },
    digital_card: { label: 'Panel pengiriman digital', preview: [75, 46, 39, 68] },
    digital_heading: { label: 'Grup judul hasil digital' },
    drive_result: { label: 'Area hasil dan tautan Drive' },
    drive_link: { label: 'Grup nama folder dan tautan Drive' },
    folder_name: { label: 'Nama folder Drive', typography: true },
    qr_card: { label: 'Kartu pengambilan via QR' },
    qr_image: { label: 'Gambar kode QR', media: true, qr: true, preview: [75, 51, 20, 28] },
    printer: { label: 'Kartu status printer' },
    retry: { label: 'Grup tombol coba lagi' },
    footer: { label: 'Bilah selesai', preview: [50, 88, 91, 14] },
  },
  timeout: {
    clock_row: { label: 'Bilah penghitung waktu' },
    shade: { label: 'Lapisan gelap saat waktu habis', fixed: true },
    dialog: { label: 'Kartu waktu habis', preview: [50, 51, 72, 68] },
    actions: { label: 'Grup tombol waktu habis' },
  },
  notice: {
    toast: { label: 'Kotak pemberitahuan', preview: [75, 22, 44, 24] },
    close: { label: 'Tombol tutup pemberitahuan' },
  },
};

const elementCatalog = Object.fromEntries(Object.entries(BOOTH_ELEMENTS).flatMap(([screen, items]) =>
  Object.entries(items).map(([id, value]) => [`${screen}.${id}`, value])
));

export const BOOTH_STYLE_LIMITS = {
  font_size: [8, 160], letter_spacing: [-5, 30], line_height: [0.8, 3],
  width: [12, 1800], height: [12, 1800], padding: [0, 120], opacity: [20, 100],
  border_width: [0, 24], border_radius: [0, 120],
};
const choices = {
  font: Object.keys(BOOTH_FONTS), font_weight: [300, 400, 500, 600, 700, 800, 900],
  font_style: ['normal', 'italic'], align: ['left', 'center', 'right'],
  text_case: ['none', 'uppercase', 'lowercase', 'capitalize'], decoration: ['none', 'underline', 'line-through'],
  fit: ['contain', 'cover', 'fill', 'scale-down'],
};
const textFields = new Set(['font', 'font_size', 'font_weight', 'font_style', 'color', 'align', 'text_case', 'decoration', 'letter_spacing', 'line_height']);
const boxFields = new Set(['width', 'height', 'padding', 'opacity', 'background_color', 'border_color', 'border_width', 'border_radius']);
const stylesheetOverrides = {
  fontSize: 'font-size', fontWeight: 'font-weight', color: 'color', backgroundColor: 'background-color',
  backgroundImage: 'background-image', borderColor: 'border-color', borderRadius: 'border-radius',
  borderWidth: 'border-width', borderStyle: 'border-style', padding: 'padding', width: 'width',
  height: 'height', minWidth: 'min-width', minHeight: 'min-height', opacity: 'opacity',
};

export function normalizeBoothStyle(value, capabilities = {}) {
  if (!value || typeof value !== 'object') return {};
  const result = {};
  for (const [key, setting] of Object.entries(value)) {
    if (key === 'hidden' && capabilities.optional && setting === true) result.hidden = true;
    if (key === 'fit' && capabilities.media && !capabilities.qr && choices.fit.includes(setting)) result.fit = setting;
    if (!boxFields.has(key) && !(capabilities.typography && textFields.has(key))) continue;
    if (capabilities.fixed && ['width', 'height', 'padding', 'border_width'].includes(key)) continue;
    if (capabilities.swatch && key === 'background_color') continue;
    if (Object.hasOwn(choices, key) && choices[key].includes(setting)) result[key] = setting;
    if (Object.hasOwn(BOOTH_STYLE_LIMITS, key)) {
      const [low, high] = BOOTH_STYLE_LIMITS[key];
      if (Number.isFinite(setting) && setting >= low && setting <= high) result[key] = setting;
    }
    if (key.endsWith('color') && typeof setting === 'string' && /^#[\da-f]{6}$/i.test(setting)) result[key] = setting;
    if (key === 'background_color' && setting === 'transparent') result[key] = setting;
  }
  return result;
}

export function boothCoordinates(item) {
  const result = {};
  for (const axis of ['x', 'y']) {
    if (Number.isFinite(item[axis]) && item[axis] >= 0 && item[axis] <= 100) result[axis] = item[axis];
  }
  return result;
}

export function boothPlacementStyle(item) {
  const { x, y } = boothCoordinates(item);
  if (x === undefined && y === undefined) return {};
  return {
    '--booth-label-offset': '1',
    ...(x !== undefined ? { '--booth-label-x': x } : {}),
    ...(y !== undefined ? { '--booth-label-y': y } : {}),
  };
}

export function boothCssStyle(style, scale = 1, preview = false) {
  const css = {};
  const sized = { font_size: 'fontSize', letter_spacing: 'letterSpacing', width: 'width', height: 'height',
    padding: 'padding', border_width: 'borderWidth', border_radius: 'borderRadius' };
  const plain = { font_weight: 'fontWeight', font_style: 'fontStyle', color: 'color', align: 'textAlign',
    text_case: 'textTransform', decoration: 'textDecoration', line_height: 'lineHeight',
    background_color: 'backgroundColor', border_color: 'borderColor', fit: 'objectFit' };
  for (const [key, property] of Object.entries(sized)) if (Object.hasOwn(style, key)) css[property] = style[key] * scale;
  for (const [key, property] of Object.entries(plain)) if (Object.hasOwn(style, key)) css[property] = style[key];
  if (style.font) css.fontFamily = BOOTH_FONTS[style.font][1];
  if (style.opacity !== undefined) css.opacity = style.opacity / 100;
  if (style.border_width !== undefined || style.border_color) css.borderStyle = 'solid';
  if (style.background_color !== undefined) css.backgroundImage = 'none';
  if (style.width !== undefined) { css.minWidth = 0; css.maxWidth = '100%'; }
  if (style.height !== undefined) { css.minHeight = 0; css.maxHeight = '100%'; }
  if (!preview && (style.width !== undefined || style.height !== undefined)) css['--booth-element-size'] = '1';
  if (style.hidden && !preview) css.display = 'none';
  if (!preview) {
    for (const [key, property] of Object.entries(stylesheetOverrides)) {
      if (Object.hasOwn(css, key)) {
        const value = css[key];
        css[`--booth-style-${property}`] = typeof value === 'number' && key !== 'fontWeight' && key !== 'opacity' ? `${value}px` : value;
      }
    }
  }
  return css;
}

export function normalizeBoothElements(value) {
  if (!value || typeof value !== 'object') return {};
  const result = {};
  for (const [id, item] of Object.entries(value)) {
    if (!Object.hasOwn(elementCatalog, id) || !item || typeof item !== 'object') continue;
    const definition = elementCatalog[id];
    const entry = definition.fixed || definition.repeated ? {} : boothCoordinates(item);
    const style = normalizeBoothStyle(item.style, definition);
    if (Object.keys(style).length) entry.style = style;
    if (Object.keys(entry).length) result[id] = entry;
  }
  return result;
}

export function boothElementStyle(id, settings) {
  if (!Object.hasOwn(elementCatalog, id) || !settings?.[id]) return undefined;
  const definition = elementCatalog[id];
  const item = settings[id];
  const style = normalizeBoothStyle(item.style, definition);
  const result = {
    ...boothCssStyle(style),
    ...(definition.fixed || definition.repeated ? {} : boothPlacementStyle(item)),
  };
  if (definition.flexWidth && style.width !== undefined) result.flex = `0 0 min(100%, ${style.width}px)`;
  if (definition.qr && (style.width !== undefined || style.height !== undefined)) result.objectFit = 'contain';
  if (definition.backgroundMedia) {
    delete result.backgroundImage;
    delete result['--booth-style-background-image'];
    delete result.objectFit;
    if (style.fit) result.backgroundSize = style.fit === 'fill' ? '100% 100%' : style.fit === 'scale-down' ? 'contain' : style.fit;
  }
  return Object.keys(result).length ? result : undefined;
}
