import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../../shared/types'
import { ALREADY_RUNNING, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { IdleScreen } from './IdleScreen'

// テスト対象：カテゴリの長押しとアーカイブ
// （src/components/record/CategoryGrid.tsx・ArchiveConfirmDialog.tsx と IdleScreen への組み込み）。
// - IdleScreen を MemoryRouter で包んで描画し、画面の振る舞いとして確認する。
//   fetch は src/test/routedFetch.ts でモックする。localStorage は各テストの前に空にする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定し、長押しの時間は fake timers で進める。
// - 長押しは pointerdown のまま LONG_PRESS_MS（500ms）待つ操作。確認は、名前が「カテゴリのアーカイブ」の dialog。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const LIST = 'GET /api/categories'
const TOPICS = 'GET /api/study-topics'
const START = 'POST /api/entries/start'
const archiveKey = (category: Category) => `PATCH /api/categories/${category.id}`
const ARCHIVE = archiveKey(READING)

const CATEGORIES: Category[] = [STUDY, READING]
const ARCHIVED_READING: Category = { ...READING, is_archived: true }
const STARTED = entry(1, NOW.toISOString(), null)
const DIALOG = { name: 'カテゴリのアーカイブ' }
const ORIGIN = { clientX: 100, clientY: 100 }
const POINTER = { ...ORIGIN, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }

let api: ReturnType<typeof createRoutedFetch>

/** Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため） */
function freezeDate() {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
}

beforeEach(() => {
  freezeDate()
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(LIST, CATEGORIES)
  api.reply(TOPICS, [])
  api.reply(START, STARTED, 201)
  api.reply(ARCHIVE, ARCHIVED_READING)
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 描画して、カテゴリのボタンが出るまで待つ */
async function renderLoaded() {
  const onStarted = vi.fn()
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <IdleScreen onStarted={onStarted} />
    </MemoryRouter>,
  )
  await screen.findByRole('button', { name: '読書' })
  return { onStarted, user }
}

const button = (name: string) => screen.getByRole('button', { name })
const queryDialog = () => screen.queryByRole('dialog')
const dialogButton = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('button', { name })

/**
 * タイマーも偽装した状態で操作する（長押しの時間を正確に進めるため）。
 * 終わったら Date だけの偽装に戻す。残っているタイマーは捨てられる。
 */
function withFakeTimers(operate: () => void) {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
  vi.setSystemTime(NOW)
  try {
    operate()
  } finally {
    vi.useRealTimers()
    freezeDate()
  }
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

/** 指を離す。ブラウザと同じく pointerup のあとに click が起きる */
function release(target: HTMLElement) {
  fireEvent.pointerUp(target, POINTER)
  fireEvent.click(target, { detail: 1 })
}

/** name のボタンを ms だけ押し続ける（指は離さない） */
function press(name: string, ms = 500) {
  const target = button(name)
  withFakeTimers(() => {
    fireEvent.pointerDown(target, POINTER)
    advance(ms)
  })
  return target
}

/** 長押しして指を離し、出た確認を返す */
function openConfirm(name = '読書') {
  release(press(name))
  return screen.getByRole('dialog', DIALOG)
}

/** 押してから cancel の操作をして、500ms 待つ */
function pressAndCancel(cancel: (target: HTMLElement) => void) {
  const target = button('読書')
  withFakeTimers(() => {
    fireEvent.pointerDown(target, POINTER)
    advance(100)
    cancel(target)
    advance(500)
  })
  return target
}

const moveTo = (x: number, y: number) => (target: HTMLElement) => {
  fireEvent.pointerMove(target, { ...POINTER, clientX: x, clientY: y })
}

/** 取り消しの操作では確認が出ず、動かさずに押し続ければ出ることを確かめる */
async function expectCancelled(cancel: (target: HTMLElement) => void) {
  await renderLoaded()
  const target = pressAndCancel(cancel)
  expect(queryDialog()).not.toBeInTheDocument()
  fireEvent.pointerUp(target, POINTER)

  press('読書')
  expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
  expect(api.calls(START)).toEqual([])
}

describe('カテゴリのアーカイブ', () => {
  describe('長押しの判定（SPEC 4.3、5.2）', () => {
    // TASK.md T15 の完了条件
    it('「読書」を500ms押し続けると、指を離す前に「「読書」をアーカイブしますか？」と「過去の記録と集計には残ります」の確認が出る', async () => {
      await renderLoaded()
      press('読書', 500)
      const dialog = screen.getByRole('dialog', DIALOG)
      expect(dialog).toHaveAttribute('aria-modal', 'true')
      expect(within(dialog).getByText('「読書」をアーカイブしますか？')).toBeInTheDocument()
      expect(within(dialog).getByText('過去の記録と集計には残ります')).toBeInTheDocument()
    })
    it('長押しのあと指を離しても、開始 API は呼ばれず、onStarted も呼ばれない', async () => {
      const { onStarted } = await renderLoaded()
      const target = press('読書')
      await act(async () => release(target))
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('499ms で指を離すと、確認は出ず、通常のタップとして開始する', async () => {
      const { onStarted } = await renderLoaded()
      const target = button('読書')
      withFakeTimers(() => {
        fireEvent.pointerDown(target, POINTER)
        advance(499)
        expect(queryDialog()).not.toBeInTheDocument()
        release(target)
        advance(1000)
      })
      expect(queryDialog()).not.toBeInTheDocument()
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    })
    it('短くタップしたあと時間が経っても、確認は出ない', async () => {
      const { onStarted } = await renderLoaded()
      const target = button('読書')
      withFakeTimers(() => {
        fireEvent.pointerDown(target, POINTER)
        advance(50)
        release(target)
        advance(5000)
      })
      expect(queryDialog()).not.toBeInTheDocument()
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    })
    it('「自己学習」を長押しすると確認が出て、学習内容の選択シートは開かない', async () => {
      await renderLoaded()
      const dialog = openConfirm('自己学習')
      expect(within(dialog).getByText('「自己学習」をアーカイブしますか？')).toBeInTheDocument()
      expect(screen.getAllByRole('dialog')).toHaveLength(1)
      expect(screen.queryByRole('dialog', { name: '学習内容を選ぶ' })).not.toBeInTheDocument()
      expect(api.calls(TOPICS)).toEqual([])
      expect(api.calls(START)).toEqual([])
    })
  })

  describe('スクロール操作で誤発火しない（SPEC 10「スマホでの片手操作」）', () => {
    it('押したまま縦に11px動かすと、500ms 経っても確認は出ない', async () => {
      await expectCancelled(moveTo(100, 111))
    })
    it('押したまま横に11px動かすと、500ms 経っても確認は出ない', async () => {
      await expectCancelled(moveTo(111, 100))
    })
    it('指の揺れ程度（10px）の移動では取り消さず、確認が出る', async () => {
      await renderLoaded()
      pressAndCancel(moveTo(100, 110))
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
    })
    it('pointercancel（ブラウザがスクロールを始めた）が起きると、確認は出ない', async () => {
      await expectCancelled((target) => fireEvent.pointerCancel(target, POINTER))
    })
    it('押したまま指がボタンの外に出る（pointerleave）と、確認は出ない', async () => {
      await expectCancelled((target) => fireEvent.pointerLeave(target, POINTER))
    })
    it('長押しを取り消したあとの次のタップは、通常どおり開始する', async () => {
      const { user, onStarted } = await renderLoaded()
      pressAndCancel((target) => fireEvent.pointerCancel(target, POINTER))
      await user.click(button('読書'))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
      // 取り消しのあとも、長押しは引き続き使える
      press('読書')
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
    })
    it('カテゴリボタンの contextmenu（長押しで出るブラウザのメニュー）は抑止される', async () => {
      await renderLoaded()
      // preventDefault されると fireEvent は false を返す
      expect(fireEvent.contextMenu(button('読書'))).toBe(false)
      expect(fireEvent.contextMenu(button('自己学習'))).toBe(false)
    })
    // SPEC 3章「同時進行」
    it('開始 API の応答を待つ間は、長押ししても確認は出ない', async () => {
      const respond = api.hold(START)
      const { user, onStarted } = await renderLoaded()
      await user.click(button('読書'))
      press('自己学習')
      expect(queryDialog()).not.toBeInTheDocument()

      await act(async () => respond(STARTED, 201))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      press('自己学習')
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
    })
  })

  describe('確認してアーカイブ（SPEC 4.3、8.2）', () => {
    it('確認が出ただけでは `PATCH /api/categories/:id` は呼ばれない', async () => {
      await renderLoaded()
      openConfirm()
      expect(api.calls(ARCHIVE)).toEqual([])
    })
    it('「アーカイブ」を押すと、長押ししたカテゴリの id で `PATCH /api/categories/:id` を本文 `{ is_archived: true }` で1回呼ぶ', async () => {
      const { user } = await renderLoaded()
      await user.click(dialogButton(openConfirm(), 'アーカイブ'))
      await vi.waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
      expect(api.calls(ARCHIVE)).toStrictEqual([{ is_archived: true }])
      expect(api.calls(archiveKey(STUDY))).toEqual([])
    })
    // TASK.md T15 の完了条件、SPEC 5.2「アーカイブ済みは表示しない」
    it('成功すると確認が閉じ、カテゴリの一覧を取り直して、そのカテゴリのボタンが表示されなくなる', async () => {
      const { user } = await renderLoaded()
      const dialog = openConfirm()
      api.reply(LIST, [STUDY, ARCHIVED_READING])
      await user.click(dialogButton(dialog, 'アーカイブ'))
      await vi.waitFor(() =>
        expect(screen.queryByRole('button', { name: '読書' })).not.toBeInTheDocument(),
      )
      expect(queryDialog()).not.toBeInTheDocument()
      expect(button('自己学習')).toBeInTheDocument()
      expect(api.calls(LIST)).toHaveLength(2)
    })
    it('アーカイブしても開始 API は呼ばれず、onStarted も呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      await user.click(dialogButton(openConfirm(), 'アーカイブ'))
      await vi.waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
      expect(api.calls(ARCHIVE)).toHaveLength(1)
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('「キャンセル」を押すと確認が閉じ、アーカイブ API は呼ばれず、ボタンは残り、次のタップで開始できる', async () => {
      const { user, onStarted } = await renderLoaded()
      await user.click(dialogButton(openConfirm(), 'キャンセル'))
      expect(queryDialog()).not.toBeInTheDocument()
      expect(api.calls(ARCHIVE)).toEqual([])

      await user.click(button('読書'))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    })
  })

  describe('応答待ちと失敗（SPEC 8.1、10）', () => {
    it('応答を待つ間は「アーカイブ」と「キャンセル」が押せず、続けて押してもアーカイブ API は1回だけ呼ばれる', async () => {
      const respond = api.hold(ARCHIVE)
      const { user } = await renderLoaded()
      const dialog = openConfirm()
      await user.click(dialogButton(dialog, 'アーカイブ'))
      expect(dialogButton(dialog, 'アーカイブ')).toBeDisabled()
      expect(dialogButton(dialog, 'キャンセル')).toBeDisabled()
      await user.click(dialogButton(dialog, 'アーカイブ'))
      await user.click(dialogButton(dialog, 'キャンセル'))
      expect(queryDialog()).toBeInTheDocument()
      expect(api.calls(ARCHIVE)).toHaveLength(1)

      await act(async () => respond(ARCHIVED_READING))
      await vi.waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    })
    it('通信エラーのときは、確認は開いたままメッセージが中に表示され、ボタンは一覧に残る', async () => {
      api.fail(ARCHIVE)
      const { user } = await renderLoaded()
      const dialog = openConfirm()
      await user.click(dialogButton(dialog, 'アーカイブ'))
      expect(await within(dialog).findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(screen.getAllByText(NETWORK_MESSAGE)).toHaveLength(1)
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
      expect(dialogButton(dialog, 'アーカイブ')).toBeEnabled()
      expect(button('読書')).toBeInTheDocument()
    })
    it('API が 404 を返すと、その message が確認の中に表示される', async () => {
      const message = 'カテゴリが見つかりません'
      api.reply(ARCHIVE, { error: { code: 'NOT_FOUND', message } }, 404)
      const { user } = await renderLoaded()
      const dialog = openConfirm()
      await user.click(dialogButton(dialog, 'アーカイブ'))
      expect(await within(dialog).findByText(message)).toBeInTheDocument()
    })
    it('失敗のあともう一度「アーカイブ」を押して成功すると、確認が閉じる', async () => {
      api.fail(ARCHIVE)
      const { user } = await renderLoaded()
      const dialog = openConfirm()
      await user.click(dialogButton(dialog, 'アーカイブ'))
      await within(dialog).findByText(NETWORK_MESSAGE)

      api.reply(ARCHIVE, ARCHIVED_READING)
      await user.click(dialogButton(dialog, 'アーカイブ'))
      await vi.waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
      expect(api.calls(ARCHIVE)).toHaveLength(2)
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    it('失敗して「キャンセル」し、別のカテゴリを長押しすると、前のエラーメッセージは表示されない', async () => {
      api.reply(ARCHIVE, { error: ALREADY_RUNNING }, 409)
      const { user } = await renderLoaded()
      const dialog = openConfirm()
      await user.click(dialogButton(dialog, 'アーカイブ'))
      await within(dialog).findByText(ALREADY_RUNNING.message)
      await user.click(dialogButton(dialog, 'キャンセル'))
      expect(screen.queryByText(ALREADY_RUNNING.message)).not.toBeInTheDocument()

      const next = openConfirm('自己学習')
      expect(within(next).getByText('「自己学習」をアーカイブしますか？')).toBeInTheDocument()
      expect(screen.queryByText(ALREADY_RUNNING.message)).not.toBeInTheDocument()
    })
  })
})
