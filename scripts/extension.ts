import { zipSync, strToU8 } from 'fflate'
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
const files = Object.fromEntries(
  readdirSync('extension')
    .filter((x) => !x.startsWith('.') && !x.endsWith('.d.ts'))
    .map((n) => [n, new Uint8Array(readFileSync('extension/' + n))]),
)
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'))
mkdirSync('public/downloads', { recursive: true })
for (const target of ['chrome', 'firefox']) {
  if (target === 'firefox') {
    manifest.background = { scripts: ['worker.js'] }
    for (const file of ['content.js', 'settings.js', 'worker.js', 'capture.js']) {
      files[file] = strToU8(readFileSync('extension/' + file, 'utf8').replaceAll('chrome.', 'browser.'))
    }
    manifest.browser_specific_settings = {
      gecko: {
        id: 'local-polyglot@xworkshop.local',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['personalCommunications', 'websiteContent'] },
      },
      gecko_android: { strict_min_version: '142.0' },
    }
    files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  }
  writeFileSync('public/downloads/polyglot-' + target + '.zip', zipSync(files))
}
