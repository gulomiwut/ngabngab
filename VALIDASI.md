# QWIKAR v2.0 — validasi
- Syntax JavaScript frontend dan API: PASS.
- Unit test API (RPC mock): PASS (admin login, session token, license code hash, register, booking, approve validation, access and origin).
- PostgreSQL lokal via PGlite: PASS (setup dapat dijalankan ulang, admin/merchant isolation, pending license, activation, code redemption single-use, pending → ACC → ETA → call → service finish → rating, reject, suspension, RLS).
- Simulasi DOM Happy DOM: PASS (three distinct portal flows, registration, license activation, QR generation, customer request, manual ACC + ETA + note, ETA update, call, service, rating). Simulasi penyimpanan antarportal memakai data localStorage yang sama.
- Migrasi v1 → v2 via PGlite: PASS (data usaha dan tiket lama tetap ada; akun membutuhkan aktivasi lisensi).
- Visual browser nyata: BELUM (browser lokal tidak tersedia).
- Vercel/Supabase live serta perangkat berbeda: BELUM; perlu konfigurasi pengguna dan pengujian integrasi.
