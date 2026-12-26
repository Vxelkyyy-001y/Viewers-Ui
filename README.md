# Vxelz UI Viewer

Aplikasi **visual viewer read-only** untuk Minecraft Bedrock JSON UI. Proyek ini dibuat dengan React, TypeScript, Vite, dan Electron agar bisa dijalankan sebagai aplikasi desktop Windows `.exe`.

> Catatan kompatibilitas: Minecraft Bedrock JSON UI memiliki ekspresi, binding, factory, pewarisan kontrol, dan perilaku runtime yang bergantung pada game. Viewer ini merender struktur serta properti statis yang dikenali dan menandai properti dinamis atau tipe yang belum didukung. Hasilnya merupakan pendekatan visual, bukan replika engine Minecraft 1:1.

## Hasil aplikasi Windows

GitHub Actions membangun dua file:

- **Installer** — memasang aplikasi ke Windows.
- **Portable** — langsung dijalankan tanpa proses instalasi.

Keduanya menyertakan runtime Electron. Pengguna akhir **tidak perlu memasang Node.js** untuk menjalankan EXE hasil build.

## Build EXE melalui GitHub Actions (disarankan)

1. Upload seluruh isi proyek ke repository GitHub, termasuk folder `.github/workflows/`.
2. Pastikan branch utama bernama `main`.
3. Buka tab **Actions**.
4. Pilih workflow **Build Vxelz UI Viewer for Windows**.
5. Tunggu sampai seluruh job berstatus hijau.
6. Buka hasil run tersebut, lalu unduh artifact **Vxelz-UI-Viewer-Windows-EXE**.
7. Extract artifact ZIP. Di dalamnya ada installer dan versi portable `.exe`.

Setiap push ke branch `main` akan menjalankan build Windows secara otomatis. Workflow ini tidak membutuhkan GitHub Pages.

## Build EXE langsung di Windows

Untuk membangun EXE di laptop sendiri, pasang Node.js 24 atau versi kompatibel, lalu:

1. Extract folder proyek.
2. Klik dua kali `BANGUN-EXE-LOKAL.bat`.
3. Tunggu dependency terpasang dan proses build selesai.
4. Ambil file `.exe` dari folder `release/`.

Node.js hanya diperlukan untuk proses pengembangan/build lokal. Setelah `.exe` selesai dibuat, aplikasi bisa dijalankan tanpa memasang Node.js secara terpisah.

## Menjalankan mode pengembangan desktop

```powershell
npm install
npm run dev:desktop
```

## Fitur viewer

- Import satu atau beberapa file `.json` melalui tombol atau drag-and-drop.
- Import ZIP Resource Pack untuk mencari file PNG dan `ui_texture_map.json`.
- Mencoba membaca file JSON dalam folder `ui/` pada Resource Pack ZIP.
- Renderer DOM untuk panel, stack panel, label, image, button, progress bar, dan fallback control.
- Pilihan landscape/portrait, resolusi preview, serta zoom in/out/reset.
- Inspector read-only untuk properti elemen yang dipilih.
- Peringatan untuk expression/binding yang belum dievaluasi, referensi yang tidak ditemukan, dan tipe kontrol tanpa renderer.
- File diproses secara lokal; tidak diunggah ke server.

## Batasan renderer

- Parser mengurai kontrol top-level, nested `controls`, referensi kontrol `name@namespace.control`, dan mencoba mewarisi properti kontrol referensi.
- Binding, ekspresi `$...`, localization key `#...`, dan nilai runtime tidak dieksekusi. Indikator/peringatan ditampilkan jika terdeteksi.
- Anchor/offset dasar, ukuran angka/persen, warna array/hex/RGB, alpha, font size/style, alignment, layer, dan beberapa border ditampilkan sebagai pendekatan.
- Texture resolver memeriksa path langsung, folder `textures/ui/`, alias atlas, dan suffix path dalam ZIP. Atlas UV/cropping dan sprite sheet belum dirender sebagai potongan gambar.
- Tipe khusus Minecraft seperti factory, custom renderer, binding-driven state, scrolling, nine-slice, grid, dan animasi belum direplikasi penuh.
- Properti JSON yang belum dikenali tetap tersedia di Inspector dan tidak dianggap berhasil dievaluasi.

## Struktur proyek

```text
vxelz-ui-viewer/
├── .github/workflows/build-windows.yml
├── electron/main.cjs
├── examples/sample-ui.json
├── src/
│   ├── components/ControlRenderer.tsx
│   ├── lib/parser.ts
│   ├── lib/rendering.ts
│   ├── lib/textures.ts
│   ├── App.tsx
│   ├── main.tsx
│   ├── styles.css
│   └── types.ts
├── BANGUN-EXE-LOKAL.bat
├── index.html
├── package.json
├── tsconfig*.json
└── vite.config.ts
```

## Lisensi dan merek dagang

Source code proyek ini disediakan untuk penggunaan dan pengembangan pribadi. Minecraft dan Minecraft Bedrock adalah merek dagang pemiliknya masing-masing; proyek ini bukan produk resmi Mojang atau Microsoft.
