import { expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const rootDir = process.cwd();
const sqlitePath = path.join(rootDir, 'database', 'e2e-testing.sqlite');
const snapshotPath = path.join(rootDir, 'database', 'e2e-testing.snapshot.sqlite');
const port = process.env.E2E_PORT || '8019';

/**
 * E2E_DEMO_MODE=1 : kursor panah smooth glide + UI editorial (dipakai di mode tonton/rekam).
 * E2E_WAIT_CLICK=1: kartu briefing & konfirmasi akhir menunggu ketukan user (atau Spasi/Enter).
 */
export const IS_DEMO_MODE = process.env.E2E_DEMO_MODE === '1';
export const IS_WAIT_CLICK = process.env.E2E_WAIT_CLICK === '1';

export const e2eEnv = {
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

const cursorPositions = new WeakMap();

function getCursorPos(page) {
    return cursorPositions.get(page) || { x: 160, y: 140 };
}

function setCursorPos(page, x, y) {
    cursorPositions.set(page, { x, y });
}

/**
 * Reset database SQLite E2E (setara RefreshDatabase, aman tidak menyentuh MySQL).
 */
export function resetE2eDatabase() {
    if (fs.existsSync(snapshotPath)) {
        fs.copyFileSync(snapshotPath, sqlitePath);
        for (const suffix of ['-wal', '-shm']) {
            if (fs.existsSync(`${sqlitePath}${suffix}`)) {
                fs.rmSync(`${sqlitePath}${suffix}`, { force: true });
            }
        }
        return;
    }

    const res = spawnSync(
        'php',
        ['artisan', 'migrate:fresh', '--force', '--seed', '--seeder=E2eBlackboxSeeder'],
        { cwd: rootDir, env: e2eEnv, encoding: 'utf8' },
    );

    if (res.status !== 0) {
        throw new Error(`Gagal reset database E2E:\n${res.stdout}\n${res.stderr}`);
    }
    fs.copyFileSync(sqlitePath, snapshotPath);
}

/**
 * Jalankan query/helper PHP singkat terhadap database SQLite E2E terisolasi.
 */
export function queryE2eJson(phpCode) {
    const script = `
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
$result = (function () { ${phpCode} })();
echo json_encode($result);
`;
    const res = spawnSync('php', ['-r', script], {
        cwd: rootDir,
        env: e2eEnv,
        encoding: 'utf8',
    });

    if (res.status !== 0) {
        throw new Error(`queryE2eJson gagal:\n${res.stdout}\n${res.stderr}`);
    }

    return JSON.parse(res.stdout.trim());
}

/**
 * Pasang overlay berbasis HTML Top-Layer Popover API (popover="manual") sehingga:
 * 1) Kursor panah SVG, ripple klik, spotlight & bar subtitle SELALU tampil DI ATAS <dialog> modal Flux.
 * 2) Kartu Briefing & Konfirmasi Akhir bergaya Light Editorial bersih (selaras brand Giliran #3B71CA).
 */
export async function installVisualCursor(page) {
    await page.addInitScript(() => {
        const safeShowPopover = (el) => {
            if (!el || !el.isConnected) return;
            try {
                if (typeof el.showPopover === 'function') {
                    if (el.matches(':popover-open')) {
                        el.hidePopover();
                    }
                    el.showPopover();
                }
            } catch {
                // ignore if popover not ready
            }
        };

        const safeHidePopover = (el) => {
            if (!el || !el.isConnected) return;
            try {
                if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
                    el.hidePopover();
                }
            } catch {
                // ignore
            }
        };

        // Promosikan ulang semua overlay aktif agar SELALU berada paling atas di Top Layer (di atas <dialog> Flux!)
        const promoteOverlaysToTop = () => {
            const spotlight = document.getElementById('e2e-spotlight-overlay');
            const highlight = document.getElementById('e2e-highlight-box');
            const subtitle = document.getElementById('e2e-subtitle-bar');
            const callout = document.getElementById('e2e-callout-card');
            const doneCard = document.getElementById('e2e-done-card');
            const stageBackdrop = document.getElementById('e2e-stage-backdrop');
            const rippleLayer = document.getElementById('e2e-ripple-layer');
            const cursor = document.getElementById('e2e-visual-cursor');

            if (spotlight && spotlight.dataset.active === '1') safeShowPopover(spotlight);
            if (highlight && highlight.dataset.active === '1') safeShowPopover(highlight);
            if (subtitle && subtitle.dataset.active === '1') safeShowPopover(subtitle);
            if (callout && callout.dataset.active === '1') safeShowPopover(callout);
            if (doneCard && doneCard.dataset.active === '1') safeShowPopover(doneCard);
            if (stageBackdrop && stageBackdrop.dataset.active === '1') safeShowPopover(stageBackdrop);
            if (rippleLayer) safeShowPopover(rippleLayer);
            if (cursor) safeShowPopover(cursor);
        };

        window.__e2ePromoteTopLayer = promoteOverlaysToTop;
        window.__e2eShowPopover = safeShowPopover;
        window.__e2eHidePopover = safeHidePopover;

        // Hook HTMLDialogElement.prototype.showModal & HTMLElement.prototype.showPopover
        // agar setiap modal <dialog> atau dropdown Flux dibuka, kursor langsung naik ke paling atas
        if (!window.__e2eDialogHooked && typeof HTMLDialogElement !== 'undefined') {
            window.__e2eDialogHooked = true;
            const origShowModal = HTMLDialogElement.prototype.showModal;
            HTMLDialogElement.prototype.showModal = function (...args) {
                const ret = origShowModal.apply(this, args);
                requestAnimationFrame(() => promoteOverlaysToTop());
                setTimeout(() => promoteOverlaysToTop(), 30);
                return ret;
            };
        }
        if (!window.__e2ePopoverHooked && typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function') {
            window.__e2ePopoverHooked = true;
            const origShowPopover = HTMLElement.prototype.showPopover;
            HTMLElement.prototype.showPopover = function (...args) {
                const ret = origShowPopover.apply(this, args);
                if (!this.id || !this.id.startsWith('e2e-')) {
                    requestAnimationFrame(() => promoteOverlaysToTop());
                }
                return ret;
            };
        }

        const mountOverlay = () => {
            if (document.getElementById('e2e-overlay-style')) return;

            const style = document.createElement('style');
            style.id = 'e2e-overlay-style';
            style.textContent = `
                /* Reset UA styling bawaan [popover] dengan specificity 0 (:where) agar rule ID selalu menang */
                :where(
                    #e2e-visual-cursor[popover],
                    #e2e-ripple-layer[popover],
                    #e2e-spotlight-overlay[popover],
                    #e2e-highlight-box[popover],
                    #e2e-subtitle-bar[popover],
                    #e2e-callout-card[popover],
                    #e2e-done-card[popover],
                    #e2e-stage-backdrop[popover]
                ) {
                    margin: 0;
                    padding: 0;
                    border: 0;
                    background: transparent;
                    overflow: visible;
                    max-width: none;
                    max-height: none;
                    color: inherit;
                }
                #e2e-visual-cursor::backdrop,
                #e2e-ripple-layer::backdrop,
                #e2e-spotlight-overlay::backdrop,
                #e2e-highlight-box::backdrop,
                #e2e-subtitle-bar::backdrop,
                #e2e-callout-card::backdrop,
                #e2e-done-card::backdrop,
                #e2e-stage-backdrop::backdrop {
                    display: none;
                }

                /* 1. Kursor Panah SVG + Halo */
                #e2e-visual-cursor {
                    position: fixed;
                    inset: auto;
                    top: -80px;
                    left: -80px;
                    width: 1px;
                    height: 1px;
                    pointer-events: none;
                    will-change: left, top;
                }
                #e2e-cursor-halo {
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 34px;
                    height: 34px;
                    border-radius: 9999px;
                    border: 2px solid #3B71CA;
                    background: rgba(59, 113, 202, 0.14);
                    transform: translate(-50%, -50%);
                    transition: transform 0.1s ease, background 0.12s ease, border-color 0.12s ease;
                }
                #e2e-visual-cursor.clicking #e2e-cursor-halo {
                    transform: translate(-50%, -50%) scale(0.72);
                    background: rgba(220, 38, 38, 0.24);
                    border-color: #dc2626;
                }
                #e2e-visual-cursor.dragging #e2e-cursor-halo {
                    transform: translate(-50%, -50%) scale(1.18);
                    background: rgba(217, 119, 6, 0.22);
                    border-color: #d97706;
                }
                #e2e-cursor-arrow {
                    position: absolute;
                    top: -2px;
                    left: -2px;
                    width: 28px;
                    height: 28px;
                    filter: drop-shadow(0 2px 3px rgba(15, 23, 42, 0.35));
                }
                #e2e-cursor-tag {
                    position: absolute;
                    top: 24px;
                    left: 16px;
                    padding: 2px 9px;
                    border-radius: 6px;
                    background: #18181b;
                    color: #ffffff;
                    font: 600 11px/1.35 'Instrument Sans', system-ui, -apple-system, sans-serif;
                    white-space: nowrap;
                    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.22);
                    display: none;
                }
                #e2e-visual-cursor.dragging #e2e-cursor-tag {
                    display: inline-block;
                }

                /* 2. Ripple Layer (Top Layer, di bawah kursor tapi di atas modal) */
                #e2e-ripple-layer {
                    position: fixed;
                    inset: 0;
                    width: 100vw;
                    height: 100vh;
                    pointer-events: none;
                }
                .e2e-click-ripple {
                    position: fixed;
                    width: 14px;
                    height: 14px;
                    border-radius: 9999px;
                    border: 2px solid #3B71CA;
                    transform: translate(-50%, -50%) scale(1);
                    pointer-events: none;
                    animation: e2eRipple 0.52s ease-out forwards;
                }
                @keyframes e2eRipple {
                    to {
                        transform: translate(-50%, -50%) scale(3.6);
                        opacity: 0;
                    }
                }

                /* 3. Target Spotlight Box (Hairline Editorial Focus) */
                #e2e-highlight-box {
                    position: fixed;
                    inset: auto;
                    pointer-events: none;
                    border-radius: 10px;
                    border: 2.5px solid #3B71CA;
                    background: rgba(59, 113, 202, 0.06);
                    box-shadow: 0 0 0 4px rgba(59, 113, 202, 0.12);
                    transition: all 0.16s ease;
                }
                #e2e-highlight-box[data-tone="success"] {
                    border-color: #059669;
                    background: rgba(5, 150, 105, 0.06);
                    box-shadow: 0 0 0 4px rgba(5, 150, 105, 0.12);
                }
                #e2e-highlight-box[data-tone="warn"] {
                    border-color: #d97706;
                    background: rgba(217, 119, 6, 0.06);
                    box-shadow: 0 0 0 4px rgba(217, 119, 6, 0.14);
                }

                /* 4. Light Editorial Briefing Card (Awal Skenario — Ketuk untuk Melanjutkan) */
                #e2e-stage-backdrop {
                    position: fixed;
                    inset: 0;
                    width: 100vw;
                    height: 100vh;
                    display: none;
                    align-items: center;
                    justify-content: center;
                    background: rgba(15, 23, 42, 0.24);
                    cursor: pointer;
                    font-family: 'Instrument Sans', system-ui, -apple-system, sans-serif;
                }
                #e2e-stage-backdrop:popover-open {
                    display: flex;
                }
                #e2e-stage-card {
                    max-width: 560px;
                    width: calc(100vw - 40px);
                    background: #ffffff;
                    color: #09090b;
                    border: 1px solid #e4e4e7;
                    border-top: 3px solid #3B71CA;
                    border-radius: 14px;
                    box-shadow: 0 24px 48px -12px rgba(15, 23, 42, 0.2), 0 4px 14px -2px rgba(15, 23, 42, 0.08);
                    overflow: hidden;
                    cursor: pointer;
                    user-select: none;
                    transition: transform 0.14s ease, box-shadow 0.14s ease;
                    animation: e2eCardIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                }
                #e2e-stage-card:hover {
                    transform: translateY(-1px);
                    box-shadow: 0 28px 54px -12px rgba(15, 23, 42, 0.24), 0 6px 16px -2px rgba(15, 23, 42, 0.1);
                }
                @keyframes e2eCardIn {
                    from { opacity: 0; transform: translateY(8px) scale(0.985); }
                    to   { opacity: 1; transform: translateY(0) scale(1); }
                }
                @keyframes e2eDoneIn {
                    from { opacity: 0; transform: translate(-50%, 8px) scale(0.985); }
                    to   { opacity: 1; transform: translate(-50%, 0) scale(1); }
                }
                .e2e-card-body {
                    padding: 24px 26px 20px;
                }
                .e2e-card-meta {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    margin-bottom: 14px;
                }
                #e2e-stage-category {
                    font-size: 11px;
                    font-weight: 700;
                    letter-spacing: 0.08em;
                    text-transform: uppercase;
                    color: #3B71CA;
                }
                #e2e-stage-counter {
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    font-size: 11.5px;
                    font-weight: 600;
                    color: #52525b;
                    background: #f4f4f5;
                    border: 1px solid #e4e4e7;
                    padding: 2px 9px;
                    border-radius: 6px;
                }
                #e2e-stage-title {
                    font-size: 19px;
                    font-weight: 700;
                    line-height: 1.3;
                    letter-spacing: -0.02em;
                    color: #09090b;
                    margin: 0 0 8px 0;
                }
                #e2e-stage-desc {
                    font-size: 13.5px;
                    line-height: 1.55;
                    color: #52525b;
                    margin: 0;
                }
                #e2e-stage-points {
                    list-style: none;
                    margin: 14px 0 0 0;
                    padding: 12px 14px;
                    background: #fafafa;
                    border: 1px solid #f4f4f5;
                    border-radius: 10px;
                    display: none;
                    flex-direction: column;
                    gap: 7px;
                }
                #e2e-stage-points.has-items {
                    display: flex;
                }
                #e2e-stage-points li {
                    display: flex;
                    align-items: flex-start;
                    gap: 9px;
                    font-size: 13px;
                    line-height: 1.45;
                    color: #27272a;
                }
                #e2e-stage-points .e2e-pt-num {
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    font-size: 11px;
                    font-weight: 700;
                    color: #3B71CA;
                    background: #eff6ff;
                    border: 1px solid #dbeafe;
                    border-radius: 4px;
                    padding: 0px 5px;
                    margin-top: 1px;
                    flex-shrink: 0;
                }
                .e2e-card-footer {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    padding: 13px 26px;
                    background: #fafafa;
                    border-top: 1px solid #f4f4f5;
                }
                .e2e-kbd-hint {
                    font-size: 12px;
                    color: #71717a;
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                }
                .e2e-kbd {
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    font-size: 11px;
                    font-weight: 600;
                    color: #3f3f46;
                    background: #ffffff;
                    border: 1px solid #d4d4d8;
                    border-bottom-width: 2px;
                    border-radius: 5px;
                    padding: 1px 6px;
                }
                .e2e-continue-cta {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 7px 14px;
                    border-radius: 8px;
                    background: #3B71CA;
                    color: #ffffff;
                    font-size: 12.5px;
                    font-weight: 600;
                    letter-spacing: -0.01em;
                }

                /* 5. Compact Light Editorial Subtitle Bar (Bawah Layar, Non-Blocking) */
                #e2e-subtitle-bar {
                    position: fixed;
                    inset: auto;
                    bottom: 14px;
                    left: 50%;
                    transform: translateX(-50%);
                    max-width: min(860px, calc(100vw - 32px));
                    display: none;
                    align-items: center;
                    gap: 10px;
                    padding: 8px 14px !important;
                    border-radius: 10px;
                    background: #ffffff !important;
                    color: #18181b !important;
                    border: 1px solid #e4e4e7 !important;
                    box-shadow: 0 8px 24px -4px rgba(15, 23, 42, 0.14), 0 2px 6px -1px rgba(15, 23, 42, 0.06);
                    font-family: 'Instrument Sans', system-ui, -apple-system, sans-serif;
                    font-size: 13px;
                    font-weight: 500;
                    pointer-events: none;
                }
                #e2e-subtitle-bar:popover-open {
                    display: inline-flex;
                }
                #e2e-subtitle-dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 9999px;
                    background: #3B71CA;
                    flex-shrink: 0;
                }
                #e2e-subtitle-bar[data-tone="success"] #e2e-subtitle-dot {
                    background: #059669;
                }
                #e2e-subtitle-bar[data-tone="warn"] #e2e-subtitle-dot {
                    background: #d97706;
                }
                #e2e-subtitle-badge {
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    padding: 2px 7px;
                    border-radius: 5px;
                    background: #f4f4f5;
                    border: 1px solid #e4e4e7;
                    color: #3f3f46;
                    font-size: 11px;
                    font-weight: 700;
                    white-space: nowrap;
                    flex-shrink: 0;
                }
                #e2e-subtitle-bar[data-tone="success"] #e2e-subtitle-badge {
                    background: #ecfdf5;
                    border-color: #a7f3d0;
                    color: #047857;
                }
                #e2e-subtitle-bar[data-tone="warn"] #e2e-subtitle-badge {
                    background: #fffbeb;
                    border-color: #fde68a;
                    color: #b45309;
                }
                #e2e-subtitle-text {
                    color: #18181b;
                    line-height: 1.35;
                }

                /* 6. Compact End-of-Scenario Confirmation Card (Docked Bawah, Halaman Tetap Terlihat!) */
                #e2e-done-card {
                    position: fixed;
                    inset: auto;
                    bottom: 20px;
                    left: 50%;
                    transform: translateX(-50%);
                    width: min(640px, calc(100vw - 32px));
                    display: none;
                    background: #ffffff;
                    color: #09090b;
                    border: 1px solid #d4d4d8;
                    border-left: 4px solid #059669;
                    border-radius: 12px;
                    box-shadow: 0 20px 44px -10px rgba(15, 23, 42, 0.22), 0 4px 12px -2px rgba(15, 23, 42, 0.08);
                    font-family: 'Instrument Sans', system-ui, -apple-system, sans-serif;
                    cursor: pointer;
                    user-select: none;
                    overflow: hidden;
                    transition: transform 0.14s ease, box-shadow 0.14s ease;
                    animation: e2eDoneIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                }
                #e2e-done-card:hover {
                    transform: translate(-50%, -1px);
                    box-shadow: 0 24px 48px -10px rgba(15, 23, 42, 0.26), 0 6px 14px -2px rgba(15, 23, 42, 0.1);
                }
                #e2e-done-card:popover-open {
                    display: block;
                }
                .e2e-done-inner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px;
                    padding: 15px 18px;
                }
                .e2e-done-left {
                    display: flex;
                    align-items: flex-start;
                    gap: 12px;
                    min-width: 0;
                }
                .e2e-done-icon {
                    width: 28px;
                    height: 28px;
                    border-radius: 8px;
                    background: #ecfdf5;
                    border: 1px solid #a7f3d0;
                    color: #059669;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    margin-top: 1px;
                }
                #e2e-done-title {
                    font-size: 14px;
                    font-weight: 700;
                    color: #09090b;
                    margin: 0 0 2px 0;
                }
                #e2e-done-desc {
                    font-size: 12.5px;
                    color: #52525b;
                    margin: 0;
                    line-height: 1.4;
                }
                .e2e-done-cta {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 7px 13px;
                    border-radius: 8px;
                    background: #059669;
                    color: #ffffff;
                    font-size: 12px;
                    font-weight: 600;
                    white-space: nowrap;
                    flex-shrink: 0;
                }

                /* 7. Summary Variant pada Center Card (Kesimpulan Lulus Sebelum Pindah Skenario / Login) */
                #e2e-stage-backdrop[data-variant="summary"] #e2e-stage-card {
                    border-top-color: #059669;
                }
                #e2e-stage-backdrop[data-variant="summary"] #e2e-stage-category {
                    color: #059669;
                }
                #e2e-stage-backdrop[data-variant="summary"] #e2e-stage-counter {
                    background: #ecfdf5;
                    border-color: #a7f3d0;
                    color: #047857;
                }
                #e2e-stage-backdrop[data-variant="summary"] #e2e-stage-points {
                    background: #f0fdf4;
                    border-color: #dcfce7;
                }
                #e2e-stage-backdrop[data-variant="summary"] #e2e-stage-points .e2e-pt-num {
                    color: #047857;
                    background: #ffffff;
                    border-color: #a7f3d0;
                }
                #e2e-stage-backdrop[data-variant="summary"] .e2e-continue-cta {
                    background: #059669;
                }

                /* 8. True Spotlight Cutout Overlay (Sekitar Gelap Halus, Fokus Terang Normal 100%) */
                #e2e-spotlight-overlay {
                    position: fixed;
                    inset: 0;
                    width: 100vw;
                    height: 100vh;
                    overflow: hidden;
                    display: none;
                    cursor: pointer;
                }
                #e2e-spotlight-overlay:popover-open {
                    display: block;
                }
                #e2e-spotlight-svg {
                    display: block;
                    width: 100%;
                    height: 100%;
                    animation: e2eFadeIn 0.18s ease-out;
                }
                @keyframes e2eFadeIn {
                    from { opacity: 0; }
                    to   { opacity: 1; }
                }

                /* 9. Smart-Positioned Step Confirmation Callout Card (Tampil di Samping Spotlight) */
                #e2e-callout-card {
                    position: fixed;
                    inset: auto;
                    width: min(410px, calc(100vw - 32px));
                    display: none;
                    background: #ffffff;
                    color: #09090b;
                    border: 1px solid #e4e4e7;
                    border-left: 3.5px solid #3B71CA;
                    border-radius: 12px;
                    box-shadow: 0 20px 44px -10px rgba(15, 23, 42, 0.28), 0 4px 12px -2px rgba(15, 23, 42, 0.1);
                    font-family: 'Instrument Sans', system-ui, -apple-system, sans-serif;
                    cursor: pointer;
                    user-select: none;
                    overflow: hidden;
                    transition: transform 0.14s ease, box-shadow 0.14s ease;
                    animation: e2eCardIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                }
                #e2e-callout-card:popover-open {
                    display: block;
                }
                #e2e-callout-card:hover {
                    transform: translateY(-1px);
                    box-shadow: 0 24px 48px -10px rgba(15, 23, 42, 0.32), 0 6px 14px -2px rgba(15, 23, 42, 0.12);
                }
                #e2e-callout-card[data-tone="success"] {
                    border-left-color: #059669;
                }
                #e2e-callout-card[data-tone="warn"] {
                    border-left-color: #d97706;
                }
                .e2e-callout-body {
                    padding: 15px 18px 13px;
                }
                .e2e-callout-meta {
                    display: flex;
                    align-items: center;
                    gap: 7px;
                    margin-bottom: 6px;
                }
                #e2e-callout-dot {
                    width: 7px;
                    height: 7px;
                    border-radius: 9999px;
                    background: #3B71CA;
                    flex-shrink: 0;
                }
                #e2e-callout-card[data-tone="success"] #e2e-callout-dot {
                    background: #059669;
                }
                #e2e-callout-card[data-tone="warn"] #e2e-callout-dot {
                    background: #d97706;
                }
                #e2e-callout-step {
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    font-size: 11px;
                    font-weight: 700;
                    letter-spacing: 0.04em;
                    text-transform: uppercase;
                    color: #3B71CA;
                }
                #e2e-callout-card[data-tone="success"] #e2e-callout-step {
                    color: #047857;
                }
                #e2e-callout-card[data-tone="warn"] #e2e-callout-step {
                    color: #b45309;
                }
                #e2e-callout-title {
                    font-size: 15px;
                    font-weight: 700;
                    line-height: 1.3;
                    letter-spacing: -0.015em;
                    color: #09090b;
                    margin: 0 0 5px 0;
                }
                #e2e-callout-desc {
                    font-size: 13px;
                    line-height: 1.5;
                    color: #52525b;
                    margin: 0;
                }
                .e2e-callout-footer {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    padding: 10px 18px;
                    background: #fafafa;
                    border-top: 1px solid #f4f4f5;
                }
                #e2e-callout-cta {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 12px;
                    border-radius: 7px;
                    background: #3B71CA;
                    color: #ffffff;
                    font-size: 12px;
                    font-weight: 600;
                    white-space: nowrap;
                }
                #e2e-callout-card[data-tone="success"] #e2e-callout-cta {
                    background: #059669;
                }
                #e2e-callout-card[data-tone="warn"] #e2e-callout-cta {
                    background: #d97706;
                }
            `;
            document.head.appendChild(style);

            // 0. True Spotlight Cutout Overlay (SVG Mask: sekitar gelap, elemen fokus terang normal)
            const spotlightOverlay = document.createElement('div');
            spotlightOverlay.id = 'e2e-spotlight-overlay';
            spotlightOverlay.setAttribute('popover', 'manual');
            spotlightOverlay.innerHTML = `
                <svg id="e2e-spotlight-svg" width="100%" height="100%" aria-hidden="true">
                    <defs>
                        <mask id="e2e-spotlight-mask">
                            <rect x="0" y="0" width="100%" height="100%" fill="white" />
                            <rect id="e2e-spotlight-cutout" x="0" y="0" width="0" height="0" rx="16" ry="16" fill="black" />
                        </mask>
                    </defs>
                    <rect id="e2e-spotlight-dim" x="0" y="0" width="100%" height="100%" fill="rgba(15, 23, 42, 0.56)" mask="url(#e2e-spotlight-mask)" />
                    <rect id="e2e-spotlight-ring-outer" x="0" y="0" width="0" height="0" rx="18" ry="18" fill="none" stroke="rgba(255, 255, 255, 0.72)" stroke-width="2" />
                    <rect id="e2e-spotlight-ring" x="0" y="0" width="0" height="0" rx="16" ry="16" fill="none" stroke="#3B71CA" stroke-width="2.5" />
                </svg>
            `;
            document.body.appendChild(spotlightOverlay);

            // 1. Target Spotlight Box (inline ringan)
            const highlightBox = document.createElement('div');
            highlightBox.id = 'e2e-highlight-box';
            highlightBox.setAttribute('popover', 'manual');
            document.body.appendChild(highlightBox);

            // 2. Bottom Subtitle Bar
            const subtitleBar = document.createElement('div');
            subtitleBar.id = 'e2e-subtitle-bar';
            subtitleBar.setAttribute('popover', 'manual');
            subtitleBar.innerHTML = `
                <span id="e2e-subtitle-dot"></span>
                <span id="e2e-subtitle-badge"></span>
                <span id="e2e-subtitle-text"></span>
            `;
            document.body.appendChild(subtitleBar);

            // 2b. Smart Step Confirmation Callout Card
            const calloutCard = document.createElement('div');
            calloutCard.id = 'e2e-callout-card';
            calloutCard.setAttribute('popover', 'manual');
            calloutCard.innerHTML = `
                <div class="e2e-callout-body">
                    <div class="e2e-callout-meta">
                        <span id="e2e-callout-dot"></span>
                        <span id="e2e-callout-step"></span>
                    </div>
                    <div id="e2e-callout-title"></div>
                    <p id="e2e-callout-desc"></p>
                </div>
                <div class="e2e-callout-footer">
                    <span class="e2e-kbd-hint">
                        <kbd class="e2e-kbd">Spasi</kbd> / <kbd class="e2e-kbd">Enter</kbd>
                    </span>
                    <span id="e2e-callout-cta">Ketuk untuk lanjut →</span>
                </div>
            `;
            document.body.appendChild(calloutCard);

            // 3. End-of-Scenario Confirmation Card (Docked bottom)
            const doneCard = document.createElement('div');
            doneCard.id = 'e2e-done-card';
            doneCard.setAttribute('popover', 'manual');
            doneCard.innerHTML = `
                <div class="e2e-done-inner">
                    <div class="e2e-done-left">
                        <div class="e2e-done-icon">
                            <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
                                <path fill-rule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clip-rule="evenodd" />
                            </svg>
                        </div>
                        <div>
                            <div id="e2e-done-title"></div>
                            <p id="e2e-done-desc"></p>
                        </div>
                    </div>
                    <span class="e2e-done-cta">Ketuk untuk lanjut →</span>
                </div>
            `;
            document.body.appendChild(doneCard);

            // 4. Center Light Editorial Briefing Card
            const stageBackdrop = document.createElement('div');
            stageBackdrop.id = 'e2e-stage-backdrop';
            stageBackdrop.setAttribute('popover', 'manual');
            stageBackdrop.innerHTML = `
                <div id="e2e-stage-card">
                    <div class="e2e-card-body">
                        <div class="e2e-card-meta">
                            <span id="e2e-stage-category"></span>
                            <span id="e2e-stage-counter"></span>
                        </div>
                        <h2 id="e2e-stage-title"></h2>
                        <p id="e2e-stage-desc"></p>
                        <ol id="e2e-stage-points"></ol>
                    </div>
                    <div class="e2e-card-footer">
                        <span class="e2e-kbd-hint">
                            Atau tekan <kbd class="e2e-kbd">Spasi</kbd> / <kbd class="e2e-kbd">Enter</kbd>
                        </span>
                        <span class="e2e-continue-cta">Ketuk untuk melanjutkan →</span>
                    </div>
                </div>
            `;
            document.body.appendChild(stageBackdrop);

            // 5. Ripple Layer (Top Layer)
            const rippleLayer = document.createElement('div');
            rippleLayer.id = 'e2e-ripple-layer';
            rippleLayer.setAttribute('popover', 'manual');
            document.body.appendChild(rippleLayer);
            safeShowPopover(rippleLayer);

            // 6. Visual Pointer Cursor (PALING ATAS di Top Layer!)
            const cursor = document.createElement('div');
            cursor.id = 'e2e-visual-cursor';
            cursor.setAttribute('popover', 'manual');
            cursor.innerHTML = `
                <div id="e2e-cursor-halo"></div>
                <svg id="e2e-cursor-arrow" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M4 3L12.5 24.5L15.8 16.3L24 13L4 3Z" fill="#ffffff" stroke="#09090b" stroke-width="2.2" stroke-linejoin="round"/>
                </svg>
                <span id="e2e-cursor-tag">Menyeret...</span>
            `;
            document.body.appendChild(cursor);
            safeShowPopover(cursor);

            // Restore subtitle antar-navigasi halaman
            try {
                const saved = sessionStorage.getItem('__e2e_subtitle_state');
                if (saved) {
                    const parsed = JSON.parse(saved);
                    if (parsed?.text) {
                        subtitleBar.dataset.tone = parsed.tone || 'info';
                        subtitleBar.dataset.active = '1';
                        document.getElementById('e2e-subtitle-badge').textContent = parsed.badge || 'E2E';
                        document.getElementById('e2e-subtitle-text').textContent = parsed.text;
                        promoteOverlaysToTop();
                    }
                }
            } catch {
                // ignore storage errors
            }

            // Awasi <dialog open> atau popover Flux lain agar kursor SELALU dipromosikan kembali ke paling atas
            const dialogObserver = new MutationObserver((mutations) => {
                let needsPromote = false;
                for (const m of mutations) {
                    if (m.type === 'attributes' && m.target instanceof HTMLDialogElement && m.target.hasAttribute('open')) {
                        needsPromote = true;
                        break;
                    }
                    if (m.type === 'childList') {
                        for (const node of m.addedNodes) {
                            if (node instanceof HTMLElement && (node.tagName === 'DIALOG' || node.querySelector?.('dialog[open]'))) {
                                needsPromote = true;
                                break;
                            }
                        }
                    }
                }
                if (needsPromote) {
                    requestAnimationFrame(() => promoteOverlaysToTop());
                }
            });
            dialogObserver.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['open'],
            });

            const move = (e) => {
                cursor.style.left = `${e.clientX}px`;
                cursor.style.top = `${e.clientY}px`;
            };

            window.addEventListener('mousemove', move, true);
            window.addEventListener('dragover', move, true);
            window.addEventListener('mousedown', (e) => {
                move(e);
                cursor.classList.add('clicking');
                const ripple = document.createElement('div');
                ripple.className = 'e2e-click-ripple';
                ripple.style.left = `${e.clientX}px`;
                ripple.style.top = `${e.clientY}px`;
                rippleLayer.appendChild(ripple);
                setTimeout(() => ripple.remove(), 540);
            }, true);
            window.addEventListener('mouseup', () => {
                cursor.classList.remove('clicking');
                cursor.classList.remove('dragging');
            }, true);
            window.addEventListener('dragstart', () => {
                cursor.classList.add('dragging');
            }, true);
            window.addEventListener('dragend', () => {
                cursor.classList.remove('dragging');
                cursor.classList.remove('clicking');
            }, true);
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', mountOverlay, { once: true });
        } else {
            mountOverlay();
        }
    });
}

