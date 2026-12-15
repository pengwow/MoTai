/**
 * 图片模型：供应商预设，以及「要画什么」和一条 HTTP 请求之间的翻译。
 *
 * 这一层不联网、不读凭据、不碰书库：它把设置翻成请求体，把响应翻回一张图，
 * 把状态码翻成人话。签名、超时、字节上限归 Host；裁切和排版归客户端。
 */
import type {
  ImageModelSettings,
  ImageProviderId,
  ImageProviderPreset,
} from './types'

/** 出图请求的上限。出图常要 10–30 秒，给到 90 秒仍然超时就是这家不行。 */
export const IMAGE_REQUEST_TIMEOUT_MS = 90_000
/** 探针只验地址和密钥，不该等出图那么久。 */
export const IMAGE_PROBE_TIMEOUT_MS = 15_000
/** `url` 型返回还要再下载一次，这一步走 CDN，30 秒足够。 */
export const IMAGE_DOWNLOAD_TIMEOUT_MS = 30_000
/** 一张封面的原图不该有 6 MB；超过就当对方返错了东西。 */
export const IMAGE_MAX_BYTES = 6 * 1024 * 1024

/**
 * 预设只负责填地址和建议模型，填入之后仍然可改。
 *
 * `async` 标记提交-轮询式的服务商：它们的接口不是一次请求一张图，首版不接，
 * 选中时界面直接说清楚，而不是让用户等到超时。
 */
export const IMAGE_PROVIDER_PRESETS: readonly ImageProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-image-1',
    priceNote: '按张计费',
    async: false,
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Kwai-Kolors/Kolors',
    priceNote: '按张计费',
    async: false,
  },
  {
    id: 'ark',
    name: '火山方舟',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seedream-4-0-250828',
    priceNote: '按张计费',
    async: true,
  },
  {
    id: 'dashscope',
    name: '阿里百炼',
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    model: 'wanx2.1-t2i-plus',
    priceNote: '按张计费',
    async: true,
  },
  {
    id: 'zhipu',
    name: '智谱 BigModel',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'cogview-3-flash',
    priceNote: '按张计费',
    async: false,
  },
  {
    id: 'custom',
    name: '自定义',
    baseUrl: '',
    model: '',
    priceNote: '按服务商',
    async: false,
  },
]

const PROVIDER_IDS = IMAGE_PROVIDER_PRESETS.map((preset) => preset.id)

export function isImageProviderId(value: unknown): value is ImageProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as string[]).includes(value)
}

export function imageProviderPreset(id: ImageProviderId): ImageProviderPreset {
  return (
    IMAGE_PROVIDER_PRESETS.find((preset) => preset.id === id) ??
    IMAGE_PROVIDER_PRESETS.find((preset) => preset.id === 'custom')!
  )
}

/** 提交-轮询式服务商：首版不接，界面据此给出提示而不是静默失败。 */
export function isAsyncProvider(id: ImageProviderId): boolean {
  return imageProviderPreset(id).async
}

/**
 * 地址去空白与末尾斜杠。
 *
 * 用户粘 `https://api.openai.com/v1/` 是常态，而拼接时会多出一条 `//images/...`，
 * 有的网关能忍，有的直接 404。
 */
export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

