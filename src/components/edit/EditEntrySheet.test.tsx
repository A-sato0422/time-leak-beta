import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, TimeEntry } from '../../../shared/types'
import { EditPage } from '../../pages/summary/EditPage'
import { AI, ARCHIVED, OVERLAP, READING, STOCK, STUDY, entry } from '../../test/entryFixtures'
import { createRoutedFetch } from '../../test/routedFetch'
import { EditEntrySheet } from './EditEntrySheet'

// テスト対象：src/components/edit/EditEntrySheet.tsx（EntrySheet を含む）と、EditPage からの開閉
// - 現在時刻は 2026-10-18（日）12:00 JST に固定し、タイムゾーンは JST とする（SPEC 3章、11.7）。
// - API は fetch をモックする。

const PAST = '2026-10-14'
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

let api: ReturnType<typeof createRoutedFetch>

/** JST の日時を API の形式にする */
function iso(date: string, time: string): string {
  return `${date}T${time}:00+09:00`
}

/** 09:00〜10:00 の読書の記録 */
function readingEntry(): TimeEntry {
  return entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'))
}

/** 秒以下を持つ記録 */
function secondsEntry(): TimeEntry {
  return entry(1, `${PAST}T09:00:30.123+09:00`, `${PAST}T10:00:45.678+09:00`)
}

function patchKey(record: TimeEntry): string {
  return `PATCH /api/entries/${record.id}`
}

function deleteKey(record: TimeEntry): string {
  return `DELETE /api/entries/${record.id}`
}

function replyNoContent(key: string) {
  api.on(key, () => new Response(null, { status: 204 }))
}

function replyError(key: string, status: number, error: Record<string, unknown>) {
  api.reply(key, { error }, status)
}

function renderSheet(record: TimeEntry) {
  const onChanged = vi.fn()
  const onClose = vi.fn()
  const view = render(
    <EditEntrySheet
      date={PAST}
      entry={record}
      categories={CATEGORIES}
      studyTopics={TOPICS}
      onChanged={onChanged}
      onClose={onClose}
    />,
  )
  return { onChanged, onClose, unmount: view.unmount, user: userEvent.setup() }
}

