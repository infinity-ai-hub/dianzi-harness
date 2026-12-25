/** Local Apple Silicon preview using the verified desktop runtime. */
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
}
const config = createElectronBuilderConfig(builderEnv)
config.productName = productName
config.protocols = [{ name: productName, schemes: [isBeta ? 'dianzi-beta' : 'dianzi'] }]
config.extraMetadata.name = artifactPrefix
config.extraMetadata.productName = productName
config.extraMetadata.author = { name: '点子开工' }
config.extraMetadata.version = dianziVersion
config.artifactName = `${artifactPrefix}-\${version}-\${os}-\${arch}.\${ext}`
config.mac.icon = join(root, 'resources/dianzi.icns')
config.mac.extendInfo.NSMicrophoneUsageDescription = `${productName}使用麦克风将语音转为输入框中的文字。`
config.dmg.format = process.env.DSH_DIANZI_DMG_FORMAT?.trim() || 'UDZO'
config.directories.output = join(root, '.desktop-build/dianzi-local')
const icon = config.extraResources.find(resource => resource.to === 'icon.png')
if (!icon) throw new Error('Missing desktop icon resource')
icon.from = join(root, 'resources/dianzi.png')
export default config
