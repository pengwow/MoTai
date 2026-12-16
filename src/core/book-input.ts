/**
 * Rules shared by the new-book form and the Host that receives it.
 *
 * Keeping them in one module means the form cannot accept a title the Host will
 * reject, and the two cover limits cannot drift apart.
 */

/** Cover artwork stored in `book.json` is always 3:4 at this size. */
export const COVER_WIDTH = 600
export const COVER_HEIGHT = 800
/** An upload larger than this is refused before it is decoded. */
export const COVER_UPLOAD_MAX_BYTES = 5 * 1024 * 1024
/** The blurb is a shelf label, not a synopsis; 500 characters is plenty. */
export const BOOK_SUMMARY_MAX = 500
/** Optional chapter plan on a book card: 1..9999; unset means no plan. */
export const PLANNED_CHAPTERS_MAX = 9999

/**
 * A title may use Han characters, Latin letters, Arabic digits, spaces, and the
 * five Chinese marks the product allows. Their ASCII keys are accepted too:
 * people type `!` and `?` far more often than the full-width forms.
 */
const TITLE_CHAR = /^[\p{Script=Han}A-Za-z0-9 \uFF01\uFF0C\uFF1F\u3010\u3011\uFF1A!,\?\[\]:]$/u

/** The characters a title may not contain, de-duplicated and in input order. */
export function invalidBookTitleChars(title: string): string[] {
  return [...new Set(Array.from(title).filter((char) => !TITLE_CHAR.test(char)))]
}

/** True when every character is allowed. Empty is allowed; callers say "required". */
export function isBookTitleAllowed(title: string): boolean {
  return invalidBookTitleChars(title).length === 0
}
