// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudyTopic } from '../shared/types'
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
} from '../src/test/apiTestKit'
import type { FakePostgrest } from '../src/test/fakePostgrest'
import { GET } from './study-topics'

// 対象：api/study-topics.ts の GET
// TASK.md T08 完了条件「Supabase をモックしたハンドラーのテストが通る（正常系、401、400、404）」
// 共通の準備：
// - Supabase は本物の supabase-js を使い、fetch だけを src/test/fakePostgrest.ts に差し替える（実際の Supabase には接続しない）。
// - APP_SECRET・SUPABASE_URL・SUPABASE_SECRET_KEY は vi.stubEnv で偽の値を入れる。環境変数と fetch は afterEach で戻す。
// - afterEach で、fakePostgrest に未対応のクエリが届いていないことを確かめる。
// - エラーは status と本文全体を比較する。「DB に触れない」は fakePostgrest が受け取ったリクエストが0件であること。
// - 500 のケースは console.error を差し替え、本文に DB のメッセージが含まれないことも確かめる。

const BUSINESS: StudyTopic = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '事業所得',
  color: '#1E3A8A',
  sort_order: 10,
}
const AI: StudyTopic = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'AI',
  color: '#1D4ED8',
  sort_order: 20,
}
const STOCK: StudyTopic = {
  id: '33333333-3333-4333-8333-333333333333',
  name: '株',
  color: '#3B82F6',
  sort_order: 100,
}

let db: FakePostgrest

beforeEach(() => {
  db = installFakeApi({ study_topics: [STOCK, BUSINESS, AI] })
})

afterEach(() => {
  uninstallFakeApi(db)
})

// SPEC 8.2「学習内容の一覧」、SPEC 4.4「選択肢は DB の study_topics で管理」
describe('GET /api/study-topics', () => {
  it('200 で、全学習内容を StudyTopic の全項目を持つ配列で、sort_order の昇順で返す（DB の格納順は並びと違う順にする）', async () => {
    const res = await GET(apiRequest('GET', '/api/study-topics'))
    expect(await readResponse(res)).toStrictEqual({ status: 200, body: [BUSINESS, AI, STOCK] })
  })
  it('学習内容が0件なら 200 で空の配列を返す', async () => {
    db = installFakeApi({ study_topics: [] })
    const res = await GET(apiRequest('GET', '/api/study-topics'))
    expect(await readResponse(res)).toStrictEqual({ status: 200, body: [] })
  })

  // SPEC 8.1
  it('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない', async () => {
    for (const secret of BAD_SECRETS) {
      const res = await GET(apiRequest('GET', '/api/study-topics', { secret }))
      expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
    }
    expect(db.requests).toStrictEqual([])
  })
  it('DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない', async () => {
    const consoleError = muteConsoleError()
    db.failOn({ method: 'GET', table: 'study_topics' }, DB_ERROR)
    const res = await GET(apiRequest('GET', '/api/study-topics'))
    const { status, body } = await readResponse(res)
    expect(JSON.stringify(body)).not.toContain(DB_ERROR.message)
    expect({ status, body }).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
    // 用意した障害に当たって 500 になったことを確かめる
    expect(db.requests).toContainEqual({ method: 'GET', table: 'study_topics' })
    expect(consoleError).toHaveBeenCalled()
  })
  it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
    const consoleError = muteConsoleError()
    for (const name of SUPABASE_ENV_NAMES) {
      db = installFakeApi()
      vi.stubEnv(name, undefined)
      consoleError.mockClear()
      const res = await GET(apiRequest('GET', '/api/study-topics'))
      expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      expect(consoleError).toHaveBeenCalled()
      expect(db.requests).toStrictEqual([])
    }
  })
})
