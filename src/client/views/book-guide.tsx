/**
 * The opening wizard's steps 2–5.
 *
 * Pure presentation plus two pure helpers (`toBookGuide`, `stepProblem`): the
 * editor owns the dialog, the network and the step index; this file knows what a
 * "positioning" question looks like and how the answers become the brief the
 * `motai-start` skill reads. Keeping the genre preset table here means the Host
 * never has to know how a wizard hint is worded.
 */
import * as React from 'react'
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
} from '../../core/types'
import type { Translate } from '../ctx'
import { button, column, hint, input, label, textarea, uiFont } from '../styles'

/** The wizard's own genre ids; the brief stores the localized words. */
export type GenreId =
  | 'xianxia'
  | 'urban'
  | 'scifi'
  | 'mystery'
  | 'romance'
  | 'wuxia'
  | 'infinite'
  | 'horror'
  | 'cthulhu'
  | 'realism'
  | 'comedy'
  | 'other'

export interface GuideDraft {
  scene: GuideScene
  length: GuideLength
  genre: GenreId | ''
  /** Free text when the author picked 「其他」. */
  genreCustom: string
  pov: GuidePov
  temperature: GuideTemperature
  /** Steps the author handed to the agent; values are kept while skipped. */
  skipped: Record<GuideStepId, boolean>
  fanfic: {
    source: string
    characters: string
    anchor: string
    kind: FanficKind
    cp: FanficCp
  }
  story: {
    want: string
    obstacle: string
    stake: string
    conflict: string
    firstHook: string
  }
  protagonist: {
    name: string
    identity: string
    drive: string
    never: string
    speech: string
  }
  world: {
    physics: string
    cost: string
    society: string
    taboo: string
  }
  outline: {
    structure: GuideStructure
    volumes: [string, string, string]
    endState: string
  }
}

export function emptyGuide(): GuideDraft {
  return {
    scene: 'serial',
    length: 'long',
    genre: '',
    genreCustom: '',
    pov: 'third-limited',
    temperature: 2,
    skipped: { position: false, story: false, world: false, outline: false },
    fanfic: { source: '', characters: '', anchor: '', kind: 'extend', cp: 'canon' },
    story: { want: '', obstacle: '', stake: '', conflict: '', firstHook: '' },
    protagonist: { name: '', identity: '', drive: '', never: '', speech: '' },
    world: { physics: '', cost: '', society: '', taboo: '' },
    outline: { structure: 'webnovel', volumes: ['', '', ''], endState: '' },
  }
}

const GENRE_KEYS: Record<GenreId, string> = {
  xianxia: 'guideGenreXianxia',
  urban: 'guideGenreUrban',
  scifi: 'guideGenreScifi',
  mystery: 'guideGenreMystery',
  romance: 'guideGenreRomance',
  wuxia: 'guideGenreWuxia',
  infinite: 'guideGenreInfinite',
  horror: 'guideGenreHorror',
  cthulhu: 'guideGenreCthulhu',
  realism: 'guideGenreRealism',
  comedy: 'guideGenreComedy',
  other: 'guideGenreOther',
}

const GENRE_IDS: readonly GenreId[] = [
  'xianxia',
  'urban',
  'scifi',
  'mystery',
  'romance',
  'wuxia',
  'infinite',
  'horror',
  'cthulhu',
  'realism',
  'comedy',
  'other',
]

const SCENE_KEYS: Record<GuideScene, string> = {
  short: 'guideSceneShort',
  novella: 'guideSceneNovella',
  serial: 'guideSceneSerial',
  fanfic: 'guideSceneFanfic',
}

const LENGTH_KEYS: Record<GuideLength, string> = {
  short: 'guideLengthShort',
  medium: 'guideLengthMedium',
  long: 'guideLengthLong',
}

const POV_KEYS: Record<GuidePov, string> = {
  first: 'guidePovFirst',
  'third-limited': 'guidePovThirdLimited',
  'third-omniscient': 'guidePovThirdOmniscient',
  multi: 'guidePovMulti',
}

const STRUCTURE_KEYS: Record<GuideStructure, string> = {
  'three-act': 'guideStructureThreeAct',
  'four-beat': 'guideStructureFourBeat',
  webnovel: 'guideStructureWebnovel',
}

