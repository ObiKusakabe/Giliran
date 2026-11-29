<?php

namespace Database\Seeders;

use App\Models\AlokasiRuangan;
use App\Models\JadwalAdzanKitab;
use App\Models\JadwalWfo;
use App\Models\PeriodeWfo;
use App\Models\Personil;
use App\Models\Ruangan;
use App\Models\Tim;
use App\Models\User;
use App\Services\LraScheduler;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class E2eBlackboxSeeder extends Seeder
{
    public function run(): void
    {
        $admin = User::create([
            'name' => 'Admin E2E',
            'username' => 'admin_e2e',
            'email' => 'admin@e2e.test',
            'password' => Hash::make('password'),
            'role' => 'admin',
            'email_verified_at' => now(),
        ]);

        // Periode mulai hari Kamis (1 Okt 2026) untuk menguji skenario non-Monday start
        $periode = PeriodeWfo::create([
            'keterangan' => 'Periode Oktober 2026 (E2E)',
            'tanggal_mulai' => '2026-10-01',
            'tanggal_selesai' => '2026-10-31',
            'status' => 'aktif',
        ]);

        // 3 Ruangan aktif dengan kapasitas & lokasi berbeda
        $ruangBromo = Ruangan::create([
            'nama_ruangan' => 'Ruang Bromo',
            'lokasi_gedung' => 'Kantor Utama Lt. 2',
            'kapasitas' => 6,
            'status' => 'tersedia',
        ]);

        $ruangMerapi = Ruangan::create([
            'nama_ruangan' => 'Ruang Merapi',
            'lokasi_gedung' => 'Kantor Utama Lt. 1',
            'kapasitas' => 8,
            'status' => 'tersedia',
        ]);

        $ruangRinjani = Ruangan::create([
            'nama_ruangan' => 'Ruang Rinjani',
            'lokasi_gedung' => 'Kantor Kedua',
            'kapasitas' => 10,
            'status' => 'tersedia',
        ]);

        // 1 Ruangan yang di-soft-delete untuk menguji crash-proof riwayat user tim
        $ruangArsip = Ruangan::create([
            'nama_ruangan' => 'Ruang Arsip Lama',
            'lokasi_gedung' => 'Gedung Lama',
            'kapasitas' => 5,
            'status' => 'tersedia',
        ]);

        // 5 Tim aktif + 1 Tim nonaktif
        $timAlpha = Tim::create(['nama_tim' => 'Tim Alpha', 'status' => 'active']);
        $timBeta = Tim::create(['nama_tim' => 'Tim Beta', 'status' => 'active']);
        $timGamma = Tim::create(['nama_tim' => 'Tim Gamma', 'status' => 'active']);
        $timDelta = Tim::create(['nama_tim' => 'Tim Delta', 'status' => 'active']);
        $timJumbo = Tim::create(['nama_tim' => 'Tim Jumbo', 'status' => 'active']);
        $timNonaktif = Tim::create(['nama_tim' => 'Tim Nonaktif', 'status' => 'inactive']);

        // Akun User Tim untuk Tim Alpha
        User::create([
            'tim_id' => $timAlpha->id,
            'name' => 'Ketua Tim Alpha',
            'username' => 'tim_alpha',
            'email' => 'alpha@e2e.test',
            'password' => Hash::make('password'),
            'role' => 'tim',
            'email_verified_at' => now(),
        ]);

        // Personil Tim Alpha: 3 aktif + 2 nonaktif (expected_attendance harus = 3)
        $alphaFirstPersonil = null;
        for ($i = 1; $i <= 3; $i++) {
            $p = Personil::create([
                'tim_id' => $timAlpha->id,
                'nama' => "Alpha Aktif {$i}",
                'jenis_kelamin' => 'laki-laki',
                'status' => 'aktif',
            ]);
            $alphaFirstPersonil ??= $p;
        }
        for ($i = 1; $i <= 2; $i++) {
            Personil::create([
                'tim_id' => $timAlpha->id,
                'nama' => "Alpha Nonaktif {$i}",
                'jenis_kelamin' => 'laki-laki',
                'status' => 'nonaktif',
            ]);
        }

        // Personil Tim Beta (3 aktif), Tim Gamma (4 aktif), Tim Delta (2 aktif)
        for ($i = 1; $i <= 3; $i++) {
            Personil::create(['tim_id' => $timBeta->id, 'nama' => "Beta {$i}", 'jenis_kelamin' => 'laki-laki', 'status' => 'aktif']);
        }
        for ($i = 1; $i <= 4; $i++) {
            Personil::create(['tim_id' => $timGamma->id, 'nama' => "Gamma {$i}", 'jenis_kelamin' => 'perempuan', 'status' => 'aktif']);
        }
        for ($i = 1; $i <= 2; $i++) {
            Personil::create(['tim_id' => $timDelta->id, 'nama' => "Delta {$i}", 'jenis_kelamin' => 'laki-laki', 'status' => 'aktif']);
        }

        // Personil Tim Jumbo (12 aktif > max kapasitas ruangan 10 -> over-capacity)
        for ($i = 1; $i <= 12; $i++) {
            Personil::create(['tim_id' => $timJumbo->id, 'nama' => "Jumbo {$i}", 'jenis_kelamin' => 'laki-laki', 'status' => 'aktif']);
        }

        // Personil Tim Nonaktif (tidak boleh ikut dijadwalkan)
        Personil::create(['tim_id' => $timNonaktif->id, 'nama' => 'Nonaktif 1', 'jenis_kelamin' => 'laki-laki', 'status' => 'aktif']);

        // Jadwal WFO Senin–Jumat
        $jadwalMap = [
            'senin' => [$timAlpha, $timBeta, $timGamma, $timDelta, $timJumbo],
            'selasa' => [$timAlpha, $timBeta],
            'rabu' => [$timAlpha, $timGamma],
            'kamis' => [$timAlpha, $timBeta, $timDelta],
            'jumat' => [$timBeta, $timGamma],
        ];

        foreach ($jadwalMap as $hari => $tims) {
            foreach ($tims as $tim) {
                JadwalWfo::create([
                    'periode_wfo_id' => $periode->id,
                    'tim_id' => $tim->id,
                    'hari' => $hari,
                ]);
            }
        }

        $scheduler = app(LraScheduler::class);

        // Replikasi alokasi awal per hari kerja sepanjang Oktober 2026
        // Senin (5, 12, 19, 26 Okt):
        //   Ruang Merapi (kap 8): Tim Alpha (3) + Tim Beta (3) = 2 tim (penuh, shared)
        //   Ruang Bromo (kap 6): Tim Gamma (4) = 1 tim
        //   Ruang Rinjani (kap 10): Tim Jumbo (12) = 1 tim (Over Capacity 12/10)
        //   Tim Delta sengaja belum dialokasikan di Senin untuk menguji "+ Pilih Tim" di baris bawah!
        foreach ($scheduler->getDatesForDayOfWeek($periode, 1) as $tgl) {
            AlokasiRuangan::create(['tim_id' => $timAlpha->id, 'ruangan_id' => $ruangMerapi->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timBeta->id, 'ruangan_id' => $ruangMerapi->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timGamma->id, 'ruangan_id' => $ruangBromo->id, 'tanggal' => $tgl, 'expected_attendance' => 4]);
            AlokasiRuangan::create(['tim_id' => $timJumbo->id, 'ruangan_id' => $ruangRinjani->id, 'tanggal' => $tgl, 'expected_attendance' => 12]);
        }

        // Selasa (6, 13, 20, 27 Okt)
        foreach ($scheduler->getDatesForDayOfWeek($periode, 2) as $tgl) {
            AlokasiRuangan::create(['tim_id' => $timAlpha->id, 'ruangan_id' => $ruangBromo->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timBeta->id, 'ruangan_id' => $ruangMerapi->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
        }

        // Rabu (7, 14, 21, 28 Okt)
        foreach ($scheduler->getDatesForDayOfWeek($periode, 3) as $tgl) {
            AlokasiRuangan::create(['tim_id' => $timAlpha->id, 'ruangan_id' => $ruangMerapi->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timGamma->id, 'ruangan_id' => $ruangBromo->id, 'tanggal' => $tgl, 'expected_attendance' => 4]);
        }

        // Kamis (1, 8, 15, 22, 29 Okt)
        foreach ($scheduler->getDatesForDayOfWeek($periode, 4) as $tgl) {
            AlokasiRuangan::create(['tim_id' => $timAlpha->id, 'ruangan_id' => $ruangMerapi->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timBeta->id, 'ruangan_id' => $ruangBromo->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timDelta->id, 'ruangan_id' => $ruangRinjani->id, 'tanggal' => $tgl, 'expected_attendance' => 2]);
        }

        // Jumat (2, 9, 16, 23, 30 Okt)
        foreach ($scheduler->getDatesForDayOfWeek($periode, 5) as $tgl) {
            AlokasiRuangan::create(['tim_id' => $timBeta->id, 'ruangan_id' => $ruangMerapi->id, 'tanggal' => $tgl, 'expected_attendance' => 3]);
            AlokasiRuangan::create(['tim_id' => $timGamma->id, 'ruangan_id' => $ruangBromo->id, 'tanggal' => $tgl, 'expected_attendance' => 4]);
        }

        // Riwayat masa lalu memakai ruangan yang kemudian di-soft-delete
        AlokasiRuangan::create([
            'tim_id' => $timAlpha->id,
            'ruangan_id' => $ruangArsip->id,
            'tanggal' => '2026-09-28',
            'expected_attendance' => 3,
        ]);
        $ruangArsip->delete();

        // 1 Jadwal Adzan existing untuk menguji simpan selektif di /admin/generate-jadwal
        if ($alphaFirstPersonil) {
            JadwalAdzanKitab::create([
                'personil_id' => $alphaFirstPersonil->id,
                'tanggal' => '2026-10-05',
                'waktu_sholat' => 'dhuhr',
                'jenis_tugas' => 'adzan',
                'status_konfirmasi' => 'menunggu',
            ]);
        }
    }
}
