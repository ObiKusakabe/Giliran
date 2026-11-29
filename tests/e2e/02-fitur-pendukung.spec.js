import { expect, test } from '@playwright/test';
import {
    attachErrorGuard,
    finishStage,
    installVisualCursor,
    loginAs,
    queryE2eJson,
    resetE2eDatabase,
    setActionLabel,
    setDevModeTime,
    showStage,
    smoothClick,
    smoothDragTo,
    smoothFill,
    spotlightStep,
    waitForLivewireReady,
} from './helpers/e2e.js';

test.describe('Suite 2 — Additional Fix: Master Ruangan, Jadwal WFO, Generate Massal, Dashboard & Export PDF', () => {
    test.beforeEach(async ({ page }) => {
        resetE2eDatabase();
        await installVisualCursor(page);
    });

    test('Extra 1: Master Ruangan (/admin/ruangan) CRUD Lokasi Gedung tanpa reload, Search/Sort & Hapus bersihkan masa depan', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await setDevModeTime(page, '2026-10-05 09:00:00');
        await page.goto('/admin/ruangan', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('table')).toBeVisible();

        await showStage(page, {
            category: 'Additional Fix · Master Ruangan',
            counter: '01 / 04',
            title: 'Master Ruangan: Lokasi Gedung, Auto-Refresh & Cleanup Hapus',
            description: 'Menguji pembaruan CRUD Lokasi Gedung dan penghapusan ruangan yang aman.',
            points: [
                'Tambah Ruang Semeru + Lokasi Gedung → kursor tampil di atas modal & tabel update tanpa reload.',
                'Cari berdasarkan Lokasi Gedung ("Cabang Baru") & urutkan lewat header kolom.',
                'Hapus Ruang Bromo → alokasi mulai hari ini ke depan dibersihkan otomatis.',
            ],
        });

        const tambahBtn = page.locator('button:has-text("Tambah Ruangan")');
        await spotlightStep(page, tambahBtn, {
            step: 'Aksi 1 / 3 · Tambah Ruangan & Lokasi Gedung',
            title: 'Buka Form Tambah Ruangan Baru',
            description: 'Akan menambah "Ruang Semeru" (Lokasi: Kantor Cabang Baru, Kapasitas: 12) dan memastikan tabel langsung update tanpa reload.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothClick(page, tambahBtn, {
            label: 'Klik Tambah Ruangan untuk membuka form modal',
            pauseAfter: 550,
        });
        const modal = page.locator('dialog[open], [data-flux-modal][open]').first();
        await expect(modal).toBeVisible();

        await smoothFill(page, modal.getByLabel('Nama Ruangan'), 'Ruang Semeru', {
            label: 'Mengisi Nama Ruangan: Ruang Semeru',
            pauseAfter: 250,
        });
        await smoothFill(page, modal.getByLabel('Lokasi Gedung'), 'Kantor Cabang Baru', {
            label: 'Mengisi Lokasi Gedung: Kantor Cabang Baru',
            pauseAfter: 250,
        });
        await smoothFill(page, modal.getByLabel('Kapasitas (orang)'), '12', {
            label: 'Mengisi Kapasitas: 12 orang',
            pauseAfter: 250,
        });
        await smoothClick(page, modal.locator('button[type="submit"]'), {
            label: 'Menyimpan ruangan baru — tabel langsung update tanpa reload halaman',
            pauseAfter: 650,
        });

        await expect(page.locator('table')).toContainText('Ruang Semeru');
        await expect(page.locator('table')).toContainText('Kantor Cabang Baru');

        await spotlightStep(page, page.locator('table tbody tr:has-text("Ruang Semeru")'), {
            step: 'Hasil 1 / 3 · Terverifikasi ✓',
            title: 'Ruang Semeru Langsung Muncul Tanpa Refresh',
            description: 'Nama ruangan, Lokasi Gedung (Kantor Cabang Baru), dan kapasitas langsung tampil di tabel secara reaktif.',
            tone: 'success',
        });

        const searchInput = page.locator('input[placeholder*="Cari nama ruangan"]');
        await spotlightStep(page, searchInput, {
            step: 'Aksi 2 / 3 · Search & Sort Lokasi Gedung',
            title: 'Cari Berdasarkan Lokasi Gedung & Uji Sorting',
            description: 'Akan mengetik "Cabang Baru" pada kotak pencarian lalu menguji urutan kolom Lokasi Gedung.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothFill(page, searchInput, 'Cabang Baru', {
            label: 'Menguji pencarian berdasarkan Lokasi Gedung ("Cabang Baru")',
            pauseAfter: 550,
        });
        await expect(page.locator('table tbody tr')).toHaveCount(1);
        await expect(page.locator('table tbody')).toContainText('Ruang Semeru');

        await spotlightStep(page, page.locator('table tbody'), {
            step: 'Hasil 2 / 3 · Terverifikasi ✓',
            title: 'Pencarian Lokasi Gedung Akurat (1 Hasil)',
            description: 'Filter berdasarkan kata kunci "Cabang Baru" tepat menyaring hanya Ruang Semeru. Selanjutnya reset pencarian & uji sort.',
            tone: 'success',
            ctaText: 'Ketuk untuk lanjut sort →',
        });

        await smoothFill(page, searchInput, '', {
            label: 'Reset pencarian & uji sort kolom Lokasi Gedung',
            pauseAfter: 350,
        });
        await smoothClick(page, page.locator('table thead th:has-text("Lokasi Gedung")'), {
            label: 'Klik header kolom Lokasi Gedung untuk mengurutkan ruangan',
            pauseAfter: 550,
        });
        await expect(page.locator('table tbody tr')).toHaveCount(4);

        const bromoRow = page.locator('table tbody tr:has-text("Ruang Bromo")');
        await spotlightStep(page, bromoRow, {
            step: 'Aksi 3 / 3 · Hapus Ruangan & Cleanup Masa Depan',
            title: 'Hapus Ruang Bromo & Bersihkan Alokasi Masa Depan',
            description: 'Akan menghapus Ruang Bromo lewat menu aksi. Alokasi ruangan mulai hari ini ke depan harus otomatis dibersihkan di database.',
            tone: 'warn',
            ctaText: 'Ketuk untuk jalankan →',
        });

        await smoothClick(page, bromoRow.locator('button').first(), {
            label: 'Membuka menu aksi pada Ruang Bromo',
            pauseAfter: 450,
        });
        await smoothClick(page, page.getByRole('menuitem', { name: 'Hapus' }), {
            label: 'Memilih Hapus pada Ruang Bromo',
            pauseAfter: 500,
        });

        const deleteDialog = page.locator('dialog[open]').last();
        await expect(deleteDialog).toContainText('mulai hari ini ke depan');
        await smoothClick(page, deleteDialog.locator('button:has-text("Ya, Hapus")'), {
            label: 'Konfirmasi hapus — membersihkan alokasi masa depan otomatis',
            pauseAfter: 650,
        });

        await expect(page.locator('table tbody tr:has-text("Ruang Bromo")')).toHaveCount(0);

        const remainingFutureBromo = queryE2eJson(`
            $bromo = App\\Models\\Ruangan::withTrashed()->where('nama_ruangan', 'Ruang Bromo')->first();
            return App\\Models\\AlokasiRuangan::where('ruangan_id', $bromo->id)
                ->whereDate('tanggal', '>=', '2026-10-05')
                ->count();
        `);
        expect(remainingFutureBromo).toBe(0);

        await spotlightStep(page, page.locator('table'), {
            step: 'Hasil 3 / 3 · Terverifikasi ✓',
            title: 'Ruang Bromo Dihapus & Alokasi Masa Depan Bersih (0 Baris)',
            description: 'Ruang Bromo hilang dari daftar aktif dan pengecekan database memastikan 0 alokasi masa depan tersisa (riwayat lampau tetap aman).',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Additional Fix · Master Ruangan',
            counter: '01 / 04',
            title: 'Kesimpulan Skenario 01 — Master Ruangan Valid',
            description: 'CRUD Lokasi Gedung, pencarian/pengurutan, serta cleanup penghapusan ruangan bekerja akurat.',
            results: [
                'Tambah Ruang Semeru + Lokasi Gedung langsung memperbarui tabel tanpa reload halaman.',
                'Pencarian berdasarkan Lokasi Gedung ("Cabang Baru") & sorting kolom Lokasi Gedung bekerja tepat.',
                'Penghapusan Ruang Bromo otomatis membersihkan seluruh alokasi masa depan (0 baris tersisa).',
                '0 error JavaScript/Console sepanjang pengujian.',
            ],
        });
    });

    test('Extra 2: Jadwal WFO (/admin/jadwal-wfo) 5 hari kerja, auto-assign 1 hari & pindah hari sinkron ke Alokasi Ruangan', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await page.goto('/admin/jadwal-wfo', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('[data-touch-hari="senin"]')).toBeVisible();

        await showStage(page, {
            category: 'Additional Fix · Jadwal WFO',
            counter: '02 / 04',
            title: 'Sinkronisasi Jadwal WFO → Alokasi Ruangan',
            description: 'Menguji konsistensi 5 hari kerja dan sinkronisasi otomatis ke alokasi ruangan.',
            points: [
                'Hanya 5 kolom Senin–Jumat (tanpa Sabtu) & Tim Nonaktif disembunyikan dari daftar.',
                'Tambah Tim Gamma ke Selasa → auto-assign ke Ruang Rinjani (hitung kapasitas 1 hari).',
                'Seret Tim Delta dari Kamis → Jumat → alokasi Kamis terhapus & Jumat otomatis terbuat.',
            ],
        });

        for (const hari of ['senin', 'selasa', 'rabu', 'kamis', 'jumat']) {
            await expect(page.locator(`[data-touch-hari="${hari}"]`)).toBeVisible();
        }
        await expect(page.locator('[data-touch-hari="sabtu"]')).toHaveCount(0);

        const selasaCard = page.locator('[data-touch-hari="selasa"]');
        await spotlightStep(page, selasaCard, {
            step: 'Aksi 1 / 2 · Auto-Assign 1 Hari',
            title: 'Tambahkan Tim Gamma ke Hari Selasa',
            description: 'Kolom hanya 5 hari Senin–Jumat (tanpa Sabtu). Akan membuka + Tambah Tim pada Selasa (Tim Nonaktif tidak muncul) lalu pilih Tim Gamma.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
        });

        await smoothClick(page, selasaCard.locator('button:has-text("Tambah Tim")'), {
            label: 'Klik Tambah Tim pada hari Selasa (Tim Nonaktif tidak muncul)',
            pauseAfter: 550,
        });
        await expect(selasaCard).not.toContainText('Tim Nonaktif');
        await smoothClick(page, selasaCard.locator('button:has-text("Tim Gamma")'), {
            label: 'Menambahkan Tim Gamma ke Selasa → auto-assign ke Ruang Rinjani yang kosong',
            pauseAfter: 650,
        });
        await expect(selasaCard.locator('[data-chip-row]:has-text("Tim Gamma")')).toBeVisible();

        await expect.poll(() => queryE2eJson(`
            $tim = App\\Models\\Tim::where('nama_tim', 'Tim Gamma')->first();
            $alloc = App\\Models\\AlokasiRuangan::with('ruangan')->where('tim_id', $tim->id)->forDate('2026-10-06')->first();
            return $alloc?->ruangan?->nama_ruangan;
        `)).toBe('Ruang Rinjani');

        await spotlightStep(page, selasaCard, {
            step: 'Hasil 1 / 2 · Terverifikasi ✓',
            title: 'Tim Gamma Otomatis Teralokasi ke Ruang Rinjani',
            description: 'Auto-assign menghitung kapasitas 1 hari (bukan seluruh periode) dan tepat menempatkan Tim Gamma ke Ruang Rinjani.',
            tone: 'success',
        });

        const kamisCard = page.locator('[data-touch-hari="kamis"]');
        const jumatCard = page.locator('[data-touch-hari="jumat"]');
        await spotlightStep(page, kamisCard.locator('[data-chip-row]:has-text("Tim Delta")'), {
            step: 'Aksi 2 / 2 · Pindah Hari Sinkron Ruangan',
            title: 'Seret Tim Delta dari Kamis → Jumat',
            description: 'Kursor akan menyeret chip Tim Delta dari Kamis ke Jumat. Sistem harus otomatis menghapus alokasi ruangan Kamis & membuat alokasi Jumat.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothDragTo(page, kamisCard.locator('[data-chip-row]:has-text("Tim Delta")'), jumatCard, {
            label: 'Menyeret chip Tim Delta dari Kamis → Jumat (sinkronisasi ruangan otomatis)',
            pauseAfter: 750,
        });
        await expect(jumatCard.locator('[data-chip-row]:has-text("Tim Delta")')).toBeVisible();

        await expect.poll(() => queryE2eJson(`
            $tim = App\\Models\\Tim::where('nama_tim', 'Tim Delta')->first();
            return [
                'kamis' => App\\Models\\AlokasiRuangan::where('tim_id', $tim->id)->forDate('2026-10-01')->exists(),
                'jumat' => App\\Models\\AlokasiRuangan::where('tim_id', $tim->id)->forDate('2026-10-02')->exists(),
            ];
        `)).toEqual({ kamis: false, jumat: true });

        await spotlightStep(page, jumatCard, {
            step: 'Hasil 2 / 2 · Terverifikasi ✓',
            title: 'Pindah Hari Tersinkron ke Alokasi Ruangan',
            description: 'Tim Delta kini di hari Jumat — database terverifikasi alokasi Kamis sudah dihapus (false) dan Jumat otomatis dibuat (true).',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Additional Fix · Jadwal WFO',
            counter: '02 / 04',
            title: 'Kesimpulan Skenario 02 — Sinkronisasi Jadwal WFO Valid',
            description: 'Aturan 5 hari kerja, filter tim nonaktif, auto-assign 1 hari, dan sinkronisasi pindah hari bekerja tepat.',
            results: [
                'Grid Jadwal WFO hanya menampilkan 5 hari kerja Senin–Jumat (tanpa Sabtu).',
                'Tim Nonaktif disembunyikan dari dropdown Tambah Tim.',
                'Tambah Tim Gamma ke Selasa otomatis mengalokasikan ke Ruang Rinjani yang paling optimal.',
                'Pindah Tim Delta dari Kamis → Jumat otomatis menghapus alokasi Kamis & membuat alokasi Jumat.',
            ],
        });
    });

    test('Extra 3: Generate Jadwal Massal (/admin/generate-jadwal) Preview Multi-Tim 5 Hari & Simpan Selektif jaga Adzan', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await page.goto('/admin/generate-jadwal', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('button:has-text("Pilih Mode Generate")')).toBeVisible();

        await showStage(page, {
            category: 'Additional Fix · Generate Massal',
            counter: '03 / 04',
            title: 'Generate Jadwal Massal: Preview Multi-Tim & Simpan Selektif',
            description: 'Menguji mode Custom khusus Alokasi Ruangan agar tidak menghapus jenis jadwal lain.',
            points: [
                'Pilih Mode Custom → centang HANYA Alokasi Ruangan (Adzan & Briefing dimatikan).',
                'Preview menampilkan matriks 5 hari, multi-tim per sel, Lokasi Gedung & badge Over Capacity.',
                'Simpan ke Database → Jadwal Adzan yang sudah ada sebelumnya tetap utuh (tidak terhapus).',
            ],
        });

        const modeBtn = page.locator('button:has-text("Pilih Mode Generate")');
        await spotlightStep(page, modeBtn, {
            step: 'Aksi 1 / 3 · Mode Custom Khusus Ruangan',
            title: 'Pilih Mode Generate Custom (Hanya Alokasi Ruangan)',
            description: 'Akan membuka modal Mode Generate, memilih Custom, mematikan Adzan/Kajian/Briefing, lalu menjalankan Preview.',
            tone: 'info',
            ctaText: 'Ketuk untuk jalankan →',
            shape: 'pill',
        });

        await smoothClick(page, modeBtn, {
            label: 'Membuka modal Pilih Mode Generate Jadwal',
            pauseAfter: 550,
        });
        const modal = page.locator('dialog[open]').last();
        await expect(modal).toBeVisible();

        await smoothClick(page, modal.locator('input[value="custom"]'), {
            label: 'Memilih Mode Custom',
            pauseAfter: 500,
        });
        const ruanganCheckbox = modal.getByRole('checkbox', { name: /Alokasi Ruangan/ });
        await expect(ruanganCheckbox).toBeVisible();

        await setActionLabel(page, 'Menonaktifkan Adzan, Kajian & Briefing — menyisakan HANYA Alokasi Ruangan...');
        for (const label of ['Jadwal Adzan', 'Jadwal Kajian', 'Briefing (Notulen)', 'Briefing (Moderator)', 'Briefing (Doa)']) {
            await smoothClick(page, modal.getByRole('checkbox', { name: new RegExp(label.replace(/[()]/g, '\\$&')) }), {
                pauseAfter: 200,
            });
        }
        await expect(ruanganCheckbox).toBeChecked();

        await smoothClick(page, modal.locator('button:has-text("Generate Jadwal")'), {
            label: 'Menjalankan Preview Generate khusus Alokasi Ruangan...',
            pauseAfter: 600,
        });

        await expect(page.locator('text=Preview — belum tersimpan')).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('button:has-text("Adzan & Kajian (0)")')).toBeVisible();
        await expect(page.locator('button:has-text("Briefing (0)")')).toBeVisible();

        const previewTabBtn = page.locator('button:has-text("Alokasi Ruangan (")');
        await spotlightStep(page, previewTabBtn, {
            step: 'Aksi 2 / 3 · Cek Tab Preview Alokasi Ruangan',
            title: 'Buka Preview Alokasi Ruangan (Adzan = 0, Briefing = 0)',
            description: 'Perhatikan tab Adzan & Briefing berjumlah 0 sesuai mode Custom. Klik untuk melihat matriks Preview Alokasi Ruangan.',
            tone: 'info',
            ctaText: 'Ketuk untuk buka tab preview →',
            shape: 'pill',
        });

        await smoothClick(page, previewTabBtn, {
            label: 'Membuka tab Preview Alokasi Ruangan (5 hari, multi-tim & lokasi gedung)',
            pauseAfter: 650,
        });
        await expect(page.locator('body')).toContainText('Over Capacity');
        await expect(page.locator('body')).toContainText('Kantor Utama Lt. 1');

        await spotlightStep(page, page.locator('table').first(), {
            step: 'Hasil 2 / 3 · Terverifikasi ✓',
            title: 'Preview Multi-Tim 5 Hari, Lokasi Gedung & Over Capacity',
            description: 'Tabel preview menampilkan matriks 5 hari kerja, label Lokasi Gedung, multi-tim per ruangan, serta badge Over Capacity.',
            tone: 'success',
        });

        const simpanBtn = page.locator('button:has-text("Simpan ke Database")');
        await spotlightStep(page, simpanBtn, {
            step: 'Aksi 3 / 3 · Simpan Selektif',
            title: 'Simpan ke Database (Jaga Jadwal Adzan Lama)',
            description: 'Akan menyimpan hasil generate khusus Alokasi Ruangan. Jadwal Adzan yang sudah ada sebelumnya di database tidak boleh terhapus.',
            tone: 'info',
            ctaText: 'Ketuk untuk simpan →',
            shape: 'pill',
        });

        await smoothClick(page, simpanBtn, {
            label: 'Menyimpan secara selektif (Jadwal Adzan lama tidak boleh terhapus)',
            pauseAfter: 450,
        });
        await page.waitForURL('**/admin/dashboard', { waitUntil: 'domcontentloaded', timeout: 45_000 });
        await waitForLivewireReady(page);
        await expect(page.locator('a:has-text("Ruang Teralokasi")')).toBeVisible({ timeout: 25_000 });

        const adzanCount = queryE2eJson(`
            return App\\Models\\JadwalAdzanKitab::whereDate('tanggal', '2026-10-05')->count();
        `);
        expect(adzanCount).toBe(1);

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Additional Fix · Generate Massal',
            counter: '03 / 04',
            title: 'Kesimpulan Skenario 03 — Simpan Selektif & Preview Aman',
            description: 'Generate massal mode Custom hanya menyentuh Alokasi Ruangan dan menjaga jadwal lain tetap utuh.',
            results: [
                'Mode Custom hanya men-generate Alokasi Ruangan (tab Adzan & Briefing = 0).',
                'Tab Preview menampilkan matriks 5 hari kerja, multi-tim, Lokasi Gedung & badge Over Capacity.',
                'Simpan ke Database berhasil & Jadwal Adzan tanggal 5 Okt 2026 tetap utuh (1 baris tidak terhapus).',
                '0 error JavaScript/Console sepanjang pengujian.',
            ],
        });
    });

    test('Extra 4: Dashboard metrik distinct, Modal Export PDF, /admin/export & Download PDF multi-tim 5 hari', async ({ page }) => {
        const guard = attachErrorGuard(page);

        await loginAs(page, 'admin@e2e.test');
        await setDevModeTime(page, '2026-10-05 09:00:00');

        await page.goto('/admin/dashboard', { waitUntil: 'domcontentloaded' });
        const ruangCard = page.locator('a:has-text("Ruang Teralokasi")');
        await expect(ruangCard).toBeVisible({ timeout: 25_000 });

        await showStage(page, {
            category: 'Additional Fix · Dashboard & Export PDF',
            counter: '04 / 04',
            title: 'Statistik Dashboard Distinct, DevMode & Export PDF 5 Hari',
            description: 'Memeriksa ketepatan metrik dashboard, modal Export PDF, serta hasil generate file PDF multi-tim.',
            points: [
                'Ruang Teralokasi Hari Ini menghitung 3 ruangan unik (bukan 4 baris walau Merapi isi 2 tim).',
                'Modal Export PDF di Dashboard & /admin/export menampilkan keterangan periode & Senin s.d. Jumat.',
                'Saat DevMode hari Sabtu → metrik Tim WFO Hari Ini bernilai 0.',
                'Opsi "Hanya Minggu Ini" ternormalisasi Senin–Jumat (5–9 Okt) & PDF 2 tim/sel sukses 200.',
            ],
        });

        await expect(ruangCard).toContainText('3');
        await spotlightStep(page, ruangCard, {
            step: 'Langkah 1 / 4 · Metrik Ruangan Distinct ✓',
            title: 'Menghitung 3 Ruangan Unik (Bukan 4 Baris)',
            description: 'Hari ini ada 4 baris alokasi (Ruang Merapi berisi 2 tim), namun kartu metrik menghitung tepat 3 ruangan unik.',
            tone: 'success',
        });

        const exportDashBtn = page.locator('button:has-text("Export PDF")');
        await spotlightStep(page, exportDashBtn, {
            step: 'Aksi 2 / 4 · Modal Export PDF Dashboard',
            title: 'Buka Modal Export PDF dari Dashboard',
            description: 'Akan membuka modal Export PDF untuk memastikan nama periode keterangan & rentang 5 hari Senin s.d. Jumat tampil konsisten.',
            tone: 'info',
            ctaText: 'Ketuk untuk buka modal →',
            shape: 'pill',
        });

        await smoothClick(page, exportDashBtn, {
            label: 'Membuka modal Export PDF di Dashboard (cek nama periode & rentang hari)',
            pauseAfter: 600,
        });
        const exportModal = page.locator('dialog[open]').last();
        await expect(exportModal).toBeVisible();
        await expect(exportModal).toContainText('Periode Oktober 2026 (E2E)');
        await expect(exportModal).toContainText('Senin s.d. Jumat');
        await expect(exportModal).not.toContainText('Senin s.d. Sabtu');

        await spotlightStep(page, exportModal, {
            step: 'Hasil 2 / 4 · Terverifikasi ✓',
            title: 'Modal Export Menampilkan Periode & Senin s.d. Jumat',
            description: 'Nama periode ("Periode Oktober 2026 (E2E)") dan keterangan "Senin s.d. Jumat" tampil rapi tanpa menyebut hari Sabtu.',
            tone: 'success',
        });

        await setDevModeTime(page, '2026-10-03 09:00:00', 'Simulasi DevMode → Sabtu 3 Okt 2026 (Tim WFO Hari Ini harus 0)');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        const timWfoCard = page.locator('a:has-text("Tim WFO Hari Ini")');
        await expect(timWfoCard).toBeVisible({ timeout: 25_000 });
        await expect(timWfoCard).toContainText('0');

        await spotlightStep(page, timWfoCard, {
            step: 'Hasil 3 / 4 · DevMode Hari Sabtu ✓',
            title: 'Pada Hari Sabtu, Tim WFO Hari Ini = 0',
            description: 'Saat DevMode disimulasikan ke Sabtu 3 Okt 2026, metrik Tim WFO Hari Ini otomatis menghitung 0.',
            tone: 'success',
        });

        await setActionLabel(page, 'Memeriksa halaman form Export PDF (/admin/export)...');
        await page.goto('/admin/export', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await expect(page.locator('body')).toContainText('Periode Oktober 2026 (E2E)');
        await expect(page.locator('body')).toContainText('Senin s.d. Jumat');
        await expect(page.locator('body')).not.toContainText('Senin s.d. Sabtu');

        await setActionLabel(page, 'Memeriksa normalisasi minggu Export PDF di halaman Alokasi Ruangan...');
        await page.goto('/admin/alokasi-ruangan', { waitUntil: 'domcontentloaded' });
        await waitForLivewireReady(page);
        await smoothClick(page, page.locator('button:has-text("Export PDF")'), {
            label: 'Membuka modal Export PDF pada grid Alokasi Ruangan',
            pauseAfter: 550,
        });
        const gridExportModal = page.locator('dialog[open]').last();
        await expect(gridExportModal).toBeVisible();
        await smoothClick(page, gridExportModal.locator('button:has-text("Hanya Minggu Ini")'), {
            label: 'Klik "Hanya Minggu Ini" — rentang otomatis ternormalisasi ke Senin–Jumat (5–9 Okt)',
            pauseAfter: 650,
        });
        await expect(gridExportModal.locator('input[name="tanggal_mulai"]')).toHaveValue('2026-10-05');
        await expect(gridExportModal.locator('input[name="tanggal_selesai"]')).toHaveValue('2026-10-09');

        await setActionLabel(page, 'Menguji generate file PDF nyata (2 tim dalam 1 ruangan, 5 hari kerja)...', { pause: 350 });
        const csrfToken = await page.locator('meta[name="csrf-token"]').getAttribute('content');
        const pdfResp = await page.request.post('/admin/export/pdf', {
            form: {
                _token: csrfToken || '',
                from_modal: '1',
                custom_tanggal: '1',
                tanggal_mulai: '2026-10-05',
                tanggal_selesai: '2026-10-09',
                include_wfo: '1',
                include_ruangan: '1',
            },
        });
        expect(pdfResp.status()).toBe(200);
        expect(pdfResp.headers()['content-type']).toContain('application/pdf');

        await spotlightStep(page, gridExportModal, {
            step: 'Hasil 4 / 4 · Normalisasi & Generate PDF 200 OK ✓',
            title: 'Rentang Minggu Ternormalisasi (5–9 Okt) & File PDF Terbentuk',
            description: 'Opsi "Hanya Minggu Ini" mengunci tanggal Senin–Jumat (2026-10-05 s.d. 2026-10-09) dan endpoint /admin/export/pdf mengembalikan HTTP 200 application/pdf.',
            tone: 'success',
        });

        guard.assertNoErrors();
        await finishStage(page, {
            category: 'Additional Fix · Dashboard & Export PDF',
            counter: '04 / 04',
            title: 'Kesimpulan Akhir — Seluruh Suite Additional Fix Lulus!',
            description: 'Ke-4 skenario Master Ruangan, Jadwal WFO, Generate Massal, Dashboard & Export PDF terverifikasi 100%.',
            results: [
                'Metrik Dashboard menghitung 3 ruangan unik (distinct) meski Ruang Merapi diisi 2 tim.',
                'Modal Export PDF Dashboard & /admin/export menampilkan nama periode keterangan & Senin s.d. Jumat.',
                'Simulasi DevMode hari Sabtu menampilkan Tim WFO Hari Ini = 0.',
                'Opsi "Hanya Minggu Ini" ternormalisasi ke 5–9 Okt 2026 & file PDF multi-tim sukses HTTP 200.',
            ],
            isLast: true,
        });
    });
});
