import type { ReactElement } from 'react'

/**
 * 合言葉入力（`/setup`）。SPEC 5.1・5.8。
 *
 * 画面の構成（T11 で実装する）：
 * - 見出し「合言葉入力」、ラベル「合言葉」の入力欄（伏せ字）、「保存」ボタン。
 * - 「保存」で、入力した合言葉を使って `GET /api/study-topics` を呼ぶ。
 *   成功したら localStorage（`APP_SECRET_STORAGE_KEY`）に保存して `/` へ移動する。失敗したら保存しない。
 * - エラーメッセージは `role="alert"` で表示する。
 *
 * 未実装の間も `/setup` のルーティングのテストが通るように、見出しだけを表示する（例外は投げない）。
 */
export function SetupPage(): ReactElement {
  return (
    <section>
      <h1 className="text-xl font-bold">合言葉入力</h1>
    </section>
  )
}
