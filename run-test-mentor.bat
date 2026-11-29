@echAo off
title Giliran - Black-Box Test (Asked Fix: Alokasi Ruangan)
cd /d "%~dp0"

echo ======================================================================
echo   GILIRAN - Automated Black-Box Test (ASKED FIX)
echo   Cakupan : Alokasi Ruangan Admin ^& User Tim (6 Skenario)
echo   Mode    : Layar Penuh + Kursor di Atas Modal + Spotlight Step-by-Step
echo   Database: SQLite Terisolasi (MySQL lokal 100%% AMAN)
echo ======================================================================
echo.
echo [1/2] Membuka Chrome layar penuh (ketuk kartu / Spasi / Enter di jeda)...
call npm run test:e2e:asked-fix
set TEST_EXIT=%ERRORLEVEL%

echo.
echo [2/2] Selesai! Video rekaman ada di folder test-results\
echo       Membuka laporan HTML Playwright...
call npm run test:e2e:report

exit /b %TEST_EXIT%
