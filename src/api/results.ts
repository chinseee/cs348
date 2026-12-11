import {
  toSearchParams,
  type ResultSearchFilters,
  type ResultSearchResponse,
  type SubmitResultRequest,
  type SubmitResultResponse,
} from '../shared/results'
import { request } from './client'

export { ApiError } from './client'

/** GET /api/results with the given filters. */
export function searchResults(filters: ResultSearchFilters, signal?: AbortSignal): Promise<ResultSearchResponse> {
  return request('GET', `/api/results?${toSearchParams(filters)}`, undefined, signal)
}

/** POST /api/results: save one finished game for the signed-in user. */
export function submitResult(submission: SubmitResultRequest): Promise<SubmitResultResponse> {
  return request('POST', '/api/results', submission)
}
