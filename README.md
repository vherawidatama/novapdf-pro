# NovaPDF Pro — Windows Desktop PDF Suite

**NovaPDF Pro** adalah aplikasi desktop Windows lengkap bergaya **Nitro PDF Pro** (Electron + React + TypeScript + `@cantoo/pdf-lib` + `pdfjs-dist` + `tesseract.js` + `docx` + `xlsx` + `mammoth`) dengan Ribbon Toolbar modern, dukungan Multi-Tab, dan Tema Light/Dark.

## Fitur Lengkap

- **Viewer Profesional**: Multi-tab document bar, smooth HiDPI rendering, Continuous / Single / Two-Page Spread, Zoom slider (`25% – 300%`), Thumbnail sidebar, Bookmarks/Outline tree, Full-document Search (`Ctrl+F`), Dark & Light mode.
- **Organize Pages**: Full-screen Page Grid Organizer & Thumbnail drag-and-drop reorder, Merge/Combine PDFs, Split (tiap N halaman / custom ranges / extract ke tab baru), Rotate (90° kiri/kanan), Delete, Insert blank page atau file PDF lain, Crop margin halaman.
- **Annotate & QuickSign**: Highlight, Underline, Strikethrough, Freehand Pen, Sticky Notes & Comments sidebar, Shapes (Rectangle, Oval, Line, Arrow), Stamps (`APPROVED`, `CONFIDENTIAL`, `DRAFT`, `FINAL`, `REVIEWED`, `PAID`, `REJECTED`), dan **QuickSign** (Gambar tanda tangan, Ketik dengan font script, atau Upload gambar tanda tangan + auto-hapus background putih + library tersimpan), lengkap dengan Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).
- **Edit Konten**: Smart inline **Edit Text** (klik teks yang ada pada PDF untuk diedit langsung), tambah Text Box (font/size/bold/italic/color), Sisip Gambar, **Redact** (sensor permanen) & **Whiteout**, **Watermark** (teks diagonal/tiled), serta **Header, Footer, Page Numbers & Bates Numbering**.
- **Convert & OCR**:
  - **PDF → Word (`.docx`)**, **PDF → Excel (`.xlsx`)**, **PDF → Images (PNG/JPEG hingga 300 DPI)**, **PDF → Plain Text (`.txt`)**
  - **Word (`.docx`), Excel (`.xlsx` / `.csv`), HTML, Text, & Images → PDF**
  - **OCR Scanner** (English + Bahasa Indonesia) untuk ekstrak teks dari PDF hasil scan & membuat **Searchable PDF**.
- **Forms, Security & Optimize**:
  - Isi interactive **AcroForm** (Text, Checkbox, Dropdown) langsung di halaman, buat field form baru, dan **Flatten PDF**.
  - **Enkripsi AES-256** (User & Owner Password + granular permissions Print/Copy/Modify/Annotate) & **Unlock PDF**.
  - **Compress / Optimize PDF** (Lossless / Balanced / Web Compact / Maximum Shrink) dengan laporan pengurangan ukuran file.
  - Editor & Sanitizer **Document Properties / Metadata**.

## Download Installer Windows (`.exe`)

Setiap push ke branch `main` otomatis menjalankan GitHub Actions (`Build Windows Installer (.exe)`) di runner `windows-latest` yang menghasilkan dua file siap pakai:
1. **`NovaPDF Pro-Setup-1.0.0-x64.exe`** — Installer Windows penuh (Start Menu, Desktop Shortcut, dan asosiasi file `.pdf`).
2. **`NovaPDF Pro-1.0.0-x64-Portable.exe`** — Versi portabel (langsung klik dua kali tanpa install).

Buka tab **Actions** → pilih run terbaru **Build Windows Installer (.exe)** → download artifact **`NovaPDF-Pro-Windows-x64`**.

## Menjalankan / Build Lokal di Windows

```bash
npm install
npm run dev           # Jalankan UI web dev server (http://localhost:5173)
npm run build         # Compile TypeScript + Vite + Electron
npm run electron:start # Jalankan aplikasi desktop Electron lokal
npm run dist:win      # Build installer .exe & portable .exe ke folder release/
```
