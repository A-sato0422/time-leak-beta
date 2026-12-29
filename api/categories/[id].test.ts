// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../shared/types'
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
import { PATCH } from './[id]'

// 対象：api/categories/[id].ts の PATCH
// TASK.md T08 完了条件「Supabase をモックしたハンドラーのテストが通る（正常系、401、400、404）」
// 共通の準備：
// - Supabase は本物の supabase-js を使い、fetch だけを src/test/fakePostgrest.ts に差し替える（実際の Supabase には接続しない）。
// - APP_SECRET・SUPABASE_URL・SUPABASE_SECRET_KEY は vi.stubEnv で偽の値を入れる。環境変数と fetch は afterEach で戻す。
// - afterEach で、fakePostgrest に未対応のクエリが届いていないことを確かめる。
// - エラーは status と本文全体を比較する。「DB に触れない」は fakePostgrest が受け取ったリクエストが0件であること。
// - 500 のケースは console.error を差し替え、本文に DB のメッセージが含まれないことも確かめる。

const READING: Category = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '読書',
  color: '#16A34A',
  kind: 'productive',
  requires_topic: false,
  counts_toward_goal: true,
  is_archived: false,
  sort_order: 90,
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
  created_at: '2026-10-21T00:00:00+00:00',
}
const STUDY: Category = {
  id: '33333333-3333-4333-8333-333333333333',
  name: '自己学習',
  color: '#2563EB',
  kind: 'productive',
  requires_topic: true,
  counts_toward_goal: true,
  is_archived: false,
  sort_order: 100,
  created_at: '2026-10-22T00:00:00+00:00',
}
/** DB の格納順。sort_order の順とは違う */
const SEED = [READING, ARCHIVED, STUDY]

const ARCHIVE = { is_archived: true }

let db: FakePostgrest

beforeEach(() => {
  db = installFakeApi({ categories: SEED })
})

afterEach(() => {
  uninstallFakeApi(db)
})

// SPEC 8.2「アーカイブ：{ is_archived: true }」、SPEC 4.3「アーカイブ：選択肢には表示しないが、過去の記録と集計には残す」
describe('PATCH /api/categories/:id', () => {
  describe('アーカイブ', () => {
    it('200 で更新後のカテゴリの全項目を返す。DB では対象の is_archived だけが true になり、対象の他の項目と他のカテゴリは変わらない', async () => {
      const res = await PATCH(apiRequest('PATCH', `/api/categories/${STUDY.id}`, { json: ARCHIVE }))
      const updated = { ...STUDY, is_archived: true }
      expect(await readResponse(res)).toStrictEqual({ status: 200, body: updated })
      expect(db.tables.categories).toStrictEqual([READING, ARCHIVED, updated])
    })
    it('すでにアーカイブ済みのカテゴリでも 200 を返し、is_archived は true のまま', async () => {
      const res = await PATCH(
        apiRequest('PATCH', `/api/categories/${ARCHIVED.id}`, { json: ARCHIVE }),
      )
      expect(await readResponse(res)).toStrictEqual({ status: 200, body: ARCHIVED })
      expect(db.tables.categories).toStrictEqual(SEED)
    })
  })

  // SPEC 8.1「400：入力値の不正」、SPEC 4.3「分類・色・名前の変更：UI は持たない。DB を直接操作する」
  describe('不正な入力', () => {
    it('{ is_archived: true } 以外の本文（is_archived が false・"true"・1、空のオブジェクト、{ is_archived: true, name } のように他の項目を含む、null、配列）は 400 VALIDATION_ERROR「カテゴリの変更はアーカイブ（is_archived: true）だけができます」を返し、DB を変えない', async () => {
      const bodies = [
        { is_archived: false },
        { is_archived: 'true' },
        { is_archived: 1 },
        {},
        { is_archived: true, name: '新しい名前' },
        null,
        [ARCHIVE],
      ]
      for (const json of bodies) {
        const res = await PATCH(apiRequest('PATCH', `/api/categories/${READING.id}`, { json }))
        expect(await readResponse(res), JSON.stringify(json)).toStrictEqual({
          status: 400,
          body: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'カテゴリの変更はアーカイブ（is_archived: true）だけができます',
            },
          },
        })
      }
      expect(db.tables.categories).toStrictEqual(SEED)
    })
    it('本文が JSON として読めなければ 400 VALIDATION_ERROR を返し、DB を変えない', async () => {
      const res = await PATCH(
        apiRequest('PATCH', `/api/categories/${READING.id}`, { rawBody: '{ "is_archived": ' }),
      )
      expect(await readResponse(res)).toStrictEqual({
        status: 400,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'リクエストの本文が JSON として正しくありません',
          },
        },
      })
      expect(db.tables.categories).toStrictEqual(SEED)
    })
  })

  // SPEC 8.1「404：対象が存在しない」
  describe('対象が存在しない', () => {
    it('uuid 形式だが存在しない id なら 404 NOT_FOUND「カテゴリが見つかりません」を返し、DB を変えない', async () => {
      const unknownId = '99999999-9999-4999-8999-999999999999'
      const res = await PATCH(
        apiRequest('PATCH', `/api/categories/${unknownId}`, { json: ARCHIVE }),
      )
      expect(await readResponse(res)).toStrictEqual({
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'カテゴリが見つかりません' } },
      })
      expect(db.tables.categories).toStrictEqual(SEED)
    })
    it('uuid 形式でない id なら 500 ではなく 404 NOT_FOUND「カテゴリが見つかりません」を返す', async () => {
      const res = await PATCH(apiRequest('PATCH', '/api/categories/not-a-uuid', { json: ARCHIVE }))
      expect(await readResponse(res)).toStrictEqual({
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'カテゴリが見つかりません' } },
      })
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら、id が uuid 形式でなくても 404 ではなく 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await PATCH(
          apiRequest('PATCH', '/api/categories/not-a-uuid', { json: ARCHIVE, secret }),
        )
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('DB がエラーを返したら 404 ではなく 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない', async () => {
      const consoleError = muteConsoleError()
      db.failOn({ method: 'PATCH', table: 'categories' }, DB_ERROR)
      const res = await PATCH(
        apiRequest('PATCH', `/api/categories/${READING.id}`, { json: ARCHIVE }),
      )
      const { status, body } = await readResponse(res)
      expect(JSON.stringify(body)).not.toContain(DB_ERROR.message)
      expect({ status, body }).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      // 用意した障害に当たって 500 になったことを確かめる
      expect(db.requests).toContainEqual({ method: 'PATCH', table: 'categories' })
      expect(consoleError).toHaveBeenCalled()
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = installFakeApi()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        const res = await PATCH(
          apiRequest('PATCH', `/api/categories/${READING.id}`, { json: ARCHIVE }),
        )
        expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})
