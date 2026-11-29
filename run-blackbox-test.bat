@echo off
title Giliran - Menu Automated Black-Box Browser Test
cd /d "%~dp0"

echo ======================================================================
echo   GILIRAN - Menu Automated Black-Box Browser Test (Playwright)
echo   Mode    : Layar Penuh + Kursor di Atas Modal + Spotlight Step-by-Step
echo   Database: SQLite Terisolasi (MySQL lokal 100%% AMAN)
echo ======================================================================
echo.
echo   [1] Asked Fix               (6 Skenario: Alokasi Ruangan Admin ^& User)
echo   [2] Additional Fix          (4 Skenario: Ruangan, WFO, Generate, PDF)
echo   [3] Jalankan Semua          (10 Skenario Lengkap)
echo   [0] Batal
echo.
set /p PILIH="Pilih mode test [1/2/3/0]: "

if "%PILIH%"=="1" (
    echo.
    echo Menjalankan Suite Asked Fix...
    call npm run test:e2e:asked-fix
) else if "%PILIH%"=="2" (
    echo.
    echo Menjalankan Suite Additional Fix...
    call npm run test:e2e:additional-fix
) else if "%PILIH%"=="3" (
    echo.
    echo Menjalankan Seluruh 10 Skenario...
    call npm run test:e2e:watch
) else (
    echo Dibatalkan.
    exit /b 0
)

set TEST_EXIT=%ERRORLEVEL%
echo.
echo Selesai! Membuka laporan HTML Playwright (video tersimpan di test-results\)...
call npm run test:e2e:report

exit /b %TEST_EXIT%
