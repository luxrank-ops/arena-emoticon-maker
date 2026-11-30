// Compatibility entrypoint. Commerce route tests are now self-contained and never use a real payment server.
import { spawnSync } from 'node:child_process';
const result = spawnSync(process.execPath, ['scripts/test-fixed-pack-commerce.cjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
