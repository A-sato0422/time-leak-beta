// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, StudyTopic, TimeEntry } from '../../../shared/types'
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
} from '../../../src/test/apiTestKit'
import type { FakePostgrest, FakeRequest } from '../../../src/test/fakePostgrest'
import { POST } from './stop'

// 対象：api/entries/[id]/stop.ts の POST
// TASK.md T09 完了条件「モックでのテストが通る（…微調整した時刻での開始・停止、停止時刻が開始より前は400）」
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

/** 終了した記録（停止の対象ではない） */
const MORNING: TimeEntry = {
  id: 'aaaaaaaa-0001-4000-8000-000000000001',
  category_id: READING.id,
  study_topic_id: null,
  started_at: '2026-10-24T00:00:00+00:00',
  ended_at: '2026-10-24T01:00:00+00:00',
  created_at: '2026-10-24T00:00:00+00:00',
  updated_at: '2026-10-24T01:00:00+00:00',
}
/** 進行中の記録（JST 11:30 開始） */
const RUNNING: TimeEntry = {
  id: 'aaaaaaaa-0002-4000-8000-000000000002',
  category_id: READING.id,
  study_topic_id: null,
  started_at: '2026-10-24T02:30:00+00:00',
  ended_at: null,
  created_at: '2026-10-24T02:30:00+00:00',
  updated_at: '2026-10-24T02:30:00+00:00',
}

const UPDATE: FakeRequest = { method: 'PATCH', table: 'time_entries' }
const ALREADY_STOPPED = {
  error: { code: 'ALREADY_STOPPED', message: 'この記録はすでに停止しています' },
}
const NOT_FOUND = { error: { code: 'NOT_FOUND', message: '記録が見つかりません' } }

let db: FakePostgrest

function install(running: TimeEntry = RUNNING): FakePostgrest {
  return installFakeApi({
    categories: [READING, ARCHIVED, STUDY],
    study_topics: [AI],
    time_entries: [MORNING, running],
  })
}

beforeEach(() => {
  db = install()
})

afterEach(() => {
  uninstallFakeApi(db)
})

type Options = Parameters<typeof apiRequest>[2]

/** options を省略すると本文は空 */
const stop = (options?: Options, id: string = RUNNING.id) =>
  POST(apiRequest('POST', `/api/entries/${id}/stop`, options))

/** 200 で停止後の記録が返り、DB では対象だけがその内容になることを確かめる */
async function expectStopped(res: Response, running: TimeEntry, ended_at: string) {
  const stopped = { ...running, ended_at }
  expect(await readResponse(res)).toStrictEqual({ status: 200, body: stopped })
  expect(db.tables.time_entries).toStrictEqual([MORNING, stopped])
}

/** 400 VALIDATION_ERROR を返し、記録が進行中のままであることを確かめる */
async function expectInvalid(res: Response, message: string, label?: string) {
  expect(await readResponse(res), label).toStrictEqual({
    status: 400,
    body: { error: { code: 'VALIDATION_ERROR', message } },
  })
  expect(db.tables.time_entries, label).toStrictEqual([MORNING, RUNNING])
}

