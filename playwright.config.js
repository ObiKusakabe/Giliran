import { defineConfig } from '@playwright/test';

const port = process.env.E2E_PORT || '8019';
const isDemoMode = process.env.E2E_DEMO_MODE === '1';
const isWaitClick = process.env.E2E_WAIT_CLICK === '1';
const isMaximized = process.env.E2E_MAXIMIZED === '1';

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: false,
    workers: 1,
    retries: 0,
    // Di mode interaktif 'Ketuk untuk melanjutkan', matikan timeout agar penguji bebas membaca selama apapun
    timeout: isWaitClick ? 0 : (isDemoMode ? 240_000 : 90_000),
    expect: {
        timeout: 25_000,
    },
    reporter: [
        ['list'],
        ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ],
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        // Di mode tonton (--headed), pakai viewport: null + --start-maximized agar penuh pas monitor
        viewport: isMaximized ? null : { width: 1440, height: 900 },
        actionTimeout: 25_000,
        navigationTimeout: 60_000,
        video: isDemoMode ? 'on' : 'retain-on-failure',
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
        launchOptions: {
            args: isMaximized ? ['--start-maximized'] : [],
            slowMo: 0,
        },
    },
    webServer: {
        command: 'node scripts/e2e-server.mjs',
        url: `http://127.0.0.1:${port}/login`,
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
