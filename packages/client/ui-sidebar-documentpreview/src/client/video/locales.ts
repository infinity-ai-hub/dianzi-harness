/** Locale-owned video renderer labels and status text. */
export const zh = {
  title: '视频',
  preview: '视频预览：{name}',
  failed: '无法播放该视频',
} satisfies Record<string, string>

/** Video renderer dictionary keys. */
export type VideoPreviewKey = keyof typeof zh

/** English dictionary matching the Chinese keys. */
export const en = {
  title: 'Video',
  preview: 'Video preview: {name}',
  failed: 'This video could not be played.',
} satisfies Record<VideoPreviewKey, string>

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Video preview selection, accessible name, and failure status text. */
    sidebarVideo: VideoPreviewKey
  }
}

export const ja = {
  title: '動画',
  preview: '動画プレビュー: {name}',
  failed: 'この動画を再生できませんでした。',
} satisfies Record<VideoPreviewKey, string>

export const es = {
  title: 'Video',
  preview: 'Vista previa de video: {name}',
  failed: 'No se pudo reproducir este video.',
} satisfies Record<VideoPreviewKey, string>

export const fr = {
  title: 'Vidéo',
  preview: 'Aperçu vidéo : {name}',
  failed: 'Impossible de lire cette vidéo.',
} satisfies Record<VideoPreviewKey, string>

export const de = {
  title: 'Video',
  preview: 'Videovorschau: {name}',
  failed: 'Dieses Video konnte nicht abgespielt werden.',
} satisfies Record<VideoPreviewKey, string>

export const ru = {
  title: 'Видео',
  preview: 'Предпросмотр видео: {name}',
  failed: 'Не удалось воспроизвести это видео.',
} satisfies Record<VideoPreviewKey, string>

export const pt = {
  title: 'Vídeo',
  preview: 'Prévia do vídeo: {name}',
  failed: 'Não foi possível reproduzir este vídeo.',
} satisfies Record<VideoPreviewKey, string>
