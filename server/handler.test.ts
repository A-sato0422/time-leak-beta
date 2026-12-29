// @vitest-environment node
// サーバー側（Vercel Functions）の共通処理なので、jsdom ではなく Node 環境で動かす
import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleRequest, idFromPath, isUuid, readJsonBody } from './handler'

// 対象：server/handler.ts の handleRequest / readJsonBody / isUuid / idFromPath
// 401 と、合言葉が正しいときに handle の Response が返ることは、各 API のテストで確かめる。
// APP_SECRET は vi.stubEnv で偽の値を入れ、console.error は vi.spyOn で差し替える（どちらも afterEach で戻す）。

const UUID = '3f2b8c1e-5a4d-4e6f-8b7a-9c0d1e2f3a4b'

function requestTo(path: string): Request {
  return new Request(`https://time-leak.example${path}`)
}

function requestWithBody(body: string): Request {
  return new Request('https://time-leak.example/api/categories', { method: 'POST', body })
}

/** 正しい合言葉のリクエストで、handle が `thrown` を投げたときの結果 */
async function handleThrowing(thrown: unknown) {
  vi.stubEnv('APP_SECRET', 'test-app-secret')
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  const request = new Request('https://time-leak.example/api/categories', {
    headers: { 'x-app-secret': 'test-app-secret' },
  })
  const res = await handleRequest(request, () => Promise.reject(thrown))
  return { res, consoleError }
}

const THROWN_VALUES = [
  new Error('secret detail of error'),
  { code: 'XX000', message: 'secret detail of database', details: null, hint: null },
]

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

// SPEC 8.1「500：code は INTERNAL_ERROR とし、message に内部の詳細を含めない」
describe('handleRequest', () => {
  it('handle が例外を投げたら 500 を返し、本文は { error: { code: "INTERNAL_ERROR", message: "サーバーでエラーが発生しました" } } だけになる（Error と、supabase-js のエラーのような Error でないオブジェクトの両方）', async () => {
    for (const thrown of THROWN_VALUES) {
      const { res } = await handleThrowing(thrown)
      expect(res.status).toBe(500)
      expect(await res.json()).toStrictEqual({
        error: { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' },
      })
    }
  })
  it('handle が投げた例外そのものを console.error に渡す（原因をサーバーのログで追えるようにするため）', async () => {
    for (const thrown of THROWN_VALUES) {
      const { consoleError } = await handleThrowing(thrown)
      // toContain は同一のオブジェクトかどうかで比べる
      expect(consoleError.mock.calls.flat()).toContain(thrown)
    }
  })
})

// SPEC 8.1「リクエスト・レスポンスは JSON」「400：入力値の不正」
describe('readJsonBody', () => {
  it('JSON の本文を parse した値を { ok: true, value } で返す（オブジェクトのほか、null と配列も中身を検証せずに返す）', async () => {
    for (const value of [{ name: '読書', nested: { a: [1] } }, null, [1, 'two']]) {
      const result = await readJsonBody(requestWithBody(JSON.stringify(value)))
      expect(result).toStrictEqual({ ok: true, value })
    }
  })
  it('JSON として読めない本文（途中で切れた JSON、空の本文）は、例外を投げずに { ok: false, message: "リクエストの本文が JSON として正しくありません" } を返す', async () => {
    for (const body of ['{ "name": "読書"', '']) {
      const result = await readJsonBody(requestWithBody(body))
      expect(result).toStrictEqual({
        ok: false,
        message: 'リクエストの本文が JSON として正しくありません',
      })
    }
  })
})

// SPEC 7.1「id uuid」
describe('isUuid', () => {
  it('uuid 形式の文字列は、小文字でも大文字でも true を返す', async () => {
    expect(isUuid(UUID)).toBe(true)
    expect(isUuid(UUID.toUpperCase())).toBe(true)
  })
  it('uuid 形式でない値（空文字、1桁不足、1桁超過、16進数以外の文字、ハイフンなし、末尾に改行、数値、null、undefined）は false を返す', async () => {
    const invalidValues = [
      '',
      UUID.slice(0, -1),
      `${UUID}0`,
      `g${UUID.slice(1)}`,
      UUID.replaceAll('-', ''),
      `${UUID}\n`,
      123,
      null,
      undefined,
    ]
    for (const value of invalidValues) {
      expect(isUuid(value), JSON.stringify(value)).toBe(false)
    }
  })
})

// SPEC 8.2 の動的ルート（/api/categories/:id、/api/entries/:id、/api/entries/:id/stop）
describe('idFromPath', () => {
  it('パスの id を返す（そのまま、末尾にスラッシュ、クエリ付き、スラッシュとクエリの両方）', async () => {
    for (const suffix of ['', '/', '?a=1', '/?a=1']) {
      const path = `/api/categories/${UUID}${suffix}`
      expect(idFromPath(requestTo(path), 'categories'), path).toBe(UUID)
    }
  })
  it('id より後ろにパスが続いても id を返す（/api/entries/:id/stop）', async () => {
    expect(idFromPath(requestTo(`/api/entries/${UUID}/stop`), 'entries')).toBe(UUID)
  })
  it('パスに uuid 形式の id がなければ、例外を投げずに null を返す（uuid でない、id がない、壊れた % エンコード、クエリの id だけが uuid）', async () => {
    const paths = [
      '/api/categories/not-a-uuid',
      '/api/categories',
      '/api/categories/',
      '/api/categories/%E0%A4%A',
      `/api/categories/not-a-uuid?id=${UUID}`,
    ]
    for (const path of paths) {
      expect(idFromPath(requestTo(path), 'categories'), path).toBeNull()
    }
  })
})
