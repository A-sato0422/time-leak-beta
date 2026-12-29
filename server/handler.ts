/**
 * api/ のハンドラーに共通する処理（SPEC 8.1）。
 */
import type { ValidationResult } from '../shared/validation.js'

/**
 * 合言葉を検証してから `handle` を実行し、その Response を返す。
 *
 * - 合言葉が不正・未指定なら `handle` を呼ばずに 401 を返す（`verifyAppSecret` を使う）。
 * - `handle` が例外を投げたら 500 を返す。`code` は 'INTERNAL_ERROR'、`message` は「サーバーでエラーが発生しました」に固定し、
 *   例外の内容は本文に出さない。原因は `console.error` でサーバーのログにだけ出す。
 *
 * supabase-js は DB のエラーを例外ではなく `{ error }` で返すため、`handle` の側で `error` を投げること。
 *
 * 使い方：`export function GET(request: Request) { return handleRequest(request, async () => { ... }) }`
 */
export async function handleRequest(
  request: Request,
  handle: () => Promise<Response>,
): Promise<Response> {
  void [request, handle]
  throw new Error('not implemented')
}

/**
 * リクエストの本文を JSON として読む。値の中身は検証しない（`null` や配列も成功として返す）。
 * JSON として読めないとき（空の本文を含む）は、例外を投げずに失敗を返す。
 * `message` は「リクエストの本文が JSON として正しくありません」。
 */
export async function readJsonBody(request: Request): Promise<ValidationResult<unknown>> {
  void request
  throw new Error('not implemented')
}

/**
 * uuid 形式（8-4-4-4-12 桁の16進数）の文字列か。大文字・小文字とバージョンは問わない。
 * uuid でない値を DB に渡すと型変換のエラー（22P02）で 500 になるため、問い合わせの前に確かめる。
 */
export function isUuid(value: unknown): value is string {
  void value
  throw new Error('not implemented')
}

/**
 * 動的ルートの id を `request.url` のパスから読む（Web 標準形式のハンドラーには Request しか渡らないため）。
 * `/api/<resource>/` の直後の区切りを返し、id がない・uuid 形式でないときは null を返す（呼び出し側は 404 にする）。
 * 末尾のスラッシュ、クエリ、id より後ろのパス（`/api/entries/:id/stop`）があってもよい。
 *
 * @param resource 例：'categories'
 */
export function idFromPath(request: Request, resource: string): string | null {
  void [request, resource]
  throw new Error('not implemented')
}
