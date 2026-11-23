const fs = require('node:fs');
const path = require('node:path');

const sitemapPath = path.join(process.cwd(), 'public', 'sitemap.xml');
if (!fs.existsSync(sitemapPath)) {
  throw new Error('public/sitemap.xml is missing; cannot refresh sitemap lastmod dates.');
}

const today = new Date().toISOString().slice(0, 10);
const xml = fs.readFileSync(sitemapPath, 'utf8');
if (!/<urlset[\s>]/i.test(xml) || !/<url>/i.test(xml)) {
  throw new Error('public/sitemap.xml is not a valid URL set.');
}
const refreshed = xml.replace(/<lastmod>[^<]*<\/lastmod>/gi, '<lastmod>' + today + '</lastmod>');
if (refreshed === xml && !/<lastmod>/i.test(xml)) {
  throw new Error('Sitemap URLs must each contain a lastmod element.');
}
fs.writeFileSync(sitemapPath, refreshed, 'utf8');
console.log('[SEO] Refreshed sitemap lastmod dates to ' + today);
