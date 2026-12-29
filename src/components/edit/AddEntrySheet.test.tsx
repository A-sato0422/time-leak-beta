import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, TimeEntry } from '../../../shared/types'
import type { Period } from '../../lib/date'
import { EditPage } from '../../pages/summary/EditPage'
import { AI, ARCHIVED, OVERLAP, READING, STOCK, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { AddEntrySheet } from './AddEntrySheet'

// テスト対象：src/components/edit/AddEntrySheet.tsx（EntrySheet を含む）と、EditPage・TimelineList からの開閉
// - 現在時刻は 2026-10-18（日）12:00 JST に固定し、タイムゾーンは JST とする（SPEC 3章、11.7）。
// - API は fetch をモックする。

const PAST = '2026-10-14'
const TODAY = '2026-10-18'
// 2026-10-18（日）12:00 JST
const NOW = new Date('2026-10-18T12:00:00+09:00')

const SLEEP: Category = {
  ...READING,
  id: '66666666-6666-4666-8666-666666666666',
  name: '睡眠',
  kind: 'neutral',
  counts_toward_goal: false,
  sort_order: 50,
}
const CATEGORIES = [STUDY, READING, SLEEP, ARCHIVED]
const TOPICS = [AI, STOCK]

/** 秒以下を持つ未記録の時間帯 */
const GAP: Period = {
  start: new Date(`${PAST}T10:00:45.678+09:00`),
  end: new Date(`${PAST}T12:00:30.123+09:00`),
}

const ADD = 'POST /api/entries'

let api: ReturnType<typeof createRoutedFetch>

/** JST の日時を API の形式にする */
function iso(date: string, time: string): string {
  return `${date}T${time}:00+09:00`
}

/** 追加の API の成功の応答（201） */
function replyCreated(record: TimeEntry = entry(1, iso(PAST, '10:00'), iso(PAST, '12:00'))) {
  api.reply(ADD, record, 201)
}

function replyError(status: number, error: Record<string, unknown>) {
  api.reply(ADD, { error }, status)
}

/** 追加の API に送った本文 */
function addBodies(): Record<string, unknown>[] {
  return api.calls(ADD) as Record<string, unknown>[]
}

function renderSheet(gap: Period = GAP) {
  const onChanged = vi.fn()
  const onClose = vi.fn()
  render(
    <AddEntrySheet
      date={PAST}
      gap={gap}
      categories={CATEGORIES}
      studyTopics={TOPICS}
      onChanged={onChanged}
      onClose={onClose}
    />,
  )
  return { onChanged, onClose, user: userEvent.setup() }
}

function sheet(): HTMLElement {
  return screen.getByRole('dialog', { name: '記録の追加' })
}

function button(name: string): HTMLElement {
  return screen.getByRole('button', { name })
}

function field(label: '開始日時' | '終了日時'): HTMLInputElement {
  return screen.getByLabelText(label)
}

function select(label: 'カテゴリ' | '学習内容'): HTMLSelectElement {
  return screen.getByRole('combobox', { name: label })
}

/** `datetime-local` の値を入れる（空文字は空欄） */
function setDateTime(label: '開始日時' | '終了日時', value: string) {
  fireEvent.change(field(label), { target: { value } })
}

/** 本文の日時が、タイムゾーン付きで、ミリ秒まで期待する瞬間であることを確かめる */
function expectInstant(value: unknown, expected: string | Date) {
  expect(value).toMatch(/(Z|[+-]\d{2}:\d{2})$/)
  expect(Date.parse(value as string)).toBe(new Date(expected).getTime())
}

/** 表示の区切り方に依存しないよう、空白を除いて比べる */
function compact(text: string | null): string {
  return (text ?? '').replace(/\s/g, '')
}

/** `date` の記録の取得（0:00 〜 翌 0:00） */
function entriesKey(date: string): string {
  const from = new Date(iso(date, '00:00'))
  const to = new Date(from)
  to.setDate(to.getDate() + 1)
  const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() })
  return `GET /api/entries?${query}`
}

