<?php

use App\Helpers\DevModeHelper;
use App\Models\AlokasiRuangan;
use App\Models\JadwalWfo;
use App\Models\PeriodeWfo;
use App\Models\Personil;
use App\Services\LraScheduler;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Livewire\Attributes\Computed;
use Livewire\Attributes\Layout;
use Livewire\Attributes\Title;
use Livewire\Component;

new #[Title('Ruangan Tim')] #[Layout('layouts.app')] class extends Component {

    #[Computed]
    public function sekarang(): Carbon
    {
        return DevModeHelper::now();
    }

    #[Computed]
    public function timId(): ?int
    {
        return auth()->user()->tim_id;
    }

    #[Computed]
    public function namaTim(): string
    {
        return auth()->user()->tim?->nama_tim ?? 'Tim Anda';
    }

    #[Computed]
    public function periodeAktif(): ?PeriodeWfo
    {
        return PeriodeWfo::where('status', 'aktif')->first();
    }

    #[Computed]
    public function jumlahPersonilAktif(): int
    {
        if (! $this->timId) {
            return 0;
        }

        return Personil::where('tim_id', $this->timId)
            ->where('status', 'aktif')
            ->count();
    }

    /** Ruangan yang dialokasikan untuk tim ini hari ini (tahan soft-delete ruangan) */
    #[Computed]
    public function alokasiHariIni(): ?AlokasiRuangan
    {
        if (! $this->timId) {
            return null;
        }

        return AlokasiRuangan::with(['ruangan' => fn ($q) => $q->withTrashed()])
            ->where('tim_id', $this->timId)
            ->forDate($this->sekarang)
            ->first();
    }

    /** Apakah tim WFO hari ini (memeriksa batas tanggal periode aktif & Senin-Jumat saja) */
    #[Computed]
    public function isWfoHariIni(): bool
    {
        if (! $this->timId || ! $this->periodeAktif) {
            return false;
        }

        $scheduler = app(LraScheduler::class);
        if (! $scheduler->isDateInPeriode($this->periodeAktif, $this->sekarang)) {
            return false;
        }

        $namaHari = LraScheduler::ISO_TO_HARI[$this->sekarang->dayOfWeekIso] ?? null;
        if (! $namaHari) {
            return false;
        }

        return JadwalWfo::where('periode_wfo_id', $this->periodeAktif->id)
            ->where('tim_id', $this->timId)
            ->where('hari', $namaHari)
            ->exists();
    }

    /**
     * Rekan tim lain yang berbagi ruangan yang sama hari ini.
     * Hanya mengekspos nama tim & jumlah personil aktif.
     *
     * @return Collection<int, array{nama_tim: string, personil_count: int}>
     */
    #[Computed]
    public function rekanSeruanganHariIni(): Collection
    {
        if (! $this->timId || ! $this->alokasiHariIni) {
            return collect();
        }

        return AlokasiRuangan::withoutGlobalScope('tim_isolation')
            ->with(['tim' => fn ($q) => $q->withCount(['personil as aktif_personil_count' => fn ($p) => $p->where('status', 'aktif')])])
            ->where('ruangan_id', $this->alokasiHariIni->ruangan_id)
            ->forDate($this->sekarang)
            ->where('tim_id', '!=', $this->timId)
            ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at'))
            ->get()
            ->map(fn (AlokasiRuangan $a): array => [
                'nama_tim' => $a->tim->nama_tim,
                'personil_count' => (int) ($a->tim->aktif_personil_count ?? 0),
            ])
            ->values();
    }

    /**
     * Jadwal alokasi ruangan mendatang (> hari ini) untuk tim ini, beserta rekan seruangan (tanpa N+1).
     *
     * @return Collection<int, array{alokasi: AlokasiRuangan, rekan: array<int, array{nama_tim: string, personil_count: int}>}>
     */
    #[Computed]
    public function jadwalMendatang(): Collection
    {
        if (! $this->timId) {
            return collect();
        }

        $todayStr = $this->sekarang->toDateString();

        $query = AlokasiRuangan::with(['ruangan' => fn ($q) => $q->withTrashed()])
            ->where('tim_id', $this->timId)
            ->whereDate('tanggal', '>', $todayStr)
            ->orderBy('tanggal')
            ->limit(10);

        if ($this->periodeAktif && $this->periodeAktif->tanggal_selesai) {
            $query->whereDate('tanggal', '<=', $this->periodeAktif->tanggal_selesai->toDateString());
        }

        $upcoming = $query->get();
        if ($upcoming->isEmpty()) {
            return collect();
        }

        $ruanganIds = $upcoming->pluck('ruangan_id')->unique()->values()->all();
        $dates = $upcoming->map(fn (AlokasiRuangan $a): string => $a->tanggal->toDateString())->unique()->values()->all();

        $coOccupants = AlokasiRuangan::withoutGlobalScope('tim_isolation')
            ->with(['tim' => fn ($q) => $q->withCount(['personil as aktif_personil_count' => fn ($p) => $p->where('status', 'aktif')])])
            ->whereIn('ruangan_id', $ruanganIds)
            ->where(function ($q) use ($dates): void {
                foreach ($dates as $d) {
                    $q->orWhereDate('tanggal', $d);
                }
            })
            ->where('tim_id', '!=', $this->timId)
            ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at'))
            ->get()
            ->groupBy(fn (AlokasiRuangan $a): string => $a->ruangan_id.'_'.$a->tanggal->toDateString());

        return $upcoming->map(function (AlokasiRuangan $a) use ($coOccupants): array {
            $key = $a->ruangan_id.'_'.$a->tanggal->toDateString();
            $rekan = ($coOccupants->get($key) ?? collect())
                ->map(fn (AlokasiRuangan $r): array => [
                    'nama_tim' => $r->tim->nama_tim,
                    'personil_count' => (int) ($r->tim->aktif_personil_count ?? 0),
                ])
                ->values()
                ->all();

            return [
                'alokasi' => $a,
                'rekan' => $rekan,
            ];
        });
    }

    /** Riwayat alokasi ruangan tim ini (< hari ini, tahan soft-delete ruangan) */
    #[Computed]
    public function riwayatAlokasi(): Collection
    {
        if (! $this->timId) {
            return collect();
        }

        return AlokasiRuangan::with(['ruangan' => fn ($q) => $q->withTrashed()])
            ->where('tim_id', $this->timId)
            ->whereDate('tanggal', '<', $this->sekarang->toDateString())
            ->orderByDesc('tanggal')
            ->limit(30)
            ->get();
    }
}; ?>

