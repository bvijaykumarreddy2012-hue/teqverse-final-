const token = process.env.TEQVERSE_GITHUB_TOKEN?.trim();

const headers = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'teqverse-hostinger-build-diagnostic'
};

if (token) headers.Authorization = `Bearer ${token}`;

async function check(label, url) {
  try {
    const response = await fetch(url, { headers, redirect: 'follow' });
    let payload = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try { payload = await response.json(); } catch { payload = null; }
    }
    console.log(`[GitHub access diagnostic] ${label}: HTTP ${response.status}`);
    return { status: response.status, payload };
  } catch (error) {
    console.log(`[GitHub access diagnostic] ${label}: REQUEST_ERROR (${error.name || 'Error'})`);
    return { status: 0, payload: null };
  }
}

async function main() {
  console.log(`[GitHub access diagnostic] TEQVERSE_GITHUB_TOKEN configured: ${token ? 'YES' : 'NO'}`);

  if (!token) {
    console.log('[GitHub access diagnostic] No token is available to this build process.');
    return;
  }

  const user = await check('Authenticated user', 'https://api.github.com/user');
  if (user.payload?.login) {
    console.log(`[GitHub access diagnostic] Authenticated username: ${user.payload.login}`);
  }

  await check(
    'Repository access',
    'https://api.github.com/repos/earnxpro/Teqverse-School-Management-Software'
  );

  const release = await check(
    'Latest release access',
    'https://api.github.com/repos/earnxpro/Teqverse-School-Management-Software/releases/latest'
  );

  if (release.payload && Array.isArray(release.payload.assets)) {
    const names = new Set(release.payload.assets.map(asset => asset.name));
    console.log(`[GitHub access diagnostic] app-release.apk present: ${names.has('app-release.apk') ? 'YES' : 'NO'}`);
    console.log(`[GitHub access diagnostic] release-manifest.json present: ${names.has('release-manifest.json') ? 'YES' : 'NO'}`);
  }
}

main().catch(error => {
  console.log(`[GitHub access diagnostic] Diagnostic failed safely (${error.name || 'Error'}).`);
});
