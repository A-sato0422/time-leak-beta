import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../shared/types'
import { AI, ALREADY_RUNNING, OVERLAP, READING, STUDY, entry } from '../test/entryFixtures'
import { createRoutedFetch } from '../test/routedFetch'
import { RecordPage } from './RecordPage'

// テスト対象：src/pages/RecordPage.tsx（進行中画面への切り替え、409、取り直し）
// - MemoryRouter で包んで描画し、fetch は src/test/routedFetch.ts でモックする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する。タイムゾーンは JST。
// - 409 は code が ALREADY_RUNNING「すでに進行中の記録があります」（src/test/entryFixtures.ts）。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const STOPPED_MESSAGE = 'この記録はすでに停止しています'
const CURRENT = 'GET /api/entries/current'
const START = 'POST /api/entries/start'
const RUNNING = entry(1, '2026-10-18T11:00:00+09:00', null)
const STOP = `POST /api/entries/${RUNNING.id}/stop`
const STOPPED = { ...RUNNING, ended_at: NOW.toISOString() }
const ADDED: Category = {
  ...READING,
  id: '88888888-8888-4888-8888-888888888888',
  name: '散歩',
}

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(CURRENT, null)
  api.reply('GET /api/categories', [STUDY, READING])
  api.reply('GET /api/study-topics', [AI])
  api.reply('POST /api/categories', ADDED, 201)
  api.reply(START, RUNNING, 201)
  api.reply(STOP, STOPPED)
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function renderPage() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <RecordPage />
    </MemoryRouter>,
  )
  return { user }
}

type User = ReturnType<typeof userEvent.setup>

const button = (name: string) => screen.getByRole('button', { name })
const findButton = (name: string) => screen.findByRole('button', { name })
const findTimer = () => screen.findByRole('timer', { name: '経過時間' })
const queryTimer = () => screen.queryByRole('timer')
const queryStartChips = () => screen.queryByRole('group', { name: '開始時刻' })

/** 開始が 409 ALREADY_RUNNING になり、そのあとの取り直しでは進行中の記録が返る状況にする */
function conflictOnStart() {
  api.on(START, () => {
    api.reply(CURRENT, RUNNING)
    return Response.json({ error: ALREADY_RUNNING }, { status: 409 })
  })
}

/** 進行中画面に切り替わり、409 のメッセージが1つだけ表示されることを確かめる */
async function expectSwitchedWithMessage() {
  expect(await findTimer()).toBeInTheDocument()
  expect(screen.getAllByText(ALREADY_RUNNING.message)).toHaveLength(1)
  expect(queryStartChips()).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(api.calls(CURRENT)).toHaveLength(2)
}

/** 進行中画面で「停止」を押すと ALREADY_STOPPED になり、待機中画面に切り替わるまで進める */
async function stopOutdated(): Promise<User> {
  api.reply(CURRENT, RUNNING)
  api.on(STOP, () => {
    api.reply(CURRENT, null)
    return Response.json(
      { error: { code: 'ALREADY_STOPPED', message: STOPPED_MESSAGE } },
      { status: 400 },
    )
  })
  const { user } = renderPage()
  await findTimer()
  await user.click(button('停止'))
  await findButton('読書')
  return user
}

/** 再試行を押して、応答を待っている状態にする。戻り値の関数で応答する */
async function retryAndHold(user: User) {
  expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
  const release = api.hold(CURRENT)
  await user.click(button('再試行'))
  return release
}

function expectOnlyLoading() {
  expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
  expect(screen.queryAllByRole('button')).toEqual([])
  expect(queryTimer()).not.toBeInTheDocument()
  expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
}

