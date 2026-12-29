/**
 * API ハンドラーのテストで使う、メモリ上の小さな PostgREST もどき。
 *
 * supabase-js は本物を使い、`fetch` だけをこれに差し替える（`vi.stubGlobal('fetch', db.fetch)`）。
 * 確かめるのは「DB に何が残り、API が何を返すか」で、クエリの書き方（メソッドチェーンの順番など）には依存しない。
 * 実際の Supabase には接続しない。
 *
 * 実装（手順4）の方針：
 * - URL のクエリと Prefer / Accept ヘッダーを解釈する。T08 で対応するのは GET / POST / PATCH、select（列の指定）、
 *   order、limit、eq、return=representation、単一オブジェクトでの返却（0件・複数件は 406 PGRST116）。
 *   条件は「演算子名 → 判定関数」の表にし、T09・T10 で lt / gt / is.null / or と DELETE を足せるようにする。
 * - POST の本文はオブジェクトと配列（`insert([{...}])` の形）の両方を受け付け、`columns` パラメーターにも対応する。
 * - 行の追加では、本文にない列だけ DB の既定値（id、created_at、false など）を補う。本文に id・created_at・
 *   requires_topic などがあれば、上書きせずその値で保存する（API が余分な項目を渡していないことを確かめるため）。
 * - return=representation がなければ本文なしで返す（POST は 201、PATCH は 204）。
 * - order がないときは格納順で返す。
 * - 406 を返すときは行を変えない（本物では更新ごと取り消されるため）。
 * - 日時は文字列ではなく瞬間で比較し、timestamptz は本物と同じ +00:00 の表記で返す。
 * - uuid の比較は大文字・小文字を区別しない。
 * - 本物と同じ制約エラーを返す。T08 では uuid 列への不正な値（400、22P02）。T09・T10 で 23505 と 23P01 を足す。
 * - 接続先が FAKE_SUPABASE_ENV と違うリクエスト、未対応のクエリ・ヘッダー、実在しない列（select・order・条件・
 *   本文・columns）は、内容を `unsupported` に記録して
 *   501 を返す。fetch から例外を投げると、supabase-js が GET を1秒・2秒・4秒の間隔で再試行してしまうため。
 *   テスト側は afterEach で `unsupported` が空であることを確かめ、500 のテストが別の理由で通ることを防ぐ。
 */
import type { Category, StudyTopic, TimeEntry } from '../../shared/types'

/** テストで `vi.stubEnv` に渡す偽の環境変数 */
export const FAKE_SUPABASE_ENV = {
  SUPABASE_URL: 'https://fake-project.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_fake_key',
} as const

/** テーブル名 → 行（格納順） */
export type FakeTables = {
  categories: Category[]
  study_topics: StudyTopic[]
  time_entries: TimeEntry[]
}

export type FakeRequest = {
  method: string
  table: string
}

/** DB の障害の代わりに返すエラー（PostgREST のエラー形式） */
export type FakeDbError = {
  code: string
  message: string
}

export type FakePostgrest = {
  /** グローバルの `fetch` の代わり */
  fetch: typeof fetch
  /** 現在の中身。テストではこれを見て、DB に何が残ったかを確かめる */
  tables: FakeTables
  /** 受け取ったリクエスト（DB に触れていないことの確認に使う） */
  requests: FakeRequest[]
  /** 未対応だったクエリの説明 */
  unsupported: string[]
  /** 以後、このメソッドとテーブルへのリクエストに、行を変えずに 500 とこのエラーを返す */
  failOn: (target: FakeRequest, error: FakeDbError) => void
}

/** `initial` を初期データとして作る（渡された配列と行はコピーし、書き換えない） */
export function createFakePostgrest(initial: Partial<FakeTables> = {}): FakePostgrest {
  void initial
  throw new Error('not implemented')
}
