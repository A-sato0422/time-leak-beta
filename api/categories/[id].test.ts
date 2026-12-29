// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { describe, it } from 'vitest'

// 対象：api/categories/[id].ts の PATCH
// TASK.md T08 完了条件「Supabase をモックしたハンドラーのテストが通る（正常系、401、400、404）」
// 共通の準備：
// - Supabase は本物の supabase-js を使い、fetch だけを src/test/fakePostgrest.ts に差し替える（実際の Supabase には接続しない）。
// - APP_SECRET・SUPABASE_URL・SUPABASE_SECRET_KEY は vi.stubEnv で偽の値を入れる。環境変数と fetch は afterEach で戻す。
// - afterEach で、fakePostgrest に未対応のクエリが届いていないことを確かめる。
// - エラーは status と本文全体を比較する。「DB に触れない」は fakePostgrest が受け取ったリクエストが0件であること。
// - 500 のケースは console.error を差し替え、本文に DB のメッセージが含まれないことも確かめる。

// SPEC 8.2「アーカイブ：{ is_archived: true }」、SPEC 4.3「アーカイブ：選択肢には表示しないが、過去の記録と集計には残す」
describe('PATCH /api/categories/:id', () => {
  describe('アーカイブ', () => {
    it.todo(
      '200 で更新後のカテゴリの全項目を返す。DB では対象の is_archived だけが true になり、対象の他の項目と他のカテゴリは変わらない',
    )
    it.todo('すでにアーカイブ済みのカテゴリでも 200 を返し、is_archived は true のまま')
  })

  // SPEC 8.1「400：入力値の不正」、SPEC 4.3「分類・色・名前の変更：UI は持たない。DB を直接操作する」
  describe('不正な入力', () => {
    it.todo(
      '{ is_archived: true } 以外の本文（is_archived が false・"true"・1、空のオブジェクト、{ is_archived: true, name } のように他の項目を含む、null、配列）は 400 VALIDATION_ERROR「カテゴリの変更はアーカイブ（is_archived: true）だけができます」を返し、DB を変えない',
    )
    it.todo('本文が JSON として読めなければ 400 VALIDATION_ERROR を返し、DB を変えない')
  })

  // SPEC 8.1「404：対象が存在しない」
  describe('対象が存在しない', () => {
    it.todo(
      'uuid 形式だが存在しない id なら 404 NOT_FOUND「カテゴリが見つかりません」を返し、DB を変えない',
    )
    it.todo('uuid 形式でない id なら 500 ではなく 404 NOT_FOUND「カテゴリが見つかりません」を返す')
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it.todo(
      '合言葉が不正または未指定なら、id が uuid 形式でなくても 404 ではなく 401 UNAUTHORIZED を返し、DB に触れない',
    )
    it.todo(
      'DB がエラーを返したら 404 ではなく 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない',
    )
    it.todo(
      'SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す',
    )
  })
})