describe('RecordPage（進行中画面との切り替え）', () => {
  describe('切り替え（SPEC 5.1・5.3）', () => {
    it('進行中の記録があるとき、経過時間・開始時刻・停止時刻のチップ・「停止」が表示される', async () => {
      api.reply(CURRENT, RUNNING)
      renderPage()
      expect((await findTimer()).textContent).toBe('1:00:00')
      expect(screen.getByText('開始 11:00')).toBeInTheDocument()
      expect(screen.getByRole('group', { name: '停止時刻' })).toBeInTheDocument()
      expect(button('停止')).toBeEnabled()
      expect(queryStartChips()).not.toBeInTheDocument()
    })
    // SPEC 5.3「停止すると待機中の表示に戻る」
    it('「停止」に成功すると進行中の記録を取り直し、待機中画面（カテゴリのボタン）に戻る', async () => {
      api.reply(CURRENT, RUNNING)
      api.on(STOP, () => {
        api.reply(CURRENT, null)
        return Response.json(STOPPED)
      })
      const { user } = renderPage()
      await findTimer()
      await user.click(button('停止'))
      expect(await findButton('読書')).toBeInTheDocument()
      expect(queryStartChips()).toBeInTheDocument()
      expect(queryTimer()).not.toBeInTheDocument()
      expect(api.calls(STOP)).toStrictEqual([undefined])
      expect(api.calls(CURRENT)).toHaveLength(2)
    })
  })

  describe('開始が 409 のとき（SPEC 3章「同時進行」、8.1）', () => {
    // TASK.md T16 の完了条件
    it('カテゴリをタップして 409 ALREADY_RUNNING が返ると、進行中の記録を取り直して進行中画面に切り替わり、「すでに進行中の記録があります」が1つだけ表示される', async () => {
      conflictOnStart()
      const { user } = renderPage()
      await user.click(await findButton('読書'))
      await expectSwitchedWithMessage()
    })
    it('学習内容のシートからの開始が 409 ALREADY_RUNNING のときも、シートが閉じて進行中画面に切り替わり、メッセージが表示される', async () => {
      conflictOnStart()
      const { user } = renderPage()
      await user.click(await findButton('自己学習'))
      await user.click(await findButton('AI'))
      await expectSwitchedWithMessage()
    })
    it('「追加して開始」の開始が 409 ALREADY_RUNNING のときも、モーダルが閉じて進行中画面に切り替わり、メッセージが表示される', async () => {
      conflictOnStart()
      const { user } = renderPage()
      await user.click(await findButton('＋ カテゴリを追加'))
      await user.type(screen.getByRole('textbox', { name: '名前' }), ADDED.name)
      await user.click(button('追加して開始'))
      await expectSwitchedWithMessage()
    })
    // SPEC 3章「確認ダイアログは出さない」
    it('409 のとき確認ダイアログは表示されず、停止 API も自動では呼ばれない', async () => {
      conflictOnStart()
      const { user } = renderPage()
      await user.click(await findButton('読書'))
      await findTimer()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(api.calls(STOP)).toEqual([])
    })
    it('409 のメッセージが出た状態で「停止」に成功すると、待機中画面に戻り、メッセージは消える', async () => {
      conflictOnStart()
      api.on(STOP, () => {
        api.reply(CURRENT, null)
        return Response.json(STOPPED)
      })
      const { user } = renderPage()
      await user.click(await findButton('読書'))
      await findTimer()
      expect(screen.getByText(ALREADY_RUNNING.message)).toBeInTheDocument()
      await user.click(button('停止'))
      expect(await findButton('読書')).toBeInTheDocument()
      expect(queryTimer()).not.toBeInTheDocument()
      expect(screen.queryByText(ALREADY_RUNNING.message)).not.toBeInTheDocument()
    })
    // SPEC に記載なし（取り直すまでの間に別の端末で停止された場合。判断点）
    it('409 ALREADY_RUNNING のあとの取り直しが null のときは、待機中画面のままメッセージが1つだけ表示される', async () => {
      api.reply(START, { error: ALREADY_RUNNING }, 409)
      const { user } = renderPage()
      const reading = await findButton('読書')
      const release = api.hold(CURRENT)
      await user.click(reading)
      await vi.waitFor(() => expect(api.calls(CURRENT)).toHaveLength(2))
      await act(async () => {
        release(null)
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(screen.getAllByText(ALREADY_RUNNING.message)).toHaveLength(1)
      expect(button('読書')).toBeEnabled()
      expect(queryTimer()).not.toBeInTheDocument()
    })
    // SPEC 3章「時間の重なり」
    it('409 OVERLAP のときは進行中の記録を取り直さず、待機中画面にメッセージが表示される', async () => {
      api.reply(START, { error: OVERLAP }, 409)
      const { user } = renderPage()
      await user.click(await findButton('読書'))
      expect(await screen.findByText(OVERLAP.message)).toBeInTheDocument()
      expect(screen.getAllByText(OVERLAP.message)).toHaveLength(1)
      expect(button('読書')).toBeEnabled()
      expect(queryTimer()).not.toBeInTheDocument()
      expect(api.calls(CURRENT)).toHaveLength(1)
    })
  })

  describe('停止しようとした記録が停止・削除済みのとき（判断点）', () => {
    it('400 ALREADY_STOPPED のときは取り直して待機中画面に切り替わり、「この記録はすでに停止しています」が表示される', async () => {
      await stopOutdated()
      expect(screen.getAllByText(STOPPED_MESSAGE)).toHaveLength(1)
      expect(queryTimer()).not.toBeInTheDocument()
      expect(api.calls(CURRENT)).toHaveLength(2)
    })
    it('そのメッセージは、次の開始に成功すると消える', async () => {
      const user = await stopOutdated()
      expect(screen.getByText(STOPPED_MESSAGE)).toBeInTheDocument()
      api.on(START, () => {
        api.reply(CURRENT, RUNNING)
        return Response.json(RUNNING, { status: 201 })
      })
      await user.click(button('読書'))
      expect(await findTimer()).toBeInTheDocument()
      expect(screen.queryByText(STOPPED_MESSAGE)).not.toBeInTheDocument()
    })
  })

  // SPEC 10。T13 レビューの指摘（再試行中に待機中画面が一瞬出る）
  describe('取り直しの失敗と再試行', () => {
    it('開始に成功したあとの取り直しに失敗して「再試行」を押すと、取得中は「読み込み中」だけが表示され、待機中画面は表示されない', async () => {
      api.on(START, () => {
        api.fail(CURRENT)
        return Response.json(RUNNING, { status: 201 })
      })
      const { user } = renderPage()
      await user.click(await findButton('読書'))
      const release = await retryAndHold(user)
      expectOnlyLoading()

      await act(async () => release(RUNNING))
      expect(await findTimer()).toBeInTheDocument()
    })
    it('停止に成功したあとの取り直しに失敗して「再試行」を押すと、取得中は「読み込み中」だけが表示され、停止前の進行中画面は表示されない', async () => {
      api.reply(CURRENT, RUNNING)
      api.on(STOP, () => {
        api.fail(CURRENT)
        return Response.json(STOPPED)
      })
      const { user } = renderPage()
      await findTimer()
      await user.click(button('停止'))
      const release = await retryAndHold(user)
      expectOnlyLoading()

      await act(async () => release(null))
      expect(await findButton('読書')).toBeInTheDocument()
    })
    it('再試行がもう一度失敗すると、エラーメッセージと「再試行」が再び表示される', async () => {
      api.fail(CURRENT)
      const { user } = renderPage()
      await screen.findByText(NETWORK_MESSAGE)
      await user.click(button('再試行'))
      await vi.waitFor(() => expect(api.calls(CURRENT)).toHaveLength(2))
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(button('再試行')).toBeEnabled()
      expect(screen.queryByText(/読み込み中/)).not.toBeInTheDocument()
    })
  })
})
