import { describe, expect, it } from 'vitest'
import { AI, READING, STOCK, STUDY, entry } from '../../test/entryFixtures'
import {
  buildEntryCreate,
  buildEntryPatch,
  toEntryFormValues,
  toNewEntryFormValues,
  type EntryFormValues,
} from './entryForm'

// テスト対象：src/components/edit/entryForm.ts
// - タイムゾーンは JST とする（SPEC 3章、11.7）。

const OTHER_ID = '66666666-6666-4666-8666-666666666666'

/** 学習内容のない、終了した記録のフォームの値 */
const READING_VALUES: EntryFormValues = {
  categoryId: READING.id,
  studyTopicId: '',
  startedAt: '2026-10-14T09:00',
  endedAt: '2026-10-14T10:00',
}

/** 自己学習の記録のフォームの値 */
const STUDY_VALUES: EntryFormValues = {
  ...READING_VALUES,
  categoryId: STUDY.id,
  studyTopicId: AI.id,
}

/** 本文の日時が、タイムゾーン付きの ISO 8601 で、期待する瞬間であることを確かめる */
function expectInstant(value: unknown, jst: string) {
  expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/)
  expect(Date.parse(value as string)).toBe(Date.parse(`${jst}:00+09:00`))
}

/** 成功することを確かめて、本文を返す */
function bodyOf(
  initial: EntryFormValues,
  values: EntryFormValues,
  category: { requires_topic: boolean },
) {
  const result = buildEntryPatch(initial, values, category)
  if (!result.ok) throw new Error(`失敗しました: ${result.message}`)
  return result.body
}

describe('toEntryFormValues（SPEC 5.7「時刻の入力は datetime-local」）', () => {
  it('記録のカテゴリ・学習内容と、JST の分単位（秒以下は切り捨て）の開始日時・終了日時を返す。API の時刻が UTC 表記でも JST になる', () => {
    const record = entry(1, '2026-10-14T00:00:45.500+00:00', '2026-10-14T15:59:59.999+00:00', {
      category_id: STUDY.id,
      study_topic_id: AI.id,
    })

    expect(toEntryFormValues(record)).toEqual({
      categoryId: STUDY.id,
      studyTopicId: AI.id,
      startedAt: '2026-10-14T09:00',
      endedAt: '2026-10-15T00:59',
    })
  })
  it('学習内容がない記録は studyTopicId が空文字、進行中の記録は endedAt が null になる', () => {
    expect(toEntryFormValues(entry(1, '2026-10-14T09:00:00+09:00', null))).toEqual({
      categoryId: READING.id,
      studyTopicId: '',
      startedAt: '2026-10-14T09:00',
      endedAt: null,
    })
  })
})

