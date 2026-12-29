/**
 * 記録（time_entries）の API に共通する処理（SPEC 3章、7.2、8.1）。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { findOverlaps, type OverlapTarget } from '../shared/overlap.js'
import type { TimeEntry } from '../shared/types.js'
import {
  validateEntryInput,
  type ValidationResult,
  type ValidEntryInput,
} from '../shared/validation.js'
import { errorResponse } from './errors.js'
import { isUuid } from './handler.js'

/** 追加・更新で起こる DB の制約違反：一意制約（進行中の2件目）と排他制約（時間の重なり） */
const UNIQUE_VIOLATION = '23505'
const EXCLUSION_VIOLATION = '23P01'

/** 409 にする DB の制約違反のコードか */
export function isConflictViolation(code: string): boolean {
  return code === UNIQUE_VIOLATION || code === EXCLUSION_VIOLATION
}

export function validationError(message: string): Response {
  return errorResponse(400, { code: 'VALIDATION_ERROR', message })
}

/** 入力の項目を持つオブジェクトでなければ失敗にする */
export function toInputObject(value: unknown): ValidationResult<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? { ok: true, value: value as Record<string, unknown> }
    : { ok: false, message: '入力の形式が正しくありません' }
}

/**
 * 記録の入力を、カテゴリと学習内容の存在も含めてチェックする。
 * 学習内容の uuid 形式は、問い合わせで型の変換エラー（500）にならないように先に確かめる。
 */
export async function checkEntryInput(
  supabase: SupabaseClient,
  input: Record<string, unknown>,
  now: Date,
): Promise<ValidationResult<ValidEntryInput & Pick<TimeEntry, 'category_id'>>> {
  const { category_id, study_topic_id = null } = input
  if (!isUuid(category_id)) return { ok: false, message: 'カテゴリを指定してください' }

  const category = await supabase
    .from('categories')
    .select('requires_topic')
    .eq('id', category_id)
    .maybeSingle()
  if (category.error) throw category.error
  if (!category.data) return { ok: false, message: 'カテゴリが見つかりません' }

  const requiresTopic: boolean = category.data.requires_topic
  if (requiresTopic && study_topic_id !== null && study_topic_id !== '') {
    if (!isUuid(study_topic_id)) return { ok: false, message: '学習内容が正しくありません' }
  }

  const checked = validateEntryInput(input, { requires_topic: requiresTopic }, now)
  if (!checked.ok) return checked

  if (checked.value.study_topic_id !== null) {
    const topic = await supabase
      .from('study_topics')
      .select('id')
      .eq('id', checked.value.study_topic_id)
      .maybeSingle()
    if (topic.error) throw topic.error
    if (!topic.data) return { ok: false, message: '学習内容が見つかりません' }
  }
  return { ok: true, value: { category_id, ...checked.value } }
}

/** `startedAt` より後にかかる記録（進行中を含む）を、開始の順に取得する。重なりの判定に使う */
export async function fetchEntriesEndingAfter(
  supabase: SupabaseClient,
  startedAt: string,
): Promise<TimeEntry[]> {
  const { data, error } = await supabase
    .from('time_entries')
    .select()
    .or(`ended_at.gt.${new Date(startedAt).toISOString()},ended_at.is.null`)
    .order('started_at')
  if (error) throw error
  return data
}

/**
 * `target` を保存できないときの 409 を返す。保存できるなら null。
 * 進行中の記録を足そうとして、すでに進行中の記録があれば ALREADY_RUNNING、時間が重なれば OVERLAP。
 */
export function findConflict(target: OverlapTarget, entries: TimeEntry[]): Response | null {
  const running = entries.find((entry) => entry.ended_at === null && entry.id !== target.id)
  if (target.ended_at === null && running) return alreadyRunning([running])
  const overlaps = findOverlaps(target, entries)
  return overlaps.length > 0 ? overlap(overlaps) : null
}

/**
 * 追加・更新が DB の制約違反になったときの 409（確認の後に、別の操作で記録が保存された場合）。
 * `entries` は違反の後に取り直した記録。
 */
export function violationResponse(
  code: string,
  target: OverlapTarget,
  entries: TimeEntry[],
): Response {
  const conflict = findConflict(target, entries)
  if (code === UNIQUE_VIOLATION) return conflict ?? alreadyRunning()
  return conflict ?? overlap()
}

function alreadyRunning(conflicts?: TimeEntry[]): Response {
  return errorResponse(409, {
    code: 'ALREADY_RUNNING',
    message: 'すでに進行中の記録があります',
    conflicts,
  })
}

function overlap(conflicts?: TimeEntry[]): Response {
  return errorResponse(409, {
    code: 'OVERLAP',
    message: '他の記録と時間が重なっています',
    conflicts,
  })
}