<div class="space-y-6">
    {{-- Header --}}
    <div>
        <flux:heading size="xl" class="font-bold tracking-tight text-zinc-900 dark:text-white">Ruangan Hari Ini</flux:heading>
        <flux:text class="text-zinc-500 dark:text-zinc-400 mt-0.5">
            {{ $this->sekarang->locale('id')->translatedFormat('l, d F Y') }} — Informasi alokasi workstation untuk {{ $this->namaTim }}.
        </flux:text>
    </div>

    @if (! $this->timId)
        <flux:callout variant="warning" icon="exclamation-triangle">
            <flux:callout.heading>Akun belum terhubung ke tim</flux:callout.heading>
            <flux:callout.text>Hubungi admin untuk menghubungkan akun ke data tim.</flux:callout.text>
        </flux:callout>

    @elseif ($this->alokasiHariIni)
        @php
            $ruangan = $this->alokasiHariIni->ruangan;
            $kapasitas = (int) ($ruangan?->kapasitas ?? 0);
            $totalOkupansi = $this->jumlahPersonilAktif + $this->rekanSeruanganHariIni->sum('personil_count');
            $isOver = $kapasitas > 0 && $totalOkupansi > $kapasitas;
        @endphp

        {{-- Card ruangan hari ini --}}
        <flux:card class="flex flex-col gap-4">
            <div class="flex items-start justify-between gap-3 flex-wrap">
                <div class="flex items-center gap-3">
                    <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/30">
                        <flux:icon icon="home-modern" class="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                    </span>
                    <div>
                        <span class="text-xs text-zinc-500">Ruangan dialokasikan hari ini:</span>
                        <flux:heading size="xl" class="text-emerald-700 dark:text-emerald-400">
                            {{ $ruangan?->nama_ruangan ?? 'Ruangan tidak tersedia' }}
                        </flux:heading>
                        @if ($ruangan?->lokasi_gedung)
                            <div class="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                <flux:icon icon="map-pin" class="size-3.5 text-zinc-400 shrink-0" />
                                <span>{{ $ruangan->lokasi_gedung }}</span>
                            </div>
                        @endif
                    </div>
                </div>

                @if ($isOver)
                    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                        <flux:icon icon="exclamation-triangle" class="size-3.5" />
                        Melebihi Kapasitas
                    </span>
                @endif
            </div>

            <flux:separator />

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div>
                    <span class="text-xs text-zinc-500">Kapasitas Ruangan:</span>
                    <p class="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                        {{ $kapasitas > 0 ? $kapasitas.' orang' : '—' }}
                    </p>
                </div>
                <div>
                    <span class="text-xs text-zinc-500">Total Okupansi Hari Ini:</span>
                    <p class="font-medium mt-0.5 {{ $isOver ? 'text-red-600 dark:text-red-400' : 'text-zinc-900 dark:text-zinc-100' }}">
                        {{ $totalOkupansi }}/{{ $kapasitas }} orang
                    </p>
                </div>
                <div>
                    <span class="text-xs text-zinc-500">Anggota Aktif Tim Anda:</span>
                    <p class="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                        {{ $this->jumlahPersonilAktif }} orang
                    </p>
                </div>
            </div>

            @if ($this->rekanSeruanganHariIni->isNotEmpty())
                <div class="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5">
                    <div class="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-2">
                        Berbagi Ruangan Dengan:
                    </div>
                    <div class="flex flex-wrap gap-2">
                        @foreach ($this->rekanSeruanganHariIni as $rekan)
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-800 border border-blue-200/80 dark:border-blue-800/60 text-xs font-medium text-zinc-800 dark:text-zinc-200 shadow-2xs">
                                <span>{{ $rekan['nama_tim'] }}</span>
                                <span class="text-zinc-400">({{ $rekan['personil_count'] }} orang)</span>
                            </span>
                        @endforeach
                    </div>
                </div>
            @endif
        </flux:card>

    @elseif (! $this->isWfoHariIni)
        @php
            $isWeekend = in_array($this->sekarang->dayOfWeekIso, [6, 7], true);
            $outsidePeriode = $this->periodeAktif && ! app(\App\Services\LraScheduler::class)->isDateInPeriode($this->periodeAktif, $this->sekarang);
            $emptyDesc = $isWeekend
                ? 'Hari ini akhir pekan (bukan hari kerja WFO). Lihat jadwal ruangan mendatang di bawah.'
                : ($outsidePeriode
                    ? 'Tanggal hari ini berada di luar rentang periode WFO aktif. Lihat jadwal ruangan mendatang di bawah.'
                    : 'Tidak ada alokasi ruangan karena tim Anda tidak dijadwalkan WFO hari ini. Lihat jadwal ruangan mendatang di bawah.');
        @endphp
        <x-empty-state
            icon="building-office-2"
            title="Tim Anda tidak WFO hari ini"
            :description="$emptyDesc"
        />

    @else
        <x-empty-state
            icon="building-office-2"
            title="Ruangan belum dialokasikan"
            description="Tim Anda dijadwalkan WFO hari ini, namun admin belum mengalokasikan ruangan."
        />
    @endif

    {{-- Jadwal Ruangan Mendatang --}}
    @if ($this->timId)
        <div class="flex flex-col gap-3 pt-2">
            <flux:heading size="md" class="font-semibold">Jadwal Ruangan Mendatang</flux:heading>
            @if ($this->jadwalMendatang->isNotEmpty())
                <flux:card class="p-0 overflow-hidden">
                    <div class="overflow-x-auto">
                        <table class="w-full text-sm">
                            <thead class="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-700">
                                <tr>
                                    <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500 whitespace-nowrap">Hari & Tanggal</th>
                                    <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500">Ruangan</th>
                                    <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500 whitespace-nowrap">Kapasitas</th>
                                    <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500">Rekan Seruangan</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-zinc-100 dark:divide-zinc-800">
                                @foreach ($this->jadwalMendatang as $item)
                                    @php
                                        $alokasi = $item['alokasi'];
                                        $rekanList = $item['rekan'];
                                    @endphp
                                    <tr>
                                        <td class="px-4 py-2.5 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                                            {{ $alokasi->tanggal->locale('id')->translatedFormat('l, d M Y') }}
                                        </td>
                                        <td class="px-4 py-2.5">
                                            <div class="font-medium text-zinc-900 dark:text-zinc-100">
                                                {{ $alokasi->ruangan?->nama_ruangan ?? 'Ruangan dihapus' }}
                                            </div>
                                            @if ($alokasi->ruangan?->lokasi_gedung)
                                                <div class="text-xs text-zinc-500 dark:text-zinc-400">
                                                    {{ $alokasi->ruangan->lokasi_gedung }}
                                                </div>
                                            @endif
                                        </td>
                                        <td class="px-4 py-2.5 text-zinc-500 whitespace-nowrap">
                                            {{ $alokasi->ruangan?->kapasitas ? $alokasi->ruangan->kapasitas.' orang' : '—' }}
                                        </td>
                                        <td class="px-4 py-2.5">
                                            @if (! empty($rekanList))
                                                <div class="flex flex-wrap gap-1.5">
                                                    @foreach ($rekanList as $r)
                                                        <span class="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-medium border border-blue-200/70 dark:border-blue-800/60">
                                                            {{ $r['nama_tim'] }}
                                                        </span>
                                                    @endforeach
                                                </div>
                                            @else
                                                <span class="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                                                    Eksklusif
                                                </span>
                                            @endif
                                        </td>
                                    </tr>
                                @endforeach
                            </tbody>
                        </table>
                    </div>
                </flux:card>
            @else
                <flux:card class="py-6 text-center">
                    <flux:text class="text-sm text-zinc-500 dark:text-zinc-400">
                        Belum ada jadwal alokasi ruangan mendatang.
                    </flux:text>
                </flux:card>
            @endif
        </div>
    @endif

    {{-- Riwayat alokasi ruangan --}}
    @if ($this->riwayatAlokasi->isNotEmpty())
        <div class="flex flex-col gap-3 pt-2">
            <flux:heading size="md" class="font-semibold">Riwayat Ruangan</flux:heading>
            <flux:card class="p-0 overflow-hidden">
                <div class="overflow-x-auto">
                    <table class="w-full text-sm">
                        <thead class="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-700">
                            <tr>
                                <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500 whitespace-nowrap">Tanggal</th>
                                <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500">Ruangan</th>
                                <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500">Lokasi Gedung</th>
                                <th class="px-4 py-2.5 text-left text-xs font-medium text-zinc-500 whitespace-nowrap">Kapasitas</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-zinc-100 dark:divide-zinc-800">
                            @foreach ($this->riwayatAlokasi as $alokasi)
                                <tr>
                                    <td class="px-4 py-2.5 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                        {{ $alokasi->tanggal->locale('id')->translatedFormat('d M Y') }}
                                    </td>
                                    <td class="px-4 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">
                                        {{ $alokasi->ruangan?->nama_ruangan ?? 'Ruangan dihapus' }}
                                    </td>
                                    <td class="px-4 py-2.5 text-zinc-500">
                                        {{ $alokasi->ruangan?->lokasi_gedung ?? '—' }}
                                    </td>
                                    <td class="px-4 py-2.5 text-zinc-500 whitespace-nowrap">
                                        {{ $alokasi->ruangan?->kapasitas ? $alokasi->ruangan->kapasitas.' orang' : '—' }}
                                    </td>
                                </tr>
                            @endforeach
                        </tbody>
                    </table>
                </div>
            </flux:card>
        </div>
    @endif
</div>