/** EditPage を表示して、一覧の行が出るまで待つ */
async function renderPage(records: TimeEntry[], date = PAST) {
  api.reply('GET /api/categories', CATEGORIES)
  api.reply('GET /api/study-topics', TOPICS)
  api.reply(entriesKey(date), records)
  render(
    <MemoryRouter initialEntries={[`/summary/day/${date}/edit`]}>
      <Routes>
        <Route path="/summary/day/:date/edit" element={<EditPage />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findAllByRole('listitem')
  return userEvent.setup()
}

/** 一覧の `index` 番目（0 始まり）の行をタップして、追加シートが開くのを待つ */
async function tapRow(user: ReturnType<typeof userEvent.setup>, index: number) {
  await user.click(within(screen.getAllByRole('listitem')[index]).getByRole('button'))
  await screen.findByRole('dialog', { name: '記録の追加' })
}

function pageRows(): string[] {
  return screen.getAllByRole('listitem').map((item) => compact(item.textContent))
}

/** カテゴリに読書を選んで保存する */
async function saveReading(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(select('カテゴリ'), '読書')
  await user.click(button('保存'))
}

beforeEach(() => {
  // Date だけを偽装する（user-event と findBy の待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api = createRoutedFetch()
  vi.stubGlobal('fetch', api.fetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('EditPage の未記録の行から追加シートを開く（SPEC 5.7、TASK.md T27）', () => {
  it('未記録の行をタップすると「記録の追加」シートが開き、開始日時・終了日時にその行の時間帯が入力され、カテゴリは未選択で、「削除」は出ない', async () => {
    const user = await renderPage([
      entry(1, iso(PAST, '09:00'), iso(PAST, '10:00')),
      entry(2, iso(PAST, '12:30'), iso(PAST, '13:00')),
    ])

    await tapRow(user, 2)

    expect(field('開始日時')).toHaveValue(`${PAST}T10:00`)
    expect(field('終了日時')).toHaveValue(`${PAST}T12:30`)
    expect(select('カテゴリ')).toHaveValue('')
    expect(select('カテゴリ')).toHaveDisplayValue('選択してください')
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument()
  })
  it('記録に挟まれた秒を含む未記録の行から、時刻を変えずに追加すると、直前の記録の終了と直後の記録の開始の正確な時刻を送る（SPEC 3章「端が接するのは重なりではない」）', async () => {
    const before = entry(1, iso(PAST, '09:00'), `${PAST}T10:00:45.678+09:00`)
    const after = entry(2, `${PAST}T12:00:30.123+09:00`, iso(PAST, '13:00'))
    const user = await renderPage([before, after])
    replyCreated()

    await tapRow(user, 2)
    await saveReading(user)

    await waitFor(() => expect(addBodies()).toHaveLength(1))
    expectInstant(addBodies()[0].started_at, before.ended_at as string)
    expectInstant(addBodies()[0].ended_at, after.started_at)
  })
  it('今日の末尾の未記録の行（終了が現在時刻）では、終了日時に現在時刻が入力される。開いたあとに時間が進んでも、時刻を変えずに追加すると、行を表示した時点の時刻を送る', async () => {
    const shownAt = new Date(`${TODAY}T12:00:20.500+09:00`)
    vi.setSystemTime(shownAt)
    const user = await renderPage([entry(1, iso(TODAY, '09:00'), iso(TODAY, '10:30'))], TODAY)
    replyCreated()
    // 表示してからタップするまでの間にも時間が進む
    vi.setSystemTime(new Date(iso(TODAY, '12:10')))

    await tapRow(user, 2)
    expect(field('開始日時')).toHaveValue(`${TODAY}T10:30`)
    expect(field('終了日時')).toHaveValue(`${TODAY}T12:00`)
    vi.setSystemTime(new Date(iso(TODAY, '12:30')))
    await saveReading(user)

    await waitFor(() => expect(addBodies()).toHaveLength(1))
    expectInstant(addBodies()[0].started_at, iso(TODAY, '10:30'))
    expectInstant(addBodies()[0].ended_at, shownAt)
  })
  it('過去の日の 24:00 で終わる未記録の行では、終了日時が翌日の 00:00 になり、そのまま追加すると翌日の 0:00 を送る（SPEC 3章「日付をまたぐ記録」）', async () => {
    const user = await renderPage([entry(1, iso(PAST, '00:00'), iso(PAST, '23:00'))])
    replyCreated()

    await tapRow(user, 1)
    expect(field('開始日時')).toHaveValue(`${PAST}T23:00`)
    expect(field('終了日時')).toHaveValue('2026-10-15T00:00')
    await saveReading(user)

    await waitFor(() => expect(addBodies()).toHaveLength(1))
    expectInstant(addBodies()[0].ended_at, iso('2026-10-15', '00:00'))
  })
  it('追加に成功するとシートが閉じ、記録を取り直して、未記録の行だった時間帯に追加した記録が表示される', async () => {
    const existing = entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'))
    const user = await renderPage([existing])
    const added = entry(2, iso(PAST, '10:00'), iso('2026-10-15', '00:00'), {
      category_id: SLEEP.id,
    })
    replyCreated(added)
    api.reply(entriesKey(PAST), [existing, added])

    await tapRow(user, 2)
    await user.selectOptions(select('カテゴリ'), '睡眠')
    await user.click(button('保存'))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(pageRows()[2]).toContain('睡眠'))
    expect(pageRows()).toHaveLength(3)
    expect(pageRows()[2]).toContain('10:00〜24:00')
    expect(pageRows()[2]).not.toContain('未記録')
    expect(api.calls(entriesKey(PAST))).toHaveLength(2)
  })
  it('「閉じる」を押すと、入力を変えていても追加の API を呼ばずにシートが閉じる', async () => {
    const user = await renderPage([entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'))])

    await tapRow(user, 2)
    await user.selectOptions(select('カテゴリ'), '読書')
    setDateTime('開始日時', `${PAST}T11:00`)
    await user.click(button('閉じる'))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.calls(ADD)).toHaveLength(0)
    expect(pageRows()).toHaveLength(3)
    expect(pageRows()[2]).toContain('10:00〜24:00')
  })
  it('別の未記録の行を開き直すと、前の入力は残らず、その行の時間帯が初期値になる', async () => {
    const user = await renderPage([entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'))])

    await tapRow(user, 0)
    await user.selectOptions(select('カテゴリ'), '読書')
    setDateTime('開始日時', `${PAST}T01:00`)
    await user.click(button('閉じる'))
    await tapRow(user, 2)

    expect(select('カテゴリ')).toHaveValue('')
    expect(field('開始日時')).toHaveValue(`${PAST}T10:00`)
    expect(field('終了日時')).toHaveValue('2026-10-15T00:00')
  })
})

describe('AddEntrySheet', () => {
  describe('入力欄（SPEC 4.3、4.4、5.7）', () => {
    it('カテゴリの選択肢は「選択してください」とアーカイブ済みでないカテゴリだけになる', () => {
      renderSheet()

      const names = Array.from(select('カテゴリ').options).map((option) => option.textContent)
      expect(names).toEqual(['選択してください', '自己学習', '読書', '睡眠'])
      expect(select('カテゴリ')).toHaveValue('')
    })
    it('学習内容の欄は、学習内容が必須のカテゴリを選んでいるときだけ表示される', async () => {
      const { user } = renderSheet()
      const topicField = () => screen.queryByRole('combobox', { name: '学習内容' })
      expect(topicField()).not.toBeInTheDocument()

      await user.selectOptions(select('カテゴリ'), '自己学習')
      expect(select('学習内容')).toHaveValue('')

      await user.selectOptions(select('カテゴリ'), '読書')
      expect(topicField()).not.toBeInTheDocument()
    })
  })

  describe('追加の API 呼び出し（SPEC 8.2、TASK.md T27）', () => {
    it('カテゴリを選んで保存すると、POST /api/entries を category_id・started_at・ended_at の本文で呼び、成功（201）で onChanged と onClose を呼ぶ', async () => {
      replyCreated()
      const { user, onChanged, onClose } = renderSheet()

      await saveReading(user)

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(api.fetch).toHaveBeenCalledTimes(1)
      const [body] = addBodies()
      expect(Object.keys(body).sort()).toEqual(['category_id', 'ended_at', 'started_at'])
      expect(body.category_id).toBe(READING.id)
      expectInstant(body.started_at, GAP.start)
      expectInstant(body.ended_at, GAP.end)
    })
    it('開始日時・終了日時を変えて保存すると、入力値を JST として変換した時刻を送る', async () => {
      replyCreated()
      const { user } = renderSheet()

      setDateTime('開始日時', '2026-10-13T23:30')
      setDateTime('終了日時', `${PAST}T11:00`)
      await saveReading(user)

      await waitFor(() => expect(addBodies()).toHaveLength(1))
      expectInstant(addBodies()[0].started_at, iso('2026-10-13', '23:30'))
      expectInstant(addBodies()[0].ended_at, iso(PAST, '11:00'))
    })
    it('自己学習と学習内容を選んで保存すると、本文に study_topic_id を含む（SPEC 4.4）', async () => {
      replyCreated()
      const { user } = renderSheet()

      await user.selectOptions(select('カテゴリ'), '自己学習')
      await user.selectOptions(select('学習内容'), '株')
      await user.click(button('保存'))

      await waitFor(() => expect(addBodies()).toHaveLength(1))
      expect(addBodies()[0].category_id).toBe(STUDY.id)
      expect(addBodies()[0].study_topic_id).toBe(STOCK.id)
    })
    it('応答を待つ間は「保存」「閉じる」を押せず、POST は1回だけ呼ばれる', async () => {
      const respond = api.hold(ADD)
      const { user, onClose } = renderSheet()

      await saveReading(user)

      expect(button('保存')).toBeDisabled()
      expect(button('閉じる')).toBeDisabled()
      await user.click(button('保存'))
      expect(addBodies()).toHaveLength(1)
      expect(onClose).not.toHaveBeenCalled()

      respond(entry(1, iso(PAST, '10:00'), iso(PAST, '12:00')), 201)
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(addBodies()).toHaveLength(1)
    })
  })

  describe('送信前のチェック（SPEC 4.4、TASK.md T27）', () => {
    it('カテゴリが未選択のまま保存すると、エラーを表示し、API を呼ばずシートは開いたままになる', async () => {
      const { user, onChanged, onClose } = renderSheet()

      await user.click(button('保存'))

      expect(screen.getByRole('alert')).toHaveTextContent('カテゴリを選択してください')
      expect(api.fetch).not.toHaveBeenCalled()
      expect(onChanged).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
      expect(sheet()).toBeInTheDocument()
    })
    it('学習内容が必須のカテゴリで未選択のまま保存すると、「学習内容を選択してください」を表示し、API を呼ばない', async () => {
      const { user, onClose } = renderSheet()

      await user.selectOptions(select('カテゴリ'), '自己学習')
      await user.click(button('保存'))

      expect(screen.getByRole('alert')).toHaveTextContent('学習内容を選択してください')
      expect(api.fetch).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('日時を空欄にして保存すると、エラーを表示し、API を呼ばない', async () => {
      const { user, onClose } = renderSheet()
      await user.selectOptions(select('カテゴリ'), '読書')

      setDateTime('開始日時', '')
      await user.click(button('保存'))
      expect(screen.getByRole('alert')).toHaveTextContent('開始日時が正しくありません')

      setDateTime('開始日時', `${PAST}T10:00`)
      setDateTime('終了日時', '')
      await user.click(button('保存'))
      expect(screen.getByRole('alert')).toHaveTextContent('終了日時が正しくありません')

      expect(api.fetch).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('エラーの表示（SPEC 3章、5.7、8.1、10）', () => {
    /** 終了日時を 11:30 に変えて、読書として保存する */
    async function saveEnd(user: ReturnType<typeof userEvent.setup>) {
      setDateTime('終了日時', `${PAST}T11:30`)
      await saveReading(user)
    }

    /** シート内の、重なっている記録の行 */
    function conflictRows(): string[] {
      return within(sheet())
        .queryAllByRole('listitem')
        .map((item) => compact(item.textContent))
    }

    it('409 なら、エラーメッセージと、重なっている記録のカテゴリ名・時間帯（対象日の外は日付付き、進行中は「進行中」）をシート内に表示する。入力した値は残り、onClose は呼ばない', async () => {
      replyError(409, {
        ...OVERLAP,
        conflicts: [
          entry(2, iso('2026-10-13', '23:00'), iso(PAST, '10:30'), { category_id: SLEEP.id }),
          entry(3, iso(PAST, '11:00'), null, { category_id: ARCHIVED.id }),
        ],
      })
      const { user, onChanged, onClose } = renderSheet()

      await saveEnd(user)

      expect(await within(sheet()).findByRole('alert')).toHaveTextContent(OVERLAP.message)
      const rows = conflictRows()
      expect(rows).toHaveLength(2)
      expect(rows[0]).toContain('睡眠')
      expect(rows[0]).toContain(compact('10/13 23:00〜10:30'))
      expect(rows[1]).toContain('以前の趣味')
      expect(rows[1]).toContain('11:00〜進行中')
      expect(select('カテゴリ')).toHaveValue(READING.id)
      expect(field('開始日時')).toHaveValue(`${PAST}T10:00`)
      expect(field('終了日時')).toHaveValue(`${PAST}T11:30`)
      expect(onChanged).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('409 のあとに時刻を直して保存し成功すると、onClose が呼ばれる', async () => {
      replyError(409, {
        ...OVERLAP,
        conflicts: [entry(2, iso(PAST, '11:00'), iso(PAST, '12:00'))],
      })
      const { user, onChanged, onClose } = renderSheet()
      await saveEnd(user)
      await screen.findByRole('alert')

      replyCreated()
      setDateTime('終了日時', `${PAST}T11:00`)
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(addBodies()).toHaveLength(2)
      expectInstant(addBodies()[1].ended_at, iso(PAST, '11:00'))
    })
    it('400（開始が未来など）なら、API のメッセージをシート内に表示し、シートは開いたままになる', async () => {
      replyError(400, {
        code: 'VALIDATION_ERROR',
        message: '開始日時に未来の時刻は指定できません',
      })
      const { user, onChanged, onClose } = renderSheet()

      setDateTime('開始日時', '2026-10-19T09:00')
      setDateTime('終了日時', '2026-10-19T10:00')
      await saveReading(user)

      expect(await within(sheet()).findByRole('alert')).toHaveTextContent(
        '開始日時に未来の時刻は指定できません',
      )
      expect(conflictRows()).toEqual([])
      expect(button('保存')).toBeEnabled()
      expect(onChanged).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('通信エラーなら、メッセージを表示し、同じ入力のまま「保存」で再試行できる', async () => {
      api.fail(ADD)
      const { user, onClose } = renderSheet()

      await saveEnd(user)

      expect(await screen.findByRole('alert')).toHaveTextContent('通信できませんでした')
      expect(field('終了日時')).toHaveValue(`${PAST}T11:30`)
      expect(onClose).not.toHaveBeenCalled()

      replyCreated()
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(addBodies()).toHaveLength(2)
      expect(addBodies()[1]).toStrictEqual(addBodies()[0])
      expectInstant(addBodies()[1].ended_at, iso(PAST, '11:30'))
    })
  })
})
