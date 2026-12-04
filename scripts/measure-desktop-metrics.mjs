import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sidecarPath = path.resolve(root, 'src-tauri', 'resources', 'backend', 'server.cjs');
const distDir = path.resolve(root, 'dist');
const iconsDir = path.resolve(root, 'src-tauri', 'icons');
const tempDataDir = path.resolve(root, '.desktop-benchmark-tmp');

function walkDirSize(dirPath) {
  if (!fs.existsSync(dirPath)) return { files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = walkDirSize(full);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
  return { files, bytes };
}

function fmtMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

async function runBenchmark() {
  if (!fs.existsSync(sidecarPath)) {
    throw new Error(`Sidecar belum dibangun: ${sidecarPath}. Jalankan npm run desktop:prepare-sidecar.`);
  }

  fs.mkdirSync(tempDataDir, { recursive: true });
  const token = crypto.randomBytes(24).toString('hex');
  const startAt = performance.now();

  const child = spawn(process.execPath, [sidecarPath], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: '0',
      VO_LOCAL_ONLY: '1',
      VO_DESKTOP_MODE: '1',
      VO_DISABLE_STATIC: '1',
      VO_DISABLE_VITE: '1',
      VO_SIDECAR_AUTOSTART: '1',
      VO_PORTABLE_MODE: '1',
      VO_DATA_DIR: tempDataDir,
      VO_DESKTOP_TOKEN: token,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let boundPort = null;
  let logs = '';

  const readyPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout menunggu startup sidecar. Logs:\n${logs}`));
    }, 10_000);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      logs += text;
      const m = text.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) {
        boundPort = Number(m[1]);
        clearTimeout(timer);
        resolve(boundPort);
      }
    });

    child.stderr.on('data', (chunk) => {
      logs += chunk.toString();
    });

    child.once('exit', (code) => {
      if (boundPort === null) {
        clearTimeout(timer);
        reject(new Error(`Sidecar berhenti dini dengan kode ${code}. Logs:\n${logs}`));
      }
    });
  });

  try {
    const port = await readyPromise;
    const startupMs = Math.round(performance.now() - startAt);
    const baseUrl = `http://127.0.0.1:${port}`;

    // Verify health probe
    const healthRes = await fetch(`${baseUrl}/api/ai/health`);
    const healthJson = await healthRes.json();
    if (healthRes.status !== 200 || !healthJson.ok) {
      throw new Error(`Health check gagal: ${healthRes.status}`);
    }

    // Verify unauthorized private route returns 401
    const unauthRes = await fetch(`${baseUrl}/api/desktop/metrics`);
    if (unauthRes.status !== 401) {
      throw new Error(`Expected 401 without X-VO-Desktop-Token, got ${unauthRes.status}`);
    }

    // Verify authorized metrics & bridge status
    const metricsRes = await fetch(`${baseUrl}/api/desktop/metrics`, {
      headers: { 'X-VO-Desktop-Token': token },
    });
    const metricsJson = await metricsRes.json();
    if (metricsRes.status !== 200 || !metricsJson.ok) {
      throw new Error(`Metrics endpoint gagal: ${metricsRes.status}`);
    }

    const statusRes = await fetch(`${baseUrl}/api/ai/bridge/status`, {
      headers: { 'X-VO-Desktop-Token': token },
    });
    const statusJson = await statusRes.json();
    if (statusRes.status !== 200 || !statusJson.ok) {
      throw new Error(`Bridge status gagal: ${statusRes.status}`);
    }

    // Re-sample metrics after handling requests
    const metricsAfterRes = await fetch(`${baseUrl}/api/desktop/metrics`, {
      headers: { 'X-VO-Desktop-Token': token },
    });
    const metricsAfter = await metricsAfterRes.json();

    // Clean shutdown via SIGTERM
    const exitPromise = new Promise((resolve) => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    child.kill('SIGTERM');
    const exitResult = await exitPromise;

    const sidecarSize = fs.statSync(sidecarPath).size;
    const distSummary = walkDirSize(distDir);
    const iconsSummary = walkDirSize(iconsDir);

    const report = {
      sidecarStartupMs: startupMs,
      loopbackBoundHost: '127.0.0.1',
      boundPort: port,
      unauthorizedRejectedStatus: unauthRes.status,
      authorizedMetricsStatus: metricsRes.status,
      bridgeMode: statusJson.bridge?.provider ?? 'mock',
      zeroCostMode: Boolean(statusJson.bridge?.zeroCostMode),
      coldRssMiB: Number((metricsJson.memory.rssBytes / (1024 * 1024)).toFixed(2)),
      coldHeapUsedMiB: Number((metricsJson.memory.heapUsedBytes / (1024 * 1024)).toFixed(2)),
      postRequestRssMiB: Number((metricsAfter.memory.rssBytes / (1024 * 1024)).toFixed(2)),
      postRequestHeapUsedMiB: Number((metricsAfter.memory.heapUsedBytes / (1024 * 1024)).toFixed(2)),
      cleanShutdownCode: exitResult.code,
      bundleSizes: {
        sidecarCjsBytes: sidecarSize,
        sidecarCjsMiB: fmtMiB(sidecarSize),
        distFiles: distSummary.files,
        distBytes: distSummary.bytes,
        distMiB: fmtMiB(distSummary.bytes),
        iconsFiles: iconsSummary.files,
        iconsBytes: iconsSummary.bytes,
      },
    };

    console.log('=== Virtual Office AI Sidecar & Bundle Benchmark ===');
    console.log(JSON.stringify(report, null, 2));

    if (exitResult.code !== 0) {
      throw new Error(`Sidecar tidak keluar dengan exit code 0 (got ${exitResult.code})`);
    }
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGKILL');
    }
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
}

runBenchmark().catch((err) => {
  console.error('[Benchmark Failed]', err);
  process.exit(1);
});
