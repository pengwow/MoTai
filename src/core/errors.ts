/** Domain errors with a stable machine code the Client localizes. */
import type { MotaiErrorCode } from './types'

export class MotaiError extends Error {
  readonly code: MotaiErrorCode
  readonly status: number
  readonly details: unknown

  constructor(
    code: MotaiErrorCode,
    message: string,
    status: number,
    details?: unknown,
  ) {
    super(message)
    this.name = 'MotaiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function notFound(message: string): MotaiError {
  return new MotaiError('not_found', message, 404)
}

export function invalid(message: string, details?: unknown): MotaiError {
  return new MotaiError('invalid_argument', message, 400, details)
}

export function limitExceeded(message: string): MotaiError {
  return new MotaiError('limit_exceeded', message, 413)
}

export function unavailable(message: string): MotaiError {
  return new MotaiError('unavailable', message, 503)
}

export function conflict(message: string, details?: unknown): MotaiError {
  return new MotaiError('conflict', message, 409, details)
}
