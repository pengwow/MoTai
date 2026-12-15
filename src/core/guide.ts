/**
 * The opening wizard's brief, checked once on the Host.
 *
 * The Client sends what the author filled in; this module decides what is a real
 * choice and what is a client bug. Only `scene` and `genre` are load-bearing: an
 * empty protagonist or worldview is a legitimate answer ("let the agent propose"),
 * and the `motai-start` skill knows how to say `（待定）` instead of inventing.
 *
 * Caps are character counts, not bytes, and truncation is deliberate: a writer who
 * pastes a whole page into "绝不做什么" should still get their book, with the brief
 * trimmed, not a failed creation.
 */
import { invalid } from './errors'
import type {
  BookGuide,
  FanficCp,
  FanficKind,
  GuideLength,
  GuidePov,
  GuideScene,
  GuideStepId,
  GuideStructure,
  GuideTemperature,
} from './types'

/** Whole-brief ceiling; the agent reads it, so it stays a brief. */
export const GUIDE_MAX_CHARS = 16_000
const TEXT_MAX = 300
const NEVER_MAX = 800
const GENRE_MAX = 40
const VOLUME_MAX = 300

const SCENES: readonly GuideScene[] = ['short', 'novella', 'serial', 'fanfic']
const LENGTHS: readonly GuideLength[] = ['short', 'medium', 'long']
const POVS: readonly GuidePov[] = ['first', 'third-limited', 'third-omniscient', 'multi']
const STRUCTURES: readonly GuideStructure[] = ['three-act', 'four-beat', 'webnovel']
const FANFIC_KINDS: readonly FanficKind[] = [
  'extend',
  'sequel',
  'if',
  'au',
  'cp',
  'crossover',
  'oc',
]
const FANFIC_CP: readonly FanficCp[] = ['canon', 'semi-canon', 'fandom', 'original']
const SKIP_STEPS: readonly GuideStepId[] = ['position', 'story', 'world', 'outline']

function record(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(`guide: ${label} must be an object`)
  }
  return value as Record<string, unknown>
}

function text(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw invalid(`guide: ${label} must be a string`)
  return value.replace(/\r\n?/g, '\n').trim().slice(0, max)
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw invalid(`guide: unknown ${label}`)
  }
  return value as T
}

/** A section that is allowed to be absent: absent and `{}` both mean "nothing filled in". */
function section(value: unknown, label: string): Record<string, unknown> {
  if (value === undefined || value === null) return {}
  return record(value, label)
}

/**
 * Normalize (and validate) the wizard payload.
 *
 * @param input - the raw `guide` field of a create request.
 * @returns a brief safe to write to `.motai/guide.json`.
 */
export function normalizeGuide(input: unknown): BookGuide {
  const raw = record(input, 'guide')
  if (raw.version !== 1) throw invalid('guide: version must be 1')

  const skippedValue = raw.skipped
  if (skippedValue !== undefined && skippedValue !== null && !Array.isArray(skippedValue)) {
    throw invalid('guide: skipped must be an array')
  }
  const skipped: GuideStepId[] = []
  for (const item of skippedValue ?? []) {
    if (typeof item !== 'string' || !SKIP_STEPS.includes(item as GuideStepId)) {
      throw invalid('guide: unknown skipped step')
    }
    if (!skipped.includes(item as GuideStepId)) skipped.push(item as GuideStepId)
  }

  const scene = oneOf(raw.scene, SCENES, 'scene')
  const genre = text(raw.genre, 'genre', GENRE_MAX)
  if (genre.length === 0 && !skipped.includes('position')) {
    throw invalid('guide: genre is required')
  }
  const temperature = raw.temperature
  if (
    typeof temperature !== 'number' ||
    !Number.isInteger(temperature) ||
    temperature < 1 ||
    temperature > 5
  ) {
    throw invalid('guide: temperature must be 1–5')
  }

  const story = section(raw.story, 'story')
  const protagonist = section(raw.protagonist, 'protagonist')
  const world = section(raw.world, 'world')
  const outline = section(raw.outline, 'outline')

  const volumesValue = outline.volumes
  if (volumesValue !== undefined && volumesValue !== null && !Array.isArray(volumesValue)) {
    throw invalid('guide: outline.volumes must be an array')
  }
  const volumesRaw: unknown[] = Array.isArray(volumesValue) ? volumesValue : []
  const volumes = volumesRaw.slice(0, 3).map((item) => {
    if (typeof item !== 'string') throw invalid('guide: outline.volumes must hold strings')
    return item.trim().slice(0, VOLUME_MAX)
  })
  while (volumes.length < 3) volumes.push('')

  let fanfic: BookGuide['fanfic']
  if (scene === 'fanfic') {
    // A skipped positioning step may leave the whole fanfic block open; the skill
    // then asks once for the source work, which cannot be inferred from the title.
    const value = skipped.includes('position')
      ? section(raw.fanfic, 'fanfic')
      : record(raw.fanfic, 'fanfic')
    const source = text(value.source, 'fanfic.source', TEXT_MAX)
    if (source.length === 0 && !skipped.includes('position')) {
      throw invalid('guide: a fanfic brief needs the source work')
    }
    fanfic = {
      source,
      characters: text(value.characters, 'fanfic.characters', TEXT_MAX),
      anchor: text(value.anchor, 'fanfic.anchor', TEXT_MAX),
      kind:
        value.kind === undefined || value.kind === null
          ? 'extend'
          : oneOf(value.kind, FANFIC_KINDS, 'fanfic kind'),
      cp:
        value.cp === undefined || value.cp === null
          ? 'canon'
          : oneOf(value.cp, FANFIC_CP, 'fanfic cp'),
    }
  }

  const guide: BookGuide = {
    version: 1,
    scene,
    length: oneOf(raw.length, LENGTHS, 'length'),
    genre,
    pov: oneOf(raw.pov, POVS, 'pov'),
    temperature: temperature as GuideTemperature,
    skipped,
    ...(fanfic === undefined ? {} : { fanfic }),
    story: {
      want: text(story.want, 'story.want', TEXT_MAX),
      obstacle: text(story.obstacle, 'story.obstacle', TEXT_MAX),
      stake: text(story.stake, 'story.stake', TEXT_MAX),
      conflict: text(story.conflict, 'story.conflict', TEXT_MAX),
      firstHook: text(story.firstHook, 'story.firstHook', TEXT_MAX),
    },
    protagonist: {
      name: text(protagonist.name, 'protagonist.name', TEXT_MAX),
      identity: text(protagonist.identity, 'protagonist.identity', TEXT_MAX),
      drive: text(protagonist.drive, 'protagonist.drive', TEXT_MAX),
      never: text(protagonist.never, 'protagonist.never', NEVER_MAX),
      speech: text(protagonist.speech, 'protagonist.speech', TEXT_MAX),
    },
    world: {
      physics: text(world.physics, 'world.physics', TEXT_MAX),
      cost: text(world.cost, 'world.cost', TEXT_MAX),
      society: text(world.society, 'world.society', TEXT_MAX),
      taboo: text(world.taboo, 'world.taboo', TEXT_MAX),
    },
    outline: {
      structure: oneOf(outline.structure, STRUCTURES, 'outline structure'),
      volumes,
      endState: text(outline.endState, 'outline.endState', TEXT_MAX),
    },
  }

  if (JSON.stringify(guide).length > GUIDE_MAX_CHARS) {
    throw invalid('guide: too large')
  }
  return guide
}
