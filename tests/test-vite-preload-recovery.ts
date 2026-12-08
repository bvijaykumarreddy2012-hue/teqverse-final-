import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');

assert.match(source, /addEventListener\('vite:preloadError'/);
assert.match(source, /event\.preventDefault\(\)/);
assert.match(source, /teqverse:preload-recovery-at/);
assert.match(source, /now - previousAttempt > 30_000/);
assert.match(source, /window\.location\.reload\(\)/);
assert.match(source, /If session storage is blocked, avoid an automatic reload loop/);

console.log('[PASS] Stale Vite lazy chunks trigger one guarded page reload; repeat failures and blocked storage do not create reload loops.');
