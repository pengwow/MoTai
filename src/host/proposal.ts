/**
 * `motai/write-proposal`: an action card that shows a rewritten chapter before it
 * lands on disk.
 *
 * Why this shape: the card system only validates `details` through
 * `safeParse().error.issues`, so no zod dependency is needed here — the linked
 * bundle cannot resolve `@deepseek-ai/dsh-action-cards` anyway (v0.3 spec §8.2), and
 * the service is reached through `ctx.get('actionCards')`. Registration is wrapped
 * in try/catch: a profile without the action-cards plugin simply has no cards.
 *
 * The card is offered only after the agent loads `motai-proposal` (the card service
 * gates `propose_action` on the kind's skill), so the preset ships that skill and the
 * writing protocol points at it.
 */
import type { MotaiService } from '../core/service'
import { commitSnapshot } from './git'

export const PROPOSAL_ACTION = 'motai/write-proposal'
export const PROPOSAL_SKILL = 'motai-proposal'

export interface ProposalDetails {
  /** Chapter to replace, as the `chapterId` the tools report. */
  chapterId: string
  /** The complete new Markdown of that chapter. */
  proposed: string
  /** One line the commit message and the card mention. */
  summary?: string
  /** Chapter `etag` when the agent read it; a mismatch refuses the apply. */
  etag?: string
}

interface Issue {
  path: Array<string | number>
  message: string
}

type ParseResult =
  | { success: true; data: ProposalDetails }
  | { success: false; error: { issues: Issue[] } }

/** Minimal zod-compatible surface: the card service only calls `safeParse`. */
interface DetailsSchema {
  safeParse(value: unknown): ParseResult
}

interface ProposalLike {
  callId: string
  turn: number
  action: string
  title: string
  brief: string
  details: ProposalDetails
}

interface AgentLike {
  id: string
  session?: { header?: { cwd?: string } }
}

interface ActionCardsLike {
  register(kind: unknown): () => void
  record(agent: unknown, decision: unknown): void
}

const MAX_PROPOSED = 2 * 1024 * 1024

export function parseProposalDetails(value: unknown): ParseResult {
  const issues: Issue[] = []
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const chapterId = typeof input.chapterId === 'string' ? input.chapterId.trim() : ''
  const proposed = typeof input.proposed === 'string' ? input.proposed : ''
  const summary = typeof input.summary === 'string' ? input.summary.trim() : ''
  const etag = typeof input.etag === 'string' ? input.etag.trim() : ''
  if (chapterId.length === 0) issues.push({ path: ['chapterId'], message: 'chapterId is required' })
  if (proposed.trim().length === 0) {
    issues.push({ path: ['proposed'], message: 'proposed chapter text is required' })
  } else if (new TextEncoder().encode(proposed).length > MAX_PROPOSED) {
    issues.push({ path: ['proposed'], message: `proposed text exceeds ${MAX_PROPOSED} bytes` })
  }
  if (summary.length > 160) issues.push({ path: ['summary'], message: 'summary is too long' })
  if (issues.length > 0) return { success: false, error: { issues } }
  return {
    success: true,
    data: {
      chapterId,
      proposed,
      ...(summary.length > 0 ? { summary } : {}),
      ...(etag.length > 0 ? { etag } : {}),
    },
  }
}

const details: DetailsSchema = { safeParse: parseProposalDetails }

export interface ProposalDeps {
  /** `actionCards` host service, when the profile has one. */
  cards: ActionCardsLike
  /** The service for a library root; old sessions must keep their original library. */
  serviceFor: (root: string) => MotaiService
  /** Which library a session's cwd belongs to; `null` when it is not inside a book. */
  libraryOfCwd: (cwd?: string) => Promise<string | null>
  /** Absolute directory of a book, for snapshots. */
  bookDir: (root: string, bookId: string) => string
  /** Injectable for the smoke check; defaults to a real git commit. */
  snapshot?: (dir: string, subject: string) => Promise<unknown>
}

interface BookTarget {
  service: MotaiService
  root: string
  bookId: string
}

/** Register the kind. Returns a disposer, or null when the service refused it. */
export function registerWriteProposal(deps: ProposalDeps): (() => void) | null {
  const snapshot = deps.snapshot ?? commitSnapshot
  const bookOf = async (agent: AgentLike): Promise<BookTarget | null> => {
    const cwd = agent?.session?.header?.cwd
    if (typeof cwd !== 'string' || cwd.length === 0) return null
    const root = await deps.libraryOfCwd(cwd)
    if (!root) return null
    const service = deps.serviceFor(root)
    const book = await service.bookFromDir(cwd)
    return book ? { service, root, bookId: book.id } : null
  }

  const kind = {
    action: PROPOSAL_ACTION,
    skill: PROPOSAL_SKILL,
    invitation:
      '卡片里是整章新正文的摘要；用户点应用才会落盘（并打一个快照），点放弃则一字不动。',
    details,
    verbs: { apply: { writes: true as const } },
    /**
     * Runs before the user action is applied: a chapter that changed since the card
     * was proposed is refused instead of overwritten. Throwing becomes a refusal.
     */
    async reconcile(agent: AgentLike, proposal: ProposalLike): Promise<void> {
      const target = await bookOf(agent)
      if (!target) throw new Error('this session is not inside a book directory')
      const content = await target.service.readChapter(target.bookId, proposal.details.chapterId)
      const expected = proposal.details.etag
      if (expected && expected !== content.etag) {
        throw new Error('chapter changed since the card was proposed')
      }
    },
    async act(agent: AgentLike, proposal: ProposalLike, verb: string) {
      if (verb !== 'apply') return { status: 'refused' as const, reason: 'unknown-verb' }
      const target = await bookOf(agent)
      if (!target) return { status: 'refused' as const, reason: 'no-book' }
      const { chapterId, proposed, summary } = proposal.details
      try {
        const saved = await target.service.saveChapter({
          bookId: target.bookId,
          chapterId,
          content: proposed,
          force: true,
        })
        const subject = summary && summary.length > 0 ? `接受改写建议：${summary}` : '接受改写建议'
        try {
          await snapshot(deps.bookDir(target.root, target.bookId), subject)
        } catch {
          // A machine without git still gets the chapter; only the version is missing.
        }
        const decision = {
          callId: proposal.callId,
          action: PROPOSAL_ACTION,
          phase: 'applied',
          data: { chapterId, words: saved.words },
        }
        deps.cards.record(agent, decision)
        return { status: 'settled' as const, decision }
      } catch (cause) {
        return {
          status: 'refused' as const,
          reason: cause instanceof Error ? cause.message : 'write-failed',
        }
      }
    },
  }

  try {
    return deps.cards.register(kind as never)
  } catch (cause) {
    console.warn('[motai] write-proposal card skipped:', cause instanceof Error ? cause.message : cause)
    return null
  }
}

/** Read the card service off a host context without injecting it (optional service). */
export function actionCardsOf(get: (name: string) => unknown): ActionCardsLike | null {
  try {
    const cards = get('actionCards')
    return cards && typeof (cards as ActionCardsLike).register === 'function'
      ? (cards as ActionCardsLike)
      : null
  } catch {
    return null
  }
}
