import { boothCoordinates, boothCssStyle, boothPlacementStyle, normalizeBoothStyle } from './boothElementLayout.js';

// Built-in Photobooth labels grouped by the screen where they appear.
export const BOOTH_TEXT_SCREENS = [
  {
    id: "header",
    name: "Header Photobooth",
    labels: {
      brand: "Event Booth Studio",
      subtitle: "Photobooth & Drive Delivery",
      start: "Mulai",
      strip: "Pilih Tema & Strip",
      capture: "Ambil Foto",
      edit: "Edit Foto",
      result: "Print & Kirim",
      capture_admin: "Foto",
      edit_admin: "Edit",
      result_admin: "Kirim",
      tab_photobooth: "Photobooth",
      tab_upload: "Auto Upload",
      tab_edit: "Edit & Optimasi",
      tab_admin: "Admin",
      fullscreen: "Masuk fullscreen",
      exit_fullscreen: "Keluar dari fullscreen",
    },
  },
  {
    id: "start",
    name: "Layar Mulai",
    labels: {
      brand: "Event Photobooth Studio",
      title: "Mulai Sesi Photobooth",
      instructions: "Tekan atau sentuh tombol di bawah untuk memilih tema & layout strip foto Anda.",
      admin_title: "Mulai Photobooth (Admin)",
      admin_instructions: "Sesi dikontrol secara manual oleh Operator Admin. Pastikan user sudah siap di depan kamera.",
      summary: "Ringkasan Foto",
      action: "📸 Mulai Foto",
      admin_action: "Mulai Sesi Admin",
      photo_summary: "{count} Foto ({strips})",
      one_strip: "1 Strip",
      two_strips: "2 Strip",
      auto_print: "Auto print",
      no_print: "Tanpa print",
    },
  },
  {
    id: "strip",
    name: "Pemilihan Strip",
    labels: {
      step: "Langkah 2 dari 5",
      title: "Pilih Strip Foto",
      instructions: "Geser ke kiri / kanan atau gunakan tombol panah untuk memilih template strip.",
      selected: "DIPILIH ✨",
      empty: "Template strip belum tersedia.",
      back: "Kembali",
      selection: "Strip Terpilih:",
      pose: "{count} POSE",
      fallback_pose: "{count} POSE",
      description: "Template Strip {count} Foto",
      choose: "Pilih salah satu template",
      pose_summary: "({count} pose foto)",
      continue: "Lanjut ke Kamera · {count} Foto ✨",
    },
  },
  {
    id: "capture",
    name: "Kamera dan Foto",
    labels: {
      ready: "Siap",
      pose: "Atur posisi",
      camera_settings: "Pengaturan Kamera",
      accept: "Pakai Foto",
      back: "Kembali",
      title: "Foto {count}",
      review_title: "Hasil Foto {count}",
      retake_title: "Ulang Foto {count}",
      done_title: "Semua foto selesai",
      review_hint: "Preview hasil foto sebentar...",
      countdown_hint: "Tahan posisi sampai kamera mengambil foto.",
      instructions: "Arahkan wajah ke kamera dan tunggu hitungan.",
      done: "Selesai",
      focus_pending: "Meminta autofokus…",
      focus: "Ketuk untuk fokus",
      without_preview: "Kamera siap mengambil foto. Live view tidak tersedia.",
      disconnected: "Kamera USB belum terhubung",
      inactive: "Kamera belum aktif",
      review_timer: "Foto {count} · lanjut dalam {seconds} detik",
      retake: "Ulang Foto ({count} tersisa)",
      remaining: "{count} foto lagi",
      shooting: "Mengambil Foto...",
      shoot: "📸 Ambil Foto",
      result: "Lanjut Hasil ➔",
      edit: "Lanjut Edit ➔",
    },
  },
  {
    id: "edit",
    name: "Editor Foto",
    labels: {
      title: "Edit fotomu",
      instructions: "Klik foto untuk mengatur ukuran dan filternya, atau tambahkan hiasan.",
      double_strip: "Klik foto di strip kiri atau kanan untuk mengatur ukuran dan filter. Foto yang sama ikut berubah di kedua strip.",
      reset: "Mulai ulang edit",
      filter_instructions: "Klik foto pada strip, lalu atur ukuran atau pilih filternya.",
      photo_size: "Ukuran foto",
      smaller: "Perkecil",
      larger: "Perbesar",
      drag_photo: "Geser foto pada strip untuk mengatur posisinya.",
      all_photos: "Semua foto",
      stickers: "Stiker & Teks",
      sticker_instructions: "Pilih hiasan, lalu geser dan ubah ukurannya pada strip.",
      doodle: "Coretan",
      doodle_instructions: "Gambar langsung pada strip foto.",
      brush_color: "Warna kuas",
      undo: "Urungkan",
      clear_doodle: "Hapus coretan",
      adjust: "Atur foto",
      adjust_instructions: "Pilih foto untuk mengubah ukuran atau posisinya.",
      frame_color: "Warna bingkai",
      drag_slot: "Geser foto pada strip untuk mengatur posisinya.",
      empty_slot: "Kosong",
      rotate: "Putar 90°",
      swap_instructions: "Ketuk foto lain pada strip untuk menukar posisi.",
      back: "Kembali ke foto",
      step: "Langkah 4 dari 5",
      step_admin: "Langkah 3 dari 4",
      default_strip: "Strip Foto",
      strip_count: "{count} foto per strip",
      photo: "Foto {count}",
      photo_picker: "Foto {count}",
      slot: "Kotak {count}",
      filter: "Filter",
      more_tools: "Alat lainnya",
      photo_title: "Edit foto {count}",
      select_filter: "Pilih filter",
      scope: "Terapkan ke",
      photo_details: "Foto {count} · Ukuran {size}%",
      swap: "Tukar foto",
      cancel_swap: "Batal tukar",
      saving: "Menyiapkan hasil...",
      continue: "Lanjut cetak & simpan",
      effect_natural: "Natural",
      effect_bw_classic: "Hitam Putih",
      effect_warm_sepia: "Hangat",
      effect_soft_pastel: "Lembut",
      effect_retro_90s: "Retro 90s",
      effect_cyberpunk: "Warna Cerah",
      brush_neon: "Neon",
      brush_pencil: "Pensil",
      brush_pastel: "Pastel",
      sticker_move: "Tarik stiker untuk geser, sudut untuk ukuran, dan ↻ untuk putar.",
      text_move: "Geser teks pada strip. Gunakan A− / A+ atau tombol ukuran di bawah.",
      decoration_size: "Ukuran {size}%",
      remove_decoration: "Hapus",
      decoration_position: "Posisi & putaran",
      decoration_left: "← Kiri",
      decoration_right: "Kanan →",
      decoration_rotate: "Putar",
    },
  },
  {
    id: "result",
    name: "Hasil dan Pengiriman",
    labels: {
      title: "Hasil Photobooth",
      digital: "Ambil Foto Digital",
      uploading: "Membuat folder dan mengupload hasil JPG / GIF...",
      open_drive: "Buka Folder Drive",
      printer: "Printer",
      retry_upload: "Ulangi upload",
      reprint: "Cetak ulang",
      back: "Kembali Edit",
      finish: "Selesai",
      instructions: "Hasil memakai {strip} dan akan masuk ke Google Drive serta printer.",
      instructions_default: "Hasil memakai strip terpilih dan akan masuk ke Google Drive serta printer.",
      queued_hint: "Tersimpan lokal; menunggu pengiriman Drive otomatis.",
      ready_hint: "Folder siap; hasil masuk antrean pengiriman.",
      digital_hint: "Strip JPG untuk cetak; GIF digital disertakan ke folder hasil.",
      queued: "Tersimpan lokal, menunggu pengiriman Drive otomatis",
      upload_failed: "Upload ke Google Drive gagal. Anda dapat mencoba lagi.",
      upload_ready: "Folder Drive siap; hasil masuk antrean pengiriman.",
      upload_pending: "Mengupload strip final ke Google Drive...",
      no_upload: "Belum ada hasil final yang diupload.",
      waiting: "Menunggu hasil final.",
      print_sent: "Strip sudah dikirim ke printer.",
      print_failed: "Pengiriman ke printer gagal.",
      print_pending: "Mengirim strip final ke printer...",
      print_skipped: "Cetak otomatis nonaktif.",
      preparing: "Menyusun hasil...",
      print_save: "Cetak & Simpan ✨",
      print_tab: "Strip cetak",
      gif_pending: "Membuat GIF digital… Hasil cetak tetap diproses.",
      gif_loading: "Menyusun hasil final…",
      download_strip: "Unduh strip JPG",
      download_photos: "Unduh {name}",
      download_strip_gif: "Unduh {name}",
      gif_photos: "GIF foto",
      gif_strip: "GIF strip",
      gif_tip: "GIF untuk hasil digital; cetakan memakai gambar diam. GIF foto membutuhkan minimal 2 foto sesi.",
      retry_gif: "Coba buat GIF lagi",
      retry_gif_tip: "GIF yang dibuat ulang dapat diunduh di sini. GIF baru belum disertakan ke folder Drive yang sudah dibuat.",
      gif_failed: "{name}: {message}",
      gif_failed_generic: "Gagal membuat GIF",
      qr_title: "Scan untuk ambil foto",
      qr_loading: "Menyiapkan kode QR…",
      qr_failed: "Kode QR belum dapat dibuat. Gunakan tombol Buka Folder Drive.",
      qr_aim: "Arahkan kamera HP ke kode QR ini.",
      qr_hint: "Buka tautan yang muncul untuk melihat dan mengunduh foto.",
    },
  },
  {
    id: "timeout",
    name: "Waktu Sesi",
    labels: {
      title: "Waktu sesi habis",
      message: "Sesi dijeda. Foto tetap tersedia. Lanjutkan sesi bersama operator atau akhiri untuk pengguna berikutnya.",
      resume: "Lanjutkan sesi",
      finish: "Akhiri sesi",
      strip: "Pilih strip: {time}",
      edit: "Edit foto: {time}",
      remaining: "Sisa sesi: {time}",
    },
  },
  {
    id: "notice",
    name: "Pemberitahuan",
    labels: {
      camera_pending: "Menunggu kamera...",
      backend_pending: "Backend belum siap",
      session_prepare: "Menyiapkan sesi baru...",
      session_ready: "Sesi baru siap, kamera akan aktif untuk atur posisi",
      session_cleanup: "Membersihkan sesi photobooth...",
      session_finished: "Sesi selesai, siap untuk user berikutnya",
      camera_pending_capture: "Kamera belum siap",
      photos_full: "Sesi ini sudah berisi {count} foto",
      retaking: "Mengulang Foto {count}...",
      capturing_auto: "Mengambil Foto {count} otomatis...",
      capturing: "Mengambil foto...",
      retake_saved: "Foto ulang tersimpan",
      capture_saved: "Foto {count} tersimpan",
      preparing_result: "{count} foto selesai, menyiapkan hasil...",
      focus: "Perintah autofokus dikirim ke kamera.",
      retake_admin: "Atur posisi, lalu tekan Ambil Foto untuk mengulang.",
      retake_auto: "Atur posisi, foto diulang setelah hitungan mundur.",
      ready_edit: "{count} foto selesai, silakan edit strip",
      ready_result: "{count} foto selesai, strip siap dikirim atau dicetak",
      drive_prepare: "Membuat strip dan folder Google Drive...",
      drive_queued: "Hasil tersimpan lokal; pengiriman Drive akan dicoba ulang otomatis.",
      drive_created: "Folder {folder} dibuat",
      preview_prepare: "Menyiapkan pratinjau hasil…",
      edit_finished: "Waktu edit selesai. Periksa hasil sebelum cetak dan simpan.",
      missing_photos: "Ambil {count} foto dulu sebelum menyimpan",
      missing_slots: "Isi semua kotak strip dulu sebelum menyimpan",
      final_preparing: "Menyusun strip final beresolusi tinggi...",
      printing_auto: "Mencetak otomatis {paper} ke {printer}...",
      printing: "Mencetak {paper} ke {printer}...",
      printed: "Strip {paper} dikirim ke printer {printer}",
    },
  },
];

