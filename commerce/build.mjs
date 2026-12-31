// Optional single-file build for an offline demo. Does not run the RELAY build.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
const here = (path) => new URL(path, import.meta.url)
const out = here('../output/commerce/')
await mkdir(out, { recursive: true })
const js = await build({
  entryPoints: [fileURLToPath(here('app.mjs'))],
  bundle: true,
  write: false,
  format: 'iife',
  charset: 'utf8',
})
const css = await readFile(here('style.css'), 'utf8')
let html = (await readFile(here('index.html'), 'utf8'))
  .replace('<link rel="stylesheet" href="./style.css">', () => '<style>' + css + '</style>')
  .replace(
    '<script type="module" src="./app.mjs"></script>',
    () => '<script>' + js.outputFiles[0].text + '</script>',
  )
try {
  const photo = await readFile(new URL('Cover.png', out))
  html = html.replace(
    /<div class="photo">.*?<\/div>/,
    () =>
      '<div class="photo"><img alt="" src="data:image/png;base64,' +
      photo.toString('base64') +
      '"></div>',
  )
} catch (err) {
  if (err.code !== 'ENOENT') throw err
}
await writeFile(new URL('RELAY-Commerce-Assurance.html', out), html)
