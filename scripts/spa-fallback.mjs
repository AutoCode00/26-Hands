// GitHub Pages serves 404.html for unknown paths; the same page lets the router take over.
import { copyFileSync, writeFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
if (process.env.SITE_DOMAIN) writeFileSync('dist/CNAME', process.env.SITE_DOMAIN + '\n');
