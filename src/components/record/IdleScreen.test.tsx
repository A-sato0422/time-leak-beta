import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../../shared/types'
import { ARCHIVED, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { IdleScreen } from './IdleScreen'

// テスト対象：src/components/record/IdleScreen.tsx（CategoryGrid・TimeAdjustChips を含めた画面の振る舞い）
// - MemoryRouter で包んで描画し、fetch をモックする。localStorage は各テストの前に空にする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する（Date だけを偽装する）。タイムゾーンは JST。
// - カテゴリボタンの名前はカテゴリ名。グループは、分類名（有意義・中立・無駄）の見出しを持つ領域（region）。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const LIST = 'GET /api/categories'
const START = 'POST /api/entries/start'

function category(no: number, name: string, overrides: Partial<Category>): Category {
  return { ...READING, id: `bbbbbbbb-0000-4000-8000-00000000000${no}`, name, ...overrides }
}

const GYM = category(1, 'ジム', { color: '#0D9488' })
const SLEEP = category(2, '睡眠', { kind: 'neutral', color: '#6366F1' })
const X = category(3, 'X', { kind: 'waste', color: '#111111' })
const YOUTUBE = category(4, 'YouTube', { kind: 'waste', color: '#DC2626' })

// API が返す順。分類の順（有意義 → 中立 → 無駄）とは逆にし、アーカイブ済みも混ぜる
const CATEGORIES = [YOUTUBE, X, ARCHIVED, SLEEP, READING, GYM, STUDY]

const STARTED = entry(1, NOW.toISOString(), null)

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(LIST, CATEGORIES)
  api.reply(START, STARTED, 201)
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function renderScreen() {
  const onStarted = vi.fn()
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <IdleScreen onStarted={onStarted} />
    </MemoryRouter>,
  )
  return { onStarted, user }
}

/** 描画して、カテゴリのボタンが出るまで待つ */
async function renderLoaded() {
  const rendered = renderScreen()
  await screen.findByRole('button', { name: '読書' })
  return rendered
}

const button = (name: string) => screen.getByRole('button', { name })
const CHIPS = ['今', '−5分', '−10分', '−15分']
const pressedChips = () =>
  CHIPS.filter((name) => button(name).getAttribute('aria-pressed') === 'true')

/** 開始 API がちょうど1回、指定の時刻（瞬間）で呼ばれたことを確かめる */
function expectStartedAt(iso: string) {
  const calls = api.calls(START) as { category_id: string; started_at: string }[]
  expect(calls).toHaveLength(1)
  expect(Object.keys(calls[0]).sort()).toEqual(['category_id', 'started_at'])
  expect(calls[0].category_id).toBe(READING.id)
  expect(new Date(calls[0].started_at).toISOString()).toBe(new Date(iso).toISOString())
}

