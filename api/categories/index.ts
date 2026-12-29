/**
 * カテゴリの一覧と追加（SPEC 8.2、4.3）。
 */

/**
 * GET /api/categories：カテゴリの一覧を `Category[]` で返す（200）。
 * アーカイブ済みも含める。並びは sort_order の昇順、同じ値なら created_at の昇順。
 */
export async function GET(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}

/**
 * POST /api/categories：カテゴリを追加し、作成した `Category` を返す（201）。
 *
 * - 本文 `{ name, kind, color }` を `validateCategoryInput` でチェックし、不正なら 400 VALIDATION_ERROR。
 *   それ以外の項目（requires_topic など）は送られても無視し、DB の既定値にする。
 * - sort_order は今ある最大値 + 10（アーカイブ済みも含めて数える。カテゴリが0件なら 10）。
 */
export async function POST(request: Request): Promise<Response> {
  void request
  throw new Error('not implemented')
}
