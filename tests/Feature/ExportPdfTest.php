<?php

use App\Models\AlokasiRuangan;
use App\Models\PeriodeWfo;
use App\Models\Ruangan;
use App\Models\Tim;
use App\Models\User;
use Livewire\Livewire;

test('admin can export pdf via GET request with parameters', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);

    $response = $this->actingAs($admin)
        ->get(route('admin.export.pdf', [
            'tanggal_mulai' => '2026-08-01',
            'tanggal_selesai' => '2026-08-31',
            'jenis' => 'semua',
        ]));

    $response->assertStatus(200);
    $response->assertHeader('content-type', 'application/pdf');
});

test('admin can export pdf with granular include options', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);

    $response = $this->actingAs($admin)
        ->post(route('admin.export.pdf'), [
            'tanggal_mulai' => '2026-08-01',
            'tanggal_selesai' => '2026-08-31',
            'include_surat' => 1,
            'include_wfo' => 1,
            'include_kelompok' => 0,
            'include_ruangan' => 1,
            'include_adzan' => 0,
            'include_briefing' => 1,
        ]);

    $response->assertStatus(200);
    $response->assertHeader('content-type', 'application/pdf');
});

test('admin can export pdf with only ruangan option', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);

    $response = $this->actingAs($admin)
        ->post(route('admin.export.pdf'), [
            'tanggal_mulai' => '2026-08-01',
            'tanggal_selesai' => '2026-08-31',
            'include_surat' => 0,
            'include_wfo' => 0,
            'include_kelompok' => 0,
            'include_ruangan' => 1,
            'include_adzan' => 0,
            'include_briefing' => 0,
        ]);

    $response->assertStatus(200);
    $response->assertHeader('content-type', 'application/pdf');
});

test('admin can export pdf by selecting periode_wfo_id', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);
    $periode = PeriodeWfo::first() ?? PeriodeWfo::create([
        'keterangan' => 'Periode Test Export',
        'tanggal_mulai' => '2026-08-01',
        'tanggal_selesai' => '2026-08-31',
        'status' => 'aktif',
    ]);

    $response = $this->actingAs($admin)
        ->post(route('admin.export.pdf'), [
            'periode_wfo_id' => $periode->id,
            'include_wfo' => 1,
            'include_ruangan' => 1,
        ]);

    $response->assertStatus(200);
    $response->assertHeader('content-type', 'application/pdf');
});

test('admin can export pdf with only briefing option from modal', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);

    $response = $this->actingAs($admin)
        ->post(route('admin.export.pdf'), [
            'from_modal' => '1',
            'tanggal_mulai' => '2026-08-01',
            'tanggal_selesai' => '2026-08-31',
            'include_briefing' => '1',
        ]);

    $response->assertStatus(200);
    $response->assertHeader('content-type', 'application/pdf');
});

test('admin can export pdf ruangan when 1 room has 2 teams on the same date', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);

    $ruangan = Ruangan::create([
        'nama_ruangan' => 'Ruang Bersama',
        'lokasi_gedung' => 'Kantor Utama',
        'kapasitas' => 8,
        'status' => 'tersedia',
    ]);
    $tim1 = Tim::create(['nama_tim' => 'Tim PDF 1', 'status' => 'active']);
    $tim2 = Tim::create(['nama_tim' => 'Tim PDF 2', 'status' => 'active']);

    AlokasiRuangan::create([
        'tim_id' => $tim1->id,
        'ruangan_id' => $ruangan->id,
        'tanggal' => '2026-08-03',
        'expected_attendance' => 5,
    ]);
    AlokasiRuangan::create([
        'tim_id' => $tim2->id,
        'ruangan_id' => $ruangan->id,
        'tanggal' => '2026-08-03',
        'expected_attendance' => 5,
    ]);

    $response = $this->actingAs($admin)
        ->post(route('admin.export.pdf'), [
            'tanggal_mulai' => '2026-08-03',
            'tanggal_selesai' => '2026-08-07',
            'include_ruangan' => 1,
        ]);

    $response->assertStatus(200);
    $response->assertHeader('content-type', 'application/pdf');
});

test('dashboard export modal memakai keterangan periode dan grid alokasi menormalisasi minggu ekspor ke Senin-Jumat', function () {
    $admin = User::where('role', 'admin')->first() ?? User::factory()->create(['role' => 'admin']);

    PeriodeWfo::create([
        'keterangan' => 'Periode Oktober 2026',
        'tanggal_mulai' => '2026-10-01', // Kamis
        'tanggal_selesai' => '2026-10-31',
        'status' => 'aktif',
    ]);

    Livewire::withoutLazyLoading()
        ->actingAs($admin)
        ->test('pages::admin.dashboard')
        ->assertSee('Periode Oktober 2026')
        ->assertSee('Senin s.d. Jumat')
        ->assertDontSee('Senin s.d. Sabtu');

    $this->actingAs($admin)
        ->get(route('admin.alokasi-ruangan'))
        ->assertOk()
        ->assertSee('name="tanggal_mulai" value="2026-10-05"', false)
        ->assertSee('name="tanggal_selesai" value="2026-10-09"', false);
});