describe('buildEntryPatch（SPEC 8.2「変更する項目のみ」）', () => {
  it('秒以下を持つ記録を何も変えなければ、本文は空になる', () => {
    const record = entry(1, '2026-10-14T09:00:30.123+09:00', '2026-10-14T10:00:59.999+09:00')
    const initial = toEntryFormValues(record)

    expect(buildEntryPatch(initial, { ...initial }, READING)).toStrictEqual({ ok: true, body: {} })
  })
  it('開始日時だけを変えると、本文は started_at だけになり、JST として解釈した瞬間のタイムゾーン付き ISO 8601 になる', () => {
    const body = bodyOf(
      READING_VALUES,
      { ...READING_VALUES, startedAt: '2026-10-14T08:30' },
      READING,
    )

    expect(Object.keys(body)).toEqual(['started_at'])
    expectInstant(body.started_at, '2026-10-14T08:30')
  })
  it('終了日時だけを別の日に変えると、本文は ended_at だけになる（日付をまたぐ記録、SPEC 3章）', () => {
    const body = bodyOf(READING_VALUES, { ...READING_VALUES, endedAt: '2026-10-15T00:30' }, READING)

    expect(Object.keys(body)).toEqual(['ended_at'])
    expectInstant(body.ended_at, '2026-10-15T00:30')
  })
  it('学習内容だけを変えると、本文は study_topic_id だけになる（SPEC 4.4）', () => {
    const body = bodyOf(STUDY_VALUES, { ...STUDY_VALUES, studyTopicId: STOCK.id }, STUDY)

    expect(body).toStrictEqual({ study_topic_id: STOCK.id })
  })
  it('学習内容が必須のカテゴリに変えると、本文は category_id と study_topic_id になる（SPEC 4.4）', () => {
    const body = bodyOf(
      READING_VALUES,
      { ...READING_VALUES, categoryId: STUDY.id, studyTopicId: AI.id },
      STUDY,
    )

    expect(body).toStrictEqual({ category_id: STUDY.id, study_topic_id: AI.id })
  })
  it('学習内容が不要なカテゴリに変えると、本文は category_id だけで study_topic_id を含まない（SPEC 7.2）', () => {
    // 画面で学習内容の欄が隠れると、値が残る場合と空になる場合の両方がある
    for (const studyTopicId of [AI.id, '']) {
      const body = bodyOf(
        STUDY_VALUES,
        { ...STUDY_VALUES, categoryId: OTHER_ID, studyTopicId },
        { requires_topic: false },
      )

      expect(body).toStrictEqual({ category_id: OTHER_ID })
    }
  })
  it('進行中の記録は、開始日時を変えても本文に ended_at を含まない（SPEC 5.7）', () => {
    const running = { ...READING_VALUES, endedAt: null }
    const body = bodyOf(running, { ...running, startedAt: '2026-10-14T08:00' }, READING)

    expect(Object.keys(body)).toEqual(['started_at'])
    expectInstant(body.started_at, '2026-10-14T08:00')
  })
  it('開始日時が空欄なら「開始日時が正しくありません」で失敗する', () => {
    expect(
      buildEntryPatch(READING_VALUES, { ...READING_VALUES, startedAt: '' }, READING),
    ).toStrictEqual({ ok: false, message: '開始日時が正しくありません' })
  })
  it('終了日時が空欄なら「終了日時が正しくありません」で失敗する', () => {
    expect(
      buildEntryPatch(READING_VALUES, { ...READING_VALUES, endedAt: '' }, READING),
    ).toStrictEqual({ ok: false, message: '終了日時が正しくありません' })
  })
  it('学習内容が必須のカテゴリで未選択なら「学習内容を選択してください」で失敗する（SPEC 4.4）', () => {
    expect(
      buildEntryPatch(READING_VALUES, { ...READING_VALUES, categoryId: STUDY.id }, STUDY),
    ).toStrictEqual({ ok: false, message: '学習内容を選択してください' })
  })
})

/** 秒以下を持つ未記録の時間帯 */
const GAP = {
  start: new Date('2026-10-14T10:00:45.678+09:00'),
  end: new Date('2026-10-14T12:00:30.123+09:00'),
}

/** `GAP` の追加シートで、読書を選んだだけのフォームの値 */
const NEW_VALUES: EntryFormValues = {
  categoryId: READING.id,
  studyTopicId: '',
  startedAt: '2026-10-14T10:00',
  endedAt: '2026-10-14T12:00',
}

/** 本文の日時が、タイムゾーン付きの ISO 8601 で、ミリ秒まで期待する瞬間であることを確かめる */
function expectExact(value: unknown, expected: Date) {
  expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/)
  expect(Date.parse(value as string)).toBe(expected.getTime())
}

/** 追加の本文の組み立てに成功することを確かめて、本文を返す */
function createBodyOf(values: EntryFormValues, category: { requires_topic: boolean } = READING) {
  const result = buildEntryCreate(GAP, values, category)
  if (!result.ok) throw new Error(`失敗しました: ${result.message}`)
  return result.body
}

describe('toNewEntryFormValues（SPEC 5.7「その時間帯を初期値にした追加シート」、TASK.md T27）', () => {
  it('カテゴリと学習内容は未選択（空文字）で、開始日時・終了日時は時間帯の JST の分単位（秒以下は切り捨て）になる', () => {
    expect(toNewEntryFormValues(GAP)).toStrictEqual({
      categoryId: '',
      studyTopicId: '',
      startedAt: '2026-10-14T10:00',
      endedAt: '2026-10-14T12:00',
    })
  })
  it('時間帯の終わりが翌日の 0:00 なら、終了日時は翌日の日付の 00:00 になる（SPEC 3章）', () => {
    const values = toNewEntryFormValues({
      start: new Date('2026-10-14T23:00:00+09:00'),
      end: new Date('2026-10-15T00:00:00+09:00'),
    })

    expect(values.startedAt).toBe('2026-10-14T23:00')
    expect(values.endedAt).toBe('2026-10-15T00:00')
  })
})

