import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../../shared/types'
import { AI, ARCHIVED, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { RunningScreen } from './RunningScreen'

// テスト対象：src/components/record/RunningScreen.tsx（記録タブの進行中画面）
// - RunningScreen を描画し、fetch は src/test/routedFetch.ts でモックする。localStorage は各テストの前に空にする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する（vi.useFakeTimers / vi.setSystemTime）。タイムゾーンは JST。
// - 経過時間は role="timer"・名前「経過時間」の要素。停止時刻のチップは名前「停止時刻」の group。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const LIST = 'GET /api/categories'
const TOPICS = 'GET /api/study-topics'
const CHIPS = ['今', '−5分', '−10分', '−15分']

const RUNNING = entry(1, '2026-10-18T11:00:00+09:00', null)
const STUDYING = entry(1, '2026-10-18T11:00:00+09:00', null, {
  category_id: STUDY.id,
  study_topic_id: AI.id,
})
const STOP = `POST /api/entries/${RUNNING.id}/stop`
const STOPPED: TimeEntry = { ...RUNNING, ended_at: NOW.toISOString() }

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(LIST, [STUDY, READING, ARCHIVED])
  api.reply(TOPICS, [AI])
  api.reply(STOP, STOPPED)
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function renderScreen(
  target: TimeEntry = RUNNING,
  onStopped = vi.fn<() => Promise<void> | void>(),
) {
  const onOutdated = vi.fn()
  const user = userEvent.setup()
  render(<RunningScreen entry={target} onStopped={onStopped} onOutdated={onOutdated} />)
  return { onStopped, onOutdated, user }
}

/** 経過時間の表示を確かめるテスト用。毎秒の更新を進められるように、タイマーも偽装して描画する */
function renderWithFakeTimers(startedAt: string) {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
  vi.setSystemTime(NOW)
  renderScreen(entry(1, startedAt, null))
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const button = (name: string) => screen.getByRole('button', { name })
const timer = () => screen.getByRole('timer', { name: '経過時間' })
const expectElapsed = (text: string) => expect(timer().textContent).toBe(text)
const pressedChips = () =>
  CHIPS.filter((name) => button(name).getAttribute('aria-pressed') === 'true')
const findCategory = (name: string) => screen.findByRole('heading', { name: new RegExp(name) })

// style は色の表記を正規化するため、同じ方法で正規化した値と比べる
function expectCategoryColor(color: string) {
  const element = document.createElement('div')
  element.style.backgroundColor = color
  expect(screen.getByTestId('category-color').style.backgroundColor).toBe(
    element.style.backgroundColor,
  )
}

/** 停止 API がちょうど1回、指定の終了時刻（瞬間）だけを本文にして呼ばれたことを確かめる */
async function expectStoppedAt(iso: string) {
  await vi.waitFor(() => expect(api.calls(STOP)).toHaveLength(1))
  const [body] = api.calls(STOP) as { ended_at: string }[]
  expect(Object.keys(body)).toEqual(['ended_at'])
  expect(new Date(body.ended_at).toISOString()).toBe(new Date(iso).toISOString())
}

describe('RunningScreen（進行中画面）', () => {
  describe('表示（SPEC 5.3）', () => {
    // SPEC 5.3「カテゴリ名、カテゴリの色」
    it('記録のカテゴリ名が見出しに表示され、色の要素の背景色がカテゴリの色になる', async () => {
      renderScreen()
      expect(await findCategory('読書')).toBeInTheDocument()
      expectCategoryColor(READING.color)
    })
    // SPEC 5.3「自己学習の場合は学習内容も」
    it('自己学習の記録では、カテゴリ名「自己学習」と学習内容の名前「AI」が表示される', async () => {
      renderScreen(STUDYING)
      expect(await findCategory('自己学習')).toBeInTheDocument()
      expect(await screen.findByText(/AI/)).toBeInTheDocument()
    })
    // SPEC 4.3・8.2（アーカイブ済みも返る。過去の記録の表示に必要）
    it('記録のカテゴリがアーカイブ済みでも、カテゴリ名と色が表示される', async () => {
      renderScreen({ ...RUNNING, category_id: ARCHIVED.id })
      expect(await findCategory(ARCHIVED.name)).toBeInTheDocument()
      expectCategoryColor(ARCHIVED.color)
    })
    // SPEC 5.3「開始時刻」
    it('今日 09:05 に開始した記録は、開始時刻が「開始 09:05」と表示される', () => {
      renderScreen(entry(1, '2026-10-18T09:05:00+09:00', null))
      expect(screen.getByText('開始 09:05')).toBeInTheDocument()
    })
    // SPEC 3章「日付をまたぐ記録」
    it('前日 23:30 に開始した記録は、開始時刻が「開始 10月17日 23:30」と日付付きで表示される', () => {
      renderScreen(entry(1, '2026-10-17T23:30:00+09:00', null))
      expect(screen.getByText('開始 10月17日 23:30')).toBeInTheDocument()
    })
    // SPEC 5.3「切り替えボタンは置かない」
    it('ボタンは停止時刻のチップ4つと「停止」だけで、ほかのカテゴリのボタンは表示されない', async () => {
      renderScreen()
      await findCategory('読書')
      expect(screen.getAllByRole('button').map((element) => element.textContent)).toEqual([
        ...CHIPS,
        '停止',
      ])
    })
  })

  describe('経過時間（SPEC 5.3「H:MM:SS」「現在時刻 − 開始時刻で毎秒計算し直す」）', () => {
    it('11:00 開始の記録を 12:00 に表示すると、経過時間が「1:00:00」になる', () => {
      renderScreen()
      expectElapsed('1:00:00')
    })
    it('開始と現在時刻が同じときは「0:00:00」になる', () => {
      renderScreen(entry(1, NOW.toISOString(), null))
      expectElapsed('0:00:00')
    })
    it('1秒未満の端数は切り捨て、59.999秒の経過は「0:00:59」になる', () => {
      renderScreen(entry(1, new Date(NOW.getTime() - 59_999).toISOString(), null))
      expectElapsed('0:00:59')
    })
    it('時計が1秒進むごとに表示が更新され、「0:59:59」の次が「1:00:00」になる', async () => {
      renderWithFakeTimers('2026-10-18T11:00:01+09:00')
      expectElapsed('0:59:59')
      await advance(1000)
      expectElapsed('1:00:00')
      await advance(1000)
      expectElapsed('1:00:01')
    })
    // TASK.md T16「人間が確認：バックグラウンドから戻したときにずれない」の自動で確認できる部分
    it('タイマーを進めずに時計だけが30分進んだあと（バックグラウンド復帰）、次の更新で30分進んだ値になる', async () => {
      renderWithFakeTimers('2026-10-18T11:00:00+09:00')
      expectElapsed('1:00:00')
      vi.setSystemTime(new Date('2026-10-18T12:30:00+09:00'))
      await advance(1000)
      expectElapsed('1:30:01')
    })
    it('時計だけを進めてタイマーを進めず、visibilitychange を発火すると経過時間が更新される（バックグラウンド復帰）', () => {
      renderWithFakeTimers('2026-10-18T11:00:00+09:00')
      expectElapsed('1:00:00')
      vi.setSystemTime(new Date('2026-10-18T12:30:00+09:00'))
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expectElapsed('1:30:00')
    })
    // SPEC 3章「日付をまたぐ記録」
    it('前日 23:30 開始の記録を 00:15 に表示すると「0:45:00」になる', () => {
      vi.setSystemTime(new Date('2026-10-19T00:15:00+09:00'))
      renderScreen(entry(1, '2026-10-18T23:30:00+09:00', null))
      expectElapsed('0:45:00')
    })
    // SPEC 3章「止め忘れ」
    it('24時間を超える経過は、時を繰り上げずに「25:00:00」のように表示する', () => {
      renderScreen(entry(1, '2026-10-17T11:00:00+09:00', null))
      expectElapsed('25:00:00')
    })
    // SPEC に記載なし（端末の時計がサーバーより遅い場合。判断点）
    it('開始時刻が現在時刻より後のときは、負の値にせず「0:00:00」と表示する', () => {
      renderScreen(entry(1, '2026-10-18T12:00:30+09:00', null))
      expectElapsed('0:00:00')
    })
  })

  describe('停止（SPEC 5.3、8.2、10）', () => {
    // SPEC 5.3「停止時刻の微調整チップ」
    it('停止時刻のチップは「今」「−5分」「−10分」「−15分」で、初期状態は「今」だけが選択中', () => {
      renderScreen()
      const group = screen.getByRole('group', { name: '停止時刻' })
      expect(Array.from(group.querySelectorAll('button'), (b) => b.textContent)).toEqual(CHIPS)
      expect(pressedChips()).toEqual(['今'])
    })
    // TASK.md 申し送り「「今」で停止するときは時刻を送らない」
    it('「今」のまま「停止」を押すと、確認を挟まず `POST /api/entries/:id/stop` を本文なしで1回呼び、成功すると onStopped が1回呼ばれる', async () => {
      const { user, onStopped, onOutdated } = renderScreen()
      await user.click(button('停止'))
      await vi.waitFor(() => expect(onStopped).toHaveBeenCalledTimes(1))
      expect(api.calls(STOP)).toStrictEqual([undefined])
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(onOutdated).not.toHaveBeenCalled()
    })
    // TASK.md T16 の完了条件
    it('「−10分」を選んで「停止」を押すと、ended_at が 11:50 JST の時刻で停止 API が呼ばれる', async () => {
      const { user } = renderScreen()
      await user.click(button('−10分'))
      await user.click(button('停止'))
      await expectStoppedAt('2026-10-18T11:50:00+09:00')
    })
    it('「−15分」を選んで2分後に「停止」を押すと、ended_at は押した時点の15分前（11:47 JST）になる', async () => {
      const { user } = renderScreen()
      await user.click(button('−15分'))
      vi.setSystemTime(new Date('2026-10-18T12:02:00+09:00'))
      await user.click(button('停止'))
      await expectStoppedAt('2026-10-18T11:47:00+09:00')
    })
    // SPEC 3章「日付をまたぐ記録」
    it('00:03 JST に「−5分」で停止すると、ended_at が前日の 23:58 JST の時刻になる', async () => {
      vi.setSystemTime(new Date('2026-10-19T00:03:00+09:00'))
      const { user } = renderScreen(entry(1, '2026-10-18T23:00:00+09:00', null))
      await user.click(button('−5分'))
      await user.click(button('停止'))
      await expectStoppedAt('2026-10-18T23:58:00+09:00')
    })
    it('「−5分」を選んでも経過時間の表示は変わらない（現在時刻 − 開始時刻のまま）', async () => {
      const { user } = renderScreen()
      await user.click(button('−5分'))
      expect(pressedChips()).toEqual(['−5分'])
      expectElapsed('1:00:00')
    })
    // SPEC 3章・10（二重タップ防止）
    it('停止 API の応答と onStopped の完了を待つ間は「停止」を押せず、続けて押しても停止 API は1回だけ呼ばれる', async () => {
      const release = api.hold(STOP)
      let finish!: () => void
      const onStopped = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve
          }),
      )
      const { user } = renderScreen(RUNNING, onStopped)

      await user.click(button('停止'))
      expect(button('停止')).toBeDisabled()
      await user.click(button('停止'))
      expect(onStopped).not.toHaveBeenCalled()

      await act(async () => release(STOPPED))
      await vi.waitFor(() => expect(onStopped).toHaveBeenCalledTimes(1))
      expect(button('停止')).toBeDisabled()
      fireEvent.click(button('停止'))
      expect(api.calls(STOP)).toHaveLength(1)

      await act(async () => finish())
      expect(api.calls(STOP)).toHaveLength(1)
    })
  })

  describe('停止の失敗（SPEC 8.1、10）', () => {
    it('通信エラーのときはメッセージが表示され、onStopped は呼ばれず、選んだチップのまま「停止」を押して再試行できる', async () => {
      api.fail(STOP)
      const { user, onStopped, onOutdated } = renderScreen()
      await user.click(button('−10分'))
      await user.click(button('停止'))
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(onStopped).not.toHaveBeenCalled()
      expect(onOutdated).not.toHaveBeenCalled()
      expect(pressedChips()).toEqual(['−10分'])
      expect(button('停止')).toBeEnabled()

      api.reply(STOP, STOPPED)
      await user.click(button('停止'))
      await vi.waitFor(() => expect(onStopped).toHaveBeenCalledTimes(1))
      const body = { ended_at: new Date('2026-10-18T11:50:00+09:00').toISOString() }
      expect(api.calls(STOP)).toStrictEqual([body, body])
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    // SPEC 3章・8.1（停止時刻が開始より前は 400）
    it('400 VALIDATION_ERROR（終了が開始より前）のときは API の message が表示され、「今」を選び直して停止できる', async () => {
      const message = '終了日時は開始日時より後にしてください'
      api.reply(STOP, { error: { code: 'VALIDATION_ERROR', message } }, 400)
      const { user, onStopped, onOutdated } = renderScreen(
        entry(1, '2026-10-18T11:55:00+09:00', null),
      )
      await user.click(button('−10分'))
      await user.click(button('停止'))
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(onStopped).not.toHaveBeenCalled()
      expect(onOutdated).not.toHaveBeenCalled()

      api.reply(STOP, STOPPED)
      await user.click(button('今'))
      await user.click(button('停止'))
      await vi.waitFor(() => expect(onStopped).toHaveBeenCalledTimes(1))
      expect(api.calls(STOP)[1]).toBeUndefined()
      expect(api.calls(STOP)).toHaveLength(2)
    })
    // SPEC に記載なし（別の端末で停止・削除された場合。判断点）
    it('400 ALREADY_STOPPED のときは、API の message を付けて onOutdated が1回呼ばれ、onStopped は呼ばれない', async () => {
      const message = 'この記録はすでに停止しています'
      api.reply(STOP, { error: { code: 'ALREADY_STOPPED', message } }, 400)
      const { user, onStopped, onOutdated } = renderScreen()
      await user.click(button('停止'))
      await vi.waitFor(() => expect(onOutdated).toHaveBeenCalledTimes(1))
      expect(onOutdated).toHaveBeenCalledWith(message)
      expect(onStopped).not.toHaveBeenCalled()
    })
    it('404 NOT_FOUND のときは、API の message を付けて onOutdated が1回呼ばれ、onStopped は呼ばれない', async () => {
      const message = '記録が見つかりません'
      api.reply(STOP, { error: { code: 'NOT_FOUND', message } }, 404)
      const { user, onStopped, onOutdated } = renderScreen()
      await user.click(button('停止'))
      await vi.waitFor(() => expect(onOutdated).toHaveBeenCalledTimes(1))
      expect(onOutdated).toHaveBeenCalledWith(message)
      expect(onStopped).not.toHaveBeenCalled()
    })
  })

  describe('カテゴリ・学習内容の取得状態（SPEC 10）', () => {
    it('カテゴリの取得中も、経過時間・開始時刻・「停止」は表示され、停止できる', async () => {
      api.hold(LIST)
      const { user, onStopped } = renderScreen()
      expectElapsed('1:00:00')
      expect(screen.getByText('開始 11:00')).toBeInTheDocument()
      expect(button('停止')).toBeEnabled()
      await user.click(button('停止'))
      await vi.waitFor(() => expect(onStopped).toHaveBeenCalledTimes(1))
      expect(api.calls(STOP)).toStrictEqual([undefined])
    })
    it('カテゴリの取得に失敗するとメッセージと「再試行」が表示され、経過時間と「停止」は使える。再試行に成功するとカテゴリ名が表示される', async () => {
      api.fail(LIST)
      const { user } = renderScreen()
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expectElapsed('1:00:00')
      expect(button('停止')).toBeEnabled()

      api.reply(LIST, [READING])
      await user.click(button('再試行'))
      expect(await findCategory('読書')).toBeInTheDocument()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    it('学習内容の取得に失敗するとメッセージと「再試行」が表示され、再試行に成功すると学習内容の名前が表示される', async () => {
      api.fail(TOPICS)
      const { user } = renderScreen(STUDYING)
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(button('停止')).toBeEnabled()

      api.reply(TOPICS, [AI])
      await user.click(button('再試行'))
      expect(await screen.findByText(/AI/)).toBeInTheDocument()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
  })
})
