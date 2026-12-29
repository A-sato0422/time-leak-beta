/**
 * データ取得フックに共通する戻り値の型（SPEC 9「カスタムフック + fetch」、SPEC 10）。
 */
import type { ApiClientError } from '../lib/apiClient'

export type ApiResource<T> = {
  /**
   * 最後に取得に成功した値。一度も成功していなければ undefined。
   * 再取得中と再取得の失敗時は、前の値を残す。
   */
  data: T | undefined
  /** 最後の取得の失敗。取得を始めたとき（再取得を含む）と成功したときは null */
  error: ApiClientError | null
  /** 取得中（初回と再取得）は true */
  isLoading: boolean
  /**
   * 取得し直す。取得が終わり、結果が data・error に入ると解決する。
   * 失敗しても reject せず、error に入れる。参照は再描画をまたいで変わらない。
   * 後から呼んだ取得がある場合、古い取得の結果は捨てる。
   */
  refetch: () => Promise<void>
}
