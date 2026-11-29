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

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->actingAs($this->admin);
});

test('pindahRuangan successfully swaps two teams in different rooms on the same date without unique constraint violation', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'September 2026',
        'tanggal_mulai' => '2026-09-01',
        'tanggal_selesai' => '2026-09-30',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim Alpha', 'status' => 'active']);
    $timB = Tim::create(['nama_tim' => 'Tim Beta', 'status' => 'active']);

    $ruangan1 = Ruangan::create(['nama_ruangan' => 'Ruang 1', 'kapasitas' => 10, 'status' => 'tersedia']);
    $ruangan2 = Ruangan::create(['nama_ruangan' => 'Ruang 2', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timB->id, 'hari' => 'senin']);

    $tanggal = '2026-09-07';
    $alokasiA = AlokasiRuangan::create([
        'tim_id' => $timA->id,
        'ruangan_id' => $ruangan1->id,
        'tanggal' => $tanggal,
        'expected_attendance' => 5,
    ]);

    $alokasiB = AlokasiRuangan::create([
        'tim_id' => $timB->id,
        'ruangan_id' => $ruangan2->id,
        'tanggal' => $tanggal,
        'expected_attendance' => 5,
    ]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasiA->id, $ruangan2->id, $tanggal, $alokasiB->id);

    $newAlokasiA = AlokasiRuangan::where('tim_id', $timA->id)->whereDate('tanggal', $tanggal)->first();
    $newAlokasiB = AlokasiRuangan::where('tim_id', $timB->id)->whereDate('tanggal', $tanggal)->first();

    expect($newAlokasiA)->not->toBeNull()
        ->and($newAlokasiA->ruangan_id)->toBe($ruangan2->id)
        ->and($newAlokasiB)->not->toBeNull()
        ->and($newAlokasiB->ruangan_id)->toBe($ruangan1->id);
});

test('pindahRuangan blocks moving team to a day without WFO schedule', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'September 2026',
        'tanggal_mulai' => '2026-09-01',
        'tanggal_selesai' => '2026-09-30',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim Gamma', 'status' => 'active']);
    $ruangan = Ruangan::create(['nama_ruangan' => 'Ruang 3', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);

    $alokasiA = AlokasiRuangan::create([
        'tim_id' => $timA->id,
        'ruangan_id' => $ruangan->id,
        'tanggal' => '2026-09-07',
        'expected_attendance' => 4,
    ]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasiA->id, $ruangan->id, '2026-09-08')
        ->assertHasNoErrors();

    expect(AlokasiRuangan::where('tim_id', $timA->id)->whereDate('tanggal', '2026-09-08')->exists())->toBeFalse();
    expect(AlokasiRuangan::where('tim_id', $timA->id)->whereDate('tanggal', '2026-09-07')->exists())->toBeTrue();
});

test('pindahRuangan warns and does not duplicate if dragged to room it already occupies', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'September 2026',
        'tanggal_mulai' => '2026-09-01',
        'tanggal_selesai' => '2026-09-30',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim Delta', 'status' => 'active']);
    $ruangan = Ruangan::create(['nama_ruangan' => 'Ruang 4', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);

    $alokasi = AlokasiRuangan::create([
        'tim_id' => $timA->id,
        'ruangan_id' => $ruangan->id,
        'tanggal' => '2026-09-07',
        'expected_attendance' => 3,
    ]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasi->id, $ruangan->id, '2026-09-07');

    expect(AlokasiRuangan::where('tim_id', $timA->id)->whereDate('tanggal', '2026-09-07')->count())->toBe(1);
});