/** 只接受 http(s)：`file://` 之类的地址不该出现在这里。 */
export function isHttpUrl(value: string): boolean {
  if (value.length === 0) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * 读取设置的默认形状。
 *
 * 老书库没有 `imageModel` 段，缺省指向 OpenAI 的地址与模型：界面上看得见「要填什么」，
 * 但密钥没配之前按钮仍然是禁用的。
 */
export function normalizeImageModelSettings(raw: unknown): ImageModelSettings {
  const record = (raw ?? {}) as Partial<ImageModelSettings>
  const provider = isImageProviderId(record.provider) ? record.provider : 'openai'
  const preset = imageProviderPreset(provider)
  const baseUrl = typeof record.baseUrl === 'string' ? normalizeBaseUrl(record.baseUrl) : preset.baseUrl
  const model = typeof record.model === 'string' ? record.model.trim() : preset.model
  const lastCheck = record.lastCheck
  return {
    provider,
    baseUrl,
    model,
    lastCheck:
      lastCheck && typeof lastCheck === 'object' && typeof lastCheck.at === 'string'
        ? {
            at: lastCheck.at,
            ok: lastCheck.ok === true,
            message: typeof lastCheck.message === 'string' ? lastCheck.message : '',
          }
        : null,
  }
}

/**
 * 凭据记录的 key：一供应商一条，换一家不覆盖上一家的密钥。
 *
 * 语法是 DSH 凭据库要求的 `<小写 scope>/<小写 id>`；预设 id 天然满足，
 * `custom` 也是。这里返回普通字符串——记录的品牌只是类型，运行时就是字符串。
 */
export function credentialIdOf(provider: ImageProviderId): string {
  return `motai/image-${provider}`
}

/**
 * 竖图的尺寸。
 *
 * 封面是 2:3，接近这个比例的图裁切损失最小。不认识的服务商退回方形：
 * 方形图两边会被切掉，但至少能出片，而不是发一个对方不认识的尺寸过去。
 */
export function imageSizeOf(provider: ImageProviderId, model: string): string {
  const name = model.toLowerCase()
  if (provider === 'openai') return '1024x1536'
  if (provider === 'siliconflow') return '1024x1536'
  if (provider === 'ark') return name.includes('seedream') ? '1024x1536' : '1024x1024'
  if (provider === 'dashscope') return '1024x1536'
  // 智谱两家分开算：`glm-image` 走 32 的倍数、2048 上限那一档，推荐值里最接近 3:4 的是
  // 1088×1472；cogview 系列走另一档枚举，864×1152 正好是 3:4。
  if (provider === 'zhipu') return name.includes('glm-image') ? '1088x1472' : '864x1152'
  return '1024x1024'
}

/** 换服务商时该带过去的地址与模型；`custom` 不覆盖已填内容。 */
export function seedForProvider(
  provider: ImageProviderId,
  current: ImageModelSettings,
): ImageModelSettings {
  const preset = imageProviderPreset(provider)
  if (provider === 'custom') return { ...current, provider }
  return {
    ...current,
    provider,
    ...(preset.baseUrl.length > 0 ? { baseUrl: preset.baseUrl } : {}),
    ...(preset.model.length > 0 ? { model: preset.model } : {}),
  }
}

/** 编辑器与测试按钮共用的「这份配置够不够出图」。 */
export function isImageModelConfigured(
  settings: ImageModelSettings,
  hasKey: boolean,
): boolean {
  return hasKey && settings.baseUrl.length > 0 && settings.model.length > 0
}

/**
 * 封面提示词。
 *
 * 只带这一次需要的文字（书名、作者、简介、作者自己写的要求），正文永远不出本机。
 * 「不要任何文字」写在最前面：图片模型对中文标题的还原几乎必错，而书名是读者
 * 唯一一定会读的字，所以画面里不留字、标题交给墨台自己排。
 */
export function imagePromptOf(input: {
  title: string
  author: string
  summary: string
  hint?: string
}): string {
  const parts = [
    '为一部小说画封面插画。',
    '画面里不要出现任何文字、字母、数字、标点或水印——书名与作者由排版另外加上去。',
    `书名：《${input.title}》。`,
  ]
  if (input.author.length > 0) parts.push(`作者：${input.author}。`)
  if (input.summary.length > 0) parts.push(`故事简介：${input.summary.slice(0, 600)}`)
  parts.push('构图：竖幅；主体居中偏上；画面下三分之一留出安静、颜色较深的区域，给标题留位置。')
  parts.push('风格：贴合简介的题材与年代，克制、有纸张质感，避免夸张的商业海报感。')
  if (input.hint && input.hint.length > 0) parts.push(`作者的额外要求：${input.hint.slice(0, 200)}`)
  return parts.join('\n')
}

/**
 * 请求体：OpenAI 兼容的 `/images/generations`。
 *
 * 只带三个各家都认的字段。`n` 默认 1，`response_format` 反倒是风险：OpenAI 的
 * `gpt-image-1` 不认这个参数（它总是回 b64），智谱的文档里也没有它，多带一个就可能
 * 400。返回是 url 还是 b64 由 `parseImageResponse` 两种都接住，这里不必指定。
 */
export function buildImageRequest(
  config: Pick<ImageModelSettings, 'provider' | 'baseUrl' | 'model'>,
  prompt: string,
  size: string = imageSizeOf(config.provider, config.model),
): { url: string; init: RequestInit } {
  return {
    url: `${normalizeBaseUrl(config.baseUrl)}/images/generations`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, prompt, size }),
    },
  }
}

/** Host 拼出请求头：密钥只在这一步露一次面。 */
export function imageAuthHeaders(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}` }
}

export type ImageAnswer =
  | { kind: 'b64'; data: string }
  | { kind: 'url'; url: string }

/**
 * 读供应商的答案。
 *
 * 标准形状是 `{ data: [{ b64_json }] }`；也有的实现只给 `url`，那就让 Host 再下载一次。
 * 两者都没有时返回 `null`，由调用方报「返回里没有图」，而不是把错误页当封面存进去。
 */
export function parseImageResponse(json: unknown): ImageAnswer | null {
  const record = json as { data?: unknown } | null
  const list = record?.data
  if (!Array.isArray(list) || list.length === 0) return null
  const first = list[0] as { b64_json?: unknown; url?: unknown } | null
  if (typeof first?.b64_json === 'string' && first.b64_json.length > 0) {
    return { kind: 'b64', data: first.b64_json }
  }
  if (typeof first?.url === 'string' && isHttpUrl(first.url)) {
    return { kind: 'url', url: first.url }
  }
  return null
}

/** 供应商原话最多带 160 字：够定位问题，又不至于把整页 HTML 塞进界面。 */
function excerptOf(body: string): string {
  const text = body.replace(/\s+/g, ' ').trim()
  if (text.length === 0) return ''
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

/**
 * 把状态码翻成一句能照着做的事。
 *
 * 401 与 403 都是「密钥这条线不对」，429 常常是余额而不是频率（国内服务商尤甚），
 * 所以每种都给出两个可能，而不是只说「请求失败」。
 */
export function describeImageError(status: number, body: string): string {
  const tail = excerptOf(body)
  const base = (() => {
    if (status === 401 || status === 403) return '密钥无效，或这个密钥没有出图权限'
    if (status === 402) return '余额不足'
    if (status === 404) return '接口地址不对，或这家没有 /images/generations'
    if (status === 429) return '被限流了，或账户余额不足'
    if (status === 400 || status === 422) return '服务商拒了这次请求的参数'
    if (status >= 500) return '图片服务商暂时不可用'
    return '图片服务商返回了错误'
  })()
  return tail.length > 0 ? `${base}（HTTP ${status}）：${tail}` : `${base}（HTTP ${status}）`
}

/** 认图片靠文件头，不靠扩展名或 Content-Type：这两样都可能是错的。 */
export function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif'
  return null
}
