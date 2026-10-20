const fs = require('fs');
const path = require('path');

const apiBundlePath = path.resolve(__dirname, '..', 'api', 'index.js');

console.log('========================================================================');
console.log('  TEQVERSE ERP — Vercel Serverless API Bundle Verifier');
console.log('========================================================================\n');

if (!fs.existsSync(apiBundlePath)) {
  console.error(`  ✗ [FAIL] api/index.js does NOT exist!`);
  console.error(`         Run \`npm run build:api\` to compile the standalone serverless bundle.`);
  process.exit(1);
}

const stats = fs.statSync(apiBundlePath);
console.log(`  ✓ [PASS] api/index.js exists (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);

const bundleContent = fs.readFileSync(apiBundlePath, 'utf-8');

// 1. Audit for unresolved relative imports or requires
const relativeImportRegex = /(?:import\s+[^;]+?from\s*['"]\.\.?\/[^'"]+['"]|require\s*\(\s*['"]\.\.?\/[^'"]+['"]\s*\))/g;
const unresolvedMatches = bundleContent.match(relativeImportRegex) || [];

if (unresolvedMatches.length > 0) {
  console.error(`  ✗ [FAIL] Unresolved relative imports found inside api/index.js:`);
  unresolvedMatches.forEach(match => console.error(`         ${match}`));
  console.error(`         The bundle must be self-contained and contain zero relative module links.`);
  process.exit(1);
} else {
  console.log(`  ✓ [PASS] Zero unresolved relative imports found in api/index.js.`);
}

// 2. Audit for forbidden unbundled server references
const serverImportRegex = /from\s*['"][^'"]*server\/(?:db|routes|serverApp)[^'"]*['"]/g;
const serverMatches = bundleContent.match(serverImportRegex) || [];

if (serverMatches.length > 0) {
  console.error(`  ✗ [FAIL] Forbidden unbundled server/ references detected in api/index.js:`);
  serverMatches.forEach(match => console.error(`         ${match}`));
  process.exit(1);
} else {
  console.log(`  ✓ [PASS] Zero external server/ dependencies detected in api/index.js.`);
}

// 3. Verify ES Module export syntax
if (!bundleContent.includes('export {') && !bundleContent.includes('export default')) {
  console.error(`  ✗ [FAIL] api/index.js lacks standard ES Module export syntax.`);
  process.exit(1);
} else {
  console.log(`  ✓ [PASS] Verified standard ES Module export syntax.`);
}

console.log('\n========================================================================');
console.log('  VERIFICATION RESULT: API BUNDLE IS 100% SELF-CONTAINED');
console.log('========================================================================\n');
process.exit(0);