const FANFIC_KIND_KEYS: Record<FanficKind, string> = {
  extend: 'guideFanficExtend',
  sequel: 'guideFanficSequel',
  if: 'guideFanficIf',
  au: 'guideFanficAu',
  cp: 'guideFanficCpKind',
  crossover: 'guideFanficCrossover',
  oc: 'guideFanficOc',
}

const FANFIC_CP_KEYS: Record<FanficCp, string> = {
  canon: 'guideFanficCanon',
  'semi-canon': 'guideFanficSemiCanon',
  fandom: 'guideFanficFandom',
  original: 'guideFanficOriginal',
}

const TEMP_KEYS: readonly string[] = [
  'guideTemp1',
  'guideTemp2',
  'guideTemp3',
  'guideTemp4',
  'guideTemp5',
]

const SKIP_STEP_IDS: readonly GuideStepId[] = ['position', 'story', 'world', 'outline']

/** Wizard step number (1–4) to its brief section. */
export function stepIdOf(step: 1 | 2 | 3 | 4): GuideStepId {
  return SKIP_STEP_IDS[step - 1]!
}

/** Scene defaults; a length the author changed away from the old default is kept. */
function lengthFor(scene: GuideScene): GuideLength {
  if (scene === 'short') return 'short'
  if (scene === 'novella') return 'medium'
  if (scene === 'serial') return 'long'
  return 'long'
}

function structureFor(scene: GuideScene): GuideStructure {
  return scene === 'serial' ? 'webnovel' : 'three-act'
}

/**
 * Apply a scene change without wiping choices the author made by hand.
 *
 * A length or structure still equal to the previous scene's default is "not a
 * decision yet" and follows the new scene; anything else was picked deliberately
 * and stays.
 */
export function withScene(draft: GuideDraft, scene: GuideScene): GuideDraft {
  return {
    ...draft,
    scene,
    length: draft.length === lengthFor(draft.scene) ? lengthFor(scene) : draft.length,
    outline: {
      ...draft.outline,
      structure:
        draft.outline.structure === structureFor(draft.scene)
          ? structureFor(scene)
          : draft.outline.structure,
    },
  }
}

type WorldFields = GuideDraft['world']