describe('buildEntryCreate（SPEC 8.2 POST /api/entries）', () => {
  it('秒以下を持つ時間帯で日時を変えていなければ、started_at・ended_at は時間帯の時刻とミリ秒まで同じ瞬間の、タイムゾーン付き ISO 8601 になる（SPEC 3章「端が接するのは重なりではない」）', () => {
    const body = createBodyOf(NEW_VALUES)

    expectExact(body.started_at, GAP.start)
    expectExact(body.ended_at, GAP.end)
  })
  it('開始日時だけを変えると、started_at は入力値を JST として変換した瞬間になり、ended_at は時間帯の終わりの正確な時刻のままになる', () => {
    const body = createBodyOf({ ...NEW_VALUES, startedAt: '2026-10-14T10:30' })

    expectInstant(body.started_at, '2026-10-14T10:30')
    expectExact(body.ended_at, GAP.end)
  })
  it('終了日時だけを変えると、ended_at は入力値を JST として変換した瞬間になり、started_at は時間帯の始まりの正確な時刻のままになる', () => {
    const body = createBodyOf({ ...NEW_VALUES, endedAt: '2026-10-14T11:30' })

    expectExact(body.started_at, GAP.start)
    expectInstant(body.ended_at, '2026-10-14T11:30')
  })
  it('日時を変えたあと初期値に戻すと、時間帯の正確な時刻になる', () => {
    const changed = { ...NEW_VALUES, startedAt: '2026-10-14T10:30', endedAt: '2026-10-14T11:30' }
    expectInstant(createBodyOf(changed).started_at, '2026-10-14T10:30')

    const body = createBodyOf({
      ...changed,
      startedAt: NEW_VALUES.startedAt,
      endedAt: NEW_VALUES.endedAt,
    })

    expectExact(body.started_at, GAP.start)
    expectExact(body.ended_at, GAP.end)
  })
  it('学習内容が不要なカテゴリでは、本文は category_id・started_at・ended_at だけになる（SPEC 7.2）', () => {
    // 学習内容を選んだあとにカテゴリを変えると、値が残る
    const body = createBodyOf({ ...NEW_VALUES, studyTopicId: AI.id })

    expect(Object.keys(body).sort()).toEqual(['category_id', 'ended_at', 'started_at'])
    expect(body.category_id).toBe(READING.id)
  })
  it('学習内容が必須のカテゴリでは、本文に study_topic_id も含む（SPEC 4.4）', () => {
    const body = createBodyOf({ ...NEW_VALUES, categoryId: STUDY.id, studyTopicId: AI.id }, STUDY)

    expect(Object.keys(body).sort()).toEqual([
      'category_id',
      'ended_at',
      'started_at',
      'study_topic_id',
    ])
    expect(body.category_id).toBe(STUDY.id)
    expect(body.study_topic_id).toBe(AI.id)
  })
  it('カテゴリが未選択なら「カテゴリを選択してください」で失敗する', () => {
    expect(buildEntryCreate(GAP, { ...NEW_VALUES, categoryId: '' }, undefined)).toStrictEqual({
      ok: false,
      message: 'カテゴリを選択してください',
    })
  })
  it('開始日時が空欄なら「開始日時が正しくありません」で失敗する', () => {
    expect(buildEntryCreate(GAP, { ...NEW_VALUES, startedAt: '' }, READING)).toStrictEqual({
      ok: false,
      message: '開始日時が正しくありません',
    })
  })
  it('終了日時が空欄なら「終了日時が正しくありません」で失敗する', () => {
    expect(buildEntryCreate(GAP, { ...NEW_VALUES, endedAt: '' }, READING)).toStrictEqual({
      ok: false,
      message: '終了日時が正しくありません',
    })
  })
  it('学習内容が必須のカテゴリで未選択なら「学習内容を選択してください」で失敗する（SPEC 4.4）', () => {
    expect(buildEntryCreate(GAP, { ...NEW_VALUES, categoryId: STUDY.id }, STUDY)).toStrictEqual({
      ok: false,
      message: '学習内容を選択してください',
    })
  })
})
