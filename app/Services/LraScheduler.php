<?php

namespace App\Services;

use App\Models\AlokasiRuangan;
use App\Models\JadwalAdzanKitab;
use App\Models\JadwalBriefing;
use App\Models\JadwalWfo;
use App\Models\PeriodeWfo;
use App\Models\Personil;
use App\Models\Ruangan;
use App\Models\Tim;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * LRA (Least-Recently/Rarely Assigned) Scheduler.
 *
 * Algoritma frequency-based: personil/ruangan dengan COUNT historis
 * paling sedikit diprioritaskan. Bukan timestamp-based.
 *
 * Pola eksekusi (§6.3):
 * 1. Query hitungan awal SEKALI sebelum loop
 * 2. Simpan in-memory counter [id => count]
 * 3. Loop per tanggal/slot → sort by counter → assign → increment counter
 * 4. Return array hasil (preview) — caller yang insert ke DB
 */
class LraScheduler
{
    public const MAX_TIM_PER_RUANGAN = 2;

    /** @var array<int, string> */
    public const HARI_KERJA = ['senin', 'selasa', 'rabu', 'kamis', 'jumat'];

    /** @var array<int, string> */
    public const ISO_TO_HARI = [
        1 => 'senin',
        2 => 'selasa',
        3 => 'rabu',
        4 => 'kamis',
        5 => 'jumat',
    ];

    // ── Slot adzan/kajian per hari kerja (GEN-04, §2.5) ──────────────────────

    /** @return array<string> slot waktu aktif untuk tanggal tertentu */
    public function tentukanSlotAdzan(Carbon $tanggal): array
    {
        return match ($tanggal->dayOfWeekIso) {
            // Senin–Kamis: Zuhur + Ashar
            1, 2, 3, 4 => ['dhuhr', 'asr'],
            // Jumat: Ashar saja
            5 => ['asr'],
            default => [],
        };
    }

    // ── Generate Jadwal Adzan & Kajian ────────────────────────────────────────

    /**
     * Generate jadwal adzan & kajian untuk array tanggal.
     *
     * @param  Carbon[]  $tanggalList
     * @return array<int, array{personil_id: int, tanggal: string, waktu_sholat: string, jenis_tugas: string, status_konfirmasi: string}>
     */
    public function generateAdzanKajian(array $tanggalList, int $periodeWfoId): array
    {
        // 1. Hitungan historis awal — sekali query
        $counter = JadwalAdzanKitab::selectRaw('personil_id, COUNT(*) as total')
            ->groupBy('personil_id')
            ->pluck('total', 'personil_id')
            ->toArray();

        $hasil = [];

        foreach ($tanggalList as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);
            $kandidat = $this->ambilPersonilWfo($periodeWfoId, $namaHari, 'laki-laki');

            if ($kandidat->isEmpty()) {
                continue;
            }

            $slots = $this->tentukanSlotAdzan($tanggal);

            foreach ($slots as $slot) {
                // Pool per-slot: reset untuk tiap slot baru
                $poolSlot = $kandidat->values();

                // Tiap slot = 2 tugas: adzan + kajian
                foreach (['adzan', 'kajian'] as $jenis) {
                    // Kalau pool slot habis, isi ulang (GEN-06: duplikasi terbatas)
                    if ($poolSlot->isEmpty()) {
                        $poolSlot = $kandidat->values();
                    }

                    $terpilih = $this->pilihKandidat($poolSlot, $counter);

                    if (! $terpilih) {
                        continue;
                    }

                    $hasil[] = [
                        'personil_id' => $terpilih->id,
                        'tanggal' => $tanggal->toDateString(),
                        'waktu_sholat' => $slot,
                        'jenis_tugas' => $jenis,
                        'status_konfirmasi' => 'menunggu',
                    ];

                    // Increment in-memory supaya rotasi adil dalam 1 batch
                    $counter[$terpilih->id] = ($counter[$terpilih->id] ?? 0) + 1;

                    // GEN-05: hapus dari pool slot ini supaya tidak dapat adzan+kajian di slot sama
                    $poolSlot = $poolSlot->reject(fn ($p) => $p->id === $terpilih->id)->values();
                }
            }
        }

