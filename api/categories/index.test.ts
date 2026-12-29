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
  NOW_IN_DB,
  readResponse,
  SUPABASE_ENV_NAMES,
  UNAUTHORIZED_BODY,
  uninstallFakeApi,
} from '../../src/test/apiTestKit'
import type { FakePostgrest } from '../../src/test/fakePostgrest'
import { GET, POST } from './index'

// 対象：api/categories/index.ts の GET / POST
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

const VALID_INPUT = { name: '散歩', kind: 'neutral', color: '#0D9488' }

let db: FakePostgrest

beforeEach(() => {
  db = installFakeApi({ categories: SEED })
})

afterEach(() => {
  uninstallFakeApi(db)
})

// SPEC 8.2「カテゴリ一覧：アーカイブ済みも含めて返す」
describe('GET /api/categories', () => {
  it('200 で、アーカイブ済みも含む全カテゴリを、Category の全項目を持つ配列で返す', async () => {
    const res = await GET(apiRequest('GET', '/api/categories'))
    expect(await readResponse(res)).toStrictEqual({ status: 200, body: [READING, STUDY, ARCHIVED] })
  })
  it('sort_order の昇順で返し、同じ値のカテゴリは created_at の昇順で返す（DB の格納順は並びと違う順にする）', async () => {
    const older = { ...READING, sort_order: 100, created_at: '2026-10-21T23:59:59+00:00' }
    const first = { ...ARCHIVED, sort_order: 20 }
    // STUDY（sort_order 100、10/22 作成）と older は sort_order が同じ
    db = installFakeApi({ categories: [STUDY, older, first] })
    const res = await GET(apiRequest('GET', '/api/categories'))
    expect(await readResponse(res)).toStrictEqual({ status: 200, body: [first, older, STUDY] })
  })
  it('カテゴリが0件なら 200 で空の配列を返す', async () => {
    db = installFakeApi({ categories: [] })
    const res = await GET(apiRequest('GET', '/api/categories'))
    expect(await readResponse(res)).toStrictEqual({ status: 200, body: [] })
  })

  // SPEC 8.1
  it('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない', async () => {
    for (const secret of BAD_SECRETS) {
      const res = await GET(apiRequest('GET', '/api/categories', { secret }))
      expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
    }
    expect(db.requests).toStrictEqual([])
  })
  it('DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない', async () => {
    const consoleError = muteConsoleError()
    db.failOn({ method: 'GET', table: 'categories' }, DB_ERROR)
    const res = await GET(apiRequest('GET', '/api/categories'))
    const { status, body } = await readResponse(res)
    expect(JSON.stringify(body)).not.toContain(DB_ERROR.message)
    expect({ status, body }).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
    // 用意した障害に当たって 500 になったことを確かめる
    expect(db.requests).toContainEqual({ method: 'GET', table: 'categories' })
    expect(consoleError).toHaveBeenCalled()
  })
  it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
    const consoleError = muteConsoleError()
    for (const name of SUPABASE_ENV_NAMES) {
      db = installFakeApi()
      vi.stubEnv(name, undefined)
      consoleError.mockClear()
      const res = await GET(apiRequest('GET', '/api/categories'))
      expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      expect(consoleError).toHaveBeenCalled()
      expect(db.requests).toStrictEqual([])
    }
  })
})

