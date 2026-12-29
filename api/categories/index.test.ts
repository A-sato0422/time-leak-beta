// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { describe, it } from 'vitest'

// 対象：api/categories/index.ts の GET / POST
// TASK.md T08 完了条件「Supabase をモックしたハンドラーのテストが通る（正常系、401、400、404）」
// 共通の準備：
// - Supabase は本物の supabase-js を使い、fetch だけを src/test/fakePostgrest.ts に差し替える（実際の Supabase には接続しない）。
// - APP_SECRET・SUPABASE_URL・SUPABASE_SECRET_KEY は vi.stubEnv で偽の値を入れる。環境変数と fetch は afterEach で戻す。
// - afterEach で、fakePostgrest に未対応のクエリが届いていないことを確かめる。
// - エラーは status と本文全体を比較する。「DB に触れない」は fakePostgrest が受け取ったリクエストが0件であること。
// - 500 のケースは console.error を差し替え、本文に DB のメッセージが含まれないことも確かめる。

// SPEC 8.2「カテゴリ一覧：アーカイブ済みも含めて返す」
describe('GET /api/categories', () => {
  it.todo('200 で、アーカイブ済みも含む全カテゴリを、Category の全項目を持つ配列で返す')
  it.todo(
    'sort_order の昇順で返し、同じ値のカテゴリは created_at の昇順で返す（DB の格納順は並びと違う順にする）',
  )
  it.todo('カテゴリが0件なら 200 で空の配列を返す')

  // SPEC 8.1
  it.todo('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない')
  it.todo('DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない')
  it.todo(
    'SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す',
  )
})

// SPEC 8.2「カテゴリの追加：{ name, kind, color }」、SPEC 4.3「追加：名前・分類・色を入力」
describe('POST /api/categories', () => {
  describe('正常な入力', () => {
    it.todo(
      '201 で作成したカテゴリの全項目を返し、同じ内容の行が DB に1件増える（requires_topic・counts_toward_goal・is_archived は false）',
    )
    it.todo('名前は前後の空白を除いて保存する')
    // SPEC 4.3「分類・色・名前の変更：DB を直接操作する」。学習内容の必須や週目標の対象も API からは設定できない
    it.todo(
      'name・kind・color 以外の項目（id、requires_topic: true、counts_toward_goal: true、is_archived: true、sort_order、created_at）を送っても無視して 201 を返し、どれも送った値にならない',
    )
  })

  describe('sort_order（選択肢の末尾に並べる）', () => {
    it.todo(
      '今ある最大値 + 10 にする。最大値はアーカイブ済みも含めて数える（90・アーカイブ済みの 110・100 の順に格納 → 120）',
    )
    it.todo('カテゴリが0件なら 10 にする')
  })

  // SPEC 8.1「400：入力値の不正」。細かい規則は shared/validation.test.ts で確認済みなので代表例だけ
  describe('不正な入力', () => {
    it.todo(
      '名前が空、kind が決められた値以外、色が #RRGGBB でない入力は、それぞれ 400 VALIDATION_ERROR と validateCategoryInput の message を返し、DB に行を追加しない',
    )
    it.todo('本文が JSON として読めなければ 400 VALIDATION_ERROR を返し、DB に行を追加しない')
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it.todo(
      '合言葉が不正または未指定なら、本文が JSON として読めなくても 400 ではなく 401 UNAUTHORIZED を返し、DB に触れない',
    )
    it.todo(
      '行の追加で DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない',
    )
    it.todo(
      'sort_order の最大値の取得で DB がエラーを返したら 500 INTERNAL_ERROR を返し、行を追加しない',
    )
    it.todo(
      'SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す',
    )
  })
})
