/** Windows NSIS build configuration for Dianzi Desktop. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElectronBuilderConfig } from './electron-builder-config.mjs'

const root = join(import.meta.dirname, '..')
const dianziVersion = process.env.DSH_DIANZI_VERSION?.trim()
  || JSON.parse(readFileSync(join(root, 'dianzi-version.json'), 'utf8')).version
const productName = process.env.DSH_DIANZI_PRODUCT_NAME?.trim() || '点子开工'
const artifactPrefix = process.env.DSH_DIANZI_ARTIFACT_PREFIX?.trim() || 'dianzi-harness'
const isBeta = artifactPrefix.endsWith('-beta')
const builderEnv = {
  ...process.env,
  DSH_DESKTOP_APP_ID: process.env.DSH_DESKTOP_APP_ID?.trim()
    || (isBeta ? 'com.dianzikaigong.harness.beta' : 'com.dianzikaigong.harness'),
  DSH_DESKTOP_AUTO_UPDATE_ENV: process.env.DSH_DESKTOP_AUTO_UPDATE_ENV || 'production',
  DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN: process.env.DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN || 'https://harness-desktop.dzfile.com',
}
const config = createElectronBuilderConfig(builderEnv, 'win32', process.env.DSH_DESKTOP_TARGET_ARCH ?? 'x64')
delete config.extraMetadata.dshMandatoryUpdatePolicy
config.productName = productName
config.protocols = [{ name: productName, schemes: [isBeta ? 'dianzi-beta' : 'dianzi'] }]
config.extraMetadata.name = artifactPrefix
config.extraMetadata.productName = productName
config.extraMetadata.author = { name: '点子开工' }
config.extraMetadata.version = dianziVersion
config.artifactName = `${artifactPrefix}-\${version}-\${os}-\${arch}.\${ext}`
config.win.icon = join(root, 'resources/dianzi-windows.png')
config.directories.output = join(root, '.desktop-build/dianzi-win')
const icon = config.extraResources.find(resource => resource.to === 'icon.png')
if (!icon) throw new Error('Missing desktop icon resource')
icon.from = join(root, 'resources/dianzi-windows.png')
const trayIcon = config.extraResources.find(resource => resource.to === 'tray.ico')
if (!trayIcon) throw new Error('Missing desktop tray icon resource')
trayIcon.from = join(root, 'resources/dianzi-tray.ico')
export default config
