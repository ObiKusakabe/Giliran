<?php

use App\Models\AlokasiRuangan;
use App\Models\JadwalWfo;
use App\Models\PeriodeWfo;
use App\Models\Personil;
use App\Models\Ruangan;
use App\Models\Tim;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

test('user tim melihat ruangan hari ini lengkap dengan lokasi_gedung, kapasitas, dan rekan seruangan', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim Alpha', 'status' => 'active']);
    $timB = Tim::create(['nama_tim' => 'Tim Beta', 'status' => 'active']);
    Personil::create(['tim_id' => $timA->id, 'nama' => 'P1', 'status' => 'aktif']);
    Personil::create(['tim_id' => $timB->id, 'nama' => 'P2', 'status' => 'aktif']);

    $user = User::factory()->create(['role' => 'tim', 'tim_id' => $timA->id]);
    $ruangan = Ruangan::create([
        'nama_ruangan' => 'Ruang Nusantara',
        'lokasi_gedung' => 'Kantor Kedua',
        'kapasitas' => 10,
        'status' => 'tersedia',
    ]);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timB->id, 'hari' => 'senin']);

    AlokasiRuangan::create(['tim_id' => $timA->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 1]);
    AlokasiRuangan::create(['tim_id' => $timB->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 1]);

    $this->withSession(['dev_mode_time' => '2026-08-03 09:00:00'])
        ->actingAs($user)
        ->get(route('tim.ruangan'))
        ->assertOk()
        ->assertSee('Ruang Nusantara')
        ->assertSee('Kantor Kedua')
        ->assertSee('10 orang')
        ->assertSee('Tim Beta');
});

test('user tim tidak crash saat ruangan pada alokasi hari ini dan riwayat di-soft-delete oleh admin', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $tim = Tim::create(['nama_tim' => 'Tim Safe', 'status' => 'active']);
    $user = User::factory()->create(['role' => 'tim', 'tim_id' => $tim->id]);

    $ruangan = Ruangan::create([
        'nama_ruangan' => 'Ruang Lama',
        'lokasi_gedung' => 'Kantor Utama',
        'kapasitas' => 6,
        'status' => 'tersedia',
    ]);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $tim->id, 'hari' => 'selasa']);

    AlokasiRuangan::create(['tim_id' => $tim->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 2]);
    AlokasiRuangan::create(['tim_id' => $tim->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-04', 'expected_attendance' => 2]);

    // Soft-delete ruangan
    $ruangan->delete();

    $this->withSession(['dev_mode_time' => '2026-08-04 09:00:00'])
        ->actingAs($user)
        ->get(route('tim.ruangan'))
        ->assertOk()
        ->assertSee('Ruang Lama');
});

test('isWfoHariIni mengembalikan false jika hari ini berada di luar rentang PeriodeWfo aktif', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-10',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $tim = Tim::create(['nama_tim' => 'Tim Luar', 'status' => 'active']);
    $user = User::factory()->create(['role' => 'tim', 'tim_id' => $tim->id]);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $tim->id, 'hari' => 'senin']);

    // 2026-08-03 adalah Senin, tapi di luar rentang 2026-08-10..2026-08-31
    session(['dev_mode_time' => '2026-08-03 09:00:00']);

    Livewire::actingAs($user)
        ->test('pages::tim.ruangan')
        ->assertSet('isWfoHariIni', false)
        ->assertDontSee('Ruangan belum dialokasikan');
});

