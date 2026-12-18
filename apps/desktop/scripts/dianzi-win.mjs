/** Windows NSIS build configuration for Dianzi Desktop. */
import { join } from 'node:path'
import { createElectronBuilderConfig } from './electron-builder-config.mjs'

const config = createElectronBuilderConfig(process.env, 'win32', process.env.DSH_DESKTOP_TARGET_ARCH ?? 'x64')
const root = join(import.meta.dirname, '..')
config.productName = '点子开工'
config.extraMetadata.productName = config.productName
config.win.icon = join(root, 'resources/dianzi.png')
config.directories.output = join(root, '.desktop-build/dianzi-win')
const icon = config.extraResources.find(resource => resource.to === 'icon.png')
if (!icon) throw new Error('Missing desktop icon resource')
icon.from = join(root, 'resources/dianzi.png')
export default config
