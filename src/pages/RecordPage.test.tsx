import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READING, entry } from '../test/entryFixtures'
import { createRoutedFetch } from '../test/routedFetch'
import { RecordPage } from './RecordPage'

// テスト対象：src/pages/RecordPage.tsx（進行中の記録の有無による表示の切り替え）
// - MemoryRouter で包んで描画し、fetch をモックする。localStorage は各テストの前に空にする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する。タイムゾーンは JST。
// - 見出し「記録タブ」はどの状態でも残す（src/AppRoutes.test.tsx が確認している）。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const CURRENT = 'GET /api/entries/current'
const START = 'POST /api/entries/start'
const RUNNING = entry(1, '2026-10-18T11:00:00+09:00', null)

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(CURRENT, null)
  api.reply('GET /api/categories', [READING])
  api.reply('GET /api/study-topics', [])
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

function expectHeading() {
  expect(screen.getByRole('heading', { name: '記録タブ' })).toBeInTheDocument()
}

function expectNoIdleScreen() {
  // 「今」のチップは進行中画面にもあるため、待機中画面の開始時刻のチップのまとまりで確かめる
  expect(screen.queryByRole('group', { name: '開始時刻' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '読書' })).not.toBeInTheDocument()
}

async function findIdleScreen() {
  expect(await screen.findByRole('button', { name: '読書' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '今' })).toBeInTheDocument()
}

describe('RecordPage（記録タブ）', () => {
  // SPEC 5.2「進行中の記録がないときに表示する」
  it('進行中の記録がない（`GET /api/entries/current` が null）とき、待機中画面（チップとカテゴリのボタン）が表示される', async () => {
    renderPage()
    await findIdleScreen()
    expectHeading()
    expect(api.calls(CURRENT)).toHaveLength(1)
  })
  // SPEC 5.3（進行中の表示は T16）
  it('進行中の記録があるとき、待機中画面（チップとカテゴリのボタン）は表示されず、見出し「記録タブ」は表示される', async () => {
    const release = api.hold(CURRENT)
    renderPage()
    expect(screen.getByText(/読み込み中/)).toBeInTheDocument()

    await act(async () => release(RUNNING))
    // 読み込みが終わったあとの表示を確かめる
    await vi.waitFor(() => expect(screen.queryByText(/読み込み中/)).not.toBeInTheDocument())
    expectNoIdleScreen()
    expectHeading()
    expect(api.calls(CURRENT)).toHaveLength(1)
  })
  it('進行中の記録を取得している間は「読み込み中」と表示され、待機中画面は表示されない', () => {
    api.hold(CURRENT)
    renderPage()
    expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
    expectNoIdleScreen()
    expectHeading()
    expect(api.calls(CURRENT)).toHaveLength(1)
  })
  // SPEC 10「通信エラー時はメッセージを表示し、操作を再試行できる」
  it('進行中の記録の取得に失敗すると、エラーメッセージと「再試行」ボタンが表示され、待機中画面は表示されない', async () => {
    api.fail(CURRENT)
    renderPage()
    expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '再試行' })).toBeEnabled()
    expect(screen.queryByText(/読み込み中/)).not.toBeInTheDocument()
    expectNoIdleScreen()
    expectHeading()
  })
  it('「再試行」を押して取得に成功する（null）と、待機中画面が表示される', async () => {
    api.fail(CURRENT)
    const { user } = renderPage()
    await screen.findByText(NETWORK_MESSAGE)
    api.reply(CURRENT, null)
    await user.click(screen.getByRole('button', { name: '再試行' }))
    await findIdleScreen()
    expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    expect(api.calls(CURRENT)).toHaveLength(2)
  })
  // SPEC 5.2・5.3
  it('開始に成功すると進行中の記録を取り直し、進行中の記録が返ると待機中画面が消える', async () => {
    api.on(START, () => {
      api.reply(CURRENT, RUNNING)
      return Response.json(RUNNING, { status: 201 })
    })
    const { user } = renderPage()
    await findIdleScreen()
    await user.click(screen.getByRole('button', { name: '読書' }))
    await vi.waitFor(() => expectNoIdleScreen())
    expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    expect(api.calls(CURRENT)).toHaveLength(2)
    expectHeading()
  })
})
