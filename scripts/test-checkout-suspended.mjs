// Compatibility entrypoint. Builds an isolated prepared order, suspends new checkout, and verifies recovery.
import { spawnSync } from 'node:child_process';
const result = spawnSync(process.execPath, ['scripts/test-fixed-pack-commerce.cjs', '--suspended'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
