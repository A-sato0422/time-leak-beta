/**
 * API ハンドラーのテストの共通の準備。
 * 偽の環境変数と fakePostgrest を差し込み、後片付けで元に戻す。実際の Supabase には接続しない。
 */
import { expect, vi } from 'vitest'
import {
  createFakePostgrest,
  FAKE_SUPABASE_ENV,
  type FakePostgrest,
  type FakeTables,
} from './fakePostgrest'

/** テストで正しい合言葉とする値 */
export const APP_SECRET = 'test-app-secret'

/** 固定する現在時刻（JST 2026-10-24 12:00）と、DB から返るときの表記 */
export const NOW = new Date('2026-10-24T12:00:00+09:00')
export const NOW_IN_DB = '2026-10-24T03:00:00+00:00'

/** DB の障害のテストで使うエラー。message が API の本文に出ないことを確かめる */
export const DB_ERROR = { code: 'XX000', message: 'secret detail of database failure' }

export const UNAUTHORIZED_BODY = {
  error: { code: 'UNAUTHORIZED', message: '合言葉が不正または未指定です' },
}
export const INTERNAL_ERROR_BODY = {
  error: { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' },
}

/** 合言葉が不正・未指定のときに試す値（undefined はヘッダーなし） */
export const BAD_SECRETS = [undefined, 'wrong-secret']

/** 未設定にして試す Supabase の環境変数 */
export const SUPABASE_ENV_NAMES = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'] as const

/** 環境変数・fetch・現在時刻を差し替え、`initial` の入った DB を返す */
export function installFakeApi(initial?: Partial<FakeTables>): FakePostgrest {
  const db = createFakePostgrest(initial)
  vi.stubEnv('APP_SECRET', APP_SECRET)
  vi.stubEnv('SUPABASE_URL', FAKE_SUPABASE_ENV.SUPABASE_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', FAKE_SUPABASE_ENV.SUPABASE_SECRET_KEY)
  vi.stubGlobal('fetch', db.fetch)
  // supabase-js の内部のタイマーは止めず、時計だけを固定する
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  return db
}

/** afterEach で呼ぶ。差し替えをすべて戻してから、未対応のクエリが届いていないことを確かめる */
export function uninstallFakeApi(db: FakePostgrest): void {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  expect(db.unsupported).toStrictEqual([])
}

/** console.error の出力を止めて、呼び出しを記録する（uninstallFakeApi で戻る） */
export function muteConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => {})
}

type ApiRequestOptions = {
  /** JSON にして送る本文 */
  json?: unknown
  /** そのまま送る本文（壊れた JSON のテスト用） */
  rawBody?: string
  /** 合言葉。省略時は正しい値、undefined を明示するとヘッダーなし */
  secret?: string | undefined
}

export function apiRequest(method: string, path: string, options: ApiRequestOptions = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  const secret = 'secret' in options ? options.secret : APP_SECRET
  if (secret !== undefined) headers.set('x-app-secret', secret)
  const body = 'json' in options ? JSON.stringify(options.json) : options.rawBody
  return new Request(`https://time-leak.example${path}`, { method, headers, body })
}

/** レスポンスの status と本文を、まとめて比較できる形にする */
export async function readResponse(res: Response): Promise<{ status: number; body: unknown }> {
  return { status: res.status, body: await res.json() }
}
