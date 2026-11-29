import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const extraArgs = process.argv.slice(2);
const isWin = process.platform === 'win32';

function runSyncStep(command, args) {
    const res = isWin
        ? spawnSync('cmd.exe', ['/d', '/s', '/c', command, ...args], {
            cwd: rootDir,
            stdio: 'inherit',
        })
        : spawnSync(command, args, {
            cwd: rootDir,
            stdio: 'inherit',
        });

    if (res.status !== 0) {
        process.exit(res.status ?? 1);
    }
}

// 1. Pastikan package @playwright/test sudah terpasang (otomatis npm install sekali jika belum)
const playwrightPkg = path.join(rootDir, 'node_modules', '@playwright', 'test', 'package.json');
if (!fs.existsSync(playwrightPkg)) {
    console.log('\n[Setup 1/2] Memasang dependency npm termasuk Playwright (hanya sekali)...\n');
    runSyncStep('npm', ['install']);
}

// 2. Pastikan binary browser Chromium Playwright sudah tersedia (otomatis unduh sekali jika belum)
let chromiumReady = false;
try {
    const require = createRequire(path.join(rootDir, 'package.json'));
    const { chromium } = require('@playwright/test');
    const execPath = chromium.executablePath();
    chromiumReady = Boolean(execPath && fs.existsSync(execPath));
} catch {
    chromiumReady = false;
}

if (!chromiumReady) {
    console.log('\n[Setup 2/2] Mengunduh browser Chromium Playwright (hanya sekali pada run pertama)...\n');
    runSyncStep('npx', ['playwright', 'install', 'chromium']);
}

// 3. Jalankan Playwright dalam mode Guided Watch (Layar Penuh + Spotlight + Ketuk untuk Lanjut)
//    --max-failures=1 memastikan jika penguji menutup jendela Chrome (X) untuk membatalkan,
//    test langsung berhenti bersih tanpa membuka ulang Chrome untuk skenario berikutnya.
const pwArgs = ['playwright', 'test', '--headed', '--max-failures=1', ...extraArgs];
const child = isWin
    ? spawn('cmd.exe', ['/d', '/s', '/c', 'npx', ...pwArgs], {
        cwd: rootDir,
        stdio: 'inherit',
        env: {
            ...process.env,
            E2E_DEMO_MODE: '1',
            E2E_WAIT_CLICK: '1',
            E2E_MAXIMIZED: '1',
        },
    })
    : spawn('npx', pwArgs, {
        cwd: rootDir,
        stdio: 'inherit',
        env: {
            ...process.env,
            E2E_DEMO_MODE: '1',
            E2E_WAIT_CLICK: '1',
            E2E_MAXIMIZED: '1',
        },
    });

child.on('exit', (code) => {
    process.exit(code ?? 0);
});