function sheet(): HTMLElement {
  return screen.getByRole('dialog', { name: '記録の編集' })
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

function optionNames(element: HTMLSelectElement): (string | null)[] {
  return Array.from(element.options).map((option) => option.textContent)
}

/** 本文の日時が期待する瞬間であることを確かめる */
function expectInstant(value: unknown, date: string, time: string) {
  expect(value).toMatch(/(Z|[+-]\d{2}:\d{2})$/)
  expect(Date.parse(value as string)).toBe(Date.parse(iso(date, time)))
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

/** EditPage を表示して、記録の行をタップする */
async function openFromPage(record: TimeEntry) {
  api.reply('GET /api/categories', CATEGORIES)
  api.reply('GET /api/study-topics', TOPICS)
  api.reply(entriesKey(PAST), [record])
  render(
    <MemoryRouter initialEntries={[`/summary/day/${PAST}/edit`]}>
      <Routes>
        <Route path="/summary/day/:date/edit" element={<EditPage />} />
      </Routes>
    </MemoryRouter>,
  )
  const user = userEvent.setup()
  // 0:00〜09:00 の未記録の次が、記録の行
  const rows = await screen.findAllByRole('listitem')
  await user.click(within(rows[1]).getByRole('button'))
  await screen.findByRole('dialog', { name: '記録の編集' })
  return user
}

function pageRows(): string[] {
  return screen.getAllByRole('listitem').map((item) => compact(item.textContent))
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

describe('EditPage から編集シートを開く（SPEC 5.7、TASK.md T26）', () => {
  it('記録の行をタップすると「記録の編集」シートが開き、その記録のカテゴリ・学習内容・開始日時・終了日時が入力されている', async () => {
    await openFromPage(
      entry(1, iso(PAST, '09:00'), iso(PAST, '10:30'), {
        category_id: STUDY.id,
        study_topic_id: STOCK.id,
      }),
    )

    expect(select('カテゴリ')).toHaveValue(STUDY.id)
    expect(select('カテゴリ')).toHaveDisplayValue('自己学習')
    expect(select('学習内容')).toHaveValue(STOCK.id)
    expect(select('学習内容')).toHaveDisplayValue('株')
    expect(field('開始日時')).toHaveValue(`${PAST}T09:00`)
    expect(field('終了日時')).toHaveValue(`${PAST}T10:30`)
  })
  it('「閉じる」を押すと、入力を変えていても API を呼ばずにシートが閉じる', async () => {
    const user = await openFromPage(readingEntry())
    setDateTime('開始日時', `${PAST}T08:00`)
    const callCount = api.fetch.mock.calls.length

    await user.click(button('閉じる'))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.fetch.mock.calls).toHaveLength(callCount)
    expect(pageRows()[1]).toContain('09:00〜10:00')
  })
  it('保存に成功するとシートが閉じ、記録を取り直して、一覧に変更後の内容が表示される', async () => {
    const record = readingEntry()
    const user = await openFromPage(record)
    const updated = { ...record, category_id: SLEEP.id, ended_at: iso(PAST, '11:00') }
    api.reply(patchKey(record), updated)
    api.reply(entriesKey(PAST), [updated])

    await user.selectOptions(select('カテゴリ'), '睡眠')
    setDateTime('終了日時', `${PAST}T11:00`)
    await user.click(button('保存'))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(pageRows()[1]).toContain('09:00〜11:00'))
    expect(pageRows()[1]).toContain('睡眠')
    expect(api.calls(entriesKey(PAST))).toHaveLength(2)
  })
  it('削除に成功するとシートが閉じ、記録を取り直して、削除した時間帯が未記録になる', async () => {
    const record = readingEntry()
    const user = await openFromPage(record)
    replyNoContent(deleteKey(record))
    api.reply(entriesKey(PAST), [])

    await user.click(button('削除'))
    await user.click(button('削除する'))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(pageRows()).toHaveLength(1))
    expect(pageRows()[0]).toContain('00:00〜24:00')
    expect(pageRows()[0]).toContain('未記録')
    expect(api.calls(entriesKey(PAST))).toHaveLength(2)
  })
})