test('swap dua tim saat ruangan target sudah berisi 2 tim berhasil menukar sepanjang periode', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Agustus 2026',
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-16',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim A', 'status' => 'active']);
    $timB = Tim::create(['nama_tim' => 'Tim B', 'status' => 'active']);
    $timC = Tim::create(['nama_tim' => 'Tim C', 'status' => 'active']);

    $r1 = Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 10, 'status' => 'tersedia']);
    $r2 = Ruangan::create(['nama_ruangan' => 'R2', 'kapasitas' => 10, 'status' => 'tersedia']);

    foreach ([$timA, $timB, $timC] as $t) {
        JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $t->id, 'hari' => 'senin']);
    }

    $alokasiA = AlokasiRuangan::create(['tim_id' => $timA->id, 'ruangan_id' => $r1->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);
    $alokasiB = AlokasiRuangan::create(['tim_id' => $timB->id, 'ruangan_id' => $r2->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);
    AlokasiRuangan::create(['tim_id' => $timC->id, 'ruangan_id' => $r2->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasiA->id, $r2->id, '2026-08-03', $alokasiB->id);

    foreach (['2026-08-03', '2026-08-10'] as $tgl) {
        expect(AlokasiRuangan::where('tim_id', $timA->id)->forDate($tgl)->first()?->ruangan_id)->toBe($r2->id);
        expect(AlokasiRuangan::where('tim_id', $timB->id)->forDate($tgl)->first()?->ruangan_id)->toBe($r1->id);
    }
});

test('move atau join ke ruangan dengan 1 tim berhasil menjadi 2 tim di ruangan tersebut', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Agustus 2026',
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-09',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim A', 'status' => 'active']);
    $timB = Tim::create(['nama_tim' => 'Tim B', 'status' => 'active']);
    $r1 = Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 10, 'status' => 'tersedia']);
    $r2 = Ruangan::create(['nama_ruangan' => 'R2', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timB->id, 'hari' => 'senin']);

    $alokasiA = AlokasiRuangan::create(['tim_id' => $timA->id, 'ruangan_id' => $r1->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);
    AlokasiRuangan::create(['tim_id' => $timB->id, 'ruangan_id' => $r2->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasiA->id, $r2->id, '2026-08-03', null);

    expect(AlokasiRuangan::where('ruangan_id', $r2->id)->forDate('2026-08-03')->count())->toBe(2);
    expect(AlokasiRuangan::where('tim_id', $timA->id)->forDate('2026-08-03')->first()?->ruangan_id)->toBe($r2->id);
});

test('move atau join ke ruangan yang sudah 2 tim ditolak dan alokasi asal tidak berubah', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Agustus 2026',
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-09',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim A', 'status' => 'active']);
    $timB = Tim::create(['nama_tim' => 'Tim B', 'status' => 'active']);
    $timC = Tim::create(['nama_tim' => 'Tim C', 'status' => 'active']);
    $r1 = Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 10, 'status' => 'tersedia']);
    $r2 = Ruangan::create(['nama_ruangan' => 'R2', 'kapasitas' => 10, 'status' => 'tersedia']);

    foreach ([$timA, $timB, $timC] as $t) {
        JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $t->id, 'hari' => 'senin']);
    }

    $alokasiA = AlokasiRuangan::create(['tim_id' => $timA->id, 'ruangan_id' => $r1->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);
    AlokasiRuangan::create(['tim_id' => $timB->id, 'ruangan_id' => $r2->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);
    AlokasiRuangan::create(['tim_id' => $timC->id, 'ruangan_id' => $r2->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasiA->id, $r2->id, '2026-08-03', null);

    expect(AlokasiRuangan::where('tim_id', $timA->id)->forDate('2026-08-03')->first()?->ruangan_id)->toBe($r1->id);
    expect(AlokasiRuangan::where('ruangan_id', $r2->id)->forDate('2026-08-03')->count())->toBe(2);
});

test('tambahAlokasi menolak jika ruangan sudah berisi 2 tim dan hanya menghitung personil aktif', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Agustus 2026',
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-09',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim A', 'status' => 'active']);
    Personil::create(['tim_id' => $timA->id, 'nama' => 'Aktif 1', 'status' => 'aktif']);
    Personil::create(['tim_id' => $timA->id, 'nama' => 'Aktif 2', 'status' => 'aktif']);
    Personil::create(['tim_id' => $timA->id, 'nama' => 'Nonaktif', 'status' => 'nonaktif']);

    $timB = Tim::create(['nama_tim' => 'Tim B', 'status' => 'active']);
    $timC = Tim::create(['nama_tim' => 'Tim C', 'status' => 'active']);
    $r1 = Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 10, 'status' => 'tersedia']);

    foreach ([$timA, $timB, $timC] as $t) {
        JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $t->id, 'hari' => 'senin']);
    }

    $component = Livewire::test('pages::admin.alokasi-ruangan-grid');
    $component->call('tambahAlokasi', $timA->id, $r1->id, '2026-08-03');
    $component->call('tambahAlokasi', $timB->id, $r1->id, '2026-08-03');
    $component->call('tambahAlokasi', $timC->id, $r1->id, '2026-08-03'); // Harus ditolak!

    $allocA = AlokasiRuangan::where('tim_id', $timA->id)->forDate('2026-08-03')->first();
    expect($allocA)->not->toBeNull()
        ->and($allocA->expected_attendance)->toBe(2); // Hanya personil aktif!

    expect(AlokasiRuangan::where('ruangan_id', $r1->id)->forDate('2026-08-03')->count())->toBe(2);
    expect(AlokasiRuangan::where('tim_id', $timC->id)->forDate('2026-08-03')->exists())->toBeFalse();
});

