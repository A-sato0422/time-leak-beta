// @vitest-environment node
// サーバー側（Vercel Functions）の共通処理なので、jsdom ではなく Node 環境で動かす
import { describe, it } from 'vitest'

// 対象：server/handler.ts の handleRequest / readJsonBody / isUuid / idFromPath
// 401 と、合言葉が正しいときに handle の Response が返ることは、各 API のテストで確かめる。
// APP_SECRET は vi.stubEnv で偽の値を入れ、console.error は vi.spyOn で差し替える（どちらも afterEach で戻す）。

// SPEC 8.1「500：code は INTERNAL_ERROR とし、message に内部の詳細を含めない」
describe('handleRequest', () => {
  it.todo(
    'handle が例外を投げたら 500 を返し、本文は { error: { code: "INTERNAL_ERROR", message: "サーバーでエラーが発生しました" } } だけになる（Error と、supabase-js のエラーのような Error でないオブジェクトの両方）',
  )
  it.todo(
    'handle が投げた例外そのものを console.error に渡す（原因をサーバーのログで追えるようにするため）',
  )
})

// SPEC 8.1「リクエスト・レスポンスは JSON」「400：入力値の不正」
describe('readJsonBody', () => {
  it.todo(
    'JSON の本文を parse した値を { ok: true, value } で返す（オブジェクトのほか、null と配列も中身を検証せずに返す）',
  )
  it.todo(
    'JSON として読めない本文（途中で切れた JSON、空の本文）は、例外を投げずに { ok: false, message: "リクエストの本文が JSON として正しくありません" } を返す',
  )
})

// SPEC 7.1「id uuid」
describe('isUuid', () => {
  it.todo('uuid 形式の文字列は、小文字でも大文字でも true を返す')
  it.todo(
    'uuid 形式でない値（空文字、1桁不足、1桁超過、16進数以外の文字、ハイフンなし、末尾に改行、数値、null、undefined）は false を返す',
  )
})

// SPEC 8.2 の動的ルート（/api/categories/:id、/api/entries/:id、/api/entries/:id/stop）
describe('idFromPath', () => {
  it.todo('パスの id を返す（そのまま、末尾にスラッシュ、クエリ付き、スラッシュとクエリの両方）')
  it.todo('id より後ろにパスが続いても id を返す（/api/entries/:id/stop）')
  it.todo(
    'パスに uuid 形式の id がなければ、例外を投げずに null を返す（uuid でない、id がない、壊れた % エンコード、クエリの id だけが uuid）',
  )
})
