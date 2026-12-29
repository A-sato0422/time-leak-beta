// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { describe, it } from 'vitest'

// 対象：api/study-topics.ts の GET
// TASK.md T08 完了条件「Supabase をモックしたハンドラーのテストが通る（正常系、401、400、404）」
// 共通の準備：
// - Supabase は本物の supabase-js を使い、fetch だけを src/test/fakePostgrest.ts に差し替える（実際の Supabase には接続しない）。
// - APP_SECRET・SUPABASE_URL・SUPABASE_SECRET_KEY は vi.stubEnv で偽の値を入れる。環境変数と fetch は afterEach で戻す。
// - afterEach で、fakePostgrest に未対応のクエリが届いていないことを確かめる。
// - エラーは status と本文全体を比較する。「DB に触れない」は fakePostgrest が受け取ったリクエストが0件であること。
// - 500 のケースは console.error を差し替え、本文に DB のメッセージが含まれないことも確かめる。

// SPEC 8.2「学習内容の一覧」、SPEC 4.4「選択肢は DB の study_topics で管理」
describe('GET /api/study-topics', () => {
  it.todo(
    '200 で、全学習内容を StudyTopic の全項目を持つ配列で、sort_order の昇順で返す（DB の格納順は並びと違う順にする）',
  )
  it.todo('学習内容が0件なら 200 で空の配列を返す')

  // SPEC 8.1
  it.todo('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない')
  it.todo('DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない')
  it.todo(
    'SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す',
  )
})