describe('POST /api/entries/:id/stop', () => {
  // SPEC 8.2「打刻終了：{ ended_at? }。省略時は現在時刻」
  describe('停止', () => {
    it('本文が空なら 200 で更新後の TimeEntry の全項目を返す。ended_at は現在時刻で、DB では対象の ended_at だけが変わり、他の記録は変わらない', async () => {
      const res = await stop()
      await expectStopped(res, RUNNING, NOW_IN_DB)
    })
    it('本文が {} でも、ended_at は現在時刻になる', async () => {
      const res = await stop({ json: {} })
      await expectStopped(res, RUNNING, NOW_IN_DB)
    })
    it('自己学習の記録は、study_topic_id を保ったまま停止できる', async () => {
      const running = { ...RUNNING, category_id: STUDY.id, study_topic_id: AI.id }
      db = install(running)
      const res = await stop()
      await expectStopped(res, running, NOW_IN_DB)
    })
    it('アーカイブ済みのカテゴリの進行中の記録も停止できる（SPEC 4.3）', async () => {
      const running = { ...RUNNING, category_id: ARCHIVED.id }
      db = install(running)
      const res = await stop()
      await expectStopped(res, running, NOW_IN_DB)
    })
    it('本文の started_at・category_id・study_topic_id などは無視し、ended_at 以外は変わらない', async () => {
      const res = await stop({
        json: {
          id: MORNING.id,
          started_at: '2020-01-01T00:00:00+00:00',
          category_id: STUDY.id,
          study_topic_id: AI.id,
          created_at: '2020-01-01T00:00:00+00:00',
        },
      })
      await expectStopped(res, RUNNING, NOW_IN_DB)
    })
  })

  // SPEC 5.3「停止時刻の微調整チップ」、SPEC 8.1「日時は ISO 8601」、SPEC 3章「日付をまたぐ記録：1件のまま保存」
  describe('停止時刻の指定', () => {
    it('10分前の時刻を JST のオフセット付き（2026-10-24T11:50:00+09:00）で送ると、その瞬間（2026-10-24T02:50:00+00:00）が ended_at になる', async () => {
      const res = await stop({ json: { ended_at: '2026-10-24T11:50:00+09:00' } })
      await expectStopped(res, RUNNING, '2026-10-24T02:50:00+00:00')
    })
    it('前日の 23:00（JST）に開始した記録を停止すると、分割せず1件のまま ended_at が設定される', async () => {
      const running = { ...RUNNING, started_at: '2026-10-23T14:00:00+00:00' }
      db = install(running)
      const res = await stop()
      await expectStopped(res, running, NOW_IN_DB)
    })
    it('現在時刻より後の ended_at も 200 で保存する（T07 の validateEntryInput と同じく、終了の未来は禁じない）', async () => {
      const res = await stop({ json: { ended_at: '2026-10-24T12:30:00+09:00' } })
      await expectStopped(res, RUNNING, '2026-10-24T03:30:00+00:00')
    })
  })

  // SPEC 7.2「終了は開始より後」、SPEC 8.1「400：終了が開始より前」
  describe('不正な入力', () => {
    it('ended_at が開始より前なら 400 VALIDATION_ERROR「終了日時は開始日時より後にしてください」で、記録は進行中のまま', async () => {
      const res = await stop({ json: { ended_at: '2026-10-24T11:20:00+09:00' } })
      await expectInvalid(res, '終了日時は開始日時より後にしてください')
    })
    it('ended_at が開始と同時刻なら 400、開始の1ミリ秒後なら 200', async () => {
      const same = await stop({ json: { ended_at: '2026-10-24T11:30:00+09:00' } })
      await expectInvalid(same, '終了日時は開始日時より後にしてください')

      const after = await stop({ json: { ended_at: '2026-10-24T11:30:00.001+09:00' } })
      await expectStopped(after, RUNNING, '2026-10-24T02:30:00.001+00:00')
    })
    it('ended_at が null・空文字・数値・タイムゾーンのない日時・実在しない日付なら、現在時刻で補わずに 400 VALIDATION_ERROR「終了日時が正しくありません」で、記録は進行中のまま', async () => {
      const values = [null, '', 1, '2026-10-24T11:50:00', '2026-02-30T11:50:00+09:00']
      for (const ended_at of values) {
        const res = await stop({ json: { ended_at } })
        await expectInvalid(res, '終了日時が正しくありません', JSON.stringify(ended_at))
      }
    })
    it('本文が JSON として読めなければ 400 VALIDATION_ERROR「リクエストの本文が JSON として正しくありません」で、記録は進行中のまま', async () => {
      const res = await stop({ rawBody: '{ "ended_at": ' })
      await expectInvalid(res, 'リクエストの本文が JSON として正しくありません')
    })
    it('本文がオブジェクトでない（null、配列、文字列、数値）なら 400 VALIDATION_ERROR「入力の形式が正しくありません」で、記録は進行中のまま', async () => {
      for (const json of [null, [], '2026-10-24T11:50:00+09:00', 1]) {
        const res = await stop({ json })
        await expectInvalid(res, '入力の形式が正しくありません', JSON.stringify(json))
      }
    })
  })

  // SPEC 8.1「404：対象が存在しない」
  describe('対象が存在しない', () => {
    it('uuid 形式だが存在しない id なら 404 NOT_FOUND「記録が見つかりません」を返し、DB を変えない', async () => {
      const res = await stop(undefined, '99999999-9999-4999-8999-999999999999')
      expect(await readResponse(res)).toStrictEqual({ status: 404, body: NOT_FOUND })
      expect(db.tables.time_entries).toStrictEqual([MORNING, RUNNING])
    })
    it('uuid 形式でない id なら 500 ではなく 404 NOT_FOUND「記録が見つかりません」を返す', async () => {
      const res = await stop(undefined, 'not-a-uuid')
      expect(await readResponse(res)).toStrictEqual({ status: 404, body: NOT_FOUND })
    })
  })

  // SPEC 8.2「打刻終了」は進行中の記録が対象。停止済みは SPEC 8.1 の 400 にする
  describe('停止済みの記録', () => {
    it('ended_at の指定があってもなくても 400 ALREADY_STOPPED「この記録はすでに停止しています」を返し、元の ended_at を上書きしない', async () => {
      const options = [undefined, { json: { ended_at: '2026-10-24T11:50:00+09:00' } }]
      for (const option of options) {
        const res = await stop(option, MORNING.id)
        expect(await readResponse(res)).toStrictEqual({ status: 400, body: ALREADY_STOPPED })
        expect(db.tables.time_entries).toStrictEqual([MORNING, RUNNING])
      }
    })
    it('取得の後、更新の前に別の操作で停止された場合も 400 ALREADY_STOPPED を返し、先に保存された ended_at を上書きしない', async () => {
      const other = '2026-10-24T02:40:00+00:00'
      db.before(UPDATE, () => {
        db.tables.time_entries[1].ended_at = other
      })
      const res = await stop()
      expect(await readResponse(res)).toStrictEqual({ status: 400, body: ALREADY_STOPPED })
      expect(db.tables.time_entries).toStrictEqual([MORNING, { ...RUNNING, ended_at: other }])
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら、id が uuid 形式でなくても 404 ではなく 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await stop({ secret }, 'not-a-uuid')
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('記録の取得・記録の更新のどちらかで DB がエラーを返したら 404 ではなく 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めず、記録は進行中のまま', async () => {
      const consoleError = muteConsoleError()
      const targets: FakeRequest[] = [{ method: 'GET', table: 'time_entries' }, UPDATE]
      for (const target of targets) {
        db = install()
        db.failOn(target, DB_ERROR)
        consoleError.mockClear()
        const res = await stop()
        const { status, body } = await readResponse(res)
        expect(JSON.stringify(body), target.method).not.toContain(DB_ERROR.message)
        expect({ status, body }, target.method).toStrictEqual({
          status: 500,
          body: INTERNAL_ERROR_BODY,
        })
        expect(db.requests, target.method).toContainEqual(target)
        expect(db.tables.time_entries, target.method).toStrictEqual([MORNING, RUNNING])
        expect(db.unsupported, target.method).toStrictEqual([])
        expect(consoleError, target.method).toHaveBeenCalled()
      }
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = install()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        const res = await stop()
        expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})