/**
 * Tampilkan Kartu Briefing Editorial di awal skenario.
 * - Di mode interaktif (E2E_WAIT_CLICK=1): berhenti sampai user mengetuk kartu (atau tekan Spasi/Enter).
 * - Di mode Demo otomatis tanpa wait-click: tampil ~1.8 detik lalu lanjut.
 * - Di mode headless cepat: langsung set subtitle tanpa jeda.
 */
export async function showStage(page, {
    category,
    counter,
    title,
    description = '',
    points = [],
    ctaText = 'Ketuk untuk mulai →',
    autoDuration = 1800,
}) {
    const shortBadge = counter;

    await waitForLivewireReady(page);
    await page.waitForFunction(() => Boolean(document.getElementById('e2e-stage-backdrop')), { timeout: 10_000 }).catch(() => {});

    await page.evaluate(({ cat, cnt, t, d, pts, cta, showCenter, waitClick }) => {
        const backdrop = document.getElementById('e2e-stage-backdrop');
        const catEl = document.getElementById('e2e-stage-category');
        const cntEl = document.getElementById('e2e-stage-counter');
        const titleEl = document.getElementById('e2e-stage-title');
        const descEl = document.getElementById('e2e-stage-desc');
        const ptsEl = document.getElementById('e2e-stage-points');
        const footer = backdrop?.querySelector('.e2e-card-footer');
        const ctaEl = backdrop?.querySelector('.e2e-continue-cta');
        const subBar = document.getElementById('e2e-subtitle-bar');
        const subBadge = document.getElementById('e2e-subtitle-badge');
        const subText = document.getElementById('e2e-subtitle-text');

        if (subBar && subBadge && subText) {
            subBar.dataset.tone = 'info';
            subBar.dataset.active = showCenter ? '0' : '1';
            subBadge.textContent = cnt;
            subText.textContent = t;
            if (showCenter) {
                window.__e2eHidePopover?.(subBar);
            }
        }
        try {
            sessionStorage.setItem('__e2e_subtitle_state', JSON.stringify({ badge: cnt, text: t, tone: 'info' }));
        } catch {
            // ignore
        }

        if (showCenter && backdrop && catEl && cntEl && titleEl && descEl && ptsEl) {
            backdrop.dataset.variant = 'briefing';
            catEl.textContent = cat;
            cntEl.textContent = cnt;
            titleEl.textContent = t;
            descEl.textContent = d;

            ptsEl.innerHTML = '';
            if (Array.isArray(pts) && pts.length > 0) {
                pts.forEach((p, idx) => {
                    const li = document.createElement('li');
                    const num = document.createElement('span');
                    num.className = 'e2e-pt-num';
                    num.textContent = String(idx + 1).padStart(2, '0');
                    const txt = document.createElement('span');
                    txt.textContent = p;
                    li.appendChild(num);
                    li.appendChild(txt);
                    ptsEl.appendChild(li);
                });
                ptsEl.classList.add('has-items');
            } else {
                ptsEl.classList.remove('has-items');
            }

            if (ctaEl) {
                ctaEl.textContent = cta;
            }
            if (footer) {
                footer.style.display = waitClick ? 'flex' : 'none';
            }

            backdrop.dataset.active = '1';
            window.__e2ePromoteTopLayer?.();
        }
    }, {
        cat: category,
        cnt: shortBadge,
        t: title,
        d: description,
        pts: points,
        cta: ctaText,
        showCenter: IS_DEMO_MODE,
        waitClick: IS_WAIT_CLICK,
    });

    if (IS_WAIT_CLICK) {
        await page.evaluate(() => new Promise((resolve) => {
            const backdrop = document.getElementById('e2e-stage-backdrop');
            if (!backdrop) return resolve();

            let armed = false;
            const armTimer = setTimeout(() => {
                armed = true;
            }, 260);

            const done = () => {
                clearTimeout(armTimer);
                backdrop.removeEventListener('click', onClick);
                window.removeEventListener('keydown', onKey, true);
                backdrop.dataset.active = '0';
                window.__e2eHidePopover?.(backdrop);
                const subBar = document.getElementById('e2e-subtitle-bar');
                if (subBar) {
                    subBar.dataset.active = '1';
                }
                window.__e2ePromoteTopLayer?.();
                resolve();
            };

            const onClick = (e) => {
                if (!armed) return;
                e.preventDefault();
                e.stopPropagation();
                done();
            };

            const onKey = (e) => {
                if (!armed) return;
                if (e.code === 'Space' || e.code === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    done();
                }
            };

            backdrop.addEventListener('click', onClick);
            window.addEventListener('keydown', onKey, true);
        }));
        await page.waitForTimeout(200);
    } else if (IS_DEMO_MODE) {
        await page.waitForTimeout(autoDuration);
        await page.evaluate(() => {
            const backdrop = document.getElementById('e2e-stage-backdrop');
            if (backdrop) {
                backdrop.dataset.active = '0';
                window.__e2eHidePopover?.(backdrop);
            }
            const subBar = document.getElementById('e2e-subtitle-bar');
            if (subBar) {
                subBar.dataset.active = '1';
            }
            window.__e2ePromoteTopLayer?.();
        });
        await page.waitForTimeout(160);
    }
}

