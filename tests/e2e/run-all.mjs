/**
 * Runs every end-to-end check against the built app, one after another.
 *
 *   npm run test:e2e
 *
 * Each script launches Athar with a throw-away data folder (test-output/),
 * drives the real interface and prints one line per check.
 * 07-installed.mjs and 10-upgrade.mjs are not part of this run: they need the path of a packaged app.
 */
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const scripts = readdirSync(here)
  .filter((name) => /^\d\d-.*\.mjs$/.test(name) && !/^(07|10)-/.test(name))
  .sort()

let failed = 0
for (const script of scripts) {
  console.log(`\n── ${script} ──`)
  const result = spawnSync(process.execPath, [join(here, script)], { stdio: 'inherit' })
  if (result.status !== 0) failed++
}
console.log(failed ? `\n${failed} of ${scripts.length} test files failed` : `\nAll ${scripts.length} test files passed`)
process.exit(failed ? 1 : 0)
