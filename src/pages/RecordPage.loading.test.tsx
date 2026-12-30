import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../shared/types'
import { Loading } from '../components/Loading'
import { LONG_PRESS_MS } from '../constants/categories'
import { AI, READING, STUDY, entry } from '../test/entryFixtures'
import { createRoutedFetch } from '../test/routedFetch'
import { RecordPage } from './RecordPage'

// テスト対象：記録タブの起動時の表示（U01）
// - 必要な情報（進行中の記録、カテゴリ、進行中で学習内容があれば学習内容）がそろうまで、
//   画面上部の同じ位置にローディング UI を1つだけ出す（SPEC 5.2 の末尾の行）。
// - src/components/Loading.tsx（共通のローディング UI）
// - src/pages/RecordPage.tsx、src/components/record/IdleScreen.tsx・RunningScreen.tsx
// - 画面は MemoryRouter で包んで RecordPage を描画し、fetch は src/test/routedFetch.ts でモックする。
// - 現在時刻は 2026-10-18（日）12:00 JST に固定する（Date だけを偽装する）。タイムゾーンは JST。
// - 「ローディング UI」は、role="status" で中に「読み込み中」を持つ要素として確かめる。
// - StudyTopicSheet と集計タブは対象外。通信の順序・並列化・キャッシュは変えない。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const NETWORK_MESSAGE = '通信できませんでした。通信状況を確認して、もう一度お試しください'
const CURRENT = 'GET /api/entries/current'
const LIST = 'GET /api/categories'
const TOPICS = 'GET /api/study-topics'
const ARCHIVE = `PATCH /api/categories/${READING.id}`
const ARCHIVED_READING: Category = { ...READING, is_archived: true }
const RUNNING = entry(1, '2026-10-18T11:00:00+09:00', null)
const STUDYING = entry(2, '2026-10-18T11:00:00+09:00', null, {
  category_id: STUDY.id,
  study_topic_id: AI.id,
})
const TODAY = '10月18日（日）'
const CHIPS = ['今', '−5分', '−10分', '−15分']
const ADD = '＋ カテゴリを追加'
const SUMMARY_LINK = '今日の記録を見る'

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
  api.reply(CURRENT, null)
  api.reply(LIST, [READING])
  api.reply(TOPICS, [])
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

const queryButton = (name: string) => screen.queryByRole('button', { name })
const querySummaryLink = () => screen.queryByRole('link', { name: SUMMARY_LINK })

/** ローディング UI が1つだけ表示され、ほかに「読み込み中」の文字がない */
function expectLoading() {
  expect(screen.getByRole('status')).toHaveTextContent('読み込み中')
  expect(screen.getAllByText(/読み込み中/)).toHaveLength(1)
}

function expectNoLoading() {
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.queryByText(/読み込み中/)).not.toBeInTheDocument()
}

function expectNoChipsAndLink() {
  expect(screen.queryByRole('group', { name: '開始時刻' })).not.toBeInTheDocument()
  for (const chip of CHIPS) expect(queryButton(chip)).not.toBeInTheDocument()
  expect(querySummaryLink()).not.toBeInTheDocument()
}

function expectNoCategoryButtons() {
  expect(queryButton('読書')).not.toBeInTheDocument()
  expect(queryButton(ADD)).not.toBeInTheDocument()
}

function expectSummaryLink() {
  expect(screen.getByRole('link', { name: SUMMARY_LINK })).toHaveAttribute(
    'href',
    '/summary/day/2026-10-18',
  )
}

function expectChipsAndLink() {
  expect(screen.getByRole('group', { name: '開始時刻' })).toBeInTheDocument()
  for (const chip of CHIPS) expect(screen.getByRole('button', { name: chip })).toBeEnabled()
  expectSummaryLink()
}

/** 待機中画面のすべての操作（カテゴリは「読書」） */
function expectIdleControls() {
  expectChipsAndLink()
  expect(screen.getByRole('button', { name: '読書' })).toBeEnabled()
  expect(screen.getByRole('button', { name: ADD })).toBeEnabled()
}

/** 進行中の記録はないと分かり、カテゴリの取得に失敗した状態にする */
async function renderListFailed() {
  api.fail(LIST)
  const page = renderPage()
  expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()
  return page
}

/**
 * 「読書」を長押しして確認を開く。長押しの間だけタイマーも偽装し、終わったら Date だけの偽装に戻す
 */
