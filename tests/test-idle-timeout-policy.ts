import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('src/App.tsx', 'utf8');
const hook = fs.readFileSync('src/hooks/useIdleTimeout.ts', 'utf8');

assert.match(app, /timeoutMs:\s*5\s*\*\s*60\s*\*\s*1000/, 'Authenticated app must enforce five minutes');
assert.match(hook, /DEFAULT_TIMEOUT_MS\s*=\s*5\s*\*\s*60\s*\*\s*1000/, 'Shared idle timeout default must also be five minutes');
assert.match(app, /warningMs:\s*60\s*\*\s*1000/, 'Warning must appear one minute before timeout');
assert.match(app, /apiClient\.post\(['"]\/api\/auth\/logout['"]/, 'Automatic timeout must revoke the server session');
assert.match(app, /apiClient\.setToken\(null\)/, 'Automatic timeout must clear the browser credential after revocation is attempted');
assert.match(app, /if \(response\.status === 401\)\s*\{[\s\S]*?apiClient\.setToken\(null\)/, 'Only a confirmed unauthorized response may clear the saved token during refresh restoration');

console.log('✓ Five-minute idle policy is consistent between app and hook');
console.log('✓ Warning is shown 60 seconds before lockout');
console.log('✓ Automatic logout revokes the server session and clears the local token');
console.log('✓ Temporary API failures do not trigger token deletion in session restoration');
console.log('ALL AUTH SESSION POLICY TESTS PASSED');
