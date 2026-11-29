<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        DB::table('jadwal_wfo')->where('hari', 'sabtu')->delete();

        $driver = DB::getDriverName();
        $saturdayCondition = match ($driver) {
            'sqlite' => "CAST(strftime('%w', tanggal) AS INTEGER) = 6",
            'pgsql' => 'EXTRACT(DOW FROM tanggal) = 6',
            default => 'DAYOFWEEK(tanggal) = 7',
        };

        DB::table('jadwal_adzan_kitab')->whereRaw($saturdayCondition)->delete();
        DB::table('jadwal_briefing')->whereRaw($saturdayCondition)->delete();
        DB::table('alokasi_ruangan')->whereRaw($saturdayCondition)->delete();
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Cannot revert
    }
};
