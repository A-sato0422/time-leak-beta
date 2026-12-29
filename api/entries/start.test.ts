// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, StudyTopic, TimeEntry } from '../../shared/types'
import {
  apiRequest,
  BAD_SECRETS,
  DB_ERROR,
  installFakeApi,
  INTERNAL_ERROR_BODY,
  muteConsoleError,
  NOW_IN_DB,
  readResponse,
  SUPABASE_ENV_NAMES,
  UNAUTHORIZED_BODY,
  uninstallFakeApi,
} from '../../src/test/apiTestKit'
import type { FakePostgrest, FakeRequest } from '../../src/test/fakePostgrest'
import { POST } from './start'

// 対象：api/entries/start.ts の POST
// TASK.md T09 完了条件「モックでのテストが通る（進行中がある状態での開始は409、学習内容なしの自己学習は400、
// 微調整した時刻での開始・停止、…）」
// 共通の準備：api/categories/ のテストと同じ（src/test/apiTestKit.ts で偽の Supabase を差し込み、
// 現在時刻を JST 2026-10-24 12:00 に固定する）。

const READING: Category = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '読書',
  color: '#16A34A',
  kind: 'productive',
  requires_topic: false,
  counts_toward_goal: true,
  is_archived: false,
  sort_order: 20,
  created_at: '2026-10-20T00:00:00+00:00',
}
const ARCHIVED: Category = {
  id: '22222222-2222-4222-8222-222222222222',
  name: '以前の趣味',
  color: '#DB2777',
  kind: 'neutral',
  requires_topic: false,
  counts_toward_goal: false,
  is_archived: true,
  sort_order: 110,
  created_at: '2026-10-20T00:00:00+00:00',
}
const STUDY: Category = {
  id: '33333333-3333-4333-8333-333333333333',
  name: '自己学習',
  color: '#2563EB',
  kind: 'productive',
  requires_topic: true,
  counts_toward_goal: true,
  is_archived: false,
  sort_order: 10,
  created_at: '2026-10-20T00:00:00+00:00',
}
const AI: StudyTopic = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'AI',
  color: '#60A5FA',
  sort_order: 20,
}
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999'

function entry(
  no: number,
  started_at: string,
  ended_at: string | null,
  category_id = READING.id,
): TimeEntry {
  return {
    id: `aaaaaaaa-000${no}-4000-8000-00000000000${no}`,
    category_id,
    study_topic_id: null,
    started_at,
    ended_at,
    created_at: '2026-10-23T00:00:00+00:00',
    updated_at: '2026-10-23T00:00:00+00:00',
  }
}

// 現在時刻は 2026-10-24T03:00:00+00:00
/** 前日の記録（どの開始時刻とも重ならない） */
const YESTERDAY = entry(1, '2026-10-23T00:00:00+00:00', '2026-10-23T01:00:00+00:00')
const MORNING = entry(2, '2026-10-24T00:00:00+00:00', '2026-10-24T01:00:00+00:00')
/** 直前の記録（JST 11:50 に終了） */
const PREVIOUS = entry(3, '2026-10-24T02:00:00+00:00', '2026-10-24T02:50:00+00:00')
const FINISHED = [YESTERDAY, MORNING, PREVIOUS]
/** 進行中の記録がある状態で使う */
const RUNNING = entry(4, '2026-10-24T02:30:00+00:00', null)

const ALREADY_RUNNING = { code: 'ALREADY_RUNNING', message: 'すでに進行中の記録があります' }
const OVERLAP = { code: 'OVERLAP', message: '他の記録と時間が重なっています' }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

let db: FakePostgrest

function install(time_entries: TimeEntry[] = FINISHED): FakePostgrest {
  return installFakeApi({
    categories: [READING, ARCHIVED, STUDY],
    study_topics: [AI],
    time_entries,
  })
}

beforeEach(() => {
  db = install()
})

afterEach(() => {
  uninstallFakeApi(db)
})

const start = (json: unknown) => POST(apiRequest('POST', '/api/entries/start', { json }))