test('pindahRuangan lintas hari ditolak walau tim WFO di kedua hari (same-day only)', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Agustus 2026',
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-09',
        'status' => 'aktif',
    ]);

    $timA = Tim::create(['nama_tim' => 'Tim A', 'status' => 'active']);
    $r1 = Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 10, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'senin']);
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timA->id, 'hari' => 'rabu']);

    $alokasi = AlokasiRuangan::create(['tim_id' => $timA->id, 'ruangan_id' => $r1->id, 'tanggal' => '2026-08-03', 'expected_attendance' => 3]);

    Livewire::test('pages::admin.alokasi-ruangan-grid')
        ->call('pindahRuangan', $alokasi->id, $r1->id, '2026-08-05', null);

    expect(AlokasiRuangan::where('tim_id', $timA->id)->forDate('2026-08-03')->exists())->toBeTrue();
    expect(AlokasiRuangan::where('tim_id', $timA->id)->forDate('2026-08-05')->exists())->toBeFalse();
});

test('periode mulai Kamis menampilkan semua 5 hari Senin-Jumat dan sinkronkanJadwalWfo tidak menghapus Senin-Rabu', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Oktober 2026',
        'tanggal_mulai' => '2026-10-01', // Kamis
        'tanggal_selesai' => '2026-10-31',
        'status' => 'aktif',
    ]);

    $tim = Tim::create(['nama_tim' => 'Tim Oktober', 'status' => 'active']);
    $r1 = Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 10, 'status' => 'tersedia']);

    foreach (['senin', 'selasa', 'rabu', 'kamis', 'jumat'] as $hari) {
        JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $tim->id, 'hari' => $hari]);
    }

    // Tanggal representatif Oktober 2026
    foreach (['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-01', '2026-10-02'] as $tgl) {
        AlokasiRuangan::create(['tim_id' => $tim->id, 'ruangan_id' => $r1->id, 'tanggal' => $tgl, 'expected_attendance' => 4]);
    }

    $component = Livewire::test('pages::admin.alokasi-ruangan-grid');
    $cacheDates = collect($component->get('alokasiRowsCache'))->pluck('tanggal')->sort()->values()->all();

    expect($cacheDates)->toBe(['2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07']);

    $component->call('sinkronkanJadwalWfo');

    // Alokasi Senin-Rabu (5, 6, 7 Okt) TIDAK boleh terhapus
    expect(AlokasiRuangan::where('tim_id', $tim->id)->forDate('2026-10-05')->exists())->toBeTrue();
    expect(AlokasiRuangan::where('tim_id', $tim->id)->forDate('2026-10-06')->exists())->toBeTrue();
    expect(AlokasiRuangan::where('tim_id', $tim->id)->forDate('2026-10-07')->exists())->toBeTrue();
});

test('generateBestFitAllocation dan generateFairAllocation mengalokasikan seluruh tim termasuk tim over-capacity', function () {
    $periode = PeriodeWfo::create([
        'keterangan' => 'Agustus 2026',
        'tanggal_mulai' => '2026-08-03',
        'tanggal_selesai' => '2026-08-09',
        'status' => 'aktif',
    ]);

    $timBesar = Tim::create(['nama_tim' => 'Tim Jumbo', 'status' => 'active']);
    for ($i = 1; $i <= 10; $i++) {
        Personil::create(['tim_id' => $timBesar->id, 'nama' => "Jumbo {$i}", 'status' => 'aktif']);
    }

    $timKecil = Tim::create(['nama_tim' => 'Tim Mini', 'status' => 'active']);
    Personil::create(['tim_id' => $timKecil->id, 'nama' => 'Mini 1', 'status' => 'aktif']);

    Ruangan::create(['nama_ruangan' => 'R1', 'kapasitas' => 5, 'status' => 'tersedia']);

    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timBesar->id, 'hari' => 'senin']);
    JadwalWfo::create(['periode_wfo_id' => $periode->id, 'tim_id' => $timKecil->id, 'hari' => 'senin']);

    $component = Livewire::test('pages::admin.alokasi-ruangan-grid');

    $component->call('generateBestFitAllocation');
    expect(AlokasiRuangan::forDate('2026-08-03')->count())->toBe(2);
    expect(AlokasiRuangan::where('tim_id', $timBesar->id)->forDate('2026-08-03')->exists())->toBeTrue();

    $component->call('generateFairAllocation');
    expect(AlokasiRuangan::forDate('2026-08-03')->count())->toBe(2);
    expect(AlokasiRuangan::where('tim_id', $timBesar->id)->forDate('2026-08-03')->exists())->toBeTrue();
});
