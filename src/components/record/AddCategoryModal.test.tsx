import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../../shared/types'
import { ALREADY_RUNNING, READING, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { IdleScreen } from './IdleScreen'

// テスト対象：カテゴリのその場追加（src/components/record/AddCategoryModal.tsx と IdleScreen への組み込み）。
// - IdleScreen を MemoryRouter で包んで描画し、画面の振る舞いとして確認する。
//   fetch は src/test/routedFetch.ts でモックする。localStorage は各テストの前に空にする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する（Date だけを偽装する）。タイムゾーンは JST。
// - モーダルは、名前が「カテゴリを追加」の dialog。
// - 下部タブより手前に重なることなどの見た目は jsdom で確認できないため、手順6と実機で確認する。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const LIST = 'GET /api/categories'
const TOPICS = 'GET /api/study-topics'
const CREATE = 'POST /api/categories'
const START = 'POST /api/entries/start'

const CATEGORIES: Category[] = [STUDY, READING]
const ADDED: Category = {
  ...READING,
  id: '88888888-8888-4888-8888-888888888888',
  name: '散歩',
  color: '#2563EB',
  kind: 'neutral',
  counts_toward_goal: false,
  sort_order: 120,
}
const STARTED = entry(1, NOW.toISOString(), null, { category_id: ADDED.id })
const ADD_BUTTON = '＋ カテゴリを追加'
const SUBMIT = '追加して開始'
const DIALOG = { name: 'カテゴリを追加' }
const KINDS = ['有意義', '中立', '無駄']
const COLORS = ['青', '緑', '青緑', '紫', '桃', '赤', '橙', '灰']
const DEFAULT_BODY = { name: '散歩', kind: 'neutral', color: '#2563EB' }

let api: ReturnType<typeof createRoutedFetch>

beforeEach(() => {
  // Date だけを偽装する（user-event や findBy のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  api.reply(LIST, CATEGORIES)
  api.reply(TOPICS, [])
  api.reply(CREATE, ADDED, 201)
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

type User = ReturnType<typeof userEvent.setup>

const button = (name: string) => screen.getByRole('button', { name })
const queryDialog = () => screen.queryByRole('dialog')

async function openModal(user: User) {
  await user.click(button(ADD_BUTTON))
  return screen.findByRole('dialog', DIALOG)
}

const nameInput = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: '名前' })
const radio = (dialog: HTMLElement, name: string) => within(dialog).getByRole('radio', { name })
const dialogButton = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('button', { name })
const checkedNames = (dialog: HTMLElement) =>
  [...KINDS, ...COLORS].filter((name) => (radio(dialog, name) as HTMLInputElement).checked)

/** モーダルを開き、名前を入力して返す */
async function fillModal(user: User, name = '散歩') {
  const dialog = await openModal(user)
  await user.type(nameInput(dialog), name)
  return dialog
}

/** モーダルを開き、名前を入力して「追加して開始」を押す */
async function submitModal(user: User, name = '散歩') {
  const dialog = await fillModal(user, name)
  await user.click(dialogButton(dialog, SUBMIT))
  return dialog
}

/** 開始 API がちょうど1回、追加したカテゴリで指定の時刻（瞬間）に呼ばれたことを確かめる */
async function expectStartedAt(iso: string) {
  await vi.waitFor(() => expect(api.calls(START)).toHaveLength(1))
  const calls = api.calls(START) as { category_id: string; started_at: string }[]
  const { started_at, ...rest } = calls[0]
  expect(rest).toStrictEqual({ category_id: ADDED.id })
  expect(new Date(started_at).toISOString()).toBe(new Date(iso).toISOString())
}

/** 追加に成功し、開始に失敗する状況を作る。取り直した一覧には追加したカテゴリが含まれる */
async function addButFailToStart() {
  api.reply(START, { error: ALREADY_RUNNING }, 409)
  const rendered = await renderLoaded()
  api.reply(LIST, [...CATEGORIES, ADDED])
  await submitModal(rendered.user)
  await screen.findByText(ALREADY_RUNNING.message)
  await screen.findByRole('button', { name: ADDED.name })
  return rendered
}

describe('AddCategoryModal（カテゴリのその場追加）', () => {
  describe('モーダルを開く・閉じる（SPEC 5.2）', () => {
    // SPEC 5.2「末尾に「＋ カテゴリを追加」ボタンを置く」
    it('「＋ カテゴリを追加」ボタンが、すべてのカテゴリボタンより後に表示され、初期状態ではモーダルが表示されない', async () => {
      await renderLoaded()
      const add = button(ADD_BUTTON)
      for (const category of CATEGORIES) {
        expect(
          button(category.name).compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
          category.name,
        ).toBeTruthy()
      }
      expect(queryDialog()).not.toBeInTheDocument()
    })
    it('カテゴリが0件でも「＋ カテゴリを追加」ボタンが表示される', async () => {
      api.reply(LIST, [])
      renderScreen()
      expect(await screen.findByRole('button', { name: ADD_BUTTON })).toBeEnabled()
    })
    it('カテゴリの取得中と取得に失敗したときは「＋ カテゴリを追加」ボタンが表示されない', async () => {
      const respond = api.hold(LIST)
      const { user } = renderScreen()
      expect(screen.queryByRole('button', { name: ADD_BUTTON })).not.toBeInTheDocument()

      await act(async () =>
        respond({ error: { code: 'INTERNAL_ERROR', message: 'サーバーエラー' } }, 500),
      )
      expect(await screen.findByText('サーバーエラー')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: ADD_BUTTON })).not.toBeInTheDocument()

      // 取得できれば表示される
      api.reply(LIST, CATEGORIES)
      await user.click(button('再試行'))
      expect(await screen.findByRole('button', { name: ADD_BUTTON })).toBeInTheDocument()
    })
    // SPEC 5.2「タップするとモーダルを開き」
    it('「＋ カテゴリを追加」をタップするとモーダル（aria-modal）が開き、API への追加・開始は呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      const dialog = await openModal(user)
      expect(dialog).toHaveAttribute('aria-modal', 'true')
      expect(api.calls(CREATE)).toEqual([])
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    // SPEC 4.3「名前・分類・色を入力」
    it('開いた直後は、名前が空、分類は「有意義」「中立」「無駄」のうち「中立」が選択中、色は8色のうち先頭の「青」が選択中', async () => {
      const { user } = await renderLoaded()
      const dialog = await openModal(user)
      expect(nameInput(dialog)).toHaveValue('')
      expect(within(dialog).getAllByRole('radio')).toHaveLength(KINDS.length + COLORS.length)
      expect(checkedNames(dialog)).toEqual(['中立', '青'])
    })
    it('「閉じる」を押すとモーダルが閉じ、追加 API も開始 API も呼ばれない', async () => {
      const { user, onStarted } = await renderLoaded()
      const dialog = await fillModal(user)
      await user.click(dialogButton(dialog, '閉じる'))
      expect(queryDialog()).not.toBeInTheDocument()
      expect(api.calls(CREATE)).toEqual([])
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('入力してから閉じて開き直すと、名前・分類・色が初期値に戻っている', async () => {
      const { user } = await renderLoaded()
      const dialog = await fillModal(user)
      await user.click(radio(dialog, '無駄'))
      await user.click(radio(dialog, '橙'))
      await user.click(dialogButton(dialog, '閉じる'))

      const reopened = await openModal(user)
      expect(nameInput(reopened)).toHaveValue('')
      expect(checkedNames(reopened)).toEqual(['中立', '青'])
    })
  })

  describe('名前の入力チェック（SPEC 4.3、TASK.md T15 の完了条件）', () => {
    it('名前が未入力の間は「追加して開始」が押せず、追加 API は呼ばれない', async () => {
      const { user } = await renderLoaded()
      const dialog = await openModal(user)
      expect(dialogButton(dialog, SUBMIT)).toBeDisabled()
      await user.click(dialogButton(dialog, SUBMIT))
      expect(api.calls(CREATE)).toEqual([])
    })
    it('名前が半角・全角の空白だけのときも「追加して開始」が押せない', async () => {
      const { user } = await renderLoaded()
      const dialog = await fillModal(user, ' \u3000 ')
      expect(nameInput(dialog)).toHaveValue(' \u3000 ')
      expect(dialogButton(dialog, SUBMIT)).toBeDisabled()
      await user.click(dialogButton(dialog, SUBMIT))
      expect(api.calls(CREATE)).toEqual([])
    })
    it('名前が空のまま名前欄で Enter を押しても、追加 API は呼ばれない', async () => {
      const { user } = await renderLoaded()
      const dialog = await openModal(user)
      await user.type(nameInput(dialog), '{Enter}')
      expect(api.calls(CREATE)).toEqual([])
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
    })
    it('名前を1文字入力すると「追加して開始」が押せるようになる', async () => {
      const { user } = await renderLoaded()
      const dialog = await openModal(user)
      expect(dialogButton(dialog, SUBMIT)).toBeDisabled()
      await user.type(nameInput(dialog), '朝')
      expect(dialogButton(dialog, SUBMIT)).toBeEnabled()
    })
  })

  describe('追加して開始（SPEC 4.3、5.2、8.2）', () => {
    // SPEC 8.2 `{ name, kind, color }`
    it('名前だけを入力して「追加して開始」を押すと、`POST /api/categories` を本文 `{ name, kind: "neutral", color: "#2563EB" }` だけで1回呼ぶ', async () => {
      const { user } = await renderLoaded()
      await submitModal(user)
      await vi.waitFor(() => expect(api.calls(CREATE)).toHaveLength(1))
      expect(api.calls(CREATE)).toStrictEqual([DEFAULT_BODY])
    })
    it('分類「無駄」と色「橙」を選ぶと、kind: "waste"・color: "#EA580C" で追加する', async () => {
      const { user } = await renderLoaded()
      const dialog = await fillModal(user)
      await user.click(radio(dialog, '無駄'))
      await user.click(radio(dialog, '橙'))
      await user.click(dialogButton(dialog, SUBMIT))
      await vi.waitFor(() => expect(api.calls(CREATE)).toHaveLength(1))
      expect(api.calls(CREATE)).toStrictEqual([{ name: '散歩', kind: 'waste', color: '#EA580C' }])
    })
    it('名前の前後の空白は取り除いて送る', async () => {
      const { user } = await renderLoaded()
      await submitModal(user, ' \u3000朝の 散歩\u3000 ')
      await vi.waitFor(() => expect(api.calls(CREATE)).toHaveLength(1))
      expect(api.calls(CREATE)).toStrictEqual([{ ...DEFAULT_BODY, name: '朝の 散歩' }])
    })
    // TASK.md T15 の完了条件
    it('追加に成功すると、返ってきたカテゴリの id で `POST /api/entries/start` を本文 `{ category_id }` だけで1回呼ぶ', async () => {
      const { user } = await renderLoaded()
      await submitModal(user)
      await vi.waitFor(() => expect(api.calls(START)).toHaveLength(1))
      expect(api.calls(START)).toStrictEqual([{ category_id: ADDED.id }])
    })
    // SPEC 8.2（requires_topic は指定できないため、追加したカテゴリは学習内容が不要）
    it('追加したカテゴリは、学習内容の選択シートを開かずに開始する', async () => {
      const { user, onStarted } = await renderLoaded()
      await submitModal(user)
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('dialog', { name: '学習内容を選ぶ' })).not.toBeInTheDocument()
      expect(api.calls(TOPICS)).toEqual([])
      expect(api.calls(START)).toStrictEqual([{ category_id: ADDED.id }])
    })
    it('開始に成功すると、モーダルが閉じ、onStarted が1回呼ばれる', async () => {
      const { user, onStarted } = await renderLoaded()
      await submitModal(user)
      await vi.waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
      expect(onStarted).toHaveBeenCalledTimes(1)
    })
    it('名前欄で Enter を押しても、追加して開始する', async () => {
      const { user, onStarted } = await renderLoaded()
      await fillModal(user, '散歩{Enter}')
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(CREATE)).toStrictEqual([DEFAULT_BODY])
      expect(api.calls(START)).toStrictEqual([{ category_id: ADDED.id }])
    })
    // SPEC 5.2「開始時刻の微調整チップ」
    it('「−10分」を選んでから追加して開始すると、started_at が 11:50 JST の時刻で送られる', async () => {
      const { user } = await renderLoaded()
      await user.click(button('−10分'))
      await submitModal(user)
      await expectStartedAt('2026-10-18T11:50:00+09:00')
    })
    it('追加 API の応答が2分後でも、started_at は「追加して開始」を押した時点が基準になる（「−5分」なら 11:55 JST）', async () => {
      const respond = api.hold(CREATE)
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      await submitModal(user)
      vi.setSystemTime(new Date('2026-10-18T12:02:00+09:00'))
      await act(async () => respond(ADDED, 201))
      await expectStartedAt('2026-10-18T11:55:00+09:00')
    })
    // SPEC 3章「日付をまたぐ記録」
    it('現在時刻が 2026-10-19 00:03 JST で「−5分」を選んで追加して開始すると、started_at が前日の 23:58 JST の時刻になる', async () => {
      vi.setSystemTime(new Date('2026-10-19T00:03:00+09:00'))
      const { user } = await renderLoaded()
      await user.click(button('−5分'))
      await submitModal(user)
      await expectStartedAt('2026-10-18T23:58:00+09:00')
    })
  })

  describe('応答待ちと失敗（SPEC 3章「同時進行」、8.1、10）', () => {
    it('追加 API の応答を待つ間は「追加して開始」と「閉じる」が押せず、続けて押しても追加 API は1回だけ呼ばれる', async () => {
      const respond = api.hold(CREATE)
      const { user, onStarted } = await renderLoaded()
      const dialog = await submitModal(user)
      expect(dialogButton(dialog, SUBMIT)).toBeDisabled()
      expect(dialogButton(dialog, '閉じる')).toBeDisabled()
      await user.click(dialogButton(dialog, SUBMIT))
      await user.click(dialogButton(dialog, '閉じる'))
      await user.type(nameInput(dialog), '{Enter}')
      expect(queryDialog()).toBeInTheDocument()
      expect(api.calls(CREATE)).toHaveLength(1)
      expect(api.calls(START)).toEqual([])

      await act(async () => respond(ADDED, 201))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
    })
    it('追加のあと開始 API の応答を待つ間も、追加 API と開始 API は1回ずつしか呼ばれない', async () => {
      const respond = api.hold(START)
      const { user, onStarted } = await renderLoaded()
      const dialog = await submitModal(user)
      await vi.waitFor(() => expect(api.calls(START)).toHaveLength(1))
      // モーダルが残っている場合も閉じた場合も、もう一度の操作はできない
      const submit = within(dialog).queryByRole('button', { name: SUBMIT })
      if (submit?.isConnected) {
        expect(submit).toBeDisabled()
        await user.click(submit)
      }
      await user.click(button('読書'))
      expect(api.calls(CREATE)).toHaveLength(1)
      expect(api.calls(START)).toHaveLength(1)
      expect(onStarted).not.toHaveBeenCalled()

      await act(async () => respond(STARTED, 201))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
    })
    it('追加が通信エラーのときは、モーダルは開いたまま入力値が残り、メッセージがモーダルの中に表示され、開始 API は呼ばれない', async () => {
      api.fail(CREATE)
      const { user, onStarted } = await renderLoaded()
      const dialog = await fillModal(user)
      await user.click(radio(dialog, '無駄'))
      await user.click(radio(dialog, '橙'))
      await user.click(dialogButton(dialog, SUBMIT))
      expect(await within(dialog).findByText(NETWORK_MESSAGE)).toBeInTheDocument()
      expect(screen.getAllByText(NETWORK_MESSAGE)).toHaveLength(1)
      expect(screen.getByRole('dialog', DIALOG)).toBeInTheDocument()
      expect(nameInput(dialog)).toHaveValue('散歩')
      expect(checkedNames(dialog)).toEqual(['無駄', '橙'])
      expect(dialogButton(dialog, SUBMIT)).toBeEnabled()
      expect(api.calls(START)).toEqual([])
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('追加 API が 400 を返すと、その message がモーダルの中に表示される', async () => {
      const message = '色の形式が正しくありません'
      api.reply(CREATE, { error: { code: 'VALIDATION_ERROR', message } }, 400)
      const { user } = await renderLoaded()
      const dialog = await submitModal(user)
      expect(await within(dialog).findByText(message)).toBeInTheDocument()
      expect(api.calls(START)).toEqual([])
    })
    it('追加の失敗のあと、もう一度「追加して開始」を押すと再び追加して開始できる', async () => {
      api.fail(CREATE)
      const { user, onStarted } = await renderLoaded()
      const dialog = await submitModal(user)
      await within(dialog).findByText(NETWORK_MESSAGE)

      api.reply(CREATE, ADDED, 201)
      await user.click(dialogButton(dialog, SUBMIT))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(CREATE)).toStrictEqual([DEFAULT_BODY, DEFAULT_BODY])
      expect(api.calls(START)).toStrictEqual([{ category_id: ADDED.id }])
      expect(queryDialog()).not.toBeInTheDocument()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    it('追加に失敗して閉じ、開き直すと、前のエラーメッセージは表示されない', async () => {
      api.fail(CREATE)
      const { user } = await renderLoaded()
      const dialog = await submitModal(user)
      await within(dialog).findByText(NETWORK_MESSAGE)
      await user.click(dialogButton(dialog, '閉じる'))
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()

      await openModal(user)
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
    })
    // 追加だけ成功した場合に、再試行で同じカテゴリが二重に作られないようにする
    it('追加に成功して開始に失敗すると、モーダルは閉じ、開始のエラーメッセージが画面に表示され、追加したカテゴリのボタンが一覧に表示される', async () => {
      const { onStarted } = await addButFailToStart()
      expect(queryDialog()).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(ALREADY_RUNNING.message)
      expect(button(ADDED.name)).toBeEnabled()
      expect(api.calls(CREATE)).toHaveLength(1)
      expect(onStarted).not.toHaveBeenCalled()
    })
    it('その状態で追加したカテゴリのボタンをタップすると、追加 API は呼ばず、開始 API だけを呼んで開始できる', async () => {
      const { user, onStarted } = await addButFailToStart()
      api.reply(START, STARTED, 201)
      await user.click(button(ADDED.name))
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1))
      expect(api.calls(CREATE)).toHaveLength(1)
      expect(api.calls(START)).toStrictEqual([{ category_id: ADDED.id }, { category_id: ADDED.id }])
      expect(screen.queryByText(ALREADY_RUNNING.message)).not.toBeInTheDocument()
    })
  })
})