const PRESETS: Record<Exclude<GenreId, 'other'>, Record<'zh' | 'en', WorldFields>> = {
  xianxia: {
    zh: {
      physics: '灵气：吐纳、结丹、渡劫；境界之间有硬门槛。',
      cost: '用超过境界的力量折损寿元；渡劫失败身死。',
      society: '宗门与世家把持功法与资源；散修无依。',
      taboo: '不可违天道；不可越境强用。',
    },
    en: {
      physics: 'Qi: breathing, core formation, tribulation; hard gates between realms.',
      cost: 'Power beyond your realm burns lifespan; a failed tribulation kills.',
      society: 'Sects and clans hold techniques and resources; lone cultivators have none.',
      taboo: 'Never defy the heavenly order; never use power beyond your realm.',
    },
  },
  urban: {
    zh: {
      physics: '能力觉醒；能力有明确边界，不能凭空创造物质。',
      cost: '副作用与暴露风险；用得越狠，痕迹越难藏。',
      society: '现代社会里有一个隐秘圈子；普通人对它一无所知。',
      taboo: '不能在公开场合暴露能力；不能控制普通人。',
    },
    en: {
      physics: 'Awakened powers with hard limits; nothing is created from nothing.',
      cost: 'Side effects and exposure; the harder the use, the harder the trace to hide.',
      society: 'A hidden circle inside modern society; ordinary people know nothing.',
      taboo: 'Never expose powers in public; never control ordinary people.',
    },
  },
  scifi: {
    zh: {
      physics: '技术或装置给出能力；受能量、距离、权限限制。',
      cost: '副作用、伦理代价、被系统记录。',
      society: '联邦、公司或舰队掌握技术；边缘人只能捡剩下的。',
      taboo: '不可越权改造；不可把技术交给没有授权的人。',
    },
    en: {
      physics: 'Technology grants the capability; energy, range and clearance bound it.',
      cost: 'Side effects, ethical cost, and a record in the system.',
      society: 'A federation, company or fleet owns the tech; outsiders get the scraps.',
      taboo: 'Never modify beyond your clearance; never hand tech to the unauthorized.',
    },
  },
  mystery: {
    zh: {
      physics: '没有超自然，或只有极弱的一层；答案必须落在人可以做到的范围。',
      cost: '时间、信任、职业前途；查得越深，身边人越危险。',
      society: '警局、家族、公司各有自己的规矩；真相常常被规矩挡住。',
      taboo: '不给巧合答案；不靠突然出现的证据破案。',
    },
    en: {
      physics: 'No supernatural, or a very thin layer; the answer stays within human means.',
      cost: 'Time, trust, career; the deeper the investigation, the more danger around you.',
      society: 'Police, family and company each have their own rules; the rules hide the truth.',
      taboo: 'No coincidence solutions; no evidence that appears from nowhere.',
    },
  },
  romance: {
    zh: {
      physics: '没有超自然；冲突来自关系、自尊与现实条件。',
      cost: '关系里的主动权、体面、错过的时间。',
      society: '家庭、职场与朋友圈的压力决定两个人能不能靠近。',
      taboo: '不用误会硬拖；不靠第三方使坏制造全部冲突。',
    },
    en: {
      physics: 'No supernatural; the conflict comes from relations, pride and real conditions.',
      cost: 'Leverage in the relationship, dignity, missed time.',
      society: 'Family, work and friends decide whether the two can get close.',
      taboo: 'No dragging it out with a misunderstanding; no third party causing every conflict.',
    },
  },
  wuxia: {
    zh: {
      physics: '内力、招式、门派传承；高手也有体力与旧伤的上限。',
      cost: '走火入魔、旧伤复发、欠下人情。',
      society: '江湖门派与朝廷互相牵制；名望就是资源。',
      taboo: '不伤无辜；不背信弃义；不以多欺少。',
    },
    en: {
      physics: 'Inner force, techniques and lineage; even masters have stamina and old wounds.',
      cost: 'Qi deviation, old injuries returning, debts of honour.',
      society: 'Jianghu sects and the court hold each other in check; reputation is a resource.',
      taboo: 'Never harm the innocent; never break an oath; never gang up on one.',
    },
  },
  infinite: {
    zh: {
      physics: '主神空间或系统给强化与副本奖励；规则由任务说明写死。',
      cost: '任务失败即死；强化有副作用或被回收。',
      society: '队伍、排行榜与交易市场；强者制定临时规则。',
      taboo: '不能违反任务规则；不能把副本物品带出。',
    },
    en: {
      physics: 'A system or main god grants upgrades and instance rewards; the brief fixes the rules.',
      cost: 'Failing a mission kills; upgrades have side effects or get reclaimed.',
      society: 'Teams, rankings and a market; the strong write the temporary rules.',
      taboo: 'Never break the mission rules; never carry instance items out.',
    },
  },
  horror: {
    zh: {
      physics: '存在不可解释之物；它有自己的规律，但人只能看到一部分。',
      cost: '理智、记忆、身体；看得越多，越难回去。',
      society: '封闭空间或小圈子；外人不会相信。',
      taboo: '不把怪物解释干净；不靠突然的噪音吓人。',
    },
    en: {
      physics: 'Something unexplained exists; it has rules, but people only see part of them.',
      cost: 'Sanity, memory, body; the more you see, the harder it is to return.',
      society: 'A closed space or small circle; outsiders will not believe it.',
      taboo: 'Never explain the monster away; no sudden noises as the scare.',
    },
  },
  cthulhu: {
    zh: {
      physics: '禁忌知识即力量；仪式与文本能打开不该打开的东西。',
      cost: '疯狂、人性流失、被注视。',
      society: '隐秘的学术圈与教团；公开意味着被清除。',
      taboo: '不可直视；不可完整翻译；不可召唤。',
    },
    en: {
      physics: 'Forbidden knowledge is power; rites and texts open what should stay shut.',
      cost: 'Madness, loss of humanity, being noticed.',
      society: 'Hidden scholars and cults; going public means being removed.',
      taboo: 'Never look directly; never finish the translation; never summon.',
    },
  },
  realism: {
    zh: {
      physics: '没有超自然；一切按现实规则发生。',
      cost: '钱、时间、关系、健康；代价不戏剧化，但躲不掉。',
      society: '阶层、单位、家庭与地方人情；位置决定能说什么。',
      taboo: '不狗血；不靠巧合解决；不替人物总结意义。',
    },
    en: {
      physics: 'No supernatural; everything follows ordinary rules.',
      cost: 'Money, time, relations, health; undramatic but unavoidable.',
      society: 'Class, workplace, family and local ties; position decides what can be said.',
      taboo: 'No melodrama; no coincidence solutions; never sum up the meaning for the reader.',
    },
  },
  comedy: {
    zh: {
      physics: '规则可以荒诞，但必须自洽；笑点从规则的连锁反应里长出来。',
      cost: '尴尬升级、面子、越描越黑。',
      society: '日常机构（公司、学校、家庭）是最好笑的舞台。',
      taboo: '不解释笑点；不点明讽刺；不用温暖结尾稀释锋芒。',
    },
    en: {
      physics: 'Rules may be absurd but must stay consistent; jokes grow from the chain reaction.',
      cost: 'Escalating embarrassment, face, digging the hole deeper.',
      society: 'Ordinary institutions — office, school, family — are the best stage.',
      taboo: 'Never explain the joke; never point at the satire; never soften the ending.',
    },
  },
}

