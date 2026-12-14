import { spawn } from 'node:child_process';
import net from 'node:net';

// Keep a single dev listener. A second terminal must not crash with EADDRINUSE.
const HOST = '127.0.0.1';
const PORT = 7381;
let child = null;

const shutdown = () => {
  if (child && !child.killed) child.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const probe = net.createServer();
probe.once('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.log(
      `[dev] A server is already listening on ${HOST}:${PORT}. Use that terminal, or stop it first.`,
    );
    process.exit(0);
  }
  console.error(error);
  process.exit(1);
});
probe.listen(PORT, HOST, () => {
  probe.close(() => {
    // Default --watch follows imported packages too; only app source should restart the API.
    child = spawn(
      process.execPath,
      ['--watch', '--watch-path=src', '--env-file-if-exists=.env', 'src/server.js'],
      {
        stdio: 'inherit',
        env: process.env,
      },
    );
    child.on('exit', (code) => process.exit(code ?? 0));
  });
});