test('DevModeHelper dihormati secara konsisten di tim ruangan dan tim beranda', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $tim = Tim::create(['nama_tim' => 'Tim DevMode', 'status' => 'active']);
    $user = User::factory()->create(['role' => 'tim', 'tim_id' => $tim->id]);
    $ruangan = Ruangan::create([
        'nama_ruangan' => 'Ruang DevMode',
        'lokasi_gedung' => 'Kantor Utama',
        'kapasitas' => 8,
        'status' => 'tersedia',
    ]);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $tim->id, 'hari' => 'rabu']);
    AlokasiRuangan::create(['tim_id' => $tim->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-05', 'expected_attendance' => 3]);

    $this->withSession(['dev_mode_time' => '2026-08-05 10:00:00'])
        ->actingAs($user)
        ->get(route('tim.ruangan'))
        ->assertOk()
        ->assertSee('Ruang DevMode');

    $this->withSession(['dev_mode_time' => '2026-08-05 10:00:00'])
        ->actingAs($user)
        ->get(route('tim.beranda'))
        ->assertOk()
        ->assertSee('Ruang DevMode')
        ->assertSee('Kantor Utama');
});

test('jadwal ruangan mendatang tetap tampil saat hari ini WFH atau akhir pekan', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $tim = Tim::create(['nama_tim' => 'Tim Upcoming', 'status' => 'active']);
    $user = User::factory()->create(['role' => 'tim', 'tim_id' => $tim->id]);
    $ruangan = Ruangan::create(['nama_ruangan' => 'Ruang Masa Depan', 'lokasi_gedung' => 'Kantor Kedua', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $tim->id, 'hari' => 'senin']);
    AlokasiRuangan::create(['tim_id' => $tim->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-10', 'expected_attendance' => 4]);

    // Hari Sabtu 2026-08-08
    $this->withSession(['dev_mode_time' => '2026-08-08 10:00:00'])
        ->actingAs($user)
        ->get(route('tim.ruangan'))
        ->assertOk()
        ->assertSee('Tim Anda tidak WFO hari ini')
        ->assertSee('Ruang Masa Depan');
});

test('hari Sabtu tidak pernah dianggap hari WFO di tim ruangan maupun tim beranda', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $tim = Tim::create(['nama_tim' => 'Tim NoSabtu', 'status' => 'active']);
    $user = User::factory()->create(['role' => 'tim', 'tim_id' => $tim->id]);

    // Bahkan jika ada data legacy sabtu, harus tetap false
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $tim->id, 'hari' => 'senin']);

    session(['dev_mode_time' => '2026-08-08 09:00:00']); // Sabtu

    Livewire::actingAs($user)
        ->test('pages::tim.ruangan')
        ->assertSet('isWfoHariIni', false);

    Livewire::actingAs($user)
        ->test('pages::tim.beranda')
        ->assertSet('isWfoHariIni', false);
});

test('tim beranda menampilkan info berbagi ruangan saat WFO dan tetap menampilkan tautan ruangan saat WFH', function () {
    $periode = PeriodeWfo::create([
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-31',
        'keterangan' => 'Agustus 2026',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim Beranda A', 'status' => 'active']);
    $timB = Tim::create(['nama_tim' => 'Tim Beranda B', 'status' => 'active']);
    $userA = User::factory()->create(['role' => 'tim', 'tim_id' => $timA->id]);
    $ruangan = Ruangan::create(['nama_ruangan' => 'Ruang Share', 'lokasi_gedung' => 'Kantor Utama', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timB->id, 'hari' => 'senin']);
    AlokasiRuangan::create(['tim_id' => $timA->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);
    AlokasiRuangan::create(['tim_id' => $timB->id, 'ruangan_id' => $ruangan->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);

    // Hari Senin (WFO) -> tampil info berbagi
    $this->withSession(['dev_mode_time' => '2026-08-03 09:00:00'])
        ->actingAs($userA)
        ->get(route('tim.beranda'))
        ->assertOk()
        ->assertSee('Berbagi dengan 1 tim lain')
        ->assertSee('Lihat detail & jadwal ruangan', false);

    // Hari Selasa (WFH) -> tautan ruangan tetap tersedia
    $this->withSession(['dev_mode_time' => '2026-08-04 09:00:00'])
        ->actingAs($userA)
        ->get(route('tim.beranda'))
        ->assertOk()
        ->assertSee('Tidak WFO')
        ->assertSee('Lihat detail & jadwal ruangan', false);
});