        return $hasil;
    }

    // ── Generate Jadwal Briefing ──────────────────────────────────────────────

    /**
     * Generate jadwal briefing untuk array tanggal.
     * Setiap tim WFO hari itu mengirim 1 perwakilan per sesi (pagi + sore).
     *
     * @param  Carbon[]  $tanggalList
     * @return array<int, array{tim_id: int, personil_id: int, tanggal: string, sesi: string, status_konfirmasi: string}>
     */
    public function generateBriefing(array $tanggalList, int $periodeWfoId): array
    {
        // Counter per personil di dalam tim — scope per tim
        // Format: [tim_id => [personil_id => count]]
        $counterPerTim = [];

        $baseCount = JadwalBriefing::selectRaw('personil_id, COUNT(*) as total')
            ->groupBy('personil_id')
            ->pluck('total', 'personil_id')
            ->toArray();

        $hasil = [];

        foreach ($tanggalList as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);

            // Tim yang WFO hari ini
            $timIds = JadwalWfo::where('periode_wfo_id', $periodeWfoId)
                ->where('hari', $namaHari)
                ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at')) // Filter tim active dan tidak deleted
                ->pluck('tim_id');

            foreach ($timIds as $timId) {
                // Inisialisasi counter per tim kalau belum ada
                if (! isset($counterPerTim[$timId])) {
                    $counterPerTim[$timId] = $baseCount;
                }

                // Kandidat: personil aktif dari tim ini
                $kandidat = Personil::where('tim_id', $timId)
                    ->where('status', 'aktif')
                    ->get();

                if ($kandidat->isEmpty()) {
                    continue;
                }

                // PERBAIKAN: Pilih perwakilan briefing SEKALI untuk Pagi & Sore
                // (Tim yang sama untuk kedua sesi, sesuai real-life implementation)
                $perwakilanBriefing = $this->pilihKandidat($kandidat, $counterPerTim[$timId]);

                if (! $perwakilanBriefing) {
                    continue;
                }

                // Increment counter untuk perwakilan (hanya 1x, karena dia handle Pagi & Sore)
                $counterPerTim[$timId][$perwakilanBriefing->id] =
                    ($counterPerTim[$timId][$perwakilanBriefing->id] ?? 0) + 1;

                foreach (['pagi', 'sore'] as $sesi) {
                    $hasil[] = [
                        'tim_id' => $timId,
                        'personil_id' => $perwakilanBriefing->id,
                        'tanggal' => $tanggal->toDateString(),
                        'sesi' => $sesi,
                        'status_konfirmasi' => 'siap',
                    ];
                }
            }
        }

        return $hasil;
    }

    // ── Tentukan Notulensi dari Perwakilan Briefing ───────────────────────────

    /**
     * Pilih 1 notulensi per tanggal+sesi dari perwakilan briefing yang sudah ada.
     * LRA-based: personil yang paling jarang jadi notulen diprioritaskan.
     *
     * @param  array  $hasilBriefing  Output dari generateBriefing()
     * @return array<int, int> [index_hasil_briefing => 1 (flag is_notulen)]
     */
    public function tentukanNotulen(array $hasilBriefing): array
    {
        // FASE 4.1: Counter historis last 30 days untuk relevance
        $thirtyDaysAgo = now()->subDays(30);
        $counter = JadwalBriefing::where('is_notulen', true)
            ->where('tanggal', '>=', $thirtyDaysAgo)
            ->selectRaw('personil_id, COUNT(*) as total')
            ->groupBy('personil_id')
            ->pluck('total', 'personil_id')
            ->toArray();

        // Get last_notulen_date for tiebreaker
        $lastNotulenDates = Personil::whereNotNull('last_notulen_date')
            ->pluck('last_notulen_date', 'id')
            ->toArray();

        // Group hasil briefing by tanggal+sesi
        $grouped = collect($hasilBriefing)
            ->groupBy(fn ($row) => $row['tanggal'].'_'.$row['sesi']);

        $notulenIndex = [];

        foreach ($grouped as $key => $rows) {
            // Ambil personil_id dari rows
            $personilIds = collect($rows)->pluck('personil_id')->toArray();

            // Pilih personil dengan LRA: count → last_date → id
            $terpilihId = collect($personilIds)
                ->sortBy(function ($pid) use ($counter, $lastNotulenDates) {
                    $count = $counter[$pid] ?? 0;
                    $lastDate = $lastNotulenDates[$pid] ?? '1970-01-01';

                    return [$count, $lastDate, $pid];
                })
                ->first();

            // Cari index di $hasilBriefing original
            foreach ($hasilBriefing as $idx => $row) {
                if ($row['personil_id'] === $terpilihId && $row['tanggal'] === $rows[0]['tanggal'] && $row['sesi'] === $rows[0]['sesi']) {
                    $notulenIndex[$idx] = 1; // Mark as notulen
                    $counter[$terpilihId] = ($counter[$terpilihId] ?? 0) + 1; // Increment counter

                    // Update last_notulen_date
                    Personil::where('id', $terpilihId)->update([
                        'last_notulen_date' => $rows[0]['tanggal'],
                    ]);

                    break;
                }
            }
        }

        return $notulenIndex;
    }

    /**
     * FASE 4.3: Tentukan Moderator & Doa dari perwakilan briefing (LRA).
     * Ensure no duplicate assignment across roles.
     *
     * @param  array  $hasilBriefing  From generateBriefing()
     * @param  array  $notulenIndex  Already assigned notulen (to exclude)
     * @return array{moderator: array<int, int>, doa: array<int, int>}
     */
    /**
     * Tentukan moderator & doa dengan LRA + cross-sesi diversity.
     *
     * PHASE 3: Ensure same personil tidak dapat role yang sama di pagi & sore.
     * Example: Budi Notulensi Pagi → Budi cannot be Notulensi Sore (but can be Moderator/Doa Sore).
     */
    public function tentukanModeratorDoa(array $hasilBriefing, array $notulenIndex): array
    {
        // Group by tanggal (untuk enforce cross-sesi diversity)
        $grouped = collect($hasilBriefing)->groupBy('tanggal');

        $moderatorIndex = [];
        $doaIndex = [];

        foreach ($grouped as $tanggal => $rowsPerTanggal) {
            // Separate by sesi
            $rowsPagi = $rowsPerTanggal->where('sesi', 'pagi')->values();
            $rowsSore = $rowsPerTanggal->where('sesi', 'sore')->values();

            // Assign roles untuk PAGI first (standard LRA)
            $rolesPagi = $this->assignRolesForSesi($rowsPagi->toArray(), $hasilBriefing, $notulenIndex, []);

            // Merge rolesPagi ke index
            foreach ($rolesPagi['moderator'] as $idx => $flag) {
                $moderatorIndex[$idx] = $flag;
            }
            foreach ($rolesPagi['doa'] as $idx => $flag) {
                $doaIndex[$idx] = $flag;
            }

            // Build exclude list dari Pagi (personil_id yang sudah punya role)
            $excludeRoles = ['notulen' => [], 'moderator' => [], 'doa' => []];

            foreach ($rowsPagi as $row) {
                $personilId = $row['personil_id'];
                $originalIdx = array_search($row, $hasilBriefing, true);

                // Check if personil ini punya role di Pagi
                if (isset($notulenIndex[$originalIdx])) {
                    $excludeRoles['notulen'][] = $personilId;
                }
                if (isset($rolesPagi['moderator'][$originalIdx])) {
                    $excludeRoles['moderator'][] = $personilId;
                }
                if (isset($rolesPagi['doa'][$originalIdx])) {
                    $excludeRoles['doa'][] = $personilId;
                }
            }

            // Assign roles untuk SORE (exclude roles dari Pagi)
            $rolesSore = $this->assignRolesForSesi($rowsSore->toArray(), $hasilBriefing, $notulenIndex, $excludeRoles);

            // Merge rolesSore ke index
            foreach ($rolesSore['moderator'] as $idx => $flag) {
                $moderatorIndex[$idx] = $flag;
            }
            foreach ($rolesSore['doa'] as $idx => $flag) {
                $doaIndex[$idx] = $flag;
            }
        }

        return [
            'moderator' => $moderatorIndex,
            'doa' => $doaIndex,
        ];
    }

    /**
     * Assign roles untuk 1 sesi (Pagi atau Sore).
     *
     * @param  array  $rows  Array of rows untuk sesi ini
     * @param  array  $hasilBriefing  Original full array (for index lookup)
     * @param  array  $notulenIndex  Index of assigned notulen
     * @param  array  $excludeRoles  ['notulen' => [personil_ids], 'moderator' => [...], 'doa' => [...]]
     * @return array ['moderator' => [idx => 1], 'doa' => [idx => 1]]
     */
    private function assignRolesForSesi(array $rows, array $hasilBriefing, array $notulenIndex, array $excludeRoles = []): array
    {
        if (empty($rows)) {
            return ['moderator' => [], 'doa' => []];
        }

        $thirtyDaysAgo = now()->subDays(30);

        // Counter untuk moderator
        $counterModerator = JadwalBriefing::whereNotNull('moderator_id')
            ->where('tanggal', '>=', $thirtyDaysAgo)
            ->selectRaw('moderator_id as personil_id, COUNT(*) as total')
            ->groupBy('moderator_id')
            ->pluck('total', 'personil_id')
            ->toArray();

        // Counter untuk doa
        $counterDoa = JadwalBriefing::whereNotNull('doa_id')
            ->where('tanggal', '>=', $thirtyDaysAgo)
            ->selectRaw('doa_id as personil_id, COUNT(*) as total')
            ->groupBy('doa_id')
            ->pluck('total', 'personil_id')
            ->toArray();

        // Get last assigned dates
        $lastModeratorDates = Personil::whereNotNull('last_moderator_date')
            ->pluck('last_moderator_date', 'id')
            ->toArray();

        $lastDoaDates = Personil::whereNotNull('last_doa_date')
            ->pluck('last_doa_date', 'id')
            ->toArray();

        $personilIds = collect($rows)->pluck('personil_id')->toArray();

        // Find notulen yang assigned di sesi ini
        $assignedNotulen = null;
        foreach ($rows as $row) {
            $originalIdx = array_search($row, $hasilBriefing);
            if ($originalIdx !== false && isset($notulenIndex[$originalIdx])) {
                $assignedNotulen = $row['personil_id'];
                break;
            }
        }

        $moderatorIndex = [];
        $doaIndex = [];

        // Assign moderator (exclude notulen + exclude dari excludeRoles)
        $excludedForModerator = array_merge(
            [$assignedNotulen],
            $excludeRoles['notulen'] ?? [],
            $excludeRoles['moderator'] ?? []
        );
        $availableForModerator = array_diff($personilIds, $excludedForModerator);

        if (! empty($availableForModerator)) {
            $terpilihModerator = collect($availableForModerator)
                ->sortBy(function ($pid) use ($counterModerator, $lastModeratorDates) {
                    return [
                        $counterModerator[$pid] ?? 0,
                        $lastModeratorDates[$pid] ?? '1970-01-01',
                        $pid,
                    ];
                })
                ->first();

            // Find index in original array
            foreach ($hasilBriefing as $idx => $row) {
                if ($row['personil_id'] === $terpilihModerator
                    && $row['tanggal'] === $rows[0]['tanggal']
                    && $row['sesi'] === $rows[0]['sesi']) {
                    $moderatorIndex[$idx] = 1;
                    $counterModerator[$terpilihModerator] = ($counterModerator[$terpilihModerator] ?? 0) + 1;

                    // Update last_moderator_date
                    Personil::where('id', $terpilihModerator)->update([
                        'last_moderator_date' => $rows[0]['tanggal'],
                    ]);

                    break;
                }
            }

            // Assign doa (exclude notulen + moderator + exclude dari excludeRoles)
            $excludedForDoa = array_merge(
                [$assignedNotulen, $terpilihModerator],
                $excludeRoles['notulen'] ?? [],
                $excludeRoles['moderator'] ?? [],
                $excludeRoles['doa'] ?? []
            );
            $availableForDoa = array_diff($personilIds, $excludedForDoa);

            if (! empty($availableForDoa)) {
                $terpilihDoa = collect($availableForDoa)
                    ->sortBy(function ($pid) use ($counterDoa, $lastDoaDates) {
                        return [
                            $counterDoa[$pid] ?? 0,
                            $lastDoaDates[$pid] ?? '1970-01-01',
                            $pid,
                        ];
                    })
                    ->first();

                // Find index in original array
                foreach ($hasilBriefing as $idx => $row) {
                    if ($row['personil_id'] === $terpilihDoa
                        && $row['tanggal'] === $rows[0]['tanggal']
                        && $row['sesi'] === $rows[0]['sesi']) {
                        $doaIndex[$idx] = 1;
                        $counterDoa[$terpilihDoa] = ($counterDoa[$terpilihDoa] ?? 0) + 1;

                        // Update last_doa_date
                        Personil::where('id', $terpilihDoa)->update([
                            'last_doa_date' => $rows[0]['tanggal'],
                        ]);

                        break;
                    }
                }
            }
        }

        return [
            'moderator' => $moderatorIndex,
            'doa' => $doaIndex,
        ];
    }

    // ── Generate Alokasi Ruangan ──────────────────────────────────────────────

    /**
     * FASE 4.4 - Task #2: Calculate expected attendance for a tim on a specific date.
     *
     * Returns count of active personil in the tim.
     * Used for capacity-based room allocation.
     *
     * @return int Number of expected attendees (active personil)
     */
    public function hitungExpectedAttendance(int $timId): int
    {
        return Personil::where('tim_id', $timId)
            ->where('status', 'aktif')
            ->count();
    }

    /**
     * Kembalikan tanggal representatif pertama untuk masing-masing hari Senin-Jumat
     * yang benar-benar jatuh di dalam rentang [tanggal_mulai, tanggal_selesai] periode.
     *
     * @return array<string, string|null>
     */
    public function getRepresentativeWeekDates(PeriodeWfo $periode): array
    {
        $result = array_fill_keys(self::HARI_KERJA, null);

        if (! $periode->tanggal_mulai || ! $periode->tanggal_selesai) {
            return $result;
        }

        $cur = Carbon::parse($periode->tanggal_mulai)->startOfDay();
        $end = Carbon::parse($periode->tanggal_selesai)->startOfDay();
        $filled = 0;

        while ($cur->lte($end) && $filled < count(self::HARI_KERJA)) {
            $hari = self::ISO_TO_HARI[$cur->dayOfWeekIso] ?? null;
            if ($hari !== null && $result[$hari] === null) {
                $result[$hari] = $cur->toDateString();
                $filled++;
            }
            $cur->addDay();
        }

        return $result;
    }

    /**
     * Kembalikan semua tanggal Y-m-d dalam periode untuk hari kerja ISO tertentu (1=Senin..5=Jumat).
     *
     * @return array<int, string>
     */
    public function getDatesForDayOfWeek(PeriodeWfo $periode, int $dayOfWeekIso): array
    {
        if ($dayOfWeekIso < 1 || $dayOfWeekIso > 5 || ! $periode->tanggal_mulai || ! $periode->tanggal_selesai) {
            return [];
        }

        $dates = [];
        $cur = Carbon::parse($periode->tanggal_mulai)->startOfDay();
        $end = Carbon::parse($periode->tanggal_selesai)->startOfDay();

        while ($cur->lte($end)) {
            if ($cur->dayOfWeekIso === $dayOfWeekIso) {
                $dates[] = $cur->toDateString();
            }
            $cur->addDay();
        }

        return $dates;
    }

    /**
     * Cek apakah sebuah tanggal berada di dalam rentang inklusif periode aktif.
     */
    public function isDateInPeriode(PeriodeWfo $periode, CarbonInterface|string $date): bool
    {
        if (! $periode->tanggal_mulai || ! $periode->tanggal_selesai) {
            return false;
        }

        $target = $date instanceof CarbonInterface
            ? Carbon::parse($date->toDateString())->startOfDay()
            : Carbon::parse($date)->startOfDay();

        $start = Carbon::parse($periode->tanggal_mulai)->startOfDay();
        $end = Carbon::parse($periode->tanggal_selesai)->startOfDay();

        return $target->betweenIncluded($start, $end);
    }

    /**
     * Generate alokasi ruangan otomatis untuk array tanggal.
     *
     * FASE 4.4 ENHANCEMENT: Considers room capacity vs expected attendance.
     * Allocates rooms where kapasitas >= expected attendance when possible.
     *
     * LRA per ruangan, scope per tim — ruangan paling jarang dipakai tim itu.
     *
     * @param  Carbon[]  $tanggalList
     * @return array<int, array{tim_id: int, ruangan_id: int, tanggal: string, expected_attendance: int}>
     */
    public function generateAlokasiRuangan(array $tanggalList, int $periodeWfoId): array
    {
        if (empty($tanggalList)) {
            return [];
        }

        // Counter: [tim_id => [ruangan_id => count]]
        $counterPerTim = [];

        // Ambil hitungan awal per tim-ruangan
        $baseCount = AlokasiRuangan::selectRaw('tim_id, ruangan_id, COUNT(*) as total')
            ->groupBy('tim_id', 'ruangan_id')
            ->get()
            ->groupBy('tim_id')
            ->map(fn ($rows) => $rows->pluck('total', 'ruangan_id')->toArray())
            ->toArray();

        $ruangans = Ruangan::where('status', 'tersedia')->orderBy('id')->get();

        if ($ruangans->isEmpty()) {
            return [];
        }

        // 1. Tentukan tanggal unik untuk siklus 1 minggu pertama (Senin - Jumat)
        $seenDays = [];
        $firstWeekDates = [];
        foreach ($tanggalList as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);
            if (! isset($seenDays[$namaHari]) && in_array($namaHari, self::HARI_KERJA, true)) {
                $seenDays[$namaHari] = true;
                $firstWeekDates[] = $tanggal;
            }
        }

        // 2. Generate alokasi untuk 1 minggu pola
        $dayPatternMap = [];
        foreach ($firstWeekDates as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);

            $timIds = JadwalWfo::where('periode_wfo_id', $periodeWfoId)
                ->where('hari', $namaHari)
                ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at'))
                ->pluck('tim_id');

            // Track capacity used & team count per room for this day
            $ruanganCapacityUsed = [];
            $ruanganTeamCount = [];

            foreach ($timIds as $timId) {
                if (! isset($counterPerTim[$timId])) {
                    $counterPerTim[$timId] = $baseCount[$timId] ?? [];
                }

                $expectedAttendance = $this->hitungExpectedAttendance($timId);

                $ruanganTerpilih = $this->pilihRuangan(
                    $ruangans,
                    $counterPerTim[$timId],
                    $ruanganCapacityUsed,
                    $ruanganTeamCount,
                    $expectedAttendance
                );

                if (! $ruanganTerpilih) {
                    continue;
                }

                $dayPatternMap[$namaHari][] = [
                    'tim_id' => $timId,
                    'ruangan_id' => $ruanganTerpilih->id,
                    'expected_attendance' => $expectedAttendance,
                ];

                $counterPerTim[$timId][$ruanganTerpilih->id] =
                    ($counterPerTim[$timId][$ruanganTerpilih->id] ?? 0) + 1;

                // Accumulate capacity used & team count for the room
                $ruanganCapacityUsed[$ruanganTerpilih->id] = ($ruanganCapacityUsed[$ruanganTerpilih->id] ?? 0) + $expectedAttendance;
                $ruanganTeamCount[$ruanganTerpilih->id] = ($ruanganTeamCount[$ruanganTerpilih->id] ?? 0) + 1;
            }
        }

        // 3. Ulangi pola 1 minggu tersebut ke SEMUA tanggal dalam periode
        $hasil = [];
        foreach ($tanggalList as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);
            if (! isset($dayPatternMap[$namaHari])) {
                continue;
            }

            foreach ($dayPatternMap[$namaHari] as $item) {
                $hasil[] = [
                    'tim_id' => $item['tim_id'],
                    'ruangan_id' => $item['ruangan_id'],
                    'tanggal' => $tanggal->toDateString(),
                    'expected_attendance' => $item['expected_attendance'],
                ];
            }
        }

        return $hasil;
    }

    /**
     * Generate alokasi ruangan otomatis dengan strategi Best Fit Decreasing (4-Tier + MAX_TIM_PER_RUANGAN).
     * Tidak pernah membuang tim meskipun melebihi kapasitas ruangan terbesar.
     *
     * @param  Carbon[]  $tanggalList
     * @return array<int, array{tim_id: int, ruangan_id: int, tanggal: string, expected_attendance: int}>
     */
    public function generateAlokasiRuanganBestFit(array $tanggalList, int $periodeWfoId): array
    {
        if (empty($tanggalList)) {
            return [];
        }

        $ruangans = Ruangan::where('status', 'tersedia')
            ->orderBy('kapasitas')
            ->orderBy('id')
            ->get();

        if ($ruangans->isEmpty()) {
            return [];
        }

        $seenDays = [];
        $firstWeekDates = [];
        foreach ($tanggalList as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);
            if (! isset($seenDays[$namaHari]) && in_array($namaHari, self::HARI_KERJA, true)) {
                $seenDays[$namaHari] = true;
                $firstWeekDates[] = $tanggal;
            }
        }

        $dayPatternMap = [];
        foreach ($firstWeekDates as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);

            $timIds = JadwalWfo::where('periode_wfo_id', $periodeWfoId)
                ->where('hari', $namaHari)
                ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at'))
                ->pluck('tim_id');

            // Urutkan tim berdasarkan personil aktif terbanyak (Best Fit Decreasing)
            $timWithSize = $timIds->map(fn (int $timId): array => [
                'tim_id' => $timId,
                'attendance' => $this->hitungExpectedAttendance($timId),
            ])->sortByDesc('attendance')->values();

            $ruanganCapacityUsed = [];
            $ruanganTeamCount = [];

            foreach ($timWithSize as $entry) {
                $timId = $entry['tim_id'];
                $attendance = $entry['attendance'];

                $candidates = $ruangans->map(function (Ruangan $r) use ($ruanganCapacityUsed, $ruanganTeamCount): array {
                    $used = $ruanganCapacityUsed[$r->id] ?? 0;
                    $teams = $ruanganTeamCount[$r->id] ?? 0;

                    return [
                        'ruangan' => $r,
                        'sisa' => $r->kapasitas - $used,
                        'teams' => $teams,
                    ];
                });

                // Tier 1: Kosong & muat -> waste terkecil
                $picked = $candidates
                    ->filter(fn (array $c): bool => $c['teams'] === 0 && $c['sisa'] >= $attendance)
                    ->sortBy(fn (array $c): array => [$c['sisa'] - $attendance, $c['ruangan']->id])
                    ->first();

                // Tier 2: Berbagi (< MAX_TIM_PER_RUANGAN) & muat -> waste terkecil
                if (! $picked) {
                    $picked = $candidates
                        ->filter(fn (array $c): bool => $c['teams'] > 0 && $c['teams'] < self::MAX_TIM_PER_RUANGAN && $c['sisa'] >= $attendance)
                        ->sortBy(fn (array $c): array => [$c['sisa'] - $attendance, $c['ruangan']->id])
                        ->first();
                }

                // Tier 3: Fallback < MAX_TIM_PER_RUANGAN -> defisit terkecil (sisa terbesar)
                if (! $picked) {
                    $picked = $candidates
                        ->filter(fn (array $c): bool => $c['teams'] < self::MAX_TIM_PER_RUANGAN)
                        ->sortBy(fn (array $c): array => [-$c['sisa'], $c['teams'], $c['ruangan']->id])
                        ->first();
                }

                // Tier 4: Extreme overflow fallback -> tim tersedikit, sisa terbesar
                if (! $picked) {
                    $picked = $candidates
                        ->sortBy(fn (array $c): array => [$c['teams'], -$c['sisa'], $c['ruangan']->id])
                        ->first();
                }

                /** @var Ruangan $ruanganTerpilih */
                $ruanganTerpilih = $picked['ruangan'];

                $dayPatternMap[$namaHari][] = [
                    'tim_id' => $timId,
                    'ruangan_id' => $ruanganTerpilih->id,
                    'expected_attendance' => $attendance,
                ];

                $ruanganCapacityUsed[$ruanganTerpilih->id] = ($ruanganCapacityUsed[$ruanganTerpilih->id] ?? 0) + $attendance;
                $ruanganTeamCount[$ruanganTerpilih->id] = ($ruanganTeamCount[$ruanganTerpilih->id] ?? 0) + 1;
            }
        }

        $hasil = [];
        foreach ($tanggalList as $tanggal) {
            $namaHari = $this->namaHariIndonesia($tanggal);
            if (! isset($dayPatternMap[$namaHari])) {
                continue;
            }

            foreach ($dayPatternMap[$namaHari] as $item) {
                $hasil[] = [
                    'tim_id' => $item['tim_id'],
                    'ruangan_id' => $item['ruangan_id'],
                    'tanggal' => $tanggal->toDateString(),
                    'expected_attendance' => $item['expected_attendance'],
                ];
            }
        }

        return $hasil;
    }

    /**
     * Pilih 1 ruangan optimal untuk sebuah tim pada SATU tanggal representatif
     * (menghindari bug akumulasi SUM kapasitas lintas seluruh minggu).
     */
    public function pilihRuanganUntukSatuHari(string $tanggal, int $expectedAttendance, ?int $excludeTimId = null): ?Ruangan
    {
        $ruangans = Ruangan::where('status', 'tersedia')->orderBy('id')->get();
        if ($ruangans->isEmpty()) {
            return null;
        }

        $existing = AlokasiRuangan::forDate($tanggal)
            ->when($excludeTimId !== null, fn ($q) => $q->where('tim_id', '!=', $excludeTimId))
            ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at'))
            ->get();

        $ruanganCapacityUsed = [];
        $ruanganTeamCount = [];

        foreach ($existing as $alloc) {
            $attendance = $alloc->expected_attendance > 0
                ? (int) $alloc->expected_attendance
                : $this->hitungExpectedAttendance($alloc->tim_id);
            $ruanganCapacityUsed[$alloc->ruangan_id] = ($ruanganCapacityUsed[$alloc->ruangan_id] ?? 0) + $attendance;
            $ruanganTeamCount[$alloc->ruangan_id] = ($ruanganTeamCount[$alloc->ruangan_id] ?? 0) + 1;
        }

        return $this->pilihRuangan($ruangans, [], $ruanganCapacityUsed, $ruanganTeamCount, $expectedAttendance);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Ambil personil aktif dari tim yang WFO pada hari tertentu.
     *
     * @return Collection<int, Personil>
     */
    public function ambilPersonilWfo(int $periodeWfoId, string $namaHari, ?string $jenisKelamin = null): Collection
    {
        $timIds = JadwalWfo::where('periode_wfo_id', $periodeWfoId)
            ->where('hari', $namaHari)
            ->whereHas('tim', fn ($q) => $q->where('status', 'active')->whereNull('deleted_at')) // Filter tim active dan tidak deleted
            ->pluck('tim_id');

        return Personil::whereIn('tim_id', $timIds)
            ->where('status', 'aktif')
            ->when($jenisKelamin, fn ($q) => $q->where('jenis_kelamin', $jenisKelamin))
            ->get();
    }

    /**
     * Pilih kandidat dengan counter terkecil.
     * Tie-breaker: shuffle sebelum sort (§6.3).
     *
     * @param  Collection<int, Personil>  $kandidat
     * @param  array<int, int>  $counter  [personil_id => count]
     */
    public function pilihKandidat(Collection $kandidat, array $counter): ?Personil
    {
        if ($kandidat->isEmpty()) {
            return null;
        }

        // Shuffle dulu untuk tie-breaker yang adil
        $shuffled = $kandidat->shuffle();

        return $shuffled
            ->sortBy(fn ($p) => $counter[$p->id] ?? 0)
            ->first();
    }

    /**
     * Pilih ruangan Fair/LRA dengan aturan 4-Tier & batas MAX_TIM_PER_RUANGAN.
     *
     * @param  Collection<int, Ruangan>  $ruangans
     * @param  array<int, int>  $counter
     * @param  array<int, int>  $ruanganCapacityUsed
     * @param  array<int, int>  $ruanganTeamCount
     */
    private function pilihRuangan(
        Collection $ruangans,
        array $counter,
        array $ruanganCapacityUsed,
        array $ruanganTeamCount,
        int $expectedAttendance = 0
    ): ?Ruangan {
        if ($ruangans->isEmpty()) {
            return null;
        }

        $candidates = $ruangans->map(function (Ruangan $r) use ($ruanganCapacityUsed, $ruanganTeamCount): array {
            $used = $ruanganCapacityUsed[$r->id] ?? 0;
            $teams = $ruanganTeamCount[$r->id] ?? 0;

            return [
                'ruangan' => $r,
                'sisa' => $r->kapasitas - $used,
                'teams' => $teams,
            ];
        });

        // Tier 1: Ruangan kosong (0 tim) & kapasitas cukup
        $tier1 = $candidates->filter(
            fn (array $c): bool => $c['teams'] === 0 && ($expectedAttendance === 0 || $c['sisa'] >= $expectedAttendance)
        );
        if ($tier1->isNotEmpty()) {
            return $tier1->shuffle()
                ->sortBy(fn (array $c): int => $counter[$c['ruangan']->id] ?? 0)
                ->first()['ruangan'];
        }

        // Tier 2: Ruangan terisi < MAX_TIM_PER_RUANGAN & sisa kapasitas cukup
        $tier2 = $candidates->filter(
            fn (array $c): bool => $c['teams'] > 0
                && $c['teams'] < self::MAX_TIM_PER_RUANGAN
                && ($expectedAttendance === 0 || $c['sisa'] >= $expectedAttendance)
        );
        if ($tier2->isNotEmpty()) {
            return $tier2->shuffle()
                ->sortBy(fn (array $c): int => $counter[$c['ruangan']->id] ?? 0)
                ->first()['ruangan'];
        }

        // Tier 3: Best-effort fallback di antara ruangan yang masih < MAX_TIM_PER_RUANGAN
        $tier3 = $candidates->filter(fn (array $c): bool => $c['teams'] < self::MAX_TIM_PER_RUANGAN);
        if ($tier3->isNotEmpty()) {
            return $tier3->sortBy(fn (array $c): array => [
                -$c['sisa'],
                $c['teams'],
                $counter[$c['ruangan']->id] ?? 0,
                $c['ruangan']->id,
            ])->first()['ruangan'];
        }

        // Tier 4: Extreme overflow fallback jika semua ruangan sudah >= MAX_TIM_PER_RUANGAN
        return $candidates->sortBy(fn (array $c): array => [
            $c['teams'],
            -$c['sisa'],
            $counter[$c['ruangan']->id] ?? 0,
            $c['ruangan']->id,
        ])->first()['ruangan'];
    }

    /**
     * Konversi Carbon ke nama hari Indonesia lowercase (sesuai enum jadwal_wfo).
     */
    public function namaHariIndonesia(Carbon $tanggal): string
    {
        return self::ISO_TO_HARI[$tanggal->dayOfWeekIso] ?? '';
    }

    /**
     * Expand rentang tanggal menjadi array Carbon, skip hari Minggu.
     *
     * @return Carbon[]
     */
    public function expandTanggal(Carbon $mulai, Carbon $selesai): array
    {
        $list = [];
        $current = $mulai->copy();

        while ($current->lte($selesai)) {
            if (! in_array($current->dayOfWeekIso, [6, 7])) { // bukan Sabtu dan Minggu
                $list[] = $current->copy();
            }
            $current->addDay();
        }

        return $list;
    }
}