describe('IdleScreen（待機中画面）', () => {
  describe('表示', () => {
    // SPEC 5.2「今日の日付を表示する」
    it('今日の日付が「10月18日（日）」と表示される', async () => {
      await renderLoaded()
      expect(screen.getByText('10月18日（日）')).toBeInTheDocument()
    })
    // SPEC 5.2、3章「タイムゾーン」（UTC では前日になる時刻）
    it('現在時刻が 2026-10-19 00:03 JST のとき、今日の日付は「10月19日（月）」と表示される', async () => {
      vi.setSystemTime(new Date('2026-10-19T00:03:00+09:00'))
      await renderLoaded()
      expect(screen.getByText('10月19日（月）')).toBeInTheDocument()
    })
    // SPEC 5.2「今日の記録を見る」
    it('「今日の記録を見る」リンクの移動先が `/summary/day/2026-10-18` である', async () => {
      await renderLoaded()
      expect(screen.getByRole('link', { name: '今日の記録を見る' })).toHaveAttribute(
        'href',
        '/summary/day/2026-10-18',
      )
    })
  })

  describe('カテゴリのグループ表示（SPEC 5.2）', () => {
    const group = (name: string) => screen.getByRole('region', { name })
    const buttonNames = (name: string) =>
      within(group(name))
        .getAllByRole('button')
        .map((element) => element.textContent)

    it('API が無駄 → 中立 → 有意義の順に返しても、見出しは「有意義」「中立」「無駄」の順に並ぶ', async () => {
      await renderLoaded()
      const headings = screen
        .getAllByRole('heading')
        .map((heading) => heading.textContent)
        .filter((text) => ['有意義', '中立', '無駄'].includes(text ?? ''))
      expect(headings).toEqual(['有意義', '中立', '無駄'])
    })
    it('各カテゴリのボタンは、その分類の見出しのグループの中に表示される', async () => {
      await renderLoaded()
      expect([...buttonNames('有意義')].sort()).toEqual(['ジム', '自己学習', '読書'].sort())
      expect(buttonNames('中立')).toEqual(['睡眠'])
      expect([...buttonNames('無駄')].sort()).toEqual(['X', 'YouTube'].sort())
    })
    it('同じ分類の中のボタンは、API が返した順に並ぶ', async () => {
      await renderLoaded()
      expect(buttonNames('有意義')).toEqual(['読書', 'ジム', '自己学習'])
      expect(buttonNames('無駄')).toEqual(['YouTube', 'X'])
    })
    // SPEC 5.2「アーカイブ済みは表示しない」、4.3
    it('アーカイブ済みのカテゴリのボタンは表示されない', async () => {
      await renderLoaded()
      expect(screen.queryByRole('button', { name: ARCHIVED.name })).not.toBeInTheDocument()
      expect(screen.queryByText(ARCHIVED.name)).not.toBeInTheDocument()
    })
    // SPEC に記載なし（判断点）
    it('表示できるカテゴリがない分類は、見出しを表示しない（0件の場合と、アーカイブ済みだけの場合）', async () => {
      // 中立はアーカイブ済みだけ、無駄は0件
      api.reply(LIST, [READING, ARCHIVED])
      await renderLoaded()
      expect(screen.getByRole('heading', { name: '有意義' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: '中立' })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: '無駄' })).not.toBeInTheDocument()
    })
    // SPEC 5.2「ボタンにはカテゴリの色を付ける」
    it('各ボタンの枠線の色（style の borderColor）が、そのカテゴリの色である', async () => {
      await renderLoaded()
      // style は色の表記を正規化するため、同じ方法で正規化した値と比べる
      const normalize = (color: string) => {
        const element = document.createElement('div')
        element.style.borderColor = color
        return element.style.borderColor
      }
      for (const item of CATEGORIES.filter((c) => !c.is_archived)) {
        expect(button(item.name).style.borderColor, item.name).toBe(normalize(item.color))
      }
    })
  })

  describe('カテゴリの取得状態（SPEC 10）', () => {
    it('取得中は「読み込み中」と表示され、カテゴリのボタンは表示されない', async () => {
      const release = api.hold(LIST)
      renderScreen()
      expect(screen.getByText(/読み込み中/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '読書' })).not.toBeInTheDocument()

      await act(async () => release(CATEGORIES))
      expect(await screen.findByRole('button', { name: '読書' })).toBeInTheDocument()
      expect(screen.queryByText(/読み込み中/)).not.toBeInTheDocument()
    })
    it('取得に失敗すると、エラーメッセージと「再試行」ボタンが表示される', async () => {
      api.fail(LIST)
      renderScreen()
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(button('再試行')).toBeEnabled()
      expect(screen.queryByRole('button', { name: '読書' })).not.toBeInTheDocument()
    })
    it('「再試行」を押して取得に成功すると、カテゴリのボタンが表示され、エラーメッセージが消える', async () => {
      api.fail(LIST)
      const { user } = renderScreen()
      await screen.findByText(NETWORK_MESSAGE)
      api.reply(LIST, CATEGORIES)
      await user.click(button('再試行'))
      expect(await screen.findByRole('button', { name: '読書' })).toBeInTheDocument()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
      expect(api.calls(LIST)).toHaveLength(2)
    })
  })

  describe('開始時刻の微調整チップ（SPEC 5.2）', () => {
    it('「今」「−5分」「−10分」「−15分」の4つが表示され、初期状態は「今」だけが選択中（aria-pressed）', async () => {
      await renderLoaded()
      for (const name of CHIPS) {
        expect(button(name)).toHaveAttribute('aria-pressed', String(name === '今'))
      }
    })
    it('「−10分」を押すと、「−10分」だけが選択中になる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−10分'))
      expect(pressedChips()).toEqual(['−10分'])
    })
    it('チップを押しただけでは開始 API は呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      for (const name of ['−5分', '−10分', '−15分', '今']) await user.click(button(name))
      expect(pressedChips()).toEqual(['今'])
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
  })

  describe('タップで開始（SPEC 5.2、8.2、10「打刻は2タップ以内」）', () => {
    // TASK.md「画面のタスクへの申し送り」
    it('「今」のままタップすると、確認を挟まず `POST /api/entries/start` を本文 `{ category_id }` だけで（started_at なしで）1回呼ぶ', async () => {
      const { user } = await renderLoaded()
      await user.click(button('読書'))
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    })
    // TASK.md T13 の完了条件
    it('「−5分」を選んでタップすると、started_at が 2026-10-18 11:55 JST の時刻で呼ばれる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      await user.click(button('読書'))
      expectStartedAt('2026-10-18T11:55:00+09:00')
    })
    it('「−10分」を選んでタップすると、started_at が 2026-10-18 11:50 JST の時刻で呼ばれる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−10分'))
      await user.click(button('読書'))
      expectStartedAt('2026-10-18T11:50:00+09:00')
    })
    it('「−15分」を選んでタップすると、started_at が 2026-10-18 11:45 JST の時刻で呼ばれる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−15分'))
      await user.click(button('読書'))
      expectStartedAt('2026-10-18T11:45:00+09:00')
    })
    // SPEC 3章「日付をまたぐ記録」
    it('現在時刻が 2026-10-19 00:03 JST で「−5分」を選んでタップすると、started_at が前日の 23:58 JST の時刻になる', async () => {
      vi.setSystemTime(new Date('2026-10-19T00:03:00+09:00'))
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      await user.click(button('読書'))
      expectStartedAt('2026-10-18T23:58:00+09:00')
    })
    // SPEC 5.2（何分前かは、タップした時点の現在時刻が基準）
    it('「−5分」を選んだ2分後にタップすると、started_at はタップした時点の5分前（11:57 JST）になる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      vi.setSystemTime(new Date('2026-10-18T12:02:00+09:00'))
      await user.click(button('読書'))
      expectStartedAt('2026-10-18T11:57:00+09:00')
    })
    it('「−5分」を選んだあと「今」に戻してタップすると、started_at を送らない', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      await user.click(button('今'))
      await user.click(button('読書'))
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    })
    it('開始に成功すると、onStarted が1回呼ばれる', async () => {
      const { user, onStarted } = await renderLoaded()
      await user.click(button('読書'))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(START)).toHaveLength(1)
    })
  })

  describe('開始中と開始の失敗（SPEC 3章「同時進行」、10）', () => {
    it('開始 API の応答を待つ間はカテゴリのボタンが押せず、続けてタップしても開始 API は1回だけ呼ばれる', async () => {
      const release = api.hold(START)
      const { user, onStarted } = await renderLoaded()
      await user.click(button('読書'))
      expect(button('読書')).toBeDisabled()
      expect(button('睡眠')).toBeDisabled()
      await user.click(button('読書'))
      await user.click(button('睡眠'))
      expect(api.calls(START)).toHaveLength(1)
      expect(onStarted).not.toHaveBeenCalled()

      await act(async () => release(STARTED, 201))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
    })
    it('通信エラーのときは、エラーメッセージが表示され、onStarted は呼ばれない', async () => {
      api.fail(START)
      const { user, onStarted } = await renderLoaded()
      await user.click(button('読書'))
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(onStarted).not.toHaveBeenCalled()
      expect(button('読書')).toBeEnabled()
    })
    it('失敗のあと同じカテゴリをもう一度タップすると、開始 API が再び呼ばれ、成功するとエラーメッセージが消える', async () => {
      api.fail(START)
      const { user, onStarted } = await renderLoaded()
      await user.click(button('読書'))
      await screen.findByText(NETWORK_MESSAGE)

      api.reply(START, STARTED, 201)
      await user.click(button('読書'))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(START)).toStrictEqual([
        { category_id: READING.id },
        { category_id: READING.id },
      ])
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    it('失敗しても、選んだ微調整チップは選択中のまま残る', async () => {
      api.fail(START)
      const { user } = await renderLoaded()
      await user.click(button('−10分'))
      await user.click(button('読書'))
      await screen.findByText(NETWORK_MESSAGE)
      expect(pressedChips()).toEqual(['−10分'])
    })
    // SPEC 8.1。409 のときの画面の切り替えは T16
    it('API がエラーレスポンス（400・409）を返すと、その message が表示される', async () => {
      const { user, onStarted } = await renderLoaded()
      const errors = [
        { status: 400, code: 'VALIDATION_ERROR', message: 'カテゴリが見つかりません' },
        { status: 409, code: 'ALREADY_RUNNING', message: 'すでに進行中の記録があります' },
      ]
      for (const { status, code, message } of errors) {
        api.reply(START, { error: { code, message } }, status)
        await user.click(button('読書'))
        expect(await screen.findByText(message)).toBeInTheDocument()
      }
      expect(onStarted).not.toHaveBeenCalled()
    })
  })

  describe('自己学習（SPEC 4.4、5.2）', () => {
    // 学習内容のシートは T14
    it('学習内容が必須のカテゴリ（requires_topic）のボタンは表示されるが、タップしても開始 API は呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      await user.click(button('自己学習'))
      expect(button('自己学習')).toBeInTheDocument()
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
  })
})
