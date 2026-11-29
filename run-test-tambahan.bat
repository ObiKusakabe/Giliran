@echo off
title Giliran - Black-Box Test (Additional Fix: Fitur Pendukung)
cd /d "%~dp0"

echo ======================================================================
echo   GILIRAN - Automated Black-Box Test (ADDITIONAL FIX)
echo   Cakupan : Master Ruangan, Jadwal WFO, Generate Massal, Dashboard ^& PDF
echo   Mode    : Layar Penuh + Kursor di Atas Modal + Spotlight Step-by-Step
echo   Database: SQLite Terisolasi (MySQL lokal 100%% AMAN)
echo ======================================================================
echo.
echo [1/2] Membuka Chrome layar penuh (ketuk kartu / Spasi / Enter di jeda)...
call npm run test:e2e:additional-fix
set TEST_EXIT=%ERRORLEVEL%

echo.
echo [2/2] Selesai! Video rekaman ada di folder test-results\
echo       Membuka laporan HTML Playwright...
call npm run test:e2e:report

exit /b %TEST_EXIT%