/* --------------------------------- styles --------------------------------- */

const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 12,
}
const field: React.CSSProperties = { ...column, gap: 6 }
const choiceRow: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 }
const choice: React.CSSProperties = {
  height: 28,
  padding: '0 10px',
  borderRadius: 6,
  border: '1px solid var(--mt-line-2)',
  background: 'var(--mt-surface-2)',
  color: 'var(--mt-text-2)',
  font: 'inherit',
  fontSize: uiFont(11.5),
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}
const choiceOn: React.CSSProperties = {
  ...choice,
  border: '1px solid var(--mt-accent)',
  color: 'var(--mt-text)',
  background: 'color-mix(in srgb, var(--mt-accent) 12%, transparent)',
}
const sectionTitle: React.CSSProperties = {
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-2)',
  letterSpacing: '0.08em',
  marginTop: 2,
}
const summaryRow: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  alignItems: 'baseline',
  fontSize: uiFont(12),
  lineHeight: 1.75,
}
const summaryKey: React.CSSProperties = {
  flex: '0 0 68px',
  color: 'var(--mt-text-3)',
  fontSize: uiFont(11),
}
const summaryValue: React.CSSProperties = { flex: '1 1 auto', color: 'var(--mt-text)' }
const skipRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-2)',
  cursor: 'pointer',
  userSelect: 'none',
}
const skipBox: React.CSSProperties = { width: 14, height: 14, accentColor: 'var(--mt-accent)' }
/** `fieldset` carries `disabled` to every control inside, chips included. */
const stepFieldset: React.CSSProperties = {
  border: 0,
  margin: 0,
  padding: 0,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
}

