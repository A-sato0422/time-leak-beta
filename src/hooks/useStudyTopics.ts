import type { StudyTopic } from '../../shared/types'
import type { ApiResource } from './apiResource'

/** 学習内容の一覧（`GET /api/study-topics`）を、マウント時に取得する（SPEC 8.2、4.4）。 */
export function useStudyTopics(): ApiResource<StudyTopic[]> {
  throw new Error('not implemented')
}