/**
 * Sorot elemen fokus dengan lubang spotlight terang 100% (area sekitar digelapkan halus)
 * + kartu konfirmasi langkah di sampingnya.
 * - Di mode interaktif (E2E_WAIT_CLICK=1): berhenti sampai penguji mengetuk kartu/layar atau tekan Spasi/Enter.
 * - Di mode Demo otomatis: tampil singkat lalu lanjut.
 * - Di mode headless cepat: langsung skip (0ms) agar CI tetap cepat.
 */
export async function spotlightStep(page, targetLocator, {
    step = 'Langkah',
    title,
    description = '',
    tone = 'info',
    ctaText = null,
    padding = 10,
    shape = 'rounded',
    autoDuration = 1150,
} = {}) {
    if (!IS_DEMO_MODE) {
        return;
    }

    await page.waitForFunction(
        () => Boolean(document.getElementById('e2e-spotlight-overlay') && document.getElementById('e2e-callout-card')),
        { timeout: 10_000 },
    ).catch(() => {});

    let box = null;
    if (targetLocator) {
        await targetLocator.evaluate((el) => {
            el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
        }).catch(async () => {
            await targetLocator.scrollIntoViewIfNeeded().catch(() => {});
        });
        await page.waitForTimeout(80);
        box = await targetLocator.boundingBox().catch(() => null);
    }

    const resolvedCta = ctaText || (tone === 'success' ? 'Ketuk untuk lanjut →' : 'Ketuk untuk lanjut →');

    await page.evaluate(({ rect, stp, t, d, tn, cta, pad, shp, waitClick }) => {
        const overlay = document.getElementById('e2e-spotlight-overlay');
        const dimRect = document.getElementById('e2e-spotlight-dim');
        const cutout = document.getElementById('e2e-spotlight-cutout');
        const ring = document.getElementById('e2e-spotlight-ring');
        const ringOuter = document.getElementById('e2e-spotlight-ring-outer');
        const card = document.getElementById('e2e-callout-card');
        const stepEl = document.getElementById('e2e-callout-step');
        const titleEl = document.getElementById('e2e-callout-title');
        const descEl = document.getElementById('e2e-callout-desc');
        const ctaEl = document.getElementById('e2e-callout-cta');
        const footer = card?.querySelector('.e2e-callout-footer');
        const subBar = document.getElementById('e2e-subtitle-bar');

        if (!overlay || !cutout || !ring || !ringOuter || !card) return;

        if (subBar) {
            subBar.dataset.active = '0';
            window.__e2eHidePopover?.(subBar);
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const ringColor = tn === 'success' ? '#059669' : (tn === 'warn' ? '#d97706' : '#3B71CA');

        let hole = null;
        if (rect && rect.width > 0 && rect.height > 0) {
            let hx;
            let hy;
            let hw;
            let hh;
            let hr;

            if (shp === 'circle') {
                const side = Math.min(Math.max(rect.width, rect.height) + pad * 2, Math.min(vw, vh) - 24);
                const cx = rect.x + rect.width / 2;
                const cy = rect.y + rect.height / 2;
                hx = Math.max(6, Math.min(cx - side / 2, vw - side - 6));
                hy = Math.max(6, Math.min(cy - side / 2, vh - side - 6));
                hw = side;
                hh = side;
                hr = side / 2;
            } else {
                hx = Math.max(6, rect.x - pad);
                hy = Math.max(6, rect.y - pad);
                hw = Math.min(rect.width + pad * 2, vw - hx - 6);
                hh = Math.min(rect.height + pad * 2, vh - hy - 6);
                hr = shp === 'pill'
                    ? Math.min(28, hh / 2, hw / 2)
                    : Math.min(18, hh / 2, hw / 2);
            }

            hole = { x: hx, y: hy, w: hw, h: hh, r: hr };

            if (dimRect) dimRect.setAttribute('fill', 'rgba(15, 23, 42, 0.56)');
            cutout.setAttribute('x', String(hx));
            cutout.setAttribute('y', String(hy));
            cutout.setAttribute('width', String(hw));
            cutout.setAttribute('height', String(hh));
            cutout.setAttribute('rx', String(hr));
            cutout.setAttribute('ry', String(hr));

            ring.setAttribute('x', String(hx));
            ring.setAttribute('y', String(hy));
            ring.setAttribute('width', String(hw));
            ring.setAttribute('height', String(hh));
            ring.setAttribute('rx', String(hr));
            ring.setAttribute('ry', String(hr));
            ring.setAttribute('stroke', ringColor);
            ring.style.display = 'block';

            ringOuter.setAttribute('x', String(hx - 2));
            ringOuter.setAttribute('y', String(hy - 2));
            ringOuter.setAttribute('width', String(hw + 4));
            ringOuter.setAttribute('height', String(hh + 4));
            ringOuter.setAttribute('rx', String(hr + 2));
            ringOuter.setAttribute('ry', String(hr + 2));
            ringOuter.style.display = 'block';
        } else {
            if (dimRect) dimRect.setAttribute('fill', 'rgba(15, 23, 42, 0.36)');
            cutout.setAttribute('width', '0');
            cutout.setAttribute('height', '0');
            ring.style.display = 'none';
            ringOuter.style.display = 'none';
        }

        card.dataset.tone = tn;
        if (stepEl) stepEl.textContent = stp;
        if (titleEl) titleEl.textContent = t;
        if (descEl) descEl.textContent = d;
        if (ctaEl) ctaEl.textContent = cta;
        if (footer) footer.style.display = waitClick ? 'flex' : 'none';

        overlay.dataset.active = '1';
        card.dataset.active = '1';
        window.__e2ePromoteTopLayer?.();

        // Ukur dimensi riil kartu lalu posisikan anti-tabrakan dengan area spotlight
        const cardRect = card.getBoundingClientRect();
        const cw = cardRect.width || Math.min(410, vw - 32);
        const ch = cardRect.height || 168;
        const gap = 16;
        const margin = 16;

        let left;
        let top;

        if (!hole) {
            left = Math.max(margin, (vw - cw) / 2);
            top = Math.max(margin, (vh - ch) / 2);
        } else if (hole.y + hole.h + gap + ch + margin <= vh) {
            // Bawah spotlight
            top = hole.y + hole.h + gap;
            left = Math.max(margin, Math.min(hole.x + hole.w / 2 - cw / 2, vw - cw - margin));
        } else if (hole.y - gap - ch >= margin) {
            // Atas spotlight
            top = hole.y - gap - ch;
            left = Math.max(margin, Math.min(hole.x + hole.w / 2 - cw / 2, vw - cw - margin));
        } else if (hole.x + hole.w + gap + cw + margin <= vw) {
            // Kanan spotlight
            left = hole.x + hole.w + gap;
            top = Math.max(margin, Math.min(hole.y + hole.h / 2 - ch / 2, vh - ch - margin));
        } else if (hole.x - gap - cw >= margin) {
            // Kiri spotlight
            left = hole.x - gap - cw;
            top = Math.max(margin, Math.min(hole.y + hole.h / 2 - ch / 2, vh - ch - margin));
        } else {
            // Fallback: sudut kanan bawah
            left = Math.max(margin, vw - cw - margin);
            top = Math.max(margin, vh - ch - margin);
        }

        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(top)}px`;
        window.__e2ePromoteTopLayer?.();
    }, {
        rect: box,
        stp: step,
        t: title,
        d: description,
        tn: tone,
        cta: resolvedCta,
        pad: padding,
        shp: shape,
        waitClick: IS_WAIT_CLICK,
    });

    if (IS_WAIT_CLICK) {
        await page.evaluate(() => new Promise((resolve) => {
            const overlay = document.getElementById('e2e-spotlight-overlay');
            const card = document.getElementById('e2e-callout-card');
            if (!overlay || !card) return resolve();

            let armed = false;
            const armTimer = setTimeout(() => {
                armed = true;
            }, 260);

            const done = () => {
                clearTimeout(armTimer);
                overlay.removeEventListener('click', onClick);
                card.removeEventListener('click', onClick);
                window.removeEventListener('keydown', onKey, true);
                overlay.dataset.active = '0';
                card.dataset.active = '0';
                window.__e2eHidePopover?.(overlay);
                window.__e2eHidePopover?.(card);
                const subBar = document.getElementById('e2e-subtitle-bar');
                if (subBar) {
                    subBar.dataset.active = '1';
                }
                window.__e2ePromoteTopLayer?.();
                resolve();
            };

            const onClick = (e) => {
                if (!armed) return;
                e.preventDefault();
                e.stopPropagation();
                done();
            };

            const onKey = (e) => {
                if (!armed) return;
                if (e.code === 'Space' || e.code === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    done();
                }
            };

            overlay.addEventListener('click', onClick);
            card.addEventListener('click', onClick);
            window.addEventListener('keydown', onKey, true);
        }));
        await page.waitForTimeout(180);
    } else {
        await page.waitForTimeout(autoDuration);
        await page.evaluate(() => {
            const overlay = document.getElementById('e2e-spotlight-overlay');
            const card = document.getElementById('e2e-callout-card');
            if (overlay) {
                overlay.dataset.active = '0';
                window.__e2eHidePopover?.(overlay);
            }
            if (card) {
                card.dataset.active = '0';
                window.__e2eHidePopover?.(card);
            }
            const subBar = document.getElementById('e2e-subtitle-bar');
            if (subBar) {
                subBar.dataset.active = '1';
            }
            window.__e2ePromoteTopLayer?.();
        });
        await page.waitForTimeout(120);
    }
}

/**
 * Tampilkan Kartu Kesimpulan Akhir Skenario (Light Editorial emerald + checklist sukses ✓)
 * SEBELUM browser ditutup dan berpindah ke /login skenario berikutnya.
 * Di mode interaktif (E2E_WAIT_CLICK=1), selalu menunggu penguji mengetuk kartu (atau Spasi/Enter).
 */
export async function finishStage(page, configOrTitle, legacyDescription = '', legacyOptions = {}) {
    const cfg = typeof configOrTitle === 'string'
        ? {
            category: 'Kesimpulan Pengujian',
            counter: 'LULUS ✓',
            title: configOrTitle,
            description: legacyDescription,
            results: [],
            isLast: false,
            autoDuration: legacyOptions.autoDuration ?? 1500,
        }
        : {
            category: configOrTitle.category ? `Kesimpulan · ${configOrTitle.category}` : 'Kesimpulan Pengujian',
            counter: configOrTitle.counter ? `LULUS ✓ · ${configOrTitle.counter}` : 'LULUS ✓',
            title: configOrTitle.title,
            description: configOrTitle.description || '',
            results: configOrTitle.results || [],
            isLast: Boolean(configOrTitle.isLast),
            autoDuration: configOrTitle.autoDuration ?? 1500,
        };

    await setActionLabel(page, cfg.title, { tone: 'success' });

    if (!IS_DEMO_MODE) {
        return;
    }

    // Pastikan halaman & overlay sudah terpasang penuh (mencegah terlewat langsung ke /login usai redirect!)
    await waitForLivewireReady(page).catch(() => {});
    await page.waitForFunction(() => Boolean(document.getElementById('e2e-stage-backdrop')), { timeout: 10_000 }).catch(() => {});

    const ctaLabel = cfg.isLast ? 'Selesai & Buka Laporan →' : 'Lanjut ke Skenario Berikutnya →';

    await page.evaluate(({ cat, cnt, t, d, res, cta, waitClick }) => {
        const subBar = document.getElementById('e2e-subtitle-bar');
        const spotlight = document.getElementById('e2e-spotlight-overlay');
        const callout = document.getElementById('e2e-callout-card');
        const doneCard = document.getElementById('e2e-done-card');
        const backdrop = document.getElementById('e2e-stage-backdrop');
        const catEl = document.getElementById('e2e-stage-category');
        const cntEl = document.getElementById('e2e-stage-counter');
        const titleEl = document.getElementById('e2e-stage-title');
        const descEl = document.getElementById('e2e-stage-desc');
        const ptsEl = document.getElementById('e2e-stage-points');
        const footer = backdrop?.querySelector('.e2e-card-footer');
        const ctaEl = backdrop?.querySelector('.e2e-continue-cta');

        for (const el of [subBar, spotlight, callout, doneCard]) {
            if (el) {
                el.dataset.active = '0';
                window.__e2eHidePopover?.(el);
            }
        }

        if (backdrop && catEl && cntEl && titleEl && descEl && ptsEl) {
            backdrop.dataset.variant = 'summary';
            catEl.textContent = cat;
            cntEl.textContent = cnt;
            titleEl.textContent = t;
            descEl.textContent = d;

            ptsEl.innerHTML = '';
            if (Array.isArray(res) && res.length > 0) {
                res.forEach((item) => {
                    const li = document.createElement('li');
                    const tick = document.createElement('span');
                    tick.className = 'e2e-pt-num';
                    tick.textContent = '✓';
                    const txt = document.createElement('span');
                    txt.textContent = item;
                    li.appendChild(tick);
                    li.appendChild(txt);
                    ptsEl.appendChild(li);
                });
                ptsEl.classList.add('has-items');
            } else {
                ptsEl.classList.remove('has-items');
            }

            if (ctaEl) {
                ctaEl.textContent = cta;
            }
            if (footer) {
                footer.style.display = waitClick ? 'flex' : 'none';
            }

            backdrop.dataset.active = '1';
            window.__e2ePromoteTopLayer?.();
        }
    }, {
        cat: cfg.category,
        cnt: cfg.counter,
        t: cfg.title,
        d: cfg.description,
        res: cfg.results,
        cta: ctaLabel,
        waitClick: IS_WAIT_CLICK,
    });

    if (IS_WAIT_CLICK) {
        await page.evaluate(() => new Promise((resolve) => {
            const backdrop = document.getElementById('e2e-stage-backdrop');
            if (!backdrop) return resolve();

            let armed = false;
            const armTimer = setTimeout(() => {
                armed = true;
            }, 320);

            const done = () => {
                clearTimeout(armTimer);
                backdrop.removeEventListener('click', onClick);
                window.removeEventListener('keydown', onKey, true);
                backdrop.dataset.active = '0';
                backdrop.dataset.variant = 'briefing';
                window.__e2eHidePopover?.(backdrop);
                resolve();
            };

            const onClick = (e) => {
                if (!armed) return;
                e.preventDefault();
                e.stopPropagation();
                done();
            };

            const onKey = (e) => {
                if (!armed) return;
                if (e.code === 'Space' || e.code === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    done();
                }
            };

            backdrop.addEventListener('click', onClick);
            window.addEventListener('keydown', onKey, true);
        }));
        await page.waitForTimeout(200);
    } else {
        await page.waitForTimeout(cfg.autoDuration);
        await page.evaluate(() => {
            const backdrop = document.getElementById('e2e-stage-backdrop');
            if (backdrop) {
                backdrop.dataset.active = '0';
                backdrop.dataset.variant = 'briefing';
                window.__e2eHidePopover?.(backdrop);
            }
        });
    }
}

/**
 * Perbarui teks subtitle bar di bagian bawah layar untuk menjelaskan langkah yang sedang dijalankan.
 */
export async function setActionLabel(page, text, { badge = null, tone = 'info', pause = 0 } = {}) {
    await page.evaluate(({ t, b, tn }) => {
        const subBar = document.getElementById('e2e-subtitle-bar');
        const subBadge = document.getElementById('e2e-subtitle-badge');
        const subText = document.getElementById('e2e-subtitle-text');
        if (!subBar || !subBadge || !subText) return;

        const nextBadge = b ?? (subBadge.textContent || 'E2E');
        subBar.dataset.tone = tn;
        subBar.dataset.active = '1';
        subBadge.textContent = nextBadge;
        subText.textContent = t;
        window.__e2ePromoteTopLayer?.();

        try {
            sessionStorage.setItem('__e2e_subtitle_state', JSON.stringify({ badge: nextBadge, text: t, tone: tn }));
        } catch {
            // ignore
        }
    }, { t: text, b: badge, tn: tone }).catch(() => {});

    if (IS_DEMO_MODE && pause > 0) {
        await page.waitForTimeout(pause);
    }
}

/**
 * Sorot sementara elemen tertentu dengan kotak editorial di Top Layer (muncul juga di atas modal!).
 */
export async function highlightTarget(page, locator, { tone = 'info', duration = 650, label = null } = {}) {
    if (label) {
        await setActionLabel(page, label, { tone });
    }
    if (!IS_DEMO_MODE) {
        return;
    }

    await locator.scrollIntoViewIfNeeded().catch(() => {});
    const box = await locator.boundingBox().catch(() => null);
    if (!box) {
        return;
    }

    await page.evaluate(({ rect, tn }) => {
        const el = document.getElementById('e2e-highlight-box');
        if (!el) return;
        el.dataset.tone = tn;
        el.dataset.active = '1';
        el.style.left = `${rect.x - 4}px`;
        el.style.top = `${rect.y - 4}px`;
        el.style.width = `${rect.width + 8}px`;
        el.style.height = `${rect.height + 8}px`;
        window.__e2ePromoteTopLayer?.();
    }, { rect: box, tn: tone });

    await page.waitForTimeout(duration);

    await page.evaluate(() => {
        const el = document.getElementById('e2e-highlight-box');
        if (el) {
            el.dataset.active = '0';
            window.__e2eHidePopover?.(el);
        }
    });
}

/**
 * Gerakkan kursor secara mulus (smooth glide) dari posisi terakhir menuju target (x, y).
 */
export async function glideMouseTo(page, targetX, targetY, { steps = 22, stepDelay = 16 } = {}) {
    if (!IS_DEMO_MODE) {
        await page.mouse.move(targetX, targetY);
        setCursorPos(page, targetX, targetY);
        return;
    }

    // Pastikan kursor selalu berada di lapisan paling atas (di atas modal <dialog> jika baru terbuka)
    await page.evaluate(() => window.__e2ePromoteTopLayer?.()).catch(() => {});

    const start = getCursorPos(page);
    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const x = start.x + (targetX - start.x) * eased;
        const y = start.y + (targetY - start.y) * eased;
        await page.mouse.move(x, y);
        await page.waitForTimeout(stepDelay);
    }
    setCursorPos(page, targetX, targetY);
}

/**
 * Gerakkan kursor mulus menuju elemen locator (default titik tengah elemen).
 */
export async function smoothMoveTo(page, locator, { position = null, steps = 22, stepDelay = 16 } = {}) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) {
        return null;
    }
    const tx = position ? box.x + position.x : box.x + box.width / 2;
    const ty = position ? box.y + position.y : box.y + box.height / 2;
    await glideMouseTo(page, tx, ty, { steps, stepDelay });
    return { x: tx, y: ty, box };
}

/**
 * Gerakkan kursor mulus ke elemen lalu klik dengan jeda baca santai.
 */
export async function smoothClick(page, locator, { label = null, tone = 'info', pauseAfter = 650, clickOptions = {} } = {}) {
    if (label) {
        await setActionLabel(page, label, { tone });
    }
    if (!IS_DEMO_MODE) {
        await locator.click(clickOptions);
        return;
    }

    await smoothMoveTo(page, locator, { steps: 20, stepDelay: 15 });
    await page.waitForTimeout(140);
    await locator.click(clickOptions);
    await page.evaluate(() => window.__e2ePromoteTopLayer?.()).catch(() => {});
    if (pauseAfter > 0) {
        await page.waitForTimeout(pauseAfter);
    }
}

/**
 * Gerakkan kursor mulus ke elemen lalu hover agar tooltip terlihat jelas oleh penguji.
 */
export async function smoothHover(page, locator, { label = null, pauseAfter = 950 } = {}) {
    if (label) {
        await setActionLabel(page, label);
    }
    if (!IS_DEMO_MODE) {
        await locator.hover();
        return;
    }

    await smoothMoveTo(page, locator, { steps: 20, stepDelay: 15 });
    await locator.hover();
    if (pauseAfter > 0) {
        await page.waitForTimeout(pauseAfter);
    }
}

/**
 * Gerakkan kursor mulus ke input lalu ketik karakter per karakter di Demo Mode.
 */
export async function smoothFill(page, locator, value, { label = null, pauseAfter = 450 } = {}) {
    if (label) {
        await setActionLabel(page, label);
    }
    if (!IS_DEMO_MODE) {
        await locator.fill(value);
        return;
    }

    await smoothMoveTo(page, locator, { steps: 18, stepDelay: 14 });
    await locator.click();
    await locator.fill('');
    await locator.pressSequentially(value, { delay: 40 });
    if (pauseAfter > 0) {
        await page.waitForTimeout(pauseAfter);
    }
}

/**
 * Drag & Drop mulus dengan re-sinkronisasi koordinat saat container auto-scroll.
 */
export async function smoothDragTo(page, sourceLocator, targetLocator, {
    label = null,
    tone = 'info',
    targetPosition = null,
    steps = 26,
    stepDelay = 22,
    pauseAfter = 900,
} = {}) {
    if (label) {
        await setActionLabel(page, label, { tone });
    }
    if (!IS_DEMO_MODE) {
        await sourceLocator.dragTo(targetLocator, targetPosition ? { targetPosition } : undefined);
        return;
    }

    await sourceLocator.scrollIntoViewIfNeeded();
    await targetLocator.scrollIntoViewIfNeeded();

    const srcBox = await sourceLocator.boundingBox();
    const tgtBox = await targetLocator.boundingBox();
    if (!srcBox || !tgtBox) {
        await sourceLocator.dragTo(targetLocator, targetPosition ? { targetPosition } : undefined);
        return;
    }

    const sx = srcBox.x + srcBox.width / 2;
    const sy = srcBox.y + srcBox.height / 2;
    const tx = targetPosition ? tgtBox.x + targetPosition.x : tgtBox.x + tgtBox.width / 2;
    const ty = targetPosition ? tgtBox.y + targetPosition.y : tgtBox.y + tgtBox.height / 2;

    await glideMouseTo(page, sx, sy, { steps: 20, stepDelay: 15 });
    await page.waitForTimeout(180);

    await page.mouse.down();
    await page.evaluate(() => {
        document.getElementById('e2e-visual-cursor')?.classList.add('dragging');
    });
    await page.waitForTimeout(150);

    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const x = sx + (tx - sx) * eased;
        const y = sy + (ty - sy) * eased;
        await page.mouse.move(x, y);
        await page.waitForTimeout(stepDelay);
    }

    // Re-sinkronisasi koordinat target jika container sempat auto-scroll saat drag lambat
    const freshBox = await targetLocator.boundingBox().catch(() => null);
    let finalX = tx;
    let finalY = ty;
    if (freshBox) {
        finalX = targetPosition ? freshBox.x + targetPosition.x : freshBox.x + freshBox.width / 2;
        finalY = targetPosition ? freshBox.y + targetPosition.y : freshBox.y + freshBox.height / 2;
        if (Math.hypot(finalX - tx, finalY - ty) > 2) {
            await page.mouse.move(finalX, finalY, { steps: 6 });
        }
    }
    setCursorPos(page, finalX, finalY);

    await page.waitForTimeout(350);

    await page.mouse.up();
    await page.evaluate(() => {
        const c = document.getElementById('e2e-visual-cursor');
        c?.classList.remove('dragging');
        c?.classList.remove('clicking');
        window.__e2ePromoteTopLayer?.();
    }).catch(() => {});

    if (pauseAfter > 0) {
        await page.waitForTimeout(pauseAfter);
    }
}

/**
 * Rekam semua uncaught JS pageerror & console.error agar dapat diverifikasi 0 error.
 */
export function attachErrorGuard(page) {
    const errors = [];

    page.on('pageerror', (err) => {
        errors.push(`PAGEERROR: ${err.message}`);
    });

    page.on('console', (msg) => {
        if (msg.type() === 'error') {
            const text = msg.text();
            if (!text.includes('favicon')) {
                errors.push(`CONSOLE.ERROR: ${text}`);
            }
        }
    });

    return {
        errors,
        assertNoErrors() {
            expect(errors, `Ditemukan error JS/Console di browser:\n${errors.join('\n')}`).toEqual([]);
        },
    };
}

/**
 * Tunggu sampai Livewire & Alpine selesai terhidrasi pada halaman aktif (tanpa hang menunggu asset/font eksternal).
 */
export async function waitForLivewireReady(page) {
    await page.waitForFunction(
        () => {
            if (!window.Livewire || !window.Alpine || !window.Flux) return false;
            const comp = document.querySelector('[wire\\:id]');
            return !comp || Boolean(comp.__livewire);
        },
        { timeout: 35_000 },
    );
}

/**
 * Navigasi cepat dengan domcontentloaded + jaminan Livewire/Alpine siap menerima klik & drag.
 */
export async function gotoPage(page, url) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForLivewireReady(page);
}

/**
 * Login melalui form standar Laravel Fortify (/login).
 */
export async function loginAs(page, email, password = 'password', { roleLabel = null } = {}) {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await waitForLivewireReady(page);
    const emailInput = page.locator('input[name="email"]:visible').first();
    const passwordInput = page.locator('input[name="password"]:visible').first();
    const submitBtn = page.locator('button[type="submit"]:visible').first();

    await expect(emailInput).toBeVisible();
    const who = roleLabel || (email.includes('admin') ? 'Admin' : 'User Tim');

    await smoothFill(page, emailInput, email, {
        label: `Login sebagai ${who} (${email})...`,
        pauseAfter: 220,
    });
    await smoothFill(page, passwordInput, password, { pauseAfter: 220 });

    await setActionLabel(page, `Masuk ke portal ${who}...`);
    if (IS_DEMO_MODE) {
        await smoothMoveTo(page, submitBtn, { steps: 18, stepDelay: 14 });
        await page.waitForTimeout(140);
    }
    await Promise.all([
        page.waitForURL((url) => !url.pathname.endsWith('/login'), {
            waitUntil: 'domcontentloaded',
            timeout: 60_000,
        }),
        submitBtn.click({ noWaitAfter: true }),
    ]);
    await page.waitForLoadState('domcontentloaded');
    if (IS_DEMO_MODE) {
        await page.waitForTimeout(350);
    }
}

/**
 * Set waktu simulasi DevModeHelper dalam sesi browser aktif.
 */
export async function setDevModeTime(page, isoDateTime, label = null) {
    if (label) {
        await setActionLabel(page, label, { tone: 'warn', pause: 500 });
    }
    const ok = await page.evaluate(async (time) => {
        const token = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
        const res = await fetch('/api/dev-mode/set-time', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': token,
                'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ time }),
        });
        return res.ok;
    }, isoDateTime);

    expect(ok, `Gagal set DevMode time ke ${isoDateTime}`).toBe(true);
}

/**
 * Reset waktu simulasi DevModeHelper kembali ke waktu sistem.
 */
export async function resetDevModeTime(page) {
    await page.evaluate(async () => {
        const token = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
        await fetch('/api/dev-mode/reset-time', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': token,
                'X-Requested-With': 'XMLHttpRequest',
            },
        });
    });
}