function Choices<T extends string>(props: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}): React.ReactElement {
  return (
    <div style={choiceRow}>
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={props.value === option.value}
          style={props.value === option.value ? choiceOn : choice}
          onClick={() => props.onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function optionsOf<K extends string>(keys: Record<K, string>, t: Translate): { value: K; label: string }[] {
  return (Object.keys(keys) as K[]).map((value) => ({ value, label: t(keys[value]) }))
}

/**
 * One step's shell: the 「交给 Agent」 switch, then the fields.
 *
 * Skipping disables the fields instead of clearing them: coming back to the step
 * and unticking the box restores exactly what the author typed. The toggle lives
 * outside the disabled `fieldset`, so it can always be undone.
 */
function StepFrame(props: {
  skipped: boolean
  onSkip: (skipped: boolean) => void
  t: Translate
  children: React.ReactNode
}): React.ReactElement {
  return (
    <div style={{ ...column, gap: 10 }}>
      <label style={skipRow}>
        <input
          type="checkbox"
          style={skipBox}
          checked={props.skipped}
          onChange={(event) => props.onSkip(event.target.checked)}
        />
        <span>{props.t('guideSkipStep')}</span>
      </label>
      <fieldset disabled={props.skipped} style={props.skipped ? { ...stepFieldset, opacity: 0.5 } : stepFieldset}>
        {props.children}
      </fieldset>
      {props.skipped ? <span style={hint}>{props.t('guideSkipHint')}</span> : null}
    </div>
  )
}

function GenreChoices(props: {
  draft: GuideDraft
  t: Translate
  onChange: (draft: GuideDraft) => void
}): React.ReactElement {
  const { draft, t, onChange } = props
  return (
    <div style={field}>
      <span style={label}>{t('guideGenre')}</span>
      <div style={choiceRow}>
        {GENRE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={draft.genre === id}
            style={draft.genre === id ? choiceOn : choice}
            onClick={() => onChange({ ...draft, genre: id })}
          >
            {t(GENRE_KEYS[id])}
          </button>
        ))}
      </div>
      {draft.genre === 'other' ? (
        <input
          style={input}
          value={draft.genreCustom}
          maxLength={40}
          placeholder={t('guideGenreOther')}
          onChange={(event) => onChange({ ...draft, genreCustom: event.target.value })}
        />
      ) : null}
    </div>
  )
}

/* --------------------------------- steps ---------------------------------- */

function PositionStep(props: {
  draft: GuideDraft
  t: Translate
  onChange: (draft: GuideDraft) => void
}): React.ReactElement {
  const { draft, t, onChange } = props
  return (
    <div style={{ ...column, gap: 14 }}>
      <div style={field}>
        <span style={label}>{t('guideScene')}</span>
        <Choices
          value={draft.scene}
          options={optionsOf(SCENE_KEYS, t)}
          onChange={(scene) => onChange(withScene(draft, scene))}
        />
      </div>
      <div style={field}>
        <span style={label}>{t('guideLength')}</span>
        <Choices
          value={draft.length}
          options={optionsOf(LENGTH_KEYS, t)}
          onChange={(length) => onChange({ ...draft, length })}
        />
      </div>
      <GenreChoices draft={draft} t={t} onChange={onChange} />
      <div style={grid}>
        <div style={field}>
          <span style={label}>{t('guidePov')}</span>
          <Choices
            value={draft.pov}
            options={optionsOf(POV_KEYS, t)}
            onChange={(pov) => onChange({ ...draft, pov })}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideTemp')}</span>
          <Choices
            value={String(draft.temperature) as '1' | '2' | '3' | '4' | '5'}
            options={(['1', '2', '3', '4', '5'] as const).map((value, index) => ({
              value,
              label: t(TEMP_KEYS[index]!),
            }))}
            onChange={(value) =>
              onChange({ ...draft, temperature: Number(value) as GuideTemperature })
            }
          />
          <span style={hint}>{t('guideTempHint')}</span>
        </div>
      </div>
      {draft.scene === 'fanfic' ? (
        <div style={{ ...column, gap: 10 }}>
          <span style={sectionTitle}>{t('guideFanficTitle')}</span>
          <div style={grid}>
            <div style={field}>
              <span style={label}>{t('guideFanficSource')}</span>
              <input
                style={input}
                value={draft.fanfic.source}
                maxLength={120}
                onChange={(event) =>
                  onChange({ ...draft, fanfic: { ...draft.fanfic, source: event.target.value } })
                }
              />
            </div>
            <div style={field}>
              <span style={label}>{t('guideFanficCharacters')}</span>
              <input
                style={input}
                value={draft.fanfic.characters}
                maxLength={120}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    fanfic: { ...draft.fanfic, characters: event.target.value },
                  })
                }
              />
            </div>
          </div>
          <div style={field}>
            <span style={label}>{t('guideFanficAnchor')}</span>
            <input
              style={input}
              value={draft.fanfic.anchor}
              maxLength={120}
              onChange={(event) =>
                onChange({ ...draft, fanfic: { ...draft.fanfic, anchor: event.target.value } })
              }
            />
          </div>
          <div style={grid}>
            <div style={field}>
              <span style={label}>{t('guideFanficKind')}</span>
              <Choices
                value={draft.fanfic.kind}
                options={optionsOf(FANFIC_KIND_KEYS, t)}
                onChange={(kind) =>
                  onChange({ ...draft, fanfic: { ...draft.fanfic, kind } })
                }
              />
            </div>
            <div style={field}>
              <span style={label}>{t('guideFanficCp')}</span>
              <Choices
                value={draft.fanfic.cp}
                options={optionsOf(FANFIC_CP_KEYS, t)}
                onChange={(cp) => onChange({ ...draft, fanfic: { ...draft.fanfic, cp } })}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function StoryStep(props: {
  draft: GuideDraft
  t: Translate
  onChange: (draft: GuideDraft) => void
}): React.ReactElement {
  const { draft, t, onChange } = props
  const story = (key: keyof GuideDraft['story'], value: string): void =>
    onChange({ ...draft, story: { ...draft.story, [key]: value } })
  const lead = (key: keyof GuideDraft['protagonist'], value: string): void =>
    onChange({ ...draft, protagonist: { ...draft.protagonist, [key]: value } })
  return (
    <div style={{ ...column, gap: 12 }}>
      <span style={sectionTitle}>{t('guideStepStory')}</span>
      <div style={grid}>
        <div style={field}>
          <span style={label}>{t('guideWant')}</span>
          <input
            style={input}
            value={draft.story.want}
            maxLength={120}
            onChange={(event) => story('want', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideObstacle')}</span>
          <input
            style={input}
            value={draft.story.obstacle}
            maxLength={120}
            onChange={(event) => story('obstacle', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideStake')}</span>
          <input
            style={input}
            value={draft.story.stake}
            maxLength={120}
            onChange={(event) => story('stake', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideConflict')}</span>
          <input
            style={input}
            value={draft.story.conflict}
            maxLength={120}
            onChange={(event) => story('conflict', event.target.value)}
          />
        </div>
      </div>
      <div style={field}>
        <span style={label}>{t('guideFirstHook')}</span>
        <input
          style={input}
          value={draft.story.firstHook}
          maxLength={200}
          onChange={(event) => story('firstHook', event.target.value)}
        />
      </div>
      <span style={sectionTitle}>{t('guideProtagonist')}</span>
      <div style={grid}>
        <div style={field}>
          <span style={label}>{t('guideProtagonistName')}</span>
          <input
            style={input}
            value={draft.protagonist.name}
            maxLength={60}
            onChange={(event) => lead('name', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideIdentity')}</span>
          <input
            style={input}
            value={draft.protagonist.identity}
            maxLength={160}
            onChange={(event) => lead('identity', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideDrive')}</span>
          <input
            style={input}
            value={draft.protagonist.drive}
            maxLength={160}
            onChange={(event) => lead('drive', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideSpeech')}</span>
          <input
            style={input}
            value={draft.protagonist.speech}
            maxLength={160}
            onChange={(event) => lead('speech', event.target.value)}
          />
        </div>
      </div>
      <div style={field}>
        <span style={label}>{t('guideNever')}</span>
        <textarea
          style={{ ...textarea, minHeight: 72 }}
          value={draft.protagonist.never}
          maxLength={800}
          onChange={(event) => lead('never', event.target.value)}
        />
        <span style={hint}>{t('guideNeverHint')}</span>
      </div>
      <span style={hint}>{t('guideLeaveBlank')}</span>
    </div>
  )
}

function WorldStep(props: {
  draft: GuideDraft
  t: Translate
  locale: 'zh' | 'en'
  onChange: (draft: GuideDraft) => void
}): React.ReactElement {
  const { draft, t, locale, onChange } = props
  const world = (key: keyof GuideDraft['world'], value: string): void =>
    onChange({ ...draft, world: { ...draft.world, [key]: value } })
  const fill = (): void => {
    if (draft.genre === '' || draft.genre === 'other') return
    const preset = PRESETS[draft.genre][locale]
    const next = { ...draft.world }
    for (const key of Object.keys(next) as (keyof WorldFields)[]) {
      if (next[key].trim().length === 0) next[key] = preset[key]
    }
    onChange({ ...draft, world: next })
  }
  return (
    <div style={{ ...column, gap: 12 }}>
      <div style={grid}>
        <div style={field}>
          <span style={label}>{t('guidePhysics')}</span>
          <textarea
            style={{ ...textarea, minHeight: 88 }}
            value={draft.world.physics}
            maxLength={300}
            onChange={(event) => world('physics', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideCost')}</span>
          <textarea
            style={{ ...textarea, minHeight: 88 }}
            value={draft.world.cost}
            maxLength={300}
            onChange={(event) => world('cost', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideSociety')}</span>
          <textarea
            style={{ ...textarea, minHeight: 88 }}
            value={draft.world.society}
            maxLength={300}
            onChange={(event) => world('society', event.target.value)}
          />
        </div>
        <div style={field}>
          <span style={label}>{t('guideTaboo')}</span>
          <textarea
            style={{ ...textarea, minHeight: 88 }}
            value={draft.world.taboo}
            maxLength={300}
            onChange={(event) => world('taboo', event.target.value)}
          />
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          style={button}
          disabled={draft.genre === '' || draft.genre === 'other'}
          onClick={fill}
        >
          {t('guideFillPreset')}
        </button>
        <span style={hint}>{t('guidePresetHint')}</span>
      </div>
      <span style={hint}>{t('guideLeaveBlank')}</span>
    </div>
  )
}

function OutlineStep(props: {
  draft: GuideDraft
  t: Translate
  onChange: (draft: GuideDraft) => void
}): React.ReactElement {
  const { draft, t, onChange } = props
  const volume = (index: 0 | 1 | 2, value: string): void => {
    const volumes: [string, string, string] = [...draft.outline.volumes]
    volumes[index] = value
    onChange({ ...draft, outline: { ...draft.outline, volumes } })
  }
  return (
    <div style={{ ...column, gap: 12 }}>
      <div style={field}>
        <span style={label}>{t('guideStructure')}</span>
        <Choices
          value={draft.outline.structure}
          options={optionsOf(STRUCTURE_KEYS, t)}
          onChange={(structure) =>
            onChange({ ...draft, outline: { ...draft.outline, structure } })
          }
        />
      </div>
      <div style={grid}>
        {[0, 1, 2].map((index) => (
          <div key={index} style={field}>
            <span style={label}>{t(`guideVolume${index + 1}`)}</span>
            <input
              style={input}
              value={draft.outline.volumes[index as 0 | 1 | 2]}
              maxLength={200}
              onChange={(event) => volume(index as 0 | 1 | 2, event.target.value)}
            />
          </div>
        ))}
      </div>
      <span style={hint}>{t('guideVolumeHint')}</span>
      <div style={field}>
        <span style={label}>{t('guideEndState')}</span>
        <input
          style={input}
          value={draft.outline.endState}
          maxLength={200}
          onChange={(event) =>
            onChange({ ...draft, outline: { ...draft.outline, endState: event.target.value } })
          }
        />
      </div>
      <span style={hint}>{t('guideLeaveBlank')}</span>
    </div>
  )
}

export function GuideStepBody(props: {
  step: 1 | 2 | 3 | 4
  draft: GuideDraft
  t: Translate
  locale: 'zh' | 'en'
  onChange: (draft: GuideDraft) => void
}): React.ReactElement {
  const id = stepIdOf(props.step)
  let body: React.ReactElement
  if (props.step === 1) {
    body = <PositionStep draft={props.draft} t={props.t} onChange={props.onChange} />
  } else if (props.step === 2) {
    body = <StoryStep draft={props.draft} t={props.t} onChange={props.onChange} />
  } else if (props.step === 3) {
    body = (
      <WorldStep
        draft={props.draft}
        t={props.t}
        locale={props.locale}
        onChange={props.onChange}
      />
    )
  } else {
    body = <OutlineStep draft={props.draft} t={props.t} onChange={props.onChange} />
  }
  return (
    <StepFrame
      skipped={props.draft.skipped[id]}
      onSkip={(skipped) =>
        props.onChange({ ...props.draft, skipped: { ...props.draft.skipped, [id]: skipped } })
      }
      t={props.t}
    >
      {body}
    </StepFrame>
  )
}

/** What still has to be answered before this step lets the author continue. */
export function stepProblem(step: number, draft: GuideDraft, t: Translate): string | null {
  if (step < 1 || step > 4) return null
  if (draft.skipped[SKIP_STEP_IDS[step - 1]!]) return null
  if (step !== 1) return null
  if (draft.genre === '') return t('guideGenreRequired')
  if (draft.genre === 'other' && draft.genreCustom.trim().length === 0) {
    return t('guideGenreRequired')
  }
  if (draft.scene === 'fanfic' && draft.fanfic.source.trim().length === 0) {
    return t('guideFanficSourceRequired')
  }
  return null
}

/** The brief the Host stores; the genre is written in the book's own words. */
export function toBookGuide(draft: GuideDraft, t: Translate): BookGuide {
  const genre =
    draft.genre === 'other'
      ? draft.genreCustom.trim()
      : draft.genre === ''
        ? ''
        : t(GENRE_KEYS[draft.genre])
  return {
    version: 1,
    scene: draft.scene,
    length: draft.length,
    genre,
    pov: draft.pov,
    temperature: draft.temperature,
    skipped: SKIP_STEP_IDS.filter((id) => draft.skipped[id]),
    ...(draft.scene === 'fanfic' ? { fanfic: { ...draft.fanfic } } : {}),
    story: { ...draft.story },
    protagonist: { ...draft.protagonist },
    world: { ...draft.world },
    outline: {
      structure: draft.outline.structure,
      volumes: [...draft.outline.volumes],
      endState: draft.outline.endState,
    },
  }
}

function oneLine(...parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(' / ')
}

export function GuideSummary(props: {
  draft: GuideDraft
  t: Translate
}): React.ReactElement {
  const { draft, t } = props
  const empty = t('guideReviewEmpty')
  const genre =
    draft.genre === 'other'
      ? draft.genreCustom.trim()
      : draft.genre === ''
        ? ''
        : t(GENRE_KEYS[draft.genre])
  const fanfic =
    draft.scene === 'fanfic'
      ? oneLine(
          draft.fanfic.source,
          draft.fanfic.characters,
          t(FANFIC_KIND_KEYS[draft.fanfic.kind]),
          t(FANFIC_CP_KEYS[draft.fanfic.cp]),
        )
      : ''
  const position = oneLine(
    t(SCENE_KEYS[draft.scene]),
    t(LENGTH_KEYS[draft.length]),
    genre,
    t(POV_KEYS[draft.pov]),
    t(TEMP_KEYS[draft.temperature - 1]!),
    fanfic,
  )
  const rows: { key: string; label: string; value: string }[] = [
    {
      key: 'position',
      label: t('guideStepPosition'),
      value: draft.skipped.position
        ? oneLine(position, t('guideSkipped'))
        : position,
    },
    {
      key: 'story',
      label: t('guideWant'),
      value: draft.skipped.story
        ? t('guideSkipped')
        : oneLine(draft.story.want, draft.story.obstacle, draft.story.stake),
    },
    {
      key: 'lead',
      label: t('guideProtagonist'),
      value: draft.skipped.story
        ? t('guideSkipped')
        : oneLine(draft.protagonist.name, draft.protagonist.identity),
    },
    {
      key: 'world',
      label: t('guideStepWorld'),
      value: draft.skipped.world
        ? t('guideSkipped')
        : oneLine(draft.world.physics, draft.world.cost, draft.world.society, draft.world.taboo),
    },
    {
      key: 'outline',
      label: t('guideStructure'),
      value: draft.skipped.outline
        ? t('guideSkipped')
        : oneLine(
            t(STRUCTURE_KEYS[draft.outline.structure]),
            ...draft.outline.volumes,
            draft.outline.endState,
          ),
    },
  ]
  return (
    <div style={{ ...column, gap: 4 }}>
      {rows.map((row) => (
        <div key={row.key} style={summaryRow}>
          <span style={summaryKey}>{row.label}</span>
          <span style={summaryValue}>{row.value.length > 0 ? row.value : empty}</span>
        </div>
      ))}
    </div>
  )
}
