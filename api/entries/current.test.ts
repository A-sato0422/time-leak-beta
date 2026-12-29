// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../shared/types'
import {
  apiRequest,
  BAD_SECRETS,
  DB_ERROR,
  installFakeApi,
  INTERNAL_ERROR_BODY,
  muteConsoleError,
  readResponse,
  SUPABASE_ENV_NAMES,
  UNAUTHORIZED_BODY,
  uninstallFakeApi,
} from '../../src/test/apiTestKit'
import type { FakePostgrest } from '../../src/test/fakePostgrest'
import { GET } from './current'

// 対象：api/entries/current.ts の GET
// TASK.md T09 完了条件「モックでのテストが通る」
// 共通の準備：api/categories/ のテストと同じ（src/test/apiTestKit.ts で偽の Supabase を差し込み、
// 現在時刻を JST 2026-10-24 12:00 に固定する）。

const FINISHED: TimeEntry = {
  id: 'aaaaaaaa-0001-4000-8000-000000000001',
  category_id: '11111111-1111-4111-8111-111111111111',
  study_topic_id: null,
  started_at: '2026-10-24T00:00:00+00:00',
  ended_at: '2026-10-24T01:00:00+00:00',
  created_at: '2026-10-24T00:00:00+00:00',
  updated_at: '2026-10-24T01:00:00+00:00',
}
const RUNNING: TimeEntry = {
  id: 'aaaaaaaa-0002-4000-8000-000000000002',
  category_id: '33333333-3333-4333-8333-333333333333',
  study_topic_id: '44444444-4444-4444-8444-444444444444',
  started_at: '2026-10-24T02:30:00+00:00',
  ended_at: null,
  created_at: '2026-10-24T02:30:00+00:00',
  updated_at: '2026-10-24T02:30:00+00:00',
}

const request = () => apiRequest('GET', '/api/entries/current')

let db: FakePostgrest

beforeEach(() => {
  db = installFakeApi({ time_entries: [FINISHED, RUNNING] })
})

afterEach(() => {
  uninstallFakeApi(db)
})

describe('GET /api/entries/current', () => {
  // SPEC 8.2「進行中の記録：なければ null」
  describe('進行中の記録の取得', () => {
    it('終了した記録と進行中の記録があるとき、200 で進行中の記録だけを TimeEntry の全項目を持つオブジェクト（配列ではない）で返す', async () => {
      const res = await GET(request())
      expect(await readResponse(res)).toStrictEqual({ status: 200, body: RUNNING })
    })
    it('終了した記録しかなければ、200 で本文は null', async () => {
      db = installFakeApi({ time_entries: [FINISHED] })
      const res = await GET(request())
      expect(await readResponse(res)).toStrictEqual({ status: 200, body: null })
    })
    it('記録が1件もなければ、200 で本文は null', async () => {
      db = installFakeApi()
      const res = await GET(request())
      expect(await readResponse(res)).toStrictEqual({ status: 200, body: null })
    })
  })

  // SPEC 3章「止め忘れ：自動処理はしない」「日付をまたぐ記録：1件のまま保存」
  describe('日付をまたぐ進行中の記録', () => {
    it('前日より前（JST 2026-10-22）に開始した進行中の記録も、そのまま返す（ended_at は null のまま）', async () => {
      const old = { ...RUNNING, started_at: '2026-10-22T13:00:00+00:00' }
      db = installFakeApi({ time_entries: [old] })
      const res = await GET(request())
      expect(await readResponse(res)).toStrictEqual({ status: 200, body: old })
      expect(db.tables.time_entries).toStrictEqual([old])
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await GET(apiRequest('GET', '/api/entries/current', { secret }))
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('DB がエラーを返したら null の 200 ではなく 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない', async () => {
      const consoleError = muteConsoleError()
      db.failOn({ method: 'GET', table: 'time_entries' }, DB_ERROR)
      const res = await GET(request())
      const { status, body } = await readResponse(res)
      expect(JSON.stringify(body)).not.toContain(DB_ERROR.message)
      expect({ status, body }).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      expect(db.requests).toContainEqual({ method: 'GET', table: 'time_entries' })
      expect(consoleError).toHaveBeenCalled()
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = installFakeApi()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        const res = await GET(request())
        expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})