/** 作成される記録の期待値 */
function created(overrides: Partial<TimeEntry> = {}) {
  return {
    id: expect.stringMatching(UUID),
    category_id: READING.id,
    study_topic_id: null,
    started_at: NOW_IN_DB,
    ended_at: null,
    created_at: NOW_IN_DB,
    updated_at: NOW_IN_DB,
    ...overrides,
  }
}

/** 201 で `expected` の記録が返り、同じ1件が DB に追加されたことを確かめる */
async function expectCreated(res: Response, expected: object, seed: TimeEntry[] = FINISHED) {
  const { status, body } = await readResponse(res)
  expect({ status, body }).toStrictEqual({ status: 201, body: expected })
  expect(db.tables.time_entries).toStrictEqual([...seed, body])
}

/** 400 VALIDATION_ERROR を返し、記録が増えないことを確かめる */
async function expectInvalid(
  res: Response,
  message: string,
  label?: string,
  seed: TimeEntry[] = FINISHED,
) {
  expect(await readResponse(res), label).toStrictEqual({
    status: 400,
    body: { error: { code: 'VALIDATION_ERROR', message } },
  })
  expect(db.tables.time_entries, label).toStrictEqual(seed)
}

/** 409 を返すことを確かめる。conflicts の順序は問わない */
async function expectConflict(
  res: Response,
  error: { code: string; message: string },
  conflicts: TimeEntry[],
) {
  const { status, body } = await readResponse(res)
  const actual = body as { error: { conflicts: TimeEntry[] } }
  actual.error.conflicts?.sort((a, b) => a.id.localeCompare(b.id))
  expect({ status, body }).toStrictEqual({
    status: 409,
    body: { error: { ...error, conflicts } },
  })
}

