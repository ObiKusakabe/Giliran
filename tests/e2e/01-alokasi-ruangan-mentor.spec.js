import { expect, test } from '@playwright/test';
import {
    attachErrorGuard,
    finishStage,
    installVisualCursor,
    IS_DEMO_MODE,
    loginAs,
    resetE2eDatabase,
    setActionLabel,
    setDevModeTime,
    showStage,
    smoothClick,
    smoothDragTo,
    smoothHover,
    spotlightStep,
    waitForLivewireReady,
} from './helpers/e2e.js';

/**
 * Helper: ambil locator sel <td> untuk nama ruangan + tanggal (YYYY-MM-DD)
 */
function roomCell(page, namaRuangan, tanggal) {
    return page.locator(`tbody tr:has-text("${namaRuangan}") td[data-cell-id$="_${tanggal}"]`);
}

test.describe('Suite 1 — Asked Fix: Alokasi Ruangan (Admin & User)', () => {
    test.beforeEach(async ({ page }) => {
        resetE2eDatabase();
        await installVisualCursor(page);
    });

    test('Admin 1: Grid 0 error JS, 5 hari Senin–Jumat, periode non-Senin, lokasi gedung, dan personil aktif', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await page.goto('/admin/alokasi-ruangan', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('thead')).toBeVisible();

        await showStage(page, {
            category: 'Asked Fix · Admin',
            counter: '01 / 06',
            title: 'Verifikasi Grid Alokasi Ruangan & Aturan Dasar',
            description: 'Memeriksa tampilan utama grid Admin pada periode mulai bukan hari Senin (Kamis, 1–31 Okt 2026).',
            points: [
                'Halaman terbuka dengan 0 error JavaScript/Alpine (fix dragOverAlokasiId).',
                'Kolom hanya 5 hari kerja Senin–Jumat (tanpa Sabtu) & Lokasi Gedung tampil.',
                'Jumlah anggota kartu tim hanya menghitung personil aktif (Tim Alpha = 3 orang).',
                'Ruangan 2 tim terkunci (+ Pilih Tim hilang) & tim besar muncul badge Over Capacity.',
            ],
        });

        guard.assertNoErrors();

        const thead = page.locator('thead');
        for (const hari of ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']) {
            await expect(thead).toContainText(hari);
        }
        await expect(thead).not.toContainText('Sabtu');
        await expect(roomCell(page, 'Ruang Merapi', '2026-10-05')).toBeVisible();
        await expect(roomCell(page, 'Ruang Merapi', '2026-10-06')).toBeVisible();
        await expect(roomCell(page, 'Ruang Merapi', '2026-10-07')).toBeVisible();
        await expect(roomCell(page, 'Ruang Merapi', '2026-10-01')).toBeVisible();
        await expect(roomCell(page, 'Ruang Merapi', '2026-10-02')).toBeVisible();

        await spotlightStep(page, thead, {
            step: 'Langkah 1 / 5 · Terverifikasi ✓',
            title: '5 Hari Kerja Senin–Jumat (Tanpa Sabtu)',
            description: 'Header kolom hanya menampilkan Senin s.d. Jumat dan tetap memuat pola minggu penuh meski periode dimulai hari Kamis.',
            tone: 'success',
        });

        await expect(page.locator('tbody')).toContainText('Kantor Utama Lt. 1');
        await expect(page.locator('tbody')).toContainText('Kantor Utama Lt. 2');
        await expect(page.locator('tbody')).toContainText('Kantor Kedua');

        await spotlightStep(page, page.locator('tbody tr:has-text("Ruang Merapi") td').first(), {
            step: 'Langkah 2 / 5 · Terverifikasi ✓',
            title: 'Lokasi Gedung Tampil pada Setiap Ruangan',
            description: 'Setiap baris ruangan kini menampilkan label Lokasi Gedung (Kantor Utama Lt. 1, Lt. 2, dan Kantor Kedua).',
            tone: 'success',
        });

        const merapiSenin = roomCell(page, 'Ruang Merapi', '2026-10-05');
        const alphaCard = merapiSenin.locator('[data-alokasi-card]:has-text("Tim Alpha")');
        await expect(alphaCard).toContainText('3 orang');
        await expect(merapiSenin.locator('[data-alokasi-card]:has-text("Tim Beta")')).toContainText('3 orang');

        await spotlightStep(page, alphaCard, {
            step: 'Langkah 3 / 5 · Terverifikasi ✓',
            title: 'Hanya Menghitung Personil Aktif',
            description: 'Tim Alpha memiliki 3 personil aktif + 2 nonaktif di database — kartu hanya menampilkan tepat 3 orang aktif.',
            tone: 'success',
            shape: 'pill',
        });

        await expect(merapiSenin.locator('[data-pilih-tim]')).toBeHidden();
        await expect(merapiSenin).toContainText('Maks 2 tim');

        await spotlightStep(page, merapiSenin, {
            step: 'Langkah 4 / 5 · Terverifikasi ✓',
            title: 'Batas Maksimal 2 Tim per Ruangan',
            description: 'Ruang Merapi sudah terisi 2 tim (Alpha & Beta), sehingga tombol + Pilih Tim otomatis dikunci dengan label Maks 2 tim.',
            tone: 'success',
        });

        const rinjaniSenin = roomCell(page, 'Ruang Rinjani', '2026-10-05');
        await expect(rinjaniSenin).toContainText('Over Capacity (12/10)');

        await spotlightStep(page, rinjaniSenin, {
            step: 'Langkah 5 / 5 · Terverifikasi ✓',
            title: 'Badge Peringatan Over Capacity (12/10)',
            description: 'Tim Jumbo (12 personil > kapasitas Ruang Rinjani 10) tetap dialokasikan dengan penanda Over Capacity yang jelas.',
            tone: 'warn',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Asked Fix · Admin',
            counter: '01 / 06',
            title: 'Kesimpulan Skenario 01 — Grid Alokasi Ruangan Valid',
            description: 'Seluruh pengecekan aturan dasar grid Admin pada periode non-Senin berjalan tanpa error.',
            results: [
                'Halaman terbuka bersih dengan 0 error JavaScript & Alpine.',
                'Kolom grid hanya 5 hari kerja Senin–Jumat (Sabtu dihapus) pada periode mulai Kamis.',
                'Label Lokasi Gedung tampil rapi pada seluruh daftar ruangan.',
                'Jumlah anggota kartu tim hanya menghitung personil aktif (Tim Alpha = 3 orang).',
                'Sel berisi 2 tim terkunci (+ Pilih Tim hilang) & Tim Jumbo menampilkan badge Over Capacity (12/10).',
            ],
        });
    });

    test('Admin 2: Tambah tim manual di baris paling bawah (dropdown ke atas) & Sinkronkan WFO non-Senin', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await page.goto('/admin/alokasi-ruangan', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('thead')).toBeVisible();

        await showStage(page, {
            category: 'Asked Fix · Admin',
            counter: '02 / 06',
            title: 'Tambah Tim Baris Bawah & Sinkronisasi Periode Non-Senin',
            description: 'Menguji penambahan tim manual pada baris ruangan paling bawah dan keamanan tombol Sinkronkan WFO.',
            points: [
                'Klik + Pilih Tim di Ruang Rinjani (baris terbawah) → dropdown terbuka ke atas.',
                'Memilih Tim Delta (2 orang) → sel langsung terkunci di batas Maks 2 tim.',
                'Klik Sinkronkan WFO pada periode mulai Kamis → Senin, Selasa, Rabu tidak terhapus.',
            ],
        });

        const rinjaniSenin = roomCell(page, 'Ruang Rinjani', '2026-10-05');
        const pilihBtn = rinjaniSenin.locator('[data-pilih-tim] button:has-text("Pilih Tim")');

        await spotlightStep(page, pilihBtn, {
            step: 'Aksi 1 / 3',
            title: 'Buka Dropdown + Pilih Tim di Baris Paling Bawah',
            description: 'Akan mengklik + Pilih Tim pada Ruang Rinjani (baris terbawah) untuk memastikan dropdown tidak terpotong ke bawah.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothClick(page, pilihBtn, {
            label: 'Klik + Pilih Tim di baris ruangan paling bawah (Ruang Rinjani)',
            pauseAfter: 500,
        });

        const dropdown = rinjaniSenin.locator('[data-pilih-tim] .bottom-full');
        await expect(dropdown).toBeVisible();

        await spotlightStep(page, dropdown, {
            step: 'Hasil 1 / 3 · Terverifikasi ✓',
            title: 'Dropdown Otomatis Membuka ke Atas',
            description: 'Daftar pilihan tim di baris paling bawah terbuka rapi ke atas sehingga tidak terpotong batas bawah layar/tabel. Selanjutnya akan memilih Tim Delta.',
            tone: 'success',
            ctaText: 'Ketuk untuk pilih Tim Delta →',
        });

        await smoothClick(page, dropdown.locator('button:has-text("Tim Delta")'), {
            label: 'Memilih Tim Delta (2 personil aktif) masuk ke Ruang Rinjani',
            pauseAfter: 600,
        });

        await expect(rinjaniSenin.locator('[data-alokasi-card]:has-text("Tim Delta")')).toBeVisible();
        await expect(rinjaniSenin.locator('[data-alokasi-card]:has-text("Tim Delta")')).toContainText('2 orang');
        await expect(rinjaniSenin).toContainText('Maks 2 tim');

        await spotlightStep(page, rinjaniSenin, {
            step: 'Hasil 2 / 3 · Terverifikasi ✓',
            title: 'Tim Delta Masuk & Sel Terkunci Maks 2 Tim',
            description: 'Tim Delta (2 orang aktif) berhasil ditambahkan dan tombol + Pilih Tim langsung berubah menjadi status Maks 2 tim.',
            tone: 'success',
        });

        const syncBtn = page.locator('button:has-text("Sinkronkan WFO")');
        await spotlightStep(page, syncBtn, {
            step: 'Aksi 3 / 3',
            title: 'Uji Tombol Sinkronkan WFO (Periode Mulai Kamis)',
            description: 'Akan menekan Sinkronkan WFO — alokasi Senin, Selasa, dan Rabu tidak boleh terhapus meski tanggal mulai periode adalah hari Kamis.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothClick(page, syncBtn, {
            label: 'Klik Sinkronkan WFO (memastikan alokasi Senin–Rabu periode mulai Kamis aman)',
            pauseAfter: 750,
        });

        await expect(roomCell(page, 'Ruang Merapi', '2026-10-05').locator('[data-alokasi-card]:has-text("Tim Alpha")')).toBeVisible();
        await expect(roomCell(page, 'Ruang Bromo', '2026-10-06').locator('[data-alokasi-card]:has-text("Tim Alpha")')).toBeVisible();
        await expect(roomCell(page, 'Ruang Merapi', '2026-10-07').locator('[data-alokasi-card]:has-text("Tim Alpha")')).toBeVisible();

        await spotlightStep(page, roomCell(page, 'Ruang Merapi', '2026-10-05'), {
            step: 'Hasil 3 / 3 · Terverifikasi ✓',
            title: 'Sinkronkan WFO Menjaga Senin–Rabu Tetap Utuh',
            description: 'Alokasi Tim Alpha di hari Senin, Selasa, dan Rabu tetap aman setelah sinkronisasi periode non-Senin.',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Asked Fix · Admin',
            counter: '02 / 06',
            title: 'Kesimpulan Skenario 02 — Tambah Manual & Sinkronisasi Aman',
            description: 'Penambahan tim pada baris paling bawah dan sinkronisasi periode mulai non-Senin terverifikasi.',
            results: [
                'Dropdown + Pilih Tim pada baris paling bawah (Ruang Rinjani) otomatis terbuka ke atas.',
                'Tim Delta (2 personil aktif) berhasil masuk & sel langsung terkunci di batas Maks 2 tim.',
                'Tombol Sinkronkan WFO pada periode mulai Kamis menjaga alokasi Senin, Selasa, dan Rabu tetap utuh.',
                '0 error JavaScript/Console sepanjang pengujian.',
            ],
        });
    });

    test('Admin 3: Drag & Drop — Same-Day Lock, Tolak Join ruang 2 tim, Swap di ruang 2 tim, dan Join ruang < 2 tim', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await page.goto('/admin/alokasi-ruangan', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('thead')).toBeVisible();

        await showStage(page, {
            category: 'Asked Fix · Admin',
            counter: '03 / 06',
            title: 'Uji Lengkap Interaksi Drag & Drop',
            description: 'Menguji 5 aturan drag-and-drop secara berurutan pada grid Alokasi Ruangan.',
            points: [
                'Same-Day Lock: seret Tim Gamma dari Senin ke Selasa → ditolak.',
                'Batas 2 Tim: drop Tim Gamma ke area kosong Ruang Merapi (2 tim) → ditolak.',
                'Swap di Ruang Penuh: drop Tim Gamma tepat di atas Tim Beta → bertukar & persist reload.',
                'Move / Join: seret Tim Beta ke Ruang Rinjani (1 tim) → berhasil bergabung.',
                'Seleksi & Hapus: klik kartu Tim Beta lalu hapus lewat Floating Toolbar.',
            ],
        });

        const bromoSenin = roomCell(page, 'Ruang Bromo', '2026-10-05');
        const bromoSelasa = roomCell(page, 'Ruang Bromo', '2026-10-06');
        const merapiSenin = roomCell(page, 'Ruang Merapi', '2026-10-05');
        const rinjaniSenin = roomCell(page, 'Ruang Rinjani', '2026-10-05');

        // 1) Same-Day Lock
        const gammaCard = bromoSenin.locator('[data-alokasi-card]:has-text("Tim Gamma") [draggable="true"]');
        await spotlightStep(page, gammaCard, {
            step: 'Aksi 1 / 5 · Same-Day Lock',
            title: 'Seret Tim Gamma dari Senin ke Selasa (Harus Ditolak)',
            description: 'Kursor akan menyeret kartu Tim Gamma lintas hari (Senin → Selasa). Sistem wajib menolak dan mengarahkan ke menu Jadwal WFO.',
            tone: 'warn',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothDragTo(page, gammaCard, bromoSelasa, {
            label: 'Uji 1/5 (Same-Day Lock): Seret Tim Gamma Senin → Selasa (harus DITOLAK)',
            tone: 'warn',
            targetPosition: { x: 14, y: 14 },
            pauseAfter: 750,
        });
        await expect(page.locator('body')).toContainText('Jadwal WFO');
        await expect(bromoSenin.locator('[data-alokasi-card]:has-text("Tim Gamma")')).toBeVisible();
        await expect(bromoSelasa.locator('[data-alokasi-card]:has-text("Tim Gamma")')).toHaveCount(0);

        await spotlightStep(page, bromoSenin, {
            step: 'Hasil 1 / 5 · Terverifikasi ✓',
            title: 'Pindah Lintas Hari Berhasil Ditolak',
            description: 'Notifikasi arahan ke menu Jadwal WFO muncul dan Tim Gamma tetap aman di Ruang Bromo hari Senin.',
            tone: 'success',
        });

        // 2) Tolak Join ke ruang penuh 2 tim
        await spotlightStep(page, merapiSenin, {
            step: 'Aksi 2 / 5 · Batas Maks 2 Tim',
            title: 'Drop Tim Gamma ke Area Kosong Ruang Merapi (Harus Ditolak)',
            description: 'Ruang Merapi sudah terisi 2 tim. Kursor akan mencoba menggabungkan Tim Gamma sebagai tim ke-3 — sistem wajib menolak.',
            tone: 'warn',
            ctaText: 'Ketuk untuk jalankan →',
        });

        await smoothDragTo(page, gammaCard, merapiSenin.locator('text=Maks 2 tim'), {
            label: 'Uji 2/5 (Maks 2 Tim): Drop Tim Gamma ke area kosong Ruang Merapi (harus DITOLAK)',
            tone: 'warn',
            pauseAfter: 750,
        });
        await expect(page.locator('body')).toContainText('maksimal 2 tim');
        await expect(bromoSenin.locator('[data-alokasi-card]:has-text("Tim Gamma")')).toBeVisible();
        await expect(merapiSenin.locator('[data-alokasi-card]')).toHaveCount(2);

        await spotlightStep(page, merapiSenin, {
            step: 'Hasil 2 / 5 · Terverifikasi ✓',
            title: 'Penambahan Tim ke-3 Berhasil Ditolak',
            description: 'Peringatan batas maksimal 2 tim tampil; Ruang Merapi tetap berisi 2 tim dan Tim Gamma tetap di Ruang Bromo.',
            tone: 'success',
        });

        // 3) Swap langsung di atas kartu Tim Beta pada ruang 2 tim
        const betaCardInMerapi = merapiSenin.locator('[data-alokasi-card]:has-text("Tim Beta") [draggable="true"]');
        await spotlightStep(page, betaCardInMerapi, {
            step: 'Aksi 3 / 5 · Swap di Ruang Penuh',
            title: 'Tukar Tim Gamma ⇄ Tim Beta di Ruang Penuh',
            description: 'Kursor akan menyeret Tim Gamma dan melepasnya TEPAT di atas kartu Tim Beta. Kedua tim harus bertukar ruangan (Tim Alpha tetap aman).',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothDragTo(page, gammaCard, betaCardInMerapi, {
            label: 'Uji 3/5 (Swap di Ruang Penuh): Drop Tim Gamma tepat di atas kartu Tim Beta',
            tone: 'info',
            pauseAfter: 800,
        });

        await expect(merapiSenin.locator('[data-alokasi-card]:has-text("Tim Gamma")')).toBeVisible();
        await expect(bromoSenin.locator('[data-alokasi-card]:has-text("Tim Beta")')).toBeVisible();
        await expect(merapiSenin.locator('[data-alokasi-card]:has-text("Tim Alpha")')).toBeVisible();

        await setActionLabel(page, 'Memuat ulang halaman untuk memastikan Swap tersimpan permanen di database...', { pause: 300 });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(merapiSenin.locator('[data-alokasi-card]:has-text("Tim Gamma")')).toBeVisible();
        await expect(bromoSenin.locator('[data-alokasi-card]:has-text("Tim Beta")')).toBeVisible();

        await spotlightStep(page, merapiSenin, {
            step: 'Hasil 3 / 5 · Terverifikasi ✓',
            title: 'Swap Berhasil & Tersimpan Permanen (Sudah Reload)',
            description: 'Tim Gamma kini di Ruang Merapi bersama Tim Alpha, sedangkan Tim Beta berpindah ke Ruang Bromo dan tetap bertahan setelah reload.',
            tone: 'success',
        });

        // 4) Move / Join ke ruang 1 tim
        const betaCardInBromo = bromoSenin.locator('[data-alokasi-card]:has-text("Tim Beta") [draggable="true"]');
        await spotlightStep(page, rinjaniSenin, {
            step: 'Aksi 4 / 5 · Move / Join Ruang < 2 Tim',
            title: 'Gabungkan Tim Beta ke Ruang Rinjani (Baru 1 Tim)',
            description: 'Kursor akan menyeret Tim Beta dari Ruang Bromo ke Ruang Rinjani yang baru terisi 1 tim (Tim Jumbo) agar bergabung bersama.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
        });

        await smoothDragTo(page, betaCardInBromo, rinjaniSenin.locator('[data-pilih-tim]'), {
            label: 'Uji 4/5 (Move/Join): Seret Tim Beta ke Ruang Rinjani (baru 1 tim) → BERGABUNG',
            tone: 'info',
            pauseAfter: 800,
        });

        await expect(rinjaniSenin.locator('[data-alokasi-card]:has-text("Tim Beta")')).toBeVisible();
        await expect(rinjaniSenin.locator('[data-alokasi-card]')).toHaveCount(2);
        await expect(bromoSenin.locator('[data-alokasi-card]')).toHaveCount(0);

        await spotlightStep(page, rinjaniSenin, {
            step: 'Hasil 4 / 5 · Terverifikasi ✓',
            title: 'Tim Beta Berhasil Bergabung di Ruang Rinjani',
            description: 'Ruang Rinjani kini menampung 2 tim (Tim Jumbo & Tim Beta) dan sel asal Ruang Bromo Senin kosong bersih.',
            tone: 'success',
        });

        // 5) Seleksi & Hapus via Floating Toolbar
        const betaInRinjani = rinjaniSenin.locator('[data-alokasi-card]:has-text("Tim Beta") [draggable="true"]');
        await spotlightStep(page, betaInRinjani, {
            step: 'Aksi 5 / 5 · Seleksi & Hapus',
            title: 'Pilih Kartu Tim Beta & Hapus via Floating Toolbar',
            description: 'Kursor akan mengklik kartu Tim Beta untuk memunculkan Floating Toolbar lalu menekan tombol Hapus.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothClick(page, betaInRinjani, {
            label: 'Uji 5/5 (Seleksi & Hapus): Klik kartu Tim Beta memunculkan Floating Toolbar',
            pauseAfter: 550,
        });
        await expect(page.locator('[data-floating-toolbar]')).toBeVisible();
        await smoothClick(page, page.locator('[data-floating-toolbar] button:has-text("Hapus")'), {
            label: 'Klik tombol Hapus pada toolbar seleksi',
            pauseAfter: 650,
        });
        await expect(rinjaniSenin.locator('[data-alokasi-card]:has-text("Tim Beta")')).toHaveCount(0);

        await spotlightStep(page, rinjaniSenin, {
            step: 'Hasil 5 / 5 · Terverifikasi ✓',
            title: 'Tim Beta Terhapus Bersih dari Ruang Rinjani',
            description: 'Ruang Rinjani kembali berisi 1 tim (Tim Jumbo) dan tombol + Pilih Tim aktif kembali.',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Asked Fix · Admin',
            counter: '03 / 06',
            title: 'Kesimpulan Skenario 03 — Seluruh 5 Aturan Drag & Drop Valid',
            description: 'Semua skenario pindah, tolak, tukar (swap), gabung, dan hapus pada grid berjalan sesuai spesifikasi.',
            results: [
                'Same-Day Lock: pindah lintas hari Senin → Selasa ditolak dengan arahan ke Jadwal WFO.',
                'Batas 2 Tim: drop ke area kosong ruang berisi 2 tim ditolak sistem.',
                'Swap di Ruang Penuh: drop Tim Gamma ke atas kartu Tim Beta bertukar & tersimpan permanen setelah reload.',
                'Move / Join: seret Tim Beta ke ruang 1 tim (Rinjani) berhasil bergabung menjadi 2 tim.',
                'Seleksi & Hapus: klik kartu + Hapus via Floating Toolbar menghapus alokasi dengan bersih.',
            ],
        });
    });

    test('Admin 4: Generate Best Fit & Fair/LRA (4-Tier, maks 2 tim, tim over-capacity tetap teralokasi) & Tooltip', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await page.goto('/admin/alokasi-ruangan', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('thead')).toBeVisible();

        await showStage(page, {
            category: 'Asked Fix · Admin',
            counter: '04 / 06',
            title: 'Auto-Generate Best Fit & Fair/LRA (Aturan 4-Tier)',
            description: 'Memverifikasi tooltip strategi serta konsistensi kedua algoritma otomatis saat jumlah tim > ruangan dan ada tim over-capacity.',
            points: [
                'Hover tombol Generate Best Fit → tooltip muncul menempel rapi di bawah tombol.',
                'Jalankan Best Fit → kursor terlihat jelas di atas modal konfirmasi, semua 5 tim teralokasi & tiap ruangan ≤ 2 tim.',
                'Jalankan Fair/LRA → Tim Jumbo (over-capacity) tetap teralokasi tanpa pernah hilang.',
            ],
        });

        const bestFitBtn = page.locator('button:has-text("Best Fit")').first();
        await spotlightStep(page, bestFitBtn, {
            step: 'Aksi 1 / 3 · Tooltip Strategi & Modal Best Fit',
            title: 'Hover Tombol Best Fit lalu Buka Modal Konfirmasi',
            description: 'Kursor akan berhenti di atas tombol Best Fit agar Tooltip Strategi tampil rapi di bawah tombol, lalu mengklik untuk membuka modal konfirmasi.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothHover(page, bestFitBtn, {
            label: 'Hover tombol Generate Best Fit — perhatikan Tooltip Strategi tampil rapi di bawah tombol',
            pauseAfter: 1600,
        });
        await expect(page.getByText('📊 Best Fit (Capacity-Optimized)')).toBeVisible();

        await smoothClick(page, bestFitBtn, {
            label: 'Membuka modal konfirmasi Generate Best Fit (kursor tetap di atas modal)',
            pauseAfter: 550,
        });
        const confirmBestFitBtn = page.locator('button:has-text("Ya, Generate Best Fit")');
        await expect(confirmBestFitBtn).toBeVisible();

        await spotlightStep(page, confirmBestFitBtn, {
            step: 'Aksi 2 / 3 · Generate Best Fit 4-Tier (Di Atas Modal)',
            title: 'Konfirmasi Modal Generate Best Fit',
            description: 'Tooltip strategi sudah terverifikasi dan kini modal terbuka. Perhatikan spotlight & kursor tampil jelas DI ATAS modal Flux.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan Best Fit →',
            shape: 'pill',
        });

        await smoothClick(page, confirmBestFitBtn, {
            label: 'Menjalankan algoritma Best Fit 4-Tier...',
            pauseAfter: 750,
        });
        await expect(confirmBestFitBtn).toBeHidden();
        await page.waitForTimeout(IS_DEMO_MODE ? 600 : 400);

        for (const namaTim of ['Tim Alpha', 'Tim Beta', 'Tim Gamma', 'Tim Delta', 'Tim Jumbo']) {
            await expect(page.locator(`td[data-cell-id$="_2026-10-05"] [data-alokasi-card]:has-text("${namaTim}")`)).toHaveCount(1);
        }
        const mondayCells = page.locator('td[data-cell-id$="_2026-10-05"]');
        const cellCount = await mondayCells.count();
        for (let i = 0; i < cellCount; i++) {
            const cards = await mondayCells.nth(i).locator('[data-alokasi-card]').count();
            expect(cards).toBeLessThanOrEqual(2);
        }

        await spotlightStep(page, page.locator('tbody'), {
            step: 'Hasil 2 / 3 · Terverifikasi ✓',
            title: 'Generate Best Fit Berhasil (5/5 Tim Teralokasi)',
            description: 'Semua 5 tim hari Senin (termasuk Tim Jumbo over-capacity) teralokasi lengkap dan seluruh ruangan mematuhi batas ≤ 2 tim.',
            tone: 'success',
        });

        const fairBtn = page.locator('button:has-text("Fair/LRA")').first();
        await spotlightStep(page, fairBtn, {
            step: 'Aksi 3 / 3 · Generate Fair/LRA 4-Tier',
            title: 'Jalankan Algoritma Generate Fair/LRA',
            description: 'Akan membuka modal dan menjalankan Fair/LRA untuk memastikan aturan 4-Tier & proteksi tim over-capacity juga konsisten.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan Fair/LRA →',
            shape: 'pill',
        });

        await smoothClick(page, fairBtn, {
            label: 'Membuka modal konfirmasi Generate Fair/LRA',
            pauseAfter: 550,
        });
        await smoothClick(page, page.locator('button:has-text("Ya, Generate Fair/LRA")'), {
            label: 'Menjalankan algoritma Fair/LRA 4-Tier...',
            pauseAfter: 750,
        });
        await expect(page.locator('button:has-text("Ya, Generate Fair/LRA")')).toBeHidden();
        await page.waitForTimeout(IS_DEMO_MODE ? 600 : 400);

        for (const namaTim of ['Tim Alpha', 'Tim Beta', 'Tim Gamma', 'Tim Delta', 'Tim Jumbo']) {
            await expect(page.locator(`td[data-cell-id$="_2026-10-05"] [data-alokasi-card]:has-text("${namaTim}")`)).toHaveCount(1);
        }
        for (let i = 0; i < cellCount; i++) {
            const cards = await mondayCells.nth(i).locator('[data-alokasi-card]').count();
            expect(cards).toBeLessThanOrEqual(2);
        }

        await spotlightStep(page, page.locator('tbody'), {
            step: 'Hasil 3 / 3 · Terverifikasi ✓',
            title: 'Generate Fair/LRA Konsisten (5/5 Tim Teralokasi)',
            description: 'Algoritma Fair/LRA juga mengalokasikan seluruh 5 tim termasuk Tim Jumbo tanpa melanggar batas maksimal 2 tim per ruangan.',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Asked Fix · Admin',
            counter: '04 / 06',
            title: 'Kesimpulan Skenario 04 — Best Fit & Fair/LRA Konsisten',
            description: 'Tooltip strategi, visibilitas kursor di atas modal, dan kedua algoritma auto-generate 4-Tier terverifikasi.',
            results: [
                'Tooltip strategi Best Fit muncul menempel rapi di bawah tombol.',
                'Kursor visual & sorotan tampil jelas di atas modal konfirmasi Flux.',
                'Generate Best Fit mengalokasikan 5/5 tim (termasuk Tim Jumbo over-capacity) dengan batas ≤ 2 tim/ruang.',
                'Generate Fair/LRA menghasilkan alokasi lengkap 5/5 tim secara konsisten tanpa tim yang hilang.',
            ],
        });
    });

    test('User 1: Portal Tim (/tim/beranda & /tim/ruangan) pada hari WFO, rekan seruangan, ruangan terhapus & mobile', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'alpha@e2e.test', 'password', { roleLabel: 'User Tim (Tim Alpha)' });

        await showStage(page, {
            category: 'Asked Fix · User Tim',
            counter: '05 / 06',
            title: 'Portal User Tim: Hari WFO, Berbagi Ruangan & Ruangan Dihapus',
            description: 'Simulasi hari Senin WFO (5 Okt 2026) untuk akun Tim Alpha di halaman Beranda & Detail Ruangan.',
            points: [
                'Beranda menampilkan status WFO, Ruang Merapi, Lokasi Gedung & badge berbagi ruangan.',
                'Detail Ruangan (/tim/ruangan) menampilkan okupansi (6/8 org), anggota aktif (3 org) & rekan seruangan (Tim Beta).',
                'Riwayat memuat Ruang Arsip Lama (yang sudah di-soft-delete admin) tanpa error 500.',
                'Jadwal Ruangan Mendatang tampil & layout tetap responsif di ukuran layar Mobile.',
            ],
        });

        await setDevModeTime(page, '2026-10-05 09:00:00', 'Simulasi waktu DevMode → Senin, 5 Oktober 2026 (Hari WFO Tim Alpha)');

        await page.goto('/tim/beranda', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('✓ WFO');
        await expect(page.locator('body')).toContainText('Ruang Merapi');
        await expect(page.locator('body')).toContainText('Kantor Utama Lt. 1');
        await expect(page.locator('body')).toContainText('Berbagi dengan 1 tim lain');

        await spotlightStep(page, page.locator('text=Status WFO Hari Ini').locator('..'), {
            step: 'Langkah 1 / 5 · Terverifikasi ✓',
            title: 'Beranda Tim Menampilkan Status WFO & Info Ruangan',
            description: 'Tampil status ✓ WFO, Ruang Merapi, Lokasi Gedung (Kantor Utama Lt. 1), serta badge Berbagi dengan 1 tim lain.',
            tone: 'success',
        });

        const detailLink = page.locator('a:has-text("Lihat detail & jadwal ruangan")');
        await spotlightStep(page, detailLink, {
            step: 'Aksi 2 / 5',
            title: 'Buka Halaman Detail Alokasi Ruangan (/tim/ruangan)',
            description: 'Akan mengklik tautan detail untuk memeriksa okupansi, rekan seruangan, jadwal mendatang, dan riwayat ruangan.',
            tone: 'info',
            ctaText: 'Ketuk untuk buka →',
            shape: 'pill',
        });

        await smoothClick(page, detailLink, {
            label: 'Klik tautan menuju halaman Detail Alokasi Ruangan (/tim/ruangan)',
            pauseAfter: 550,
        });
        await page.waitForURL('**/tim/ruangan', { waitUntil: 'domcontentloaded', timeout: 45_000 });
        await waitForLivewireReady(page);

        await expect(page.locator('body')).toContainText('Ruang Merapi');
        await expect(page.locator('body')).toContainText('Kantor Utama Lt. 1');
        await expect(page.locator('body')).toContainText('8 orang');
        await expect(page.locator('body')).toContainText('6/8 orang');
        await expect(page.locator('body')).toContainText('3 orang');
        await expect(page.locator('body')).toContainText('Berbagi Ruangan Dengan:');
        await expect(page.locator('body')).toContainText('Tim Beta');

        await spotlightStep(page, page.locator('text=Berbagi Ruangan Dengan:').locator('..'), {
            step: 'Hasil 2 / 5 · Terverifikasi ✓',
            title: 'Detail Okupansi & Rekan Seruangan Akurat',
            description: 'Menampilkan total okupansi ruang (6/8 orang), jumlah personil aktif Tim Alpha (3 orang), dan rekan seruangan (Tim Beta).',
            tone: 'success',
        });

        await expect(page.locator('body')).toContainText('Jadwal Ruangan Mendatang');
        await spotlightStep(page, page.locator('text=Jadwal Ruangan Mendatang').locator('..'), {
            step: 'Langkah 3 / 5 · Terverifikasi ✓',
            title: 'Jadwal Ruangan Mendatang (Senin–Jumat)',
            description: 'Seluruh jadwal alokasi ruangan mendatang pada hari kerja aktif ditampilkan rapi.',
            tone: 'success',
        });

        await expect(page.locator('body')).toContainText('Ruang Arsip Lama');
        await spotlightStep(page, page.locator('text=Ruang Arsip Lama').first().locator('..'), {
            step: 'Langkah 4 / 5 · Terverifikasi ✓',
            title: 'Riwayat Ruangan Terhapus Aman Tanpa Crash 500',
            description: 'Ruang Arsip Lama (yang sudah di-soft-delete oleh admin) tetap tampil utuh pada riwayat tim tanpa menyebabkan error.',
            tone: 'success',
        });

        // Uji responsif mobile dan jeda sejenak agar penguji bisa memeriksa tampilan HP
        const prevSize = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
        await setActionLabel(page, 'Menguji tampilan responsif Mobile (375×812 px)...', { pause: 300 });
        await page.setViewportSize({ width: 375, height: 812 });
        await page.waitForTimeout(IS_DEMO_MODE ? 450 : 250);
        await expect(page.locator('body')).toContainText('Ruang Merapi');

        await spotlightStep(page, page.locator('text=Ruang Merapi').first().locator('..'), {
            step: 'Langkah 5 / 5 · Responsif Mobile (375×812)',
            title: 'Tampilan Mobile Portal Tim Tetap Rapi',
            description: 'Kartu detail ruangan, lokasi gedung, dan jadwal terbaca jelas pada layar HP tanpa terpotong horizontal.',
            tone: 'success',
            ctaText: 'Ketuk untuk kembali layar penuh →',
        });

        await page.setViewportSize(prevSize);

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Asked Fix · User Tim',
            counter: '05 / 06',
            title: 'Kesimpulan Skenario 05 — Portal User Tim Hari WFO Valid',
            description: 'Seluruh informasi ruangan untuk User Tim pada hari WFO tampil akurat di desktop maupun mobile.',
            results: [
                'Beranda menampilkan status ✓ WFO, Ruang Merapi, Lokasi Gedung & badge berbagi ruangan.',
                'Halaman /tim/ruangan menampilkan total okupansi (6/8 org), anggota aktif (3 org) & rekan seruangan (Tim Beta).',
                'Jadwal Ruangan Mendatang hari kerja Senin–Jumat tampil lengkap.',
                'Riwayat memuat Ruang Arsip Lama (soft-deleted) dengan aman tanpa crash 500.',
                'Layout halaman responsif & rapi pada ukuran layar Mobile (375×812 px).',
            ],
        });
    });

    test('User 2: Portal Tim saat hari WFH, Sabtu, dan di luar periode aktif (via DevMode)', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'alpha@e2e.test', 'password', { roleLabel: 'User Tim (Tim Alpha)' });

        await showStage(page, {
            category: 'Asked Fix · User Tim',
            counter: '06 / 06',
            title: 'Portal User Tim: Hari WFH, Akhir Pekan (Sabtu) & Luar Periode',
            description: 'Memastikan status WFO akurat mengikuti DevMode serta batas tanggal periode aktif.',
            points: [
                'Jumat 2 Okt (WFH): Beranda tampil Tidak WFO, shortcut ruangan tetap tersedia.',
                'Sabtu 3 Okt (Akhir Pekan): tidak pernah dianggap WFO & tampil pesan akhir pekan.',
                'Senin 2 Nov (Di luar periode 1–31 Okt): tetap Tidak WFO walau hari Senin.',
            ],
        });

        await setDevModeTime(page, '2026-10-02 09:00:00', 'Simulasi 1/3: Jumat 2 Okt 2026 (Hari WFH Tim Alpha)');
        await page.goto('/tim/beranda', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('Tidak WFO');
        await expect(page.locator('a:has-text("Lihat detail & jadwal ruangan")')).toBeVisible();

        await spotlightStep(page, page.locator('a:has-text("Lihat detail & jadwal ruangan")'), {
            step: 'Hasil 1 / 3 · Hari WFH (Jumat 2 Okt)',
            title: 'Status Tidak WFO & Tautan Jadwal Tetap Tersedia',
            description: 'Saat tim sedang WFH, Beranda menampilkan status Tidak WFO namun shortcut melihat jadwal ruangan mendatang tetap muncul.',
            tone: 'success',
            shape: 'pill',
        });

        await page.goto('/tim/ruangan', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('Tim Anda tidak WFO hari ini');
        await expect(page.locator('body')).toContainText('Jadwal Ruangan Mendatang');

        await spotlightStep(page, page.locator('text=Tim Anda tidak WFO hari ini').locator('..'), {
            step: 'Detail 1 / 3 · Terverifikasi ✓',
            title: 'Halaman Ruangan Saat WFH Akurat',
            description: 'Menampilkan keterangan tim tidak WFO hari ini sambil tetap memperlihatkan Jadwal Ruangan Mendatang.',
            tone: 'success',
        });

        await setDevModeTime(page, '2026-10-03 09:00:00', 'Simulasi 2/3: Sabtu 3 Okt 2026 (Akhir pekan — bukan hari kerja WFO)');
        await page.goto('/tim/ruangan', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('akhir pekan');

        await spotlightStep(page, page.locator('text=akhir pekan').first().locator('..'), {
            step: 'Hasil 2 / 3 · Akhir Pekan (Sabtu 3 Okt)',
            title: 'Hari Sabtu Dikenali sebagai Akhir Pekan',
            description: 'Karena sistem sudah menerapkan 5 hari kerja Senin–Jumat, hari Sabtu otomatis ditandai akhir pekan (bukan WFO).',
            tone: 'success',
        });

        await setDevModeTime(page, '2026-11-02 09:00:00', 'Simulasi 3/3: Senin 2 Nov 2026 (Di luar periode aktif 1–31 Okt)');
        await page.goto('/tim/beranda', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('Tidak WFO');

        await page.goto('/tim/ruangan', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('di luar rentang periode WFO aktif');

        await spotlightStep(page, page.locator('text=di luar rentang periode WFO aktif').first().locator('..'), {
            step: 'Hasil 3 / 3 · Luar Periode (Senin 2 Nov)',
            title: 'Tanggal di Luar Periode Tetap Tidak WFO',
            description: 'Meskipun hari Senin adalah jadwal rutin Tim Alpha, tanggal 2 Nov berada di luar periode aktif (1–31 Okt) sehingga berstatus Tidak WFO.',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Asked Fix · User Tim',
            counter: '06 / 06',
            title: 'Kesimpulan Akhir — Seluruh Suite Asked Fix Lulus!',
            description: 'Ke-6 skenario perbaikan Alokasi Ruangan Admin & User Tim telah selesai diverifikasi 100%.',
            results: [
                'Hari WFH (Jumat 2 Okt): status Tidak WFO tampil tepat & shortcut jadwal ruangan tetap tersedia.',
                'Hari Sabtu (3 Okt): dikenali otomatis sebagai akhir pekan (bukan hari WFO).',
                'Luar Periode (Senin 2 Nov): tetap Tidak WFO dengan keterangan di luar rentang periode aktif.',
                'Seluruh 6/6 skenario Suite Asked Fix lulus dengan 0 error JS/Console.',
            ],
            isLast: true,
        });
    });
});
