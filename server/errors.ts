import type { Response } from 'express'

/** An error that maps directly to an HTTP response. Throw one from a query to choose the status code. */
export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Thrown by placeholder query functions that haven't been written yet. */
export class NotImplementedError extends HttpError {
  constructor(message: string) {
    super(501, message)
  }
}

/** Replies with an HttpError's status/message, or a generic 500 for anything else. */
export function sendError(res: Response, err: unknown, what: string): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  console.error(`${what} failed:`, err)
  res.status(500).json({ error: `${what} failed` })
}
