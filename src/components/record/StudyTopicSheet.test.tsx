import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, StudyTopic } from '../../../shared/types'
import { AI, ALREADY_RUNNING, READING, STOCK, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { IdleScreen } from './IdleScreen'

// テスト対象：学習内容の選択シート（src/components/record/StudyTopicSheet.tsx）。
// - IdleScreen を MemoryRouter で包んで描画し、画面の振る舞いとして確認する。
//   fetch は src/test/routedFetch.ts でモックする。localStorage は各テストの前に空にする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する（Date だけを偽装する）。タイムゾーンは JST。
// - シートは、名前が「学習内容を選ぶ」の dialog。学習内容のボタン名は学習内容の名前。
// - 下部タブに隠れないことなどの見た目は jsdom で確認できないため、手順6と実機で確認する。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const LIST = 'GET /api/categories'
const TOPICS = 'GET /api/study-topics'
const START = 'POST /api/entries/start'

const BUSINESS: StudyTopic = {
  id: '66666666-6666-4666-8666-666666666666',
  name: '事業所得',
  color: '#1E3A8A',
  sort_order: 10,
}
const OTHER: StudyTopic = {
  id: '77777777-7777-4777-8777-777777777777',
  name: 'その他',
  color: '#93C5FD',
  sort_order: 40,
}
const ALL_TOPICS = [BUSINESS, AI, STOCK, OTHER]
const CATEGORIES: Category[] = [STUDY, READING]
const STARTED = entry(1, NOW.toISOString(), null, {
  category_id: STUDY.id,
  study_topic_id: AI.id,
})
const AI_BODY = { category_id: STUDY.id, study_topic_id: AI.id }

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(LIST, CATEGORIES)
  api.reply(TOPICS, ALL_TOPICS)
  api.reply(START, STARTED, 201)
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

type User = ReturnType<typeof userEvent.setup>

const button = (name: string) => screen.getByRole('button', { name })
const DIALOG = { name: '学習内容を選ぶ' }
const querySheet = () => screen.queryByRole('dialog')

/** 「自己学習」をタップして、開いたシートを返す */
async function openSheet(user: User) {
  await user.click(button('自己学習'))
  return screen.findByRole('dialog', DIALOG)
}

const findTopic = (sheet: HTMLElement, name: string) => within(sheet).findByRole('button', { name })
const sheetButton = (sheet: HTMLElement, name: string) =>
  within(sheet).getByRole('button', { name })
const topicNames = (sheet: HTMLElement) =>
  within(sheet)
    .getAllByRole('button')
    .map((element) => element.textContent)
    .filter((name) => ALL_TOPICS.some((topic) => topic.name === name))

async function tapTopic(user: User, sheet: HTMLElement, name: string) {
  await user.click(await findTopic(sheet, name))
}

const CHIPS = ['今', '−5分', '−10分', '−15分']
const pressedChips = () =>
  CHIPS.filter((name) => button(name).getAttribute('aria-pressed') === 'true')

/** 開始 API がちょうど1回、AI の自己学習として指定の時刻（瞬間）で呼ばれたことを確かめる */
async function expectStartedAt(iso: string) {
  await vi.waitFor(() => expect(api.calls(START)).toHaveLength(1))
  const calls = api.calls(START) as (typeof AI_BODY & { started_at: string })[]
  const { started_at, ...rest } = calls[0]
  expect(rest).toStrictEqual(AI_BODY)
  expect(new Date(started_at).toISOString()).toBe(new Date(iso).toISOString())
}

describe('StudyTopicSheet（学習内容の選択シート）', () => {
  describe('シートを開く（SPEC 5.2「自己学習の場合は、学習内容の選択シートを開き」）', () => {
    // SPEC 5.2
    it('初期状態ではシート（dialog「学習内容を選ぶ」）が表示されない', async () => {
      await renderLoaded()
      expect(querySheet()).not.toBeInTheDocument()
    })
    // SPEC 4.4「未選択では開始できない」、TASK.md T14 の完了条件
    it('「自己学習」をタップするとシートが開き、開始 API は呼ばれず、onStarted も呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      expect(sheet).toHaveAttribute('aria-modal', 'true')
      await findTopic(sheet, 'AI')
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    // SPEC 5.2（学習内容の選択が必要かは requires_topic で決まる）
    it('学習内容が必須でないカテゴリをタップすると、シートを開かずに開始する', async () => {
      const { user, onStarted } = await renderLoaded()
      await user.click(button('読書'))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(querySheet()).not.toBeInTheDocument()
      expect(api.calls(START)).toStrictEqual([{ category_id: READING.id }])
    })
    // SPEC 4.4「選択肢は study_topics で管理」
    it('シートには `GET /api/study-topics` が返した学習内容のボタンが、返した順に表示される（事業所得・AI・株・その他）', async () => {
      const { user } = await renderLoaded()
      const sheet = await openSheet(user)
      await findTopic(sheet, 'その他')
      expect(topicNames(sheet)).toEqual(['事業所得', 'AI', '株', 'その他'])
      expect(api.calls(TOPICS).length).toBeGreaterThanOrEqual(1)
    })
    // SPEC に記載なし（判断点）
    it('各学習内容のボタンの枠線の色（style の borderColor）が、その学習内容の色である', async () => {
      const { user } = await renderLoaded()
      const sheet = await openSheet(user)
      await findTopic(sheet, 'AI')
      // style は色の表記を正規化するため、同じ方法で正規化した値と比べる
      const normalize = (color: string) => {
        const element = document.createElement('div')
        element.style.borderColor = color
        return element.style.borderColor
      }
      for (const topic of ALL_TOPICS) {
        expect(sheetButton(sheet, topic.name).style.borderColor, topic.name).toBe(
          normalize(topic.color),
        )
      }
    })
  })

  describe('学習内容を選んで開始（SPEC 4.4、5.2、8.2、10）', () => {
    // TASK.md T14 の完了条件、SPEC 10「自己学習は学習内容の選択を含めて2タップ」
    it('「自己学習」→「AI」の2タップで、確認を挟まず `POST /api/entries/start` を本文 `{ category_id, study_topic_id }` だけで（started_at なしで）1回呼ぶ', async () => {
      const { user } = await renderLoaded()
      await user.click(button('自己学習'))
      await user.click(await screen.findByRole('button', { name: 'AI' }))
      await vi.waitFor(() => expect(api.calls(START)).toHaveLength(1))
      expect(api.calls(START)).toStrictEqual([AI_BODY])
    })
    // SPEC 5.2「開始時刻の微調整チップ」
    it('「−10分」を選んでから「自己学習」→学習内容をタップすると、started_at が 11:50 JST の時刻で、category_id・study_topic_id と一緒に送られる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−10分'))
      await tapTopic(user, await openSheet(user), 'AI')
      await expectStartedAt('2026-10-18T11:50:00+09:00')
    })
    // SPEC 5.2（何分前かは、開始する操作である学習内容のタップ時点が基準）
    it('「−5分」を選んでシートを開き、2分後に学習内容をタップすると、started_at は学習内容をタップした時点の5分前（11:57 JST）になる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      const sheet = await openSheet(user)
      await findTopic(sheet, 'AI')
      vi.setSystemTime(new Date('2026-10-18T12:02:00+09:00'))
      await tapTopic(user, sheet, 'AI')
      await expectStartedAt('2026-10-18T11:57:00+09:00')
    })
    // SPEC 3章「日付をまたぐ記録」
    it('現在時刻が 2026-10-19 00:03 JST で「−5分」を選んで学習内容をタップすると、started_at が前日の 23:58 JST の時刻になる', async () => {
      vi.setSystemTime(new Date('2026-10-19T00:03:00+09:00'))
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      await tapTopic(user, await openSheet(user), 'AI')
      await expectStartedAt('2026-10-18T23:58:00+09:00')
    })
    // SPEC 5.3（開始後は進行中の表示に切り替わる）
    it('開始に成功すると、onStarted が1回呼ばれ、シートが閉じる', async () => {
      const { user, onStarted } = await renderLoaded()
      await tapTopic(user, await openSheet(user), 'AI')
      await vi.waitFor(() => expect(querySheet()).not.toBeInTheDocument())
      expect(onStarted).toHaveBeenCalledTimes(1)
      expect(api.calls(START)).toStrictEqual([AI_BODY])
    })
  })

  describe('シートを閉じる（SPEC 4.4「未選択では開始できない」）', () => {
    // SPEC に記載なし（判断点）
    it('「閉じる」を押すとシートが閉じ、開始 API は呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      await findTopic(sheet, 'AI')
      await user.click(sheetButton(sheet, '閉じる'))
      expect(querySheet()).not.toBeInTheDocument()
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('閉じたあとに「自己学習」をもう一度タップすると、シートが再び開く', async () => {
      const { user } = await renderLoaded()
      await user.click(sheetButton(await openSheet(user), '閉じる'))
      expect(querySheet()).not.toBeInTheDocument()
      const sheet = await openSheet(user)
      expect(await findTopic(sheet, 'AI')).toBeEnabled()
    })
    it('閉じたあとも、選んだ微調整チップは選択中のまま残る', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−10分'))
      await user.click(sheetButton(await openSheet(user), '閉じる'))
      expect(querySheet()).not.toBeInTheDocument()
      expect(pressedChips()).toEqual(['−10分'])
    })
  })

  describe('学習内容の取得状態（SPEC 10）', () => {
    it('取得中はシートに「読み込み中」と表示され、学習内容のボタンは表示されない', async () => {
      const release = api.hold(TOPICS)
      const { user } = await renderLoaded()
      const sheet = await openSheet(user)
      expect(within(sheet).getByText(/読み込み中/)).toBeInTheDocument()
      expect(topicNames(sheet)).toEqual([])

      await act(async () => release(ALL_TOPICS))
      expect(await findTopic(sheet, 'AI')).toBeInTheDocument()
      expect(within(sheet).queryByText(/読み込み中/)).not.toBeInTheDocument()
    })
    it('取得に失敗すると、シートにエラーメッセージと「再試行」ボタンが表示され、開始 API は呼ばれない', async () => {
      api.fail(TOPICS)
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      expect(await within(sheet).findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(sheetButton(sheet, '再試行')).toBeEnabled()
      expect(topicNames(sheet)).toEqual([])
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('「再試行」を押して取得に成功すると、学習内容のボタンが表示され、エラーメッセージが消える', async () => {
      api.fail(TOPICS)
      const { user } = await renderLoaded()
      const sheet = await openSheet(user)
      await within(sheet).findByText(NETWORK_MESSAGE)
      api.reply(TOPICS, ALL_TOPICS)
      await user.click(sheetButton(sheet, '再試行'))
      expect(await findTopic(sheet, 'AI')).toBeInTheDocument()
      expect(topicNames(sheet)).toEqual(['事業所得', 'AI', '株', 'その他'])
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    // SPEC 4.4（空データ。判断点）
    it('学習内容が0件のときは、「学習内容がありません」と表示され、「閉じる」でシートを閉じられる', async () => {
      api.reply(TOPICS, [])
      const { user } = await renderLoaded()
      const sheet = await openSheet(user)
      expect(await within(sheet).findByText('学習内容がありません')).toBeInTheDocument()
      await user.click(sheetButton(sheet, '閉じる'))
      expect(querySheet()).not.toBeInTheDocument()
      expect(api.calls(START)).toEqual([])
    })
  })

  describe('開始中と開始の失敗（SPEC 3章「同時進行」、8.1、10）', () => {
    // SPEC 3章「同時進行」（二重タップ防止）
    it('開始 API の応答を待つ間は学習内容のボタンと「閉じる」が押せず、続けてタップしても開始 API は1回だけ呼ばれる', async () => {
      const release = api.hold(START)
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      await tapTopic(user, sheet, 'AI')
      expect(sheetButton(sheet, 'AI')).toBeDisabled()
      expect(sheetButton(sheet, '株')).toBeDisabled()
      expect(sheetButton(sheet, '閉じる')).toBeDisabled()
      await user.click(sheetButton(sheet, 'AI'))
      await user.click(sheetButton(sheet, '株'))
      await user.click(sheetButton(sheet, '閉じる'))
      expect(querySheet()).toBeInTheDocument()
      expect(api.calls(START)).toStrictEqual([AI_BODY])
      expect(onStarted).not.toHaveBeenCalled()

      await act(async () => release(STARTED, 201))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
    })
    // SPEC 10「通信エラー時はメッセージを表示し、操作を再試行できる」
    it('通信エラーのときは、シートは開いたままエラーメッセージがシートの中に1つだけ表示され、onStarted は呼ばれない', async () => {
      api.fail(START)
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      await tapTopic(user, sheet, 'AI')
      expect(await within(sheet).findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(screen.getAllByText(NETWORK_MESSAGE)).toHaveLength(1)
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
      expect(sheetButton(sheet, 'AI')).toBeEnabled()
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('失敗のあと同じ学習内容をもう一度タップすると、開始 API が同じ本文で再び呼ばれ、成功するとエラーメッセージが消えてシートが閉じる', async () => {
      api.fail(START)
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      await tapTopic(user, sheet, 'AI')
      await within(sheet).findByText(NETWORK_MESSAGE)

      api.reply(START, STARTED, 201)
      await tapTopic(user, sheet, 'AI')
      await vi.waitFor(() => expect(querySheet()).not.toBeInTheDocument())
      expect(onStarted).toHaveBeenCalledTimes(1)
      expect(api.calls(START)).toStrictEqual([AI_BODY, AI_BODY])
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    // SPEC 8.1、3章「すでに進行中の記録があります」
    it('API がエラーレスポンス（409）を返すと、その message がシートの中に表示される', async () => {
      api.reply(START, { error: ALREADY_RUNNING }, 409)
      const { user, onStarted } = await renderLoaded()
      const sheet = await openSheet(user)
      await tapTopic(user, sheet, 'AI')
      expect(await within(sheet).findByText(ALREADY_RUNNING.message)).toBeInTheDocument()
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('開始に失敗したあと「閉じる」を押すと、エラーメッセージは消え、シートを開き直しても表示されない', async () => {
      api.fail(START)
      const { user } = await renderLoaded()
      const sheet = await openSheet(user)
      await tapTopic(user, sheet, 'AI')
      await within(sheet).findByText(NETWORK_MESSAGE)
      await user.click(sheetButton(sheet, '閉じる'))
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()

      const reopened = await openSheet(user)
      await findTopic(reopened, 'AI')
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    it('別のカテゴリの開始に失敗したあと「自己学習」をタップすると、前のエラーメッセージは表示されない', async () => {
      api.fail(START)
      const { user } = await renderLoaded()
      await user.click(button('読書'))
      await screen.findByText(NETWORK_MESSAGE)
      const sheet = await openSheet(user)
      await findTopic(sheet, 'AI')
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
  })
})
