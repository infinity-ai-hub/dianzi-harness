/** Local Apple Silicon preview using the verified desktop runtime. */
import { join } from 'node:path'
import { createElectronBuilderConfig } from './electron-builder-config.mjs'

const config = createElectronBuilderConfig()
const root = join(import.meta.dirname, '..')
config.productName = '点子开工'
config.extraMetadata.productName = config.productName
config.mac.icon = join(root, 'resources/dianzi.icns')
config.mac.extendInfo.NSMicrophoneUsageDescription = '点子开工使用麦克风将语音转为输入框中的文字。'
config.directories.output = join(root, '.desktop-build/dianzi-local')
const icon = config.extraResources.find(resource => resource.to === 'icon.png')
if (!icon) throw new Error('Missing desktop icon resource')
icon.from = join(root, 'resources/dianzi.png')
export default config