// SPEC 8.2「カテゴリの追加：{ name, kind, color }」、SPEC 4.3「追加：名前・分類・色を入力」
describe('POST /api/categories', () => {
  describe('正常な入力', () => {
    it('201 で作成したカテゴリの全項目を返し、同じ内容の行が DB に1件増える（requires_topic・counts_toward_goal・is_archived は false）', async () => {
      const res = await POST(apiRequest('POST', '/api/categories', { json: VALID_INPUT }))
      const { status, body } = await readResponse(res)
      expect(status).toBe(201)
      expect(body).toStrictEqual({
        id: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
        name: '散歩',
        color: '#0D9488',
        kind: 'neutral',
        requires_topic: false,
        counts_toward_goal: false,
        is_archived: false,
        sort_order: 120,
        created_at: NOW_IN_DB,
      })
      expect(db.tables.categories).toStrictEqual([...SEED, body])
    })
    it('名前は前後の空白を除いて保存する', async () => {
      const res = await POST(
        apiRequest('POST', '/api/categories', { json: { ...VALID_INPUT, name: ' 　朝の 散歩 ' } }),
      )
      expect(res.status).toBe(201)
      expect(await res.json()).toMatchObject({ name: '朝の 散歩' })
      expect(db.tables.categories.at(-1)?.name).toBe('朝の 散歩')
    })
    // SPEC 4.3「分類・色・名前の変更：DB を直接操作する」。学習内容の必須や週目標の対象も API からは設定できない
    it('name・kind・color 以外の項目（id、requires_topic: true、counts_toward_goal: true、is_archived: true、sort_order、created_at）を送っても無視して 201 を返し、どれも送った値にならない', async () => {
      const extras = {
        id: '99999999-9999-4999-8999-999999999999',
        requires_topic: true,
        counts_toward_goal: true,
        is_archived: true,
        sort_order: 999,
        created_at: '2020-01-01T00:00:00+00:00',
      }
      const res = await POST(
        apiRequest('POST', '/api/categories', { json: { ...VALID_INPUT, ...extras } }),
      )
      expect(res.status).toBe(201)
      expect(db.tables.categories).toHaveLength(SEED.length + 1)
      const created = db.tables.categories.at(-1)
      expect(created).toMatchObject({
        ...VALID_INPUT,
        requires_topic: false,
        counts_toward_goal: false,
        is_archived: false,
        sort_order: 120,
        created_at: NOW_IN_DB,
      })
      expect(created?.id).not.toBe(extras.id)
      expect(await res.json()).toStrictEqual(created)
    })
  })

  describe('sort_order（選択肢の末尾に並べる）', () => {
    it('今ある最大値 + 10 にする。最大値はアーカイブ済みも含めて数える（90・アーカイブ済みの 110・100 の順に格納 → 120）', async () => {
      // SEED の sort_order は格納順に 90、110（アーカイブ済み）、100
      const res = await POST(apiRequest('POST', '/api/categories', { json: VALID_INPUT }))
      expect(res.status).toBe(201)
      expect(await res.json()).toMatchObject({ sort_order: 120 })
      expect(db.tables.categories.at(-1)?.sort_order).toBe(120)
    })
    it('カテゴリが0件なら 10 にする', async () => {
      db = installFakeApi({ categories: [] })
      const res = await POST(apiRequest('POST', '/api/categories', { json: VALID_INPUT }))
      expect(res.status).toBe(201)
      expect(await res.json()).toMatchObject({ sort_order: 10 })
      expect(db.tables.categories.map((row) => row.sort_order)).toStrictEqual([10])
    })
  })

  // SPEC 8.1「400：入力値の不正」。細かい規則は shared/validation.test.ts で確認済みなので代表例だけ
  describe('不正な入力', () => {
    it('名前が空、kind が決められた値以外、色が #RRGGBB でない入力は、それぞれ 400 VALIDATION_ERROR と validateCategoryInput の message を返し、DB に行を追加しない', async () => {
      const cases = [
        { change: { name: '' }, message: 'カテゴリの名前を入力してください' },
        { change: { kind: 'other' }, message: '分類が正しくありません' },
        { change: { color: 'red' }, message: '色の形式が正しくありません' },
      ]
      for (const { change, message } of cases) {
        const res = await POST(
          apiRequest('POST', '/api/categories', { json: { ...VALID_INPUT, ...change } }),
        )
        expect(await readResponse(res)).toStrictEqual({
          status: 400,
          body: { error: { code: 'VALIDATION_ERROR', message } },
        })
      }
      expect(db.tables.categories).toStrictEqual(SEED)
    })
    it('本文が JSON として読めなければ 400 VALIDATION_ERROR を返し、DB に行を追加しない', async () => {
      const res = await POST(apiRequest('POST', '/api/categories', { rawBody: '{ "name": ' }))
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

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら、本文が JSON として読めなくても 400 ではなく 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await POST(
          apiRequest('POST', '/api/categories', { rawBody: '{ "name": ', secret }),
        )
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('行の追加で DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない', async () => {
      const consoleError = muteConsoleError()
      db.failOn({ method: 'POST', table: 'categories' }, DB_ERROR)
      const res = await POST(apiRequest('POST', '/api/categories', { json: VALID_INPUT }))
      const { status, body } = await readResponse(res)
      expect(JSON.stringify(body)).not.toContain(DB_ERROR.message)
      expect({ status, body }).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      // 用意した障害に当たって 500 になったことを確かめる
      expect(db.requests).toContainEqual({ method: 'POST', table: 'categories' })
      expect(consoleError).toHaveBeenCalled()
    })
    it('sort_order の最大値の取得で DB がエラーを返したら 500 INTERNAL_ERROR を返し、行を追加しない', async () => {
      const consoleError = muteConsoleError()
      db.failOn({ method: 'GET', table: 'categories' }, DB_ERROR)
      const res = await POST(apiRequest('POST', '/api/categories', { json: VALID_INPUT }))
      const { status, body } = await readResponse(res)
      expect(JSON.stringify(body)).not.toContain(DB_ERROR.message)
      expect({ status, body }).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      // 用意した障害に当たって 500 になったことを確かめる
      expect(db.requests).toContainEqual({ method: 'GET', table: 'categories' })
      expect(consoleError).toHaveBeenCalled()
      expect(db.tables.categories).toStrictEqual(SEED)
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = installFakeApi()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        const res = await POST(apiRequest('POST', '/api/categories', { json: VALID_INPUT }))
        expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})
