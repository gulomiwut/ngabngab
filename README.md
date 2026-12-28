# QWIKAR — Smart Integrated Systems v2.0
Sistem antrean untuk banyak usaha jasa dengan tiga portal terpisah dan mekanisme persetujuan (ACC).

## Tiga portal
1. **Authenticator** — auth administrator platform di `/authenticator.html`. Admin hanya melihat profil usaha dan lisensi, tidak melihat password usaha, tiket maupun data pelanggan. Aktivasi langsung, perpanjangan 1–3650 hari, penangguhan, dan pembuatan kode aktivasi sekali pakai (terikat pada usaha, berlaku 7 hari sebelum ditebus).
2. **Usaha jasa** — `/index.html` (atau root). Daftar akun dan masuk dengan ID usaha/password. Akun baru menunggu aktivasi. Setelah aktif pengelola dapat mengatur layanan, kapasitas, QR/link pelanggan, dan antrean. Lisensi habis menonaktifkan penerimaan/ACC baru, tetapi antrean yang sudah disetujui dapat diselesaikan.
3. **Pelanggan** — `/customer.html?usaha=ID-USAHA`. Link dan QR dibuat otomatis dari domain Vercel dan ID usaha. Pelanggan tidak perlu akun. Isi data dan pilih layanan; permintaan masuk ke pengelola. Nomor Q-001 dan seterusnya diterbitkan hanya setelah ACC. Pengelola menetapkan waktu tunggu, durasi jasa, berapa menit sebelum dilayani pelanggan sebaiknya tiba, dan keterangan. Pelanggan dapat memantau estimasi serta pembaruan, menerima panggilan, membatalkan, dan memberi rating.

## Coba simulasi lokal
Ekstrak ZIP. Buka terminal pada folder QWIKAR-V2 (tempat package.json dan index.html berada). Node.js 22+:
```
npm run demo
```
Buka http://127.0.0.1:4173/?demo=1. Data demo tersimpan di browser; tidak membutuhkan Supabase.
- Demo Authenticator: klik Masuk Authenticator tanpa password.
- Demo usaha: pilih Qwik Auto Care yang sudah aktif, atau daftarkan usaha baru dan aktifkan dari Authenticator.
- Buka QR & link pelanggan, lalu Buka halaman pelanggan. Uji kirim permintaan, ACC dan atur waktu, mulai, selesai.
- QR demo hanya bekerja dalam lingkungan lokal, tidak menyediakan layanan lintas perangkat. Gunakan URL Vercel asli untuk pelanggan.
- File preview HTML terpisah (jika diberikan) juga hanya simulasi demo. Jika penyimpanan file lokal browser dibatasi, gunakan demo server di atas.

## Langkah deploy GitHub + Vercel
1. Buat project Supabase di https://supabase.com/dashboard. Buka SQL Editor, jalankan seluruh `database/setup.sql`. File ini mendukung instalasi baru atau migrasi aditif dari QWIKAR v1.0. Backup terlebih dahulu jika sudah memiliki data. Setelah migrasi, akun v1 mendapat status lisensi pending sampai diaktifkan oleh admin; riwayat tiket tetap ada. Jangan jalankan frontend/API v1 bersamaan dengan schema v2. Database WashFlow/ManFin tidak diubah.
2. Ambil URL project dan secret key server-only (atau legacy service_role key) dari pengaturan Supabase. Jangan gunakan anon/publishable key.
3. Buat repository baru di GitHub (disarankan private) atau update repository QWIKAR. Upload seluruh isi folder proyek. Pastikan `index.html`, `authenticator.html`, `customer.html`, folder `assets`, `api` dan `vercel.json` berada di root. Jangan unggah .env.local atau kredensial asli.
4. Vercel → New Project → Import repository. Framework preset Other, Root Directory tepat di folder source. Tidak perlu build command manual.
5. Isi Environment Variables untuk Production (dan Preview jika digunakan):

| Nama variabel | Isi |
|---|---|
| SUPABASE_URL | URL project Supabase |
| SUPABASE_SERVICE_ROLE_KEY | Secret key server-only atau legacy service_role key |
| QWIKAR_ADMIN_USERNAME | Username Authenticator yang Anda tentukan sendiri |
| QWIKAR_ADMIN_PASSWORD | Kata sandi admin acak unik minimal 16 karakter |

6. Deploy. Jika sudah deploy sebelum env ditambahkan, lakukan redeploy.
7. Akses URL Vercel. Contoh: https://nama-proyek.vercel.app/authenticator.html untuk admin, root untuk usaha, dan QR/link yang dibuat dari dashboard untuk pelanggan.
8. Uji dengan data dummy. Daftarkan usaha, aktivasi lisensi dari Authenticator, buka QR & Link pelanggan, kirim permintaan dari browser/HP lain, petugas ACC dengan waktu tunggu, dan pastikan tiket pelanggan berubah.

## Aturan dan keamanan
- Admin platform dan pengelola usaha punya sesi terpisah, masing-masing token acak disimpan hash di database. Password pengelola scrypt + salt; password admin menggunakan secret environment variable. Sesi usaha 24 jam, admin 12 jam.
- Lisensi satu usaha tidak dapat mengakses data usaha lain; kode aktivasi terikat pada usaha dan hanya dapat digunakan sekali. Admin dapat menangguhkan; kode yang belum ditebus menjadi tidak berlaku.
- Nomor antrean per usaha diterbitkan dalam urutan ACC. Konfirmasi waktu tunggu berasal dari estimasi petugas, bisa direvisi. Panggilan antrean disetujui mengikuti urutan nomor dan kapasitas loket.
- Estimasi waktu tidak sama dengan janji. Pelanggan dianjurkan memantau status; petugas bertanggung jawab memperbarui waktu dan memanggil saat siap.
- QR dibuat lokal dari link pelanggan menggunakan QR Code Generator (MIT), tidak menggunakan layanan QR eksternal. Tautan tiket memuat token privat pada fragment dan tidak boleh dibagikan sembarangan.
- RLS aktif, RPC hanya dapat diakses dengan service_role. Rate limit dasar per IP untuk login, pendaftaran, redemption, booking.
- Tidak ada pembayaran lisensi otomatis, tidak ada WhatsApp/SMS/push latar belakang, tidak ada akun staf individual atau OTP pada versi ini. Notifikasi browser memerlukan izin dan halaman tetap terbuka.
- Belum dideploy ke Vercel/Supabase milik pengguna dan belum divalidasi visual pada browser nyata; sebelum produksi umum lakukan uji lintas perangkat, penguatan rate limit, kebijakan privasi/retensi, pemantauan dan prosedur pemulihan akun.
