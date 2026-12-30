/** Localized UI copy for media generation tool cards and settings. */

export const en = {
  'settings.nav': 'Media generation',
  'settings.title': 'Media generation',
  'settings.description': 'Choose the default models used when the assistant generates images or videos.',
  'settings.groupModels': 'Default models',
  'settings.imageModelLabel': 'Default image model',
  'settings.imageModelHint': 'Used by generate_image when you do not specify a model.',
  'settings.videoModelLabel': 'Default video model',
  'settings.videoModelHint': 'Used by generate_video when you do not specify a model.',
  'settings.emptyModels': 'No available models',
  'settings.saving': 'Saving...',
  'settings.saveFailed': 'Failed to save default model. Please try again.',
  'card.image.title': 'Generate image',
  'card.image.preparing': 'Preparing image generation...',
  'card.image.running': 'Generating image...',
  'card.image.ok': 'Image generated',
  'card.image.error': 'Image generation failed',
  'card.image.stopped': 'Image generation stopped',
  'card.image.openInSidebar': 'Preview',
  'card.image.loadError': 'Unable to load preview',
  'card.video.title': 'Generate video',
  'card.video.preparing': 'Preparing video generation...',
  'card.video.running': 'Rendering video...',
  'card.video.background': 'Running in background',
  'card.video.ok': 'Video generated',
  'card.video.error': 'Video generation failed',
  'card.video.stopped': 'Video generation stopped',
  'card.video.openInSidebar': 'Open in sidebar',
  'card.inspect': 'Inspect',
} as const

export type MediaClientLocaleKey = keyof typeof en
export type MediaClientDictionary = Record<MediaClientLocaleKey, string>

export const zh: MediaClientDictionary = {
  'settings.nav': '媒体生成',
  'settings.title': '媒体生成',
  'settings.description': '选择助手生成图片或视频时默认使用的模型。',
  'settings.groupModels': '默认模型',
  'settings.imageModelLabel': '默认图片生成模型',
  'settings.imageModelHint': '未在对话中指定生图模型时默认使用。',
  'settings.videoModelLabel': '默认视频生成模型',
  'settings.videoModelHint': '未在对话中指定视频模型时默认使用。',
  'settings.emptyModels': '暂无可用模型',
  'settings.saving': '保存中...',
  'settings.saveFailed': '保存默认模型失败，请稍后重试。',
  'card.image.title': '生成图片',
  'card.image.preparing': '准备生成图片...',
  'card.image.running': '正在生成图片...',
  'card.image.ok': '图片已生成',
  'card.image.error': '图片生成失败',
  'card.image.stopped': '图片生成已中断',
  'card.image.openInSidebar': '预览大图',
  'card.image.loadError': '无法加载预览图',
  'card.video.title': '生成视频',
  'card.video.preparing': '准备生成视频...',
  'card.video.running': '正在渲染视频...',
  'card.video.background': '后台渲染中',
  'card.video.ok': '视频已生成',
  'card.video.error': '视频生成失败',
  'card.video.stopped': '视频生成已中断',
  'card.video.openInSidebar': '在侧边栏打开',
  'card.inspect': '查看详情',
}

export const ja: MediaClientDictionary = { ...en }
export const es: MediaClientDictionary = { ...en }
export const fr: MediaClientDictionary = { ...en }
export const de: MediaClientDictionary = { ...en }
export const ru: MediaClientDictionary = { ...en }
export const pt: MediaClientDictionary = { ...en }
