import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public');
const sqlitePath = path.join(rootDir, 'database', 'e2e-testing.sqlite');
const snapshotPath = path.join(rootDir, 'database', 'e2e-testing.snapshot.sqlite');
const hotPath = path.join(publicDir, 'hot');
const hotBackupPath = path.join(rootDir, 'storage', 'framework', 'e2e-hot.bak');
const pidFilePath = path.join(rootDir, 'storage', 'framework', 'e2e-server.pid');
const manifestPath = path.join(publicDir, 'build', 'manifest.json');
const routerScript = path.join(rootDir, 'vendor', 'laravel', 'framework', 'src', 'Illuminate', 'Foundation', 'resources', 'server.php');
const port = process.env.E2E_PORT || '8019';

// Bersihkan sisa proses php -S E2E sebelumnya jika jendela .bat sempat ditutup paksa (tombol X)
if (fs.existsSync(pidFilePath)) {
    const prevPid = Number(fs.readFileSync(pidFilePath, 'utf8').trim());
    if (Number.isInteger(prevPid) && prevPid > 0) {
        try {
            process.kill(prevPid);
        } catch {
            // proses lama sudah mati
        }
    }
    try {
        fs.rmSync(pidFilePath, { force: true });
    } catch {
        // ignore
    }
}

function isUrlReachable(rawUrl) {
    return new Promise((resolve) => {
        try {
            const parsed = new URL(rawUrl.trim());
            const socket = net.createConnection({
                host: parsed.hostname,
                port: Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80),
                timeout: 600,
            });
            socket.once('connect', () => {
                socket.destroy();
                resolve(true);
            });
            socket.once('timeout', () => {
                socket.destroy();
                resolve(false);
            });
            socket.once('error', () => {
                socket.destroy();
                resolve(false);
            });
        } catch {
            resolve(false);
        }
    });
}

let hidStaleHot = false;
if (fs.existsSync(hotPath)) {
    const hotUrl = fs.readFileSync(hotPath, 'utf8').trim();
    const alive = await isUrlReachable(hotUrl);
    if (!alive) {
        fs.renameSync(hotPath, hotBackupPath);
        hidStaleHot = true;
    }
}

const restoreHot = () => {
    if (hidStaleHot && fs.existsSync(hotBackupPath) && !fs.existsSync(hotPath)) {
        try {
            fs.renameSync(hotBackupPath, hotPath);
        } catch {
            // ignore restore errors on exit
        }
    }
};

if (!fs.existsSync(manifestPath) && !fs.existsSync(hotPath)) {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const build = spawnSync(npmCmd, ['run', 'build'], {
        cwd: rootDir,
        stdio: 'inherit',
        shell: process.platform === 'win32',
    });
    if (build.status !== 0) {
        restoreHot();
        process.exit(build.status ?? 1);
    }
}

if (!fs.existsSync(path.dirname(sqlitePath))) {
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
}
fs.writeFileSync(sqlitePath, '');

const e2eEnv = {
    ...process.env,
    APP_ENV: 'local',
    APP_DEBUG: 'false',
    APP_URL: `http://127.0.0.1:${port}`,
    BCRYPT_ROUNDS: '4',
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: sqlitePath,
    DB_URL: '',
    SESSION_DRIVER: 'file',
    CACHE_STORE: 'array',
    QUEUE_CONNECTION: 'sync',
    MAIL_MAILER: 'array',
};

const migrate = spawnSync(
    'php',
    ['artisan', 'migrate:fresh', '--force', '--seed', '--seeder=E2eBlackboxSeeder'],
    { cwd: rootDir, env: e2eEnv, stdio: 'inherit' },
);

if (migrate.status !== 0) {
    restoreHot();
    process.exit(migrate.status ?? 1);
}

// Simpan snapshot SQLite bersih untuk reset instan (~5ms) di setiap test
fs.copyFileSync(sqlitePath, snapshotPath);

const server = spawn('php', ['-S', `127.0.0.1:${port}`, routerScript], {
    cwd: publicDir,
    env: e2eEnv,
    stdio: 'inherit',
});

if (server.pid) {
    try {
        fs.writeFileSync(pidFilePath, String(server.pid));
    } catch {
        // ignore
    }
}

const cleanupPidFile = () => {
    try {
        fs.rmSync(pidFilePath, { force: true });
    } catch {
        // ignore
    }
};

const shutdown = () => {
    if (!server.killed) {
        server.kill();
    }
    cleanupPidFile();
    restoreHot();
};

process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
});
process.on('SIGTERM', () => {
    shutdown();
    process.exit(0);
});
process.on('exit', shutdown);

server.on('exit', (code) => {
    restoreHot();
    process.exit(code ?? 0);
});