const defaults = Object.fromEntries(BOOTH_TEXT_SCREENS.flatMap(({ id, labels }) =>
  Object.entries(labels).map(([key, text]) => [`${id}.${key}`, text])
));

export function boothTextTokens(text) {
  return [...new Set(text.match(/\{[a-z]+\}/g) || [])];
}

export function validBoothText(id, text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 300 || !Object.hasOwn(defaults, id)) return false;
  const required = boothTextTokens(defaults[id]);
  const provided = boothTextTokens(text);
  return required.length === provided.length && required.every(token => provided.includes(token));
}

export function normalizeBoothScreenText(value) {
  if (!value || typeof value !== 'object') return {};
  const result = {};
  for (const [id, item] of Object.entries(value)) {
    if (!Object.hasOwn(defaults, id) || !item || typeof item !== 'object') continue;
    const entry = boothCoordinates(item);
    if (validBoothText(id, item.text) && item.text !== defaults[id]) entry.text = item.text;
    const style = normalizeBoothStyle(item.style, { typography: true });
    if (Object.keys(style).length) entry.style = style;
    if (Object.keys(entry).length) result[id] = entry;
  }
  return result;
}

export function createBoothScreenCopy(settings = {}) {
  return {
    text(id, values = {}) {
      const custom = settings[id]?.text;
      const text = validBoothText(id, custom) ? custom : defaults[id];
      return text?.replace(/\{([a-z]+)\}/g, (token, name) => String(values[name] ?? token));
    },
    position(id) {
      const item = settings[id];
      if (!item) return undefined;
      const result = {
        ...(validBoothText(id, item.text) ? { whiteSpace: 'pre-line', overflowWrap: 'anywhere' } : {}),
        ...boothCssStyle(normalizeBoothStyle(item.style, { typography: true })),
        ...boothPlacementStyle(item),
      };
      return Object.keys(result).length ? result : undefined;
    },
  };
}
