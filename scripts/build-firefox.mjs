// Converts the Chromium manifest in dist-firefox into a Firefox MV3 manifest.
import { readFileSync, writeFileSync } from 'node:fs';

const manifestPath = 'dist-firefox/manifest.json';
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

// Firefox does not know the Chrome-only permissions.
manifest.permissions = manifest.permissions.filter(
  (permission) => permission !== 'sidePanel' && permission !== 'favicon'
);

// Firefox uses sidebar_action instead of side_panel.
delete manifest.side_panel;
manifest.sidebar_action = {
  default_icon: manifest.icons,
  default_title: manifest.name,
  default_panel: 'index.html'
};

// Firefox does not support background.service_worker in MV3.
// It runs an event page from background.scripts instead.
manifest.background = {
  scripts: ['background.js'],
  type: 'module'
};

// Firefox has no _favicon service.
for (const entry of manifest.web_accessible_resources ?? []) {
  entry.resources = entry.resources.filter((resource) => resource !== '_favicon/*');
}

// tabGroups needs Firefox 139.
manifest.browser_specific_settings = {
  gecko: {
    id: 'island-manager@example.com',
    strict_min_version: '139.0'
  }
};

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Prepared Firefox manifest at ${manifestPath}`);
