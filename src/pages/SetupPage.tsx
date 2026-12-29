import { useState, type FormEvent, type ReactElement } from 'react'
import { useNavigate } from 'react-router'
import { APP_SECRET_STORAGE_KEY, ApiClientError, apiFetch } from '../lib/apiClient'

// HTTP ヘッダーで送るため、半角の英数字と記号（空白を除く ASCII の表示文字）に限る
const SECRET_PATTERN = /^[!-~]+$/

/**
 * 合言葉入力（`/setup`）。SPEC 5.1・5.8。
 * 入力した合言葉で `GET /api/study-topics` を呼び、認証が通ったら localStorage に保存して `/` へ移動する。
 */
export function SetupPage(): ReactElement {
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isChecking, setIsChecking] = useState(false)
  const secret = input.trim()

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!secret || isChecking) return
    if (!SECRET_PATTERN.test(secret)) {
      setError('合言葉は半角の英数字と記号で入力してください')
      return
    }

    setError(null)
    setIsChecking(true)
    try {
      await apiFetch('/api/study-topics', { secret })
      localStorage.setItem(APP_SECRET_STORAGE_KEY, secret)
      navigate('/', { replace: true })
    } catch (e) {
      if (!(e instanceof ApiClientError)) throw e
      setError(e.status === 401 ? '合言葉が違います' : e.message)
    } finally {
      setIsChecking(false)
    }
  }

  return (
    <section>
      <h1 className="text-xl font-bold">合言葉入力</h1>
      {/* 主要なボタンを画面の下半分に置く（SPEC 10） */}
      <form onSubmit={handleSubmit} className="flex min-h-[60dvh] flex-col justify-end gap-4">
        <label className="flex flex-col gap-1">
          合言葉
          <input
            type="password"
            autoComplete="current-password"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-3 text-base"
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={!secret || isChecking}
          className="w-full rounded-lg bg-blue-600 py-3 font-bold text-white disabled:opacity-50"
        >
          保存
        </button>
      </form>
    </section>
  )
}