function openArchiveConfirm() {
  const target = screen.getByRole('button', { name: '読書' })
  const pointer = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
  vi.setSystemTime(NOW)
  try {
    fireEvent.pointerDown(target, pointer)
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    fireEvent.pointerUp(target, pointer)
  } finally {
    vi.useRealTimers()
    freezeDate()
  }
  expect(screen.getByRole('dialog', { name: 'カテゴリのアーカイブ' })).toBeInTheDocument()
}

/** 保留した応答を返し、画面への反映が終わるまで待つ（反映前に「まだ読み込み中」と判定しないため） */
async function respond(release: (body: unknown) => void, body: unknown) {
  await act(async () => {
    release(body)
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

/** 応答済みの取得が画面に反映されるまで待つ */
const settle = () => respond(() => {}, null)

/** 指定した取得がすべて始まるまで待つ */
async function waitForCalls(...keys: string[]) {
  await vi.waitFor(() => {
    for (const key of keys) expect(api.calls(key)).toHaveLength(1)
  })
}

/** 進行中画面の内容が何も表示されていない */
function expectNoRunningContent() {
  expect(screen.queryByRole('timer', { name: '経過時間' })).not.toBeInTheDocument()
  expect(screen.queryByText('開始 11:00')).not.toBeInTheDocument()
  expect(screen.queryByRole('group', { name: '停止時刻' })).not.toBeInTheDocument()
  for (const chip of CHIPS) expect(queryButton(chip)).not.toBeInTheDocument()
  expect(queryButton('停止')).not.toBeInTheDocument()
}

/** 経過時間と「停止」が表示されている */
function expectTimerAndStop() {
  expect(screen.getByRole('timer', { name: '経過時間' })).toHaveTextContent('1:00:00')
  expect(screen.getByRole('button', { name: '停止' })).toBeEnabled()
}

/** 進行中画面のカテゴリ名・開始時刻・停止時刻のチップ・経過時間・「停止」が表示されている */
function expectRunningContent(categoryName: string) {
  expect(screen.getByRole('heading', { name: categoryName })).toBeInTheDocument()
  expect(screen.getByText('開始 11:00')).toBeInTheDocument()
  expect(screen.getByRole('group', { name: '停止時刻' })).toBeInTheDocument()
  for (const chip of CHIPS) expect(screen.getByRole('button', { name: chip })).toBeEnabled()
  expectTimerAndStop()
}

describe('Loading（共通のローディング UI）', () => {
  // U01 の要望「『読み込み中』ではなくローディング UI にしてください」
  it('role="status" の要素が1つ表示され、その中にスクリーンリーダー向けの「読み込み中」がある', () => {
    render(<Loading />)
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toContainElement(screen.getByText('読み込み中'))
  })
  it('「読み込み中」の文字は画面には見せない（sr-only の要素に入っている）', () => {
    render(<Loading />)
    expect(screen.getByText('読み込み中').closest('.sr-only')).not.toBeNull()
  })
  it('回転するスピナー（animate-spin）があり、スピナーはスクリーンリーダーに読ませない（aria-hidden）', () => {
    const { container } = render(<Loading />)
    const spinners = container.querySelectorAll('.animate-spin')
    expect(spinners).toHaveLength(1)
    expect(spinners[0].closest('[aria-hidden="true"]')).not.toBeNull()
    // スピナーは画面に見せる
    expect(spinners[0].closest('.sr-only')).toBeNull()
  })
})

describe('記録タブの起動時の表示', () => {
  describe('進行中の記録の取得中（SPEC 5.1・5.2・5.3）', () => {
    it('`GET /api/entries/current` の応答を待つ間はローディング UI が1つだけ表示され、日付・開始時刻のチップ・カテゴリのボタン・「今日の記録を見る」リンクは表示されない', () => {
      api.hold(CURRENT)
      renderPage()
      expectLoading()
      expect(screen.queryByText(TODAY)).not.toBeInTheDocument()
      expectNoChipsAndLink()
      expectNoCategoryButtons()
      expect(api.calls(CURRENT)).toHaveLength(1)
    })
    // SPEC 10「操作を再試行できる」
    it('進行中の記録の取得に失敗して「再試行」を押すと、応答を待つ間はローディング UI が表示され、応答のあとに消える', async () => {
      api.fail(CURRENT)
      const { user } = renderPage()
      await screen.findByText(NETWORK_MESSAGE)

      const release = api.hold(CURRENT)
      await user.click(screen.getByRole('button', { name: '再試行' }))
      expectLoading()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
      expect(api.calls(CURRENT)).toHaveLength(2)

      await act(async () => release(null))
      expect(await screen.findByRole('button', { name: '読書' })).toBeInTheDocument()
      expectNoLoading()
    })
  })

  describe('起動から情報がそろうまでのローディング UI の位置（SPEC 5.2）', () => {
    // U01 の要望「全ての情報が取得できるまでローディングは上部に固定」
    it('待機中になる場合、進行中の記録の取得中からカテゴリの取得中まで、ローディング UI は1つだけで、同じ DOM 要素のまま表示され続ける', async () => {
      const releaseCurrent = api.hold(CURRENT)
      const releaseList = api.hold(LIST)
      renderPage()
      expectLoading()
      const loading = screen.getByRole('status')

      await respond(releaseCurrent, null)
      await waitForCalls(LIST)
      expectLoading()
      expect(screen.getByRole('status')).toBe(loading)

      await respond(releaseList, [READING])
      expectNoLoading()
      expect(screen.getByRole('button', { name: '読書' })).toBeInTheDocument()
    })
    it('進行中の記録がある場合も、進行中の記録の取得中からカテゴリの取得中まで、ローディング UI は1つだけで、同じ DOM 要素のまま表示され続ける', async () => {
      const releaseCurrent = api.hold(CURRENT)
      const releaseList = api.hold(LIST)
      renderPage()
      expectLoading()
      const loading = screen.getByRole('status')

      await respond(releaseCurrent, RUNNING)
      await waitForCalls(LIST)
      expectLoading()
      expect(screen.getByRole('status')).toBe(loading)

      await respond(releaseList, [READING])
      expectNoLoading()
      expect(screen.getByRole('heading', { name: '読書' })).toBeInTheDocument()
    })
    it('自己学習の記録が進行中の場合、進行中の記録・カテゴリ・学習内容がすべてそろうまで、ローディング UI は1つだけで、同じ DOM 要素のまま表示され続ける', async () => {
      const releaseCurrent = api.hold(CURRENT)
      const releaseList = api.hold(LIST)
      const releaseTopics = api.hold(TOPICS)
      renderPage()
      expectLoading()
      const loading = screen.getByRole('status')

      await respond(releaseCurrent, STUDYING)
      await waitForCalls(LIST, TOPICS)
      expectLoading()
      expect(screen.getByRole('status')).toBe(loading)

      await respond(releaseList, [STUDY])
      expectLoading()
      expect(screen.getByRole('status')).toBe(loading)

      await respond(releaseTopics, [AI])
      expectNoLoading()
      expect(screen.getByText('AI')).toBeInTheDocument()
    })
    // 「上部」は、見出し「記録タブ」のすぐ下にあることで確かめる
    it('ローディング UI は、進行中の記録の取得中もカテゴリの取得中も、見出し「記録タブ」のすぐ下に表示される', async () => {
      const releaseCurrent = api.hold(CURRENT)
      api.hold(LIST)
      renderPage()
      const heading = screen.getByRole('heading', { name: '記録タブ' })
      expect(heading.nextElementSibling).toBe(screen.getByRole('status'))

      await respond(releaseCurrent, null)
      await waitForCalls(LIST)
      expect(heading.nextElementSibling).toBe(screen.getByRole('status'))
    })
  })

  describe('待機中画面：カテゴリ一覧の初回取得中（SPEC 5.2）', () => {
    /** 進行中の記録はないと分かり、カテゴリの取得を待っている状態にする */
    async function renderListPending() {
      const release = api.hold(LIST)
      renderPage()
      await vi.waitFor(() => expect(api.calls(LIST)).toHaveLength(1))
      return { release }
    }

    // U01 の要望「日付も含めてすべての情報が取得できたら」
    it('日付「10月18日（日）」は表示されず、ローディング UI が1つだけ表示される', async () => {
      await renderListPending()
      expect(screen.queryByText(TODAY)).not.toBeInTheDocument()
      expectLoading()
    })
    it('開始時刻のチップ（「今」「−5分」「−10分」「−15分」）と「今日の記録を見る」リンクは表示されない', async () => {
      await renderListPending()
      expectNoChipsAndLink()
    })
    it('カテゴリのボタンと「＋ カテゴリを追加」は表示されない', async () => {
      await renderListPending()
      expectNoCategoryButtons()
    })
    // U01 の要望「打刻ボタンと一緒に表示するようにしてください」
    it('取得できると、日付・開始時刻のチップ・カテゴリのボタン・「＋ カテゴリを追加」・「今日の記録を見る」リンク（移動先 `/summary/day/2026-10-18`）が同時に表示され、ローディング UI が消える', async () => {
      const { release } = await renderListPending()
      expectLoading()
      expect(screen.queryByText(TODAY)).not.toBeInTheDocument()
      expectNoChipsAndLink()
      expectNoCategoryButtons()

      await act(async () => release([READING]))
      // カテゴリのボタンが出た時点で、ほかもそろっている
      expect(await screen.findByRole('button', { name: '読書' })).toBeInTheDocument()
      expect(screen.getByText(TODAY)).toBeInTheDocument()
      expectIdleControls()
      expectNoLoading()
    })
    // 境界値：空データ
    it('カテゴリが0件でも、取得できれば日付・開始時刻のチップ・「＋ カテゴリを追加」・「今日の記録を見る」リンクが表示され、ローディング UI が消える', async () => {
      const { release } = await renderListPending()
      expectLoading()

      await act(async () => release([]))
      expect(await screen.findByRole('button', { name: ADD })).toBeEnabled()
      expect(screen.getByText(TODAY)).toBeInTheDocument()
      expectChipsAndLink()
      expect(queryButton('読書')).not.toBeInTheDocument()
      expectNoLoading()
    })
  })

  describe('待機中画面：カテゴリ一覧の取得の失敗（SPEC 5.2・10）', () => {
    it('初回の取得に失敗すると、日付「10月18日（日）」・エラーメッセージ・「再試行」・「今日の記録を見る」リンクが表示される', async () => {
      await renderListFailed()
      expect(screen.getByText(TODAY)).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(screen.getByRole('button', { name: '再試行' })).toBeEnabled()
      expectSummaryLink()
    })
    it('初回の取得に失敗したときは、開始時刻のチップ・カテゴリのボタン・「＋ カテゴリを追加」・ローディング UI は表示されない', async () => {
      await renderListFailed()
      expect(screen.queryByRole('group', { name: '開始時刻' })).not.toBeInTheDocument()
      for (const chip of CHIPS) expect(queryButton(chip)).not.toBeInTheDocument()
      expectNoCategoryButtons()
      expectNoLoading()
    })
    it('「再試行」を押して応答を待つ間はローディング UI だけになり、日付・開始時刻のチップ・「今日の記録を見る」リンク・エラーメッセージは表示されない', async () => {
      const { user } = await renderListFailed()
      api.hold(LIST)
      await user.click(screen.getByRole('button', { name: '再試行' }))
      expectLoading()
      expect(screen.queryByText(TODAY)).not.toBeInTheDocument()
      expectNoChipsAndLink()
      expectNoCategoryButtons()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
      expect(queryButton('再試行')).not.toBeInTheDocument()
      expect(api.calls(LIST)).toHaveLength(2)
    })
    it('「再試行」に成功すると、開始時刻のチップ・カテゴリのボタン・「＋ カテゴリを追加」・「今日の記録を見る」リンクが表示され、エラーメッセージが消える', async () => {
      const { user } = await renderListFailed()
      api.reply(LIST, [READING])
      await user.click(screen.getByRole('button', { name: '再試行' }))
      expect(await screen.findByRole('button', { name: '読書' })).toBeInTheDocument()
      expectIdleControls()
      expect(screen.queryByText(NETWORK_MESSAGE)).not.toBeInTheDocument()
      expect(queryButton('再試行')).not.toBeInTheDocument()
      expect(api.calls(LIST)).toHaveLength(2)
    })
  })

  describe('待機中画面：一覧を取得したあとの取り直し（SPEC 4.3・10）', () => {
    /** 一覧を表示してから「読書」のアーカイブの確認を開く */
    async function renderConfirm() {
      api.reply(ARCHIVE, ARCHIVED_READING)
      const { user } = renderPage()
      await screen.findByRole('button', { name: '読書' })
      openArchiveConfirm()
      return { user }
    }

    it('カテゴリのアーカイブ後の取り直しを待つ間は、ローディング UI を出さず、前の一覧・開始時刻のチップ・「今日の記録を見る」リンクを表示したままにする', async () => {
      const { user } = await renderConfirm()
      const release = api.hold(LIST)
      await user.click(screen.getByRole('button', { name: 'アーカイブ' }))
      await vi.waitFor(() => expect(api.calls(LIST)).toHaveLength(2))

      expectNoLoading()
      expect(screen.getByRole('button', { name: '読書' })).toBeInTheDocument()
      expect(screen.getByRole('group', { name: '開始時刻' })).toBeInTheDocument()
      expectSummaryLink()

      await act(async () => release([ARCHIVED_READING]))
      await vi.waitFor(() => expect(queryButton('読書')).not.toBeInTheDocument())
    })
    it('取り直しに失敗すると、前の一覧・開始時刻のチップ・「＋ カテゴリを追加」・「今日の記録を見る」リンクを表示したまま、エラーメッセージと「再試行」が表示される', async () => {
      const { user } = await renderConfirm()
      api.fail(LIST)
      await user.click(screen.getByRole('button', { name: 'アーカイブ' }))
      expect(await screen.findByText(NETWORK_MESSAGE)).toBeInTheDocument()

      expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(screen.getByRole('button', { name: '再試行' })).toBeEnabled()
      expectIdleControls()
      expectNoLoading()
      expect(api.calls(LIST)).toHaveLength(2)
    })
  })

  describe('進行中画面（SPEC 5.2 の末尾の行・5.3・10）', () => {
    it('カテゴリの取得中はローディング UI が1つだけ表示され、経過時間・開始時刻・停止時刻のチップ・「停止」は表示されない', async () => {
      api.reply(CURRENT, RUNNING)
      api.hold(LIST)
      renderPage()
      await waitForCalls(LIST)

      expectLoading()
      expectNoRunningContent()
    })
    it('カテゴリが取得できると、カテゴリ名・開始時刻・経過時間「1:00:00」・停止時刻のチップ・「停止」が同時に表示され、ローディング UI が消える', async () => {
      api.reply(CURRENT, RUNNING)
      const release = api.hold(LIST)
      renderPage()
      await waitForCalls(LIST)
      expectNoRunningContent()

      await respond(release, [READING])
      expectRunningContent('読書')
      expectNoLoading()
    })
    it('自己学習の記録でカテゴリは取得できて学習内容の取得中は、ローディング UI が1つだけ表示され、カテゴリ名・経過時間・「停止」は表示されない', async () => {
      api.reply(CURRENT, STUDYING)
      api.reply(LIST, [STUDY])
      api.hold(TOPICS)
      renderPage()
      await waitForCalls(LIST, TOPICS)
      await settle()

      expectLoading()
      expect(screen.queryByRole('heading', { name: '自己学習' })).not.toBeInTheDocument()
      expectNoRunningContent()
    })
    // 境界値：応答の順序が逆
    it('自己学習の記録で学習内容が先に取得できてカテゴリの取得中は、ローディング UI が1つだけ表示され、学習内容の名前・経過時間・「停止」は表示されない', async () => {
      api.reply(CURRENT, STUDYING)
      api.reply(TOPICS, [AI])
      api.hold(LIST)
      renderPage()
      await waitForCalls(LIST, TOPICS)
      await settle()

      expectLoading()
      expect(screen.queryByText('AI')).not.toBeInTheDocument()
      expectNoRunningContent()
    })
    it('自己学習の記録でカテゴリと学習内容がそろうと、カテゴリ名・学習内容の名前・経過時間・「停止」が同時に表示され、ローディング UI が消える', async () => {
      api.reply(CURRENT, STUDYING)
      const releaseList = api.hold(LIST)
      const releaseTopics = api.hold(TOPICS)
      renderPage()
      await waitForCalls(LIST, TOPICS)

      // 片方だけでは何も出さない
      await respond(releaseList, [STUDY])
      expect(screen.queryByRole('heading', { name: '自己学習' })).not.toBeInTheDocument()
      expectNoRunningContent()

      await respond(releaseTopics, [AI])
      expectRunningContent('自己学習')
      expect(screen.getByText('AI')).toBeInTheDocument()
      expectNoLoading()
    })
    // SPEC 10「通信エラー時はメッセージを表示し、操作を再試行できる」
    it('カテゴリの取得に失敗すると、ローディング UI は消え、エラーメッセージ・「再試行」・経過時間・「停止」が表示される', async () => {
      api.reply(CURRENT, RUNNING)
      api.fail(LIST)
      renderPage()

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      expect(screen.getByRole('button', { name: '再試行' })).toBeEnabled()
      expectTimerAndStop()
      expectNoLoading()
    })
    it('自己学習の記録で学習内容の取得に失敗すると、ローディング UI は消え、エラーメッセージ・「再試行」・カテゴリ名・経過時間・「停止」が表示される', async () => {
      api.reply(CURRENT, STUDYING)
      api.reply(LIST, [STUDY])
      api.fail(TOPICS)
      renderPage()

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_MESSAGE)
      await settle()
      expect(screen.getByRole('button', { name: '再試行' })).toBeEnabled()
      expect(screen.getByRole('heading', { name: '自己学習' })).toBeInTheDocument()
      expectTimerAndStop()
      expectNoLoading()
    })
  })
})