describe('EditEntrySheet', () => {
  describe('入力欄（SPEC 5.7、4.3、4.4）', () => {
    it('カテゴリの選択肢にアーカイブ済みは出ないが、その記録のカテゴリがアーカイブ済みなら出て、選ばれている', () => {
      const { unmount } = renderSheet(readingEntry())
      expect(optionNames(select('カテゴリ'))).toEqual(['自己学習', '読書', '睡眠'])
      expect(select('カテゴリ')).toHaveValue(READING.id)
      unmount()

      renderSheet(entry(1, iso(PAST, '09:00'), iso(PAST, '10:00'), { category_id: ARCHIVED.id }))
      expect(optionNames(select('カテゴリ'))).toEqual(['自己学習', '読書', '睡眠', '以前の趣味'])
      expect(select('カテゴリ')).toHaveValue(ARCHIVED.id)
    })
    it('学習内容の欄は、学習内容が必須のカテゴリを選んでいるときだけ表示され、API の学習内容を選べる', async () => {
      const { user } = renderSheet(readingEntry())
      const topicField = () => screen.queryByRole('combobox', { name: '学習内容' })
      expect(topicField()).not.toBeInTheDocument()

      await user.selectOptions(select('カテゴリ'), '自己学習')
      expect(optionNames(select('学習内容'))).toEqual(expect.arrayContaining(['AI', '株']))
      await user.selectOptions(select('学習内容'), '株')
      expect(select('学習内容')).toHaveValue(STOCK.id)

      await user.selectOptions(select('カテゴリ'), '読書')
      expect(topicField()).not.toBeInTheDocument()
    })
    it('進行中の記録では終了日時の欄がなく、カテゴリ・学習内容・開始日時を変更できる（SPEC 5.7）', async () => {
      const record = entry(1, iso(PAST, '09:00'), null)
      api.reply(patchKey(record), record)
      const { user, onClose } = renderSheet(record)
      expect(screen.queryByLabelText('終了日時')).not.toBeInTheDocument()

      await user.selectOptions(select('カテゴリ'), '自己学習')
      await user.selectOptions(select('学習内容'), 'AI')
      setDateTime('開始日時', `${PAST}T08:00`)
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      const [body] = api.calls(patchKey(record)) as Record<string, unknown>[]
      expect(Object.keys(body).sort()).toEqual(['category_id', 'started_at', 'study_topic_id'])
      expect(body.category_id).toBe(STUDY.id)
      expect(body.study_topic_id).toBe(AI.id)
      expectInstant(body.started_at, PAST, '08:00')
    })
  })

  describe('修正の API 呼び出し（SPEC 8.2、TASK.md T26）', () => {
    it('カテゴリと開始日時・終了日時を変えて保存すると、PATCH /api/entries/:id を変更した項目だけの本文で呼び、成功すると onChanged と onClose を呼ぶ', async () => {
      const record = readingEntry()
      api.reply(patchKey(record), record)
      const { user, onChanged, onClose } = renderSheet(record)

      await user.selectOptions(select('カテゴリ'), '睡眠')
      setDateTime('開始日時', '2026-10-13T23:00')
      setDateTime('終了日時', `${PAST}T07:00`)
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(api.calls(patchKey(record))).toHaveLength(1)
      const [body] = api.calls(patchKey(record)) as Record<string, unknown>[]
      expect(Object.keys(body).sort()).toEqual(['category_id', 'ended_at', 'started_at'])
      expect(body.category_id).toBe(SLEEP.id)
      expectInstant(body.started_at, '2026-10-13', '23:00')
      expectInstant(body.ended_at, PAST, '07:00')
    })
    it('秒を含む記録を何も変えずに保存すると、API を呼ばずに閉じる', async () => {
      const { user, onChanged, onClose } = renderSheet(secondsEntry())

      await user.click(button('保存'))

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onChanged).not.toHaveBeenCalled()
      expect(api.fetch).not.toHaveBeenCalled()
    })
    it('秒を含む記録のカテゴリだけを変えて保存すると、本文に日時を含まない', async () => {
      const record = secondsEntry()
      api.reply(patchKey(record), record)
      const { user, onClose } = renderSheet(record)

      await user.selectOptions(select('カテゴリ'), '睡眠')
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(api.calls(patchKey(record))).toStrictEqual([{ category_id: SLEEP.id }])
    })
    it('日時を空欄にして保存すると、エラーを表示し、API を呼ばずシートは開いたままになる', async () => {
      const { user, onClose } = renderSheet(readingEntry())

      setDateTime('開始日時', '')
      await user.click(button('保存'))
      expect(screen.getByRole('alert')).toHaveTextContent('開始日時が正しくありません')

      setDateTime('開始日時', `${PAST}T09:00`)
      setDateTime('終了日時', '')
      await user.click(button('保存'))
      expect(screen.getByRole('alert')).toHaveTextContent('終了日時が正しくありません')

      expect(api.fetch).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
      expect(sheet()).toBeInTheDocument()
    })
    it('学習内容が必須のカテゴリに変えて未選択のまま保存すると、エラーを表示し、API を呼ばない', async () => {
      const { user, onClose } = renderSheet(readingEntry())

      await user.selectOptions(select('カテゴリ'), '自己学習')
      await user.click(button('保存'))

      expect(screen.getByRole('alert')).toHaveTextContent('学習内容を選択してください')
      expect(api.fetch).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('応答を待つ間は「保存」「削除」「閉じる」を押せず、PATCH は1回だけ呼ばれる', async () => {
      const record = readingEntry()
      const respond = api.hold(patchKey(record))
      const { user, onClose } = renderSheet(record)

      await user.selectOptions(select('カテゴリ'), '睡眠')
      await user.click(button('保存'))

      for (const name of ['保存', '削除', '閉じる']) expect(button(name)).toBeDisabled()
      await user.click(button('保存'))
      expect(api.calls(patchKey(record))).toHaveLength(1)
      expect(onClose).not.toHaveBeenCalled()

      respond(record)
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(api.calls(patchKey(record))).toHaveLength(1)
    })
  })

  describe('削除（SPEC 5.7、8.2、TASK.md T26）', () => {
    it('「削除」を押すと確認が出るだけで、API は呼ばない', async () => {
      const { user, onClose } = renderSheet(readingEntry())
      expect(screen.queryByRole('button', { name: '削除する' })).not.toBeInTheDocument()

      await user.click(button('削除'))

      expect(button('削除する')).toBeInTheDocument()
      expect(button('キャンセル')).toBeInTheDocument()
      expect(api.fetch).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('確認で「キャンセル」を押すと、API を呼ばずに編集の表示に戻る', async () => {
      const { user, onClose } = renderSheet(readingEntry())

      await user.click(button('削除'))
      await user.click(button('キャンセル'))

      expect(screen.queryByRole('button', { name: '削除する' })).not.toBeInTheDocument()
      expect(button('保存')).toBeEnabled()
      expect(button('削除')).toBeEnabled()
      expect(api.fetch).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('確認で「削除する」を押すと、本文なしの DELETE /api/entries/:id を呼び、204 で onChanged と onClose を呼ぶ', async () => {
      const record = readingEntry()
      replyNoContent(deleteKey(record))
      const { user, onChanged, onClose } = renderSheet(record)

      await user.click(button('削除'))
      await user.click(button('削除する'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(api.calls(deleteKey(record))).toStrictEqual([undefined])
      expect(api.fetch).toHaveBeenCalledTimes(1)
    })
    it('進行中の記録も削除できる', async () => {
      const record = entry(1, iso(PAST, '09:00'), null)
      replyNoContent(deleteKey(record))
      const { user, onChanged, onClose } = renderSheet(record)

      await user.click(button('削除'))
      await user.click(button('削除する'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(api.calls(deleteKey(record))).toHaveLength(1)
    })
    it('削除に失敗したら、エラーメッセージを表示し、シートは開いたままになる', async () => {
      const record = readingEntry()
      replyError(deleteKey(record), 500, { code: 'INTERNAL_ERROR', message: '削除に失敗しました' })
      const { user, onChanged, onClose } = renderSheet(record)

      await user.click(button('削除'))
      await user.click(button('削除する'))

      expect(await screen.findByRole('alert')).toHaveTextContent('削除に失敗しました')
      expect(sheet()).toBeInTheDocument()
      expect(button('閉じる')).toBeEnabled()
      expect(onChanged).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('エラーの表示（SPEC 3章、5.7、8.1、10）', () => {
    /** 終了日時を 11:00 に変えて保存する */
    async function saveEnd(user: ReturnType<typeof userEvent.setup>) {
      setDateTime('終了日時', `${PAST}T11:00`)
      await user.click(button('保存'))
    }

    /** シート内の、重なっている記録の行 */
    function conflictRows(): string[] {
      return within(sheet())
        .queryAllByRole('listitem')
        .map((item) => compact(item.textContent))
    }

    it('409 なら、エラーメッセージと、重なっている記録のカテゴリ名・時間帯を、すべてシート内に表示する。入力した値は残り、onClose は呼ばない', async () => {
      const record = readingEntry()
      replyError(patchKey(record), 409, {
        ...OVERLAP,
        conflicts: [
          entry(2, iso(PAST, '10:15'), iso(PAST, '10:45'), { category_id: SLEEP.id }),
          entry(3, iso(PAST, '10:50'), iso(PAST, '12:00'), { category_id: ARCHIVED.id }),
        ],
      })
      const { user, onChanged, onClose } = renderSheet(record)

      await saveEnd(user)

      expect(await screen.findByRole('alert')).toHaveTextContent(OVERLAP.message)
      const rows = conflictRows()
      expect(rows).toHaveLength(2)
      expect(rows[0]).toContain('睡眠')
      expect(rows[0]).toContain('10:15〜10:45')
      expect(rows[1]).toContain('以前の趣味')
      expect(rows[1]).toContain('10:50〜12:00')
      expect(field('終了日時')).toHaveValue(`${PAST}T11:00`)
      expect(field('開始日時')).toHaveValue(`${PAST}T09:00`)
      expect(onChanged).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    })
    it('重なっている記録が対象日の外や進行中なら、時刻は日付付きや「進行中」で表示する', async () => {
      const record = readingEntry()
      replyError(patchKey(record), 409, {
        ...OVERLAP,
        conflicts: [
          entry(2, iso('2026-10-13', '23:00'), iso(PAST, '07:00'), { category_id: SLEEP.id }),
          entry(3, iso(PAST, '23:00'), null),
        ],
      })
      const { user } = renderSheet(record)

      await saveEnd(user)

      await screen.findByRole('alert')
      const rows = conflictRows()
      expect(rows).toHaveLength(2)
      expect(rows[0]).toContain(compact('10/13 23:00〜07:00'))
      expect(rows[1]).toContain('23:00〜進行中')
    })
    it('409 のあとに時刻を直して保存し成功すると、onClose が呼ばれる', async () => {
      const record = readingEntry()
      replyError(patchKey(record), 409, {
        ...OVERLAP,
        conflicts: [entry(2, iso(PAST, '10:30'), iso(PAST, '12:00'))],
      })
      const { user, onChanged, onClose } = renderSheet(record)
      await saveEnd(user)
      await screen.findByRole('alert')

      api.reply(patchKey(record), record)
      setDateTime('終了日時', `${PAST}T10:30`)
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onChanged).toHaveBeenCalledTimes(1)
      const bodies = api.calls(patchKey(record)) as Record<string, unknown>[]
      expect(bodies).toHaveLength(2)
      expectInstant(bodies[1].ended_at, PAST, '10:30')
    })
    it('400 なら、API のメッセージをシート内に表示し、重なっている記録の表示は出さない', async () => {
      const record = readingEntry()
      replyError(patchKey(record), 400, {
        code: 'VALIDATION_ERROR',
        message: '終了日時は開始日時より後にしてください',
      })
      const { user, onClose } = renderSheet(record)

      setDateTime('終了日時', `${PAST}T08:00`)
      await user.click(button('保存'))

      expect(await within(sheet()).findByRole('alert')).toHaveTextContent(
        '終了日時は開始日時より後にしてください',
      )
      expect(conflictRows()).toEqual([])
      expect(onClose).not.toHaveBeenCalled()
    })
    it('通信エラーなら、メッセージを表示し、同じ入力のまま「保存」で再試行できる', async () => {
      const record = readingEntry()
      api.fail(patchKey(record))
      const { user, onClose } = renderSheet(record)

      await saveEnd(user)

      expect(await screen.findByRole('alert')).toHaveTextContent('通信できませんでした')
      expect(field('終了日時')).toHaveValue(`${PAST}T11:00`)
      expect(onClose).not.toHaveBeenCalled()

      api.reply(patchKey(record), record)
      await user.click(button('保存'))

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      const bodies = api.calls(patchKey(record)) as Record<string, unknown>[]
      expect(bodies).toHaveLength(2)
      expect(bodies[1]).toStrictEqual(bodies[0])
      expectInstant(bodies[1].ended_at, PAST, '11:00')
    })
    it('404（すでに削除されている）なら、メッセージを表示して onChanged を呼び、シートは開いたままになる', async () => {
      const record = readingEntry()
      replyError(patchKey(record), 404, { code: 'NOT_FOUND', message: '記録が見つかりません' })
      const { user, onChanged, onClose } = renderSheet(record)

      await saveEnd(user)

      expect(await screen.findByRole('alert')).toHaveTextContent('記録が見つかりません')
      expect(onChanged).toHaveBeenCalledTimes(1)
      expect(onClose).not.toHaveBeenCalled()
      expect(sheet()).toBeInTheDocument()
    })
  })
})
