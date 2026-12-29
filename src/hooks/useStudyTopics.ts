import type { StudyTopic } from '../../shared/types'
import type { ApiResource } from './apiResource'
import { useApiResource } from './useApiResource'

/** 学習内容の一覧（`GET /api/study-topics`）を、マウント時に取得する（SPEC 8.2、4.4）。 */
export function useStudyTopics(): ApiResource<StudyTopic[]> {
  return useApiResource<StudyTopic[]>('/api/study-topics')
}
