import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const WORKER_SCRIPT = path.join(ROOT_DIR, 'ml', 'worker.py');
const METADATA_PATH = path.join(ROOT_DIR, 'ml', 'artifacts', 'model_metadata.json');

export class MLClient {
  constructor() {
    this.pythonCmd = process.env.PYTHON_BIN || 'python';
    this.child = null;
    this.ready = false;
    this.status = 'starting';
    this.lastError = null;
    this.nextId = 1;
    this.pending = new Map();
    this.readyWaiters = [];
    this.shuttingDown = false;
    this.metadata = this.loadMetadata();
  }

  loadMetadata() {
    try {
      if (fs.existsSync(METADATA_PATH)) {
        return JSON.parse(fs.readFileSync(METADATA_PATH, 'utf-8'));
      }
    } catch (err) {
      this.lastError = `Failed to read model metadata: ${err.message}`;
    }
    return null;
  }

  getMetadata() {
    if (!this.metadata) this.metadata = this.loadMetadata();
    return this.metadata;
  }

  getStatus() {
    return {
      status: this.status,
      ready: this.ready,
      error: this.lastError,
      modelVersion: this.metadata?.modelVersion || null,
      datasetSource: this.metadata?.datasetSource || null,
    };
  }

  start() {
    if (this.shuttingDown || this.child) return;
    if (!fs.existsSync(WORKER_SCRIPT)) {
      this.status = 'error';
      this.lastError = `ML worker not found at ${WORKER_SCRIPT}`;
      return;
    }

    this.metadata = this.loadMetadata();
    this.status = 'starting';
    this.ready = false;

    const child = spawn(this.pythonCmd, ['-u', WORKER_SCRIPT], {
      cwd: ROOT_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'ready') {
          this.ready = true;
          this.status = 'ready';
          this.lastError = null;
          while (this.readyWaiters.length > 0) {
            const w = this.readyWaiters.shift();
            w.resolve();
          }
          return;
        }
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.ok) {
          entry.resolve(msg.prediction);
        } else {
          entry.reject(new Error(msg.error || 'ML inference failed'));
        }
      } catch (err) {
        this.lastError = `Malformed ML worker output: ${err.message}`;
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString().trim();
      if (text) {
        this.lastError = text;
        console.error(`[ml-worker] ${text}`);
      }
    });

    child.on('error', (err) => {
      this.status = 'error';
      this.ready = false;
      this.lastError = `Failed to launch Python ML worker: ${err.message}`;
      this.failAllPending(new Error(this.lastError));
    });

    child.on('exit', (code) => {
      this.child = null;
      this.ready = false;
      if (!this.shuttingDown) {
        this.status = 'error';
        const err = new Error(`ML worker exited with code ${code}`);
        this.lastError = err.message;
        this.failAllPending(err);
        setTimeout(() => this.start(), 2500);
      }
    });
  }

  failAllPending(err) {
    for (const [, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
    while (this.readyWaiters.length > 0) {
      const w = this.readyWaiters.shift();
      w.reject(err);
    }
  }

  waitUntilReady(timeoutMs = 15000) {
    if (this.ready) return Promise.resolve();
    this.start();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('ML worker startup timed out'));
      }, timeoutMs);
      this.readyWaiters.push({
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }

  async predict(reading) {
    await this.waitUntilReady();
    if (!this.child || !this.child.stdin.writable) {
      throw new Error('ML worker is unavailable');
    }

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('ML prediction timed out'));
      }, 10000);

      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ id, reading })}\n`);
    });
  }

  stop() {
    this.shuttingDown = true;
    if (this.child) {
      this.child.kill('SIGTERM');
      this.child = null;
    }
  }
}