describe('POST /api/entries/start', () => {
  // SPEC 8.2「打刻開始：{ category_id, study_topic_id?, started_at? }。started_at 省略時は現在時刻」
  describe('開始', () => {
    it('started_at を省略すると 201 で作成した TimeEntry の全項目を返す。started_at は現在時刻、ended_at と study_topic_id は null で、DB に同じ1件が追加される', async () => {
      const res = await start({ category_id: READING.id })
      await expectCreated(res, created())
    })
    it('自己学習は study_topic_id を指定すると 201 で、その学習内容を持つ進行中の記録が作られる（SPEC 4.4）', async () => {
      const res = await start({ category_id: STUDY.id, study_topic_id: AI.id })
      await expectCreated(res, created({ category_id: STUDY.id, study_topic_id: AI.id }))
    })
    it('学習内容が不要なカテゴリは、study_topic_id が null でも 201', async () => {
      const res = await start({ category_id: READING.id, study_topic_id: null })
      await expectCreated(res, created())
    })
    it('本文の id・ended_at・created_at・updated_at は無視し、DB が決めた値と ended_at = null で保存する', async () => {
      const res = await start({
        category_id: READING.id,
        id: UNKNOWN_ID,
        ended_at: '2026-10-24T11:59:00+09:00',
        created_at: '2020-01-01T00:00:00+00:00',
        updated_at: '2020-01-01T00:00:00+00:00',
      })
      await expectCreated(res, created())
      expect(db.tables.time_entries.at(-1)?.id).not.toBe(UNKNOWN_ID)
    })
    it('アーカイブ済みのカテゴリでも 201（SPEC 4.3 はアーカイブを選択肢の非表示とだけ定め、API での拒否は定めていない）', async () => {
      const res = await start({ category_id: ARCHIVED.id })
      await expectCreated(res, created({ category_id: ARCHIVED.id }))
    })
  })

  // SPEC 5.2「開始時刻の微調整チップ：今・−5分・−10分・−15分」、SPEC 8.2「未来の時刻は不可」、SPEC 8.1「日時は ISO 8601」
  describe('開始時刻の指定', () => {
    it('5分前の時刻を JST のオフセット付き（2026-10-24T11:55:00+09:00）で送ると、その瞬間（2026-10-24T02:55:00+00:00）が started_at になる', async () => {
      const res = await start({ category_id: READING.id, started_at: '2026-10-24T11:55:00+09:00' })
      await expectCreated(res, created({ started_at: '2026-10-24T02:55:00+00:00' }))
    })
    it('現在時刻ちょうどは 201', async () => {
      const res = await start({ category_id: READING.id, started_at: '2026-10-24T12:00:00+09:00' })
      await expectCreated(res, created())
    })
    it('現在時刻より1ミリ秒後は 400 VALIDATION_ERROR「開始日時に未来の時刻は指定できません」で、記録を追加しない', async () => {
      const res = await start({
        category_id: READING.id,
        started_at: '2026-10-24T12:00:00.001+09:00',
      })
      await expectInvalid(res, '開始日時に未来の時刻は指定できません')
    })
    it('started_at が null・空文字・数値・タイムゾーンのない日時・実在しない日付なら、現在時刻で補わずに 400 VALIDATION_ERROR「開始日時が正しくありません」で、記録を追加しない', async () => {
      const values = [null, '', 1, '2026-10-24T11:55:00', '2026-02-30T11:55:00+09:00']
      for (const started_at of values) {
        const res = await start({ category_id: READING.id, started_at })
        await expectInvalid(res, '開始日時が正しくありません', JSON.stringify(started_at))
      }
    })
  })

  // SPEC 4.4「未選択では開始できない」、SPEC 7.2「requires_topic のカテゴリは study_topic_id 必須、それ以外は null」
  describe('学習内容', () => {
    it('自己学習で study_topic_id が省略・null・空文字なら 400 VALIDATION_ERROR「学習内容を選択してください」で、記録を追加しない', async () => {
      const bodies = [
        { category_id: STUDY.id },
        { category_id: STUDY.id, study_topic_id: null },
        { category_id: STUDY.id, study_topic_id: '' },
      ]
      for (const body of bodies) {
        const res = await start(body)
        await expectInvalid(res, '学習内容を選択してください', JSON.stringify(body))
      }
    })
    it('学習内容が不要なカテゴリに study_topic_id を指定すると 400 VALIDATION_ERROR「このカテゴリには学習内容を指定できません」で、記録を追加しない', async () => {
      const res = await start({ category_id: READING.id, study_topic_id: AI.id })
      await expectInvalid(res, 'このカテゴリには学習内容を指定できません')
    })
    it('自己学習の study_topic_id が uuid 形式でない文字列や数値なら、500 ではなく 400 VALIDATION_ERROR「学習内容が正しくありません」で、記録を追加しない', async () => {
      for (const study_topic_id of ['not-a-uuid', 1, 0]) {
        const res = await start({ category_id: STUDY.id, study_topic_id })
        await expectInvalid(res, '学習内容が正しくありません', JSON.stringify(study_topic_id))
      }
    })
    it('自己学習の study_topic_id が存在しない uuid なら、500 ではなく 400 VALIDATION_ERROR「学習内容が見つかりません」で、記録を追加しない', async () => {
      const res = await start({ category_id: STUDY.id, study_topic_id: UNKNOWN_ID })
      await expectInvalid(res, '学習内容が見つかりません')
    })
  })

  // SPEC 8.1「400：入力値の不正」
  describe('本文とカテゴリの不正', () => {
    it('本文が空、または JSON として読めなければ 400 VALIDATION_ERROR「リクエストの本文が JSON として正しくありません」で、記録を追加しない', async () => {
      for (const rawBody of ['', '{ "category_id": ']) {
        const res = await POST(apiRequest('POST', '/api/entries/start', { rawBody }))
        await expectInvalid(res, 'リクエストの本文が JSON として正しくありません', rawBody)
      }
    })
    it('本文がオブジェクトでない（null、配列、文字列、数値）なら 400 VALIDATION_ERROR「入力の形式が正しくありません」で、記録を追加しない', async () => {
      for (const body of [null, [{ category_id: READING.id }], READING.id, 1]) {
        const res = await start(body)
        await expectInvalid(res, '入力の形式が正しくありません', JSON.stringify(body))
      }
    })
    it('category_id が省略・null・空文字・数値・uuid 形式でない文字列なら 400 VALIDATION_ERROR「カテゴリを指定してください」で、記録を追加しない', async () => {
      const bodies = [
        {},
        { category_id: null },
        { category_id: '' },
        { category_id: 1 },
        { category_id: 'not-a-uuid' },
      ]
      for (const body of bodies) {
        const res = await start(body)
        await expectInvalid(res, 'カテゴリを指定してください', JSON.stringify(body))
      }
    })
    it('category_id が uuid 形式だが存在しなければ 400 VALIDATION_ERROR「カテゴリが見つかりません」で、記録を追加しない', async () => {
      const res = await start({ category_id: UNKNOWN_ID })
      await expectInvalid(res, 'カテゴリが見つかりません')
    })
  })

  // SPEC 3章「同時進行：進行中の記録は常に最大1件」、SPEC 8.1「409：進行中の記録がすでにある（重なっている記録を含める）」
  describe('進行中の記録がある', () => {
    const seed = [YESTERDAY, MORNING, RUNNING]
    beforeEach(() => {
      db = install(seed)
    })

    it('409 ALREADY_RUNNING「すでに進行中の記録があります」を返し、conflicts は進行中の記録の全項目1件だけ。記録は追加も変更もしない', async () => {
      const res = await start({ category_id: READING.id })
      await expectConflict(res, ALREADY_RUNNING, [RUNNING])
      expect(db.tables.time_entries).toStrictEqual(seed)
    })
    it('started_at を進行中の記録の開始より前にしても、OVERLAP ではなく 409 ALREADY_RUNNING を返す', async () => {
      const res = await start({ category_id: READING.id, started_at: '2026-10-24T09:30:00+09:00' })
      await expectConflict(res, ALREADY_RUNNING, [RUNNING])
      expect(db.tables.time_entries).toStrictEqual(seed)
    })
    it('進行中の記録があっても、入力が不正なら 409 ではなく 400 を返す', async () => {
      const res = await start({ category_id: STUDY.id })
      await expectInvalid(res, '学習内容を選択してください', undefined, seed)
    })
  })

  // SPEC 3章「時間の重なり：…終了時刻と次の開始時刻がちょうど一致する場合は重なりとみなさない」、SPEC 7.2
  describe('終了した記録との重なり', () => {
    it('微調整した開始時刻が直前の記録の終了より前なら 409 OVERLAP「他の記録と時間が重なっています」を返し、conflicts は重なる記録だけ。記録は追加しない', async () => {
      const res = await start({ category_id: READING.id, started_at: '2026-10-24T11:45:00+09:00' })
      await expectConflict(res, OVERLAP, [PREVIOUS])
      expect(db.tables.time_entries).toStrictEqual(FINISHED)
    })
    it('開始時刻より後の記録が複数ある場合、conflicts にそのすべてを含める（開始から先は進行中として重なる）', async () => {
      const res = await start({ category_id: READING.id, started_at: '2026-10-24T09:30:00+09:00' })
      await expectConflict(res, OVERLAP, [MORNING, PREVIOUS])
      expect(db.tables.time_entries).toStrictEqual(FINISHED)
    })
    it('開始時刻が直前の記録の終了時刻とちょうど一致すれば 201、1ミリ秒前なら 409 OVERLAP', async () => {
      const early = await start({
        category_id: READING.id,
        started_at: '2026-10-24T11:49:59.999+09:00',
      })
      await expectConflict(early, OVERLAP, [PREVIOUS])
      expect(db.tables.time_entries).toStrictEqual(FINISHED)

      const touching = await start({
        category_id: READING.id,
        started_at: '2026-10-24T11:50:00+09:00',
      })
      await expectCreated(touching, created({ started_at: '2026-10-24T02:50:00+00:00' }))
    })
  })

  // SPEC 8.1「ルールは API と DB の二重でチェックする」、SPEC 7.2（同時の操作などで DB の制約に当たる場合）
  describe('DB の制約違反', () => {
    const INSERT: FakeRequest = { method: 'POST', table: 'time_entries' }

    /** 追加の直前に `appears` が別の操作で保存され、追加が `code` で失敗する状況を作る */
    function failInsert(code: string, appears?: TimeEntry) {
      if (appears) db.before(INSERT, () => db.tables.time_entries.push({ ...appears }))
      db.failOn(INSERT, { code, message: 'constraint violation' })
    }

    it('追加が 23505（進行中の2件目）になったら、500 ではなく記録を取り直して 409 ALREADY_RUNNING を返し、conflicts は進行中の記録', async () => {
      const other = entry(5, '2026-10-24T02:58:00+00:00', null)
      failInsert('23505', other)
      const res = await start({ category_id: READING.id })
      await expectConflict(res, ALREADY_RUNNING, [other])
      expect(db.requests).toContainEqual(INSERT)
      expect(db.tables.time_entries).toStrictEqual([...FINISHED, other])
    })
    it('追加が 23P01 になり、取り直すと進行中の記録があれば、409 ALREADY_RUNNING を返し、conflicts は進行中の記録', async () => {
      const other = entry(5, '2026-10-24T02:58:00+00:00', null)
      failInsert('23P01', other)
      const res = await start({ category_id: READING.id })
      await expectConflict(res, ALREADY_RUNNING, [other])
      expect(db.requests).toContainEqual(INSERT)
      expect(db.tables.time_entries).toStrictEqual([...FINISHED, other])
    })
    it('追加が 23P01 になり、進行中の記録がなければ、409 OVERLAP を返し、conflicts は取り直した記録のうち重なるものだけ', async () => {
      const other = entry(5, '2026-10-24T02:52:00+00:00', '2026-10-24T02:58:00+00:00')
      failInsert('23P01', other)
      const res = await start({ category_id: READING.id, started_at: '2026-10-24T11:55:00+09:00' })
      await expectConflict(res, OVERLAP, [other])
      expect(db.requests).toContainEqual(INSERT)
      expect(db.tables.time_entries).toStrictEqual([...FINISHED, other])
    })
    it('追加が 23P01 になり、取り直しても重なる記録がなければ、409 OVERLAP を返し、conflicts は省略するか空にする', async () => {
      failInsert('23P01')
      const res = await start({ category_id: READING.id })
      const { status, body } = await readResponse(res)
      const { conflicts = [], ...error } = (body as { error: { conflicts?: unknown[] } }).error
      expect({ status, error, conflicts }).toStrictEqual({
        status: 409,
        error: OVERLAP,
        conflicts: [],
      })
      expect(db.requests).toContainEqual(INSERT)
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら、本文が不正でも 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await POST(apiRequest('POST', '/api/entries/start', { rawBody: '{', secret }))
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('カテゴリの取得・学習内容の取得・記録の取得・記録の追加のどれかで DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めず、記録を追加しない', async () => {
      const consoleError = muteConsoleError()
      const targets: FakeRequest[] = [
        { method: 'GET', table: 'categories' },
        { method: 'GET', table: 'study_topics' },
        { method: 'GET', table: 'time_entries' },
        { method: 'POST', table: 'time_entries' },
      ]
      for (const target of targets) {
        const label = `${target.method} ${target.table}`
        db = install()
        db.failOn(target, DB_ERROR)
        consoleError.mockClear()
        const res = await start({ category_id: STUDY.id, study_topic_id: AI.id })
        const { status, body } = await readResponse(res)
        expect(JSON.stringify(body), label).not.toContain(DB_ERROR.message)
        expect({ status, body }, label).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
        expect(db.requests, label).toContainEqual(target)
        expect(db.tables.time_entries, label).toStrictEqual(FINISHED)
        expect(db.unsupported, label).toStrictEqual([])
        expect(consoleError, label).toHaveBeenCalled()
      }
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = install()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        const res = await start({ category_id: READING.id })
        expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})
