// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../shared/types'
import {
  apiRequest,
  BAD_SECRETS,
  DB_ERROR,
  installFakeApi,
  INTERNAL_ERROR_BODY,
  muteConsoleError,
  NOW_IN_DB,
  readResponse,
  SUPABASE_ENV_NAMES,
  UNAUTHORIZED_BODY,
  uninstallFakeApi,
} from '../../src/test/apiTestKit'
import {
  AI,
  ARCHIVED,
  entry,
  expectConflict,
  OVERLAP,
  READING,
  STUDY,
  UNKNOWN_ID,
} from '../../src/test/entryFixtures'
import type { FakePostgrest, FakeRequest } from '../../src/test/fakePostgrest'
import { GET, POST } from './index'

// 対象：api/entries/index.ts の GET・POST
// TASK.md T10 完了条件「モックでのテストが通る（期間と重なる記録の抽出条件、重なり時は409で conflicts を返す、…）」
// 共通の準備：T09 と同じ（src/test/apiTestKit.ts で偽の Supabase を差し込み、
// 現在時刻を JST 2026-10-24 12:00 に固定する）。

// 現在時刻は 2026-10-24T03:00:00+00:00
const YESTERDAY = entry(1, '2026-10-23T00:00:00+00:00', '2026-10-23T01:00:00+00:00')
const MORNING = entry(2, '2026-10-24T00:00:00+00:00', '2026-10-24T01:00:00+00:00')
const PREVIOUS = entry(3, '2026-10-24T02:00:00+00:00', '2026-10-24T02:50:00+00:00')
const FINISHED = [YESTERDAY, MORNING, PREVIOUS]

const INSERT: FakeRequest = { method: 'POST', table: 'time_entries' }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

let db: FakePostgrest

function install(time_entries: TimeEntry[] = FINISHED): FakePostgrest {
  return installFakeApi({
    categories: [READING, ARCHIVED, STUDY],
    study_topics: [AI],
    time_entries,
  })
}

beforeEach(() => {
  db = install()
})

afterEach(() => {
  uninstallFakeApi(db)
})

/** JST 2026-10-24 の1日 */
const FROM = '2026-10-24T00:00:00+09:00'
const TO = '2026-10-25T00:00:00+09:00'
// 上の期間は 2026-10-23T15:00:00Z 〜 2026-10-24T15:00:00Z

const list = (query: Record<string, string> = { from: FROM, to: TO }) =>
  GET(apiRequest('GET', `/api/entries?${new URLSearchParams(query)}`))

/** `seed` を入れた DB で期間の一覧を取り、200 で `expected` がこの順に返ることを確かめる */
async function expectList(seed: TimeEntry[], expected: TimeEntry[]) {
  db = install(seed)
  expect(await readResponse(await list())).toStrictEqual({ status: 200, body: expected })
}

const post = (json: unknown) => POST(apiRequest('POST', '/api/entries', { json }))

/** JST 08:00〜08:30（どの記録とも重ならない） */
const VALID = {
  category_id: READING.id,
  started_at: '2026-10-24T08:00:00+09:00',
  ended_at: '2026-10-24T08:30:00+09:00',
}

function created(overrides: Partial<TimeEntry> = {}) {
  return {
    id: expect.stringMatching(UUID),
    category_id: READING.id,
    study_topic_id: null,
    started_at: '2026-10-23T23:00:00+00:00',
    ended_at: '2026-10-23T23:30:00+00:00',
    created_at: NOW_IN_DB,
    updated_at: NOW_IN_DB,
    ...overrides,
  }
}

async function expectCreated(res: Response, expected: object, seed: TimeEntry[] = FINISHED) {
  const { status, body } = await readResponse(res)
  expect({ status, body }).toStrictEqual({ status: 201, body: expected })
  expect(db.tables.time_entries).toStrictEqual([...seed, body])
}

async function expectInvalid(res: Response, message: string, label?: string) {
  expect(await readResponse(res), label).toStrictEqual({
    status: 400,
    body: { error: { code: 'VALIDATION_ERROR', message } },
  })
  expect(db.tables.time_entries, label).toStrictEqual(FINISHED)
}

/** 開始・終了（UTC の時刻だけ指定）の記録を追加する */
const postAt = (start: string, end: string) =>
  post({
    category_id: READING.id,
    started_at: `2026-10-24T${start}+00:00`,
    ended_at: `2026-10-24T${end}+00:00`,
  })

describe('GET /api/entries?from=&to=', () => {
  // SPEC 8.2「期間と重なる記録（started_at < to かつ（ended_at > from または進行中））を返す」
  describe('期間と重なる記録の抽出', () => {
    it('期間内の記録を 200 で TimeEntry の全項目の配列として、格納順によらず started_at の昇順で返す', async () => {
      const a = entry(1, '2026-10-23T16:00:00+00:00', '2026-10-23T17:00:00+00:00')
      const b = entry(2, '2026-10-23T20:00:00+00:00', '2026-10-23T21:00:00+00:00', {
        category_id: STUDY.id,
        study_topic_id: AI.id,
      })
      const c = entry(3, '2026-10-24T01:00:00+00:00', '2026-10-24T02:00:00+00:00')
      await expectList([c, a, b], [a, b, c])
    })
    it('前日の夜から期間の開始（JST 0:00）をまたぐ記録を、切り取らず元の started_at・ended_at のまま含める（SPEC 3章「日付をまたぐ記録」）', async () => {
      const overnight = entry(1, '2026-10-23T14:00:00+00:00', '2026-10-23T22:00:00+00:00')
      await expectList([overnight], [overnight])
    })
    it('期間の終了をまたぐ記録と、期間全体を覆う記録を含める', async () => {
      const crossingEnd = entry(1, '2026-10-24T14:00:00+00:00', '2026-10-24T16:00:00+00:00')
      await expectList([crossingEnd], [crossingEnd])
      const covering = entry(2, '2026-10-23T00:00:00+00:00', '2026-10-25T00:00:00+00:00')
      await expectList([covering], [covering])
    })
    it('ended_at が from ちょうどの記録は含めず、from より1ミリ秒後の記録は含める', async () => {
      const touching = entry(1, '2026-10-23T13:00:00+00:00', '2026-10-23T15:00:00+00:00')
      await expectList([touching], [])
      const over = entry(1, '2026-10-23T13:00:00+00:00', '2026-10-23T15:00:00.001+00:00')
      await expectList([over], [over])
    })
    it('started_at が to ちょうどの記録は含めず、to より1ミリ秒前の記録は含める', async () => {
      const touching = entry(1, '2026-10-24T15:00:00+00:00', '2026-10-24T16:00:00+00:00')
      await expectList([touching], [])
      const inside = entry(1, '2026-10-24T14:59:59.999+00:00', '2026-10-24T16:00:00+00:00')
      await expectList([inside], [inside])
    })
    it('進行中の記録は、from より前に始まっていても started_at が to より前なら含める', async () => {
      const running = entry(1, '2026-10-22T00:00:00+00:00', null)
      await expectList([running], [running])
    })
    it('進行中の記録でも、started_at が to 以降なら含めない', async () => {
      await expectList([entry(1, '2026-10-24T15:00:00+00:00', null)], [])
      await expectList([entry(1, '2026-10-24T16:00:00+00:00', null)], [])
    })
    it('重なる記録がなければ 200 で空の配列を返す', async () => {
      await expectList([YESTERDAY], [])
      await expectList([], [])
    })
    it('from・to は、JST のオフセット付き（URL エンコードした +09:00）でも同じ瞬間の Z 表記でも、同じ結果になる', async () => {
      const expected = { status: 200, body: [MORNING, PREVIOUS] }
      expect(await readResponse(await list({ from: FROM, to: TO }))).toStrictEqual(expected)
      const utc = await list({ from: '2026-10-23T15:00:00Z', to: '2026-10-24T15:00:00Z' })
      expect(await readResponse(utc)).toStrictEqual(expected)
    })
    it('偽 DB が1回の応答を1000件で打ち切っても（Supabase の取得上限と同じ）、期間内の1001件をすべて昇順で返す（SPEC 5.6 は全期間の集計に使う）', async () => {
      // 期間内に1分ずつ1001件
      const base = Date.parse('2026-10-23T15:00:00Z')
      const iso = (minute: number) =>
        new Date(base + minute * 60_000).toISOString().replace('.000Z', '+00:00')
      const many = Array.from({ length: 1001 }, (_, i) => entry(i + 1, iso(i), iso(i + 1)))
      await expectList(many.toReversed(), many)
    })
  })

  // SPEC 8.1「400：入力値の不正」「日時は ISO 8601」
  describe('期間の指定の不正', () => {
    it('from が省略・空文字・日付のみ・タイムゾーンのない日時・実在しない日付なら 400 VALIDATION_ERROR「期間の開始が正しくありません」', async () => {
      for (const from of [
        undefined,
        '',
        '2026-10-24',
        '2026-10-24T00:00:00',
        '2026-02-30T00:00:00Z',
      ]) {
        const res = await list(from === undefined ? { to: TO } : { from, to: TO })
        expect(await readResponse(res), String(from)).toStrictEqual({
          status: 400,
          body: { error: { code: 'VALIDATION_ERROR', message: '期間の開始が正しくありません' } },
        })
      }
    })
    it('to が省略・空文字・日付のみ・タイムゾーンのない日時・実在しない日付なら 400 VALIDATION_ERROR「期間の終了が正しくありません」', async () => {
      for (const to of [
        undefined,
        '',
        '2026-10-25',
        '2026-10-25T00:00:00',
        '2026-11-31T00:00:00Z',
      ]) {
        const res = await list(to === undefined ? { from: FROM } : { from: FROM, to })
        expect(await readResponse(res), String(to)).toStrictEqual({
          status: 400,
          body: { error: { code: 'VALIDATION_ERROR', message: '期間の終了が正しくありません' } },
        })
      }
    })
    it('to が from と同じ瞬間（+09:00 と Z の表記違いを含む）、または from より前なら 400 VALIDATION_ERROR「期間の終了は開始より後にしてください」', async () => {
      // 1つ目と2つ目は from と同じ瞬間（同じ表記と、Z の表記）
      for (const to of [FROM, '2026-10-23T15:00:00Z', '2026-10-23T23:59:59+09:00']) {
        expect(await readResponse(await list({ from: FROM, to })), to).toStrictEqual({
          status: 400,
          body: {
            error: { code: 'VALIDATION_ERROR', message: '期間の終了は開始より後にしてください' },
          },
        })
      }
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら、from・to が不正でも 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await GET(apiRequest('GET', '/api/entries?from=x', { secret }))
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('記録の取得で DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めない', async () => {
      const consoleError = muteConsoleError()
      db.failOn({ method: 'GET', table: 'time_entries' }, DB_ERROR)
      expect(await readResponse(await list())).toStrictEqual({
        status: 500,
        body: INTERNAL_ERROR_BODY,
      })
      expect(consoleError).toHaveBeenCalled()
    })
    it('1000件を超える取得で2回目の取得が DB エラーになったら、途中までの記録を返さず 500 INTERNAL_ERROR を返す', async () => {
      const consoleError = muteConsoleError()
      const base = Date.parse('2026-10-23T15:00:00Z')
      const iso = (minute: number) => new Date(base + minute * 60_000).toISOString()
      db = install(Array.from({ length: 1001 }, (_, i) => entry(i + 1, iso(i), iso(i + 1))))
      const get: FakeRequest = { method: 'GET', table: 'time_entries' }
      // 1回目の取得は通し、2回目だけを失敗させる
      db.before(get, () => db.before(get, () => db.failOn(get, DB_ERROR)))
      expect(await readResponse(await list())).toStrictEqual({
        status: 500,
        body: INTERNAL_ERROR_BODY,
      })
      expect(db.requests).toStrictEqual([get, get])
      expect(consoleError).toHaveBeenCalled()
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = install()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        expect(await readResponse(await list())).toStrictEqual({
          status: 500,
          body: INTERNAL_ERROR_BODY,
        })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})

describe('POST /api/entries', () => {
  // SPEC 8.2「記録の追加：{ category_id, study_topic_id?, started_at, ended_at }」
  describe('追加', () => {
    it('201 で作成した TimeEntry の全項目を返し、DB に同じ1件が追加される。JST のオフセット付きの日時は同じ瞬間で保存する', async () => {
      await expectCreated(await post(VALID), created())
    })
    it('自己学習は study_topic_id を指定すると、その学習内容を持つ記録が作られる（SPEC 4.4）', async () => {
      const res = await post({ ...VALID, category_id: STUDY.id, study_topic_id: AI.id })
      await expectCreated(res, created({ category_id: STUDY.id, study_topic_id: AI.id }))
    })
    it('日付（JST 0:00）をまたぐ記録は、分割せず1件で保存する（SPEC 3章）', async () => {
      const res = await post({
        category_id: READING.id,
        started_at: '2026-10-21T23:00:00+09:00',
        ended_at: '2026-10-22T07:00:00+09:00',
      })
      await expectCreated(
        res,
        created({ started_at: '2026-10-21T14:00:00+00:00', ended_at: '2026-10-21T22:00:00+00:00' }),
      )
    })
    it('過去の日付の記録を追加できる（SPEC 3章「編集範囲」）', async () => {
      const res = await post({
        category_id: READING.id,
        started_at: '2025-01-05T10:00:00+09:00',
        ended_at: '2025-01-05T11:00:00+09:00',
      })
      await expectCreated(
        res,
        created({ started_at: '2025-01-05T01:00:00+00:00', ended_at: '2025-01-05T02:00:00+00:00' }),
      )
    })
    it('ended_at が現在時刻より後でも 201（T07 の入力チェックに合わせる）', async () => {
      const res = await postAt('02:55:00', '04:00:00')
      await expectCreated(
        res,
        created({ started_at: '2026-10-24T02:55:00+00:00', ended_at: '2026-10-24T04:00:00+00:00' }),
      )
    })
    it('アーカイブ済みのカテゴリでも 201（SPEC 4.3 は選択肢の非表示だけを定めている）', async () => {
      const res = await post({ ...VALID, category_id: ARCHIVED.id })
      await expectCreated(res, created({ category_id: ARCHIVED.id }))
    })
    it('本文の id・created_at・updated_at は無視し、DB が決めた値で保存する', async () => {
      const res = await post({
        ...VALID,
        id: UNKNOWN_ID,
        created_at: '2020-01-01T00:00:00+00:00',
        updated_at: '2020-01-01T00:00:00+00:00',
      })
      await expectCreated(res, created())
      expect(db.tables.time_entries.at(-1)?.id).not.toBe(UNKNOWN_ID)
    })
  })

  // SPEC 3章、7.2、8.1「400：入力値の不正（終了が開始より前、学習内容の未指定など）」
  describe('入力の不正', () => {
    it('本文が空、または JSON として読めなければ 400「リクエストの本文が JSON として正しくありません」で、記録を追加しない', async () => {
      for (const rawBody of ['', '{ "category_id": ']) {
        const res = await POST(apiRequest('POST', '/api/entries', { rawBody }))
        await expectInvalid(res, 'リクエストの本文が JSON として正しくありません', rawBody)
      }
    })
    it('本文がオブジェクトでない（null、配列、文字列、数値）なら 400「入力の形式が正しくありません」', async () => {
      for (const body of [null, [VALID], 'text', 1]) {
        await expectInvalid(await post(body), '入力の形式が正しくありません', JSON.stringify(body))
      }
    })
    it('category_id が省略・null・uuid 形式でないなら 400「カテゴリを指定してください」、存在しない uuid なら 400「カテゴリが見つかりません」', async () => {
      for (const category_id of [undefined, null, 'not-a-uuid']) {
        const res = await post({ ...VALID, category_id })
        await expectInvalid(res, 'カテゴリを指定してください', String(category_id))
      }
      await expectInvalid(
        await post({ ...VALID, category_id: UNKNOWN_ID }),
        'カテゴリが見つかりません',
      )
    })
    it('started_at が省略・null・タイムゾーンのない日時なら、現在時刻で補わずに 400「開始日時が正しくありません」', async () => {
      for (const started_at of [undefined, null, '2026-10-24T08:00:00']) {
        const res = await post({ ...VALID, started_at })
        await expectInvalid(res, '開始日時が正しくありません', String(started_at))
      }
    })
    it('ended_at が省略・null なら、進行中の記録を作らずに 400「終了日時が正しくありません」', async () => {
      for (const ended_at of [undefined, null]) {
        const res = await post({ ...VALID, ended_at })
        await expectInvalid(res, '終了日時が正しくありません', String(ended_at))
      }
    })
    it('started_at が現在時刻より後なら 400「開始日時に未来の時刻は指定できません」', async () => {
      const res = await postAt('03:00:00.001', '04:00:00')
      await expectInvalid(res, '開始日時に未来の時刻は指定できません')
    })
    it('ended_at が started_at と同じ、または前なら 400「終了日時は開始日時より後にしてください」', async () => {
      for (const ended_at of [VALID.started_at, '2026-10-24T07:59:00+09:00']) {
        const res = await post({ ...VALID, ended_at })
        await expectInvalid(res, '終了日時は開始日時より後にしてください', ended_at)
      }
    })
    it('自己学習で study_topic_id が省略・null・空文字なら 400「学習内容を選択してください」', async () => {
      for (const study_topic_id of [undefined, null, '']) {
        const res = await post({ ...VALID, category_id: STUDY.id, study_topic_id })
        await expectInvalid(res, '学習内容を選択してください', String(study_topic_id))
      }
    })
    it('学習内容が不要なカテゴリに study_topic_id を指定すると 400「このカテゴリには学習内容を指定できません」', async () => {
      const res = await post({ ...VALID, study_topic_id: AI.id })
      await expectInvalid(res, 'このカテゴリには学習内容を指定できません')
    })
    it('自己学習の study_topic_id が uuid 形式でなければ 400「学習内容が正しくありません」、存在しない uuid なら 400「学習内容が見つかりません」', async () => {
      const study = { ...VALID, category_id: STUDY.id }
      const malformed = await post({ ...study, study_topic_id: 'not-a-uuid' })
      await expectInvalid(malformed, '学習内容が正しくありません')
      const unknown = await post({ ...study, study_topic_id: UNKNOWN_ID })
      await expectInvalid(unknown, '学習内容が見つかりません')
    })
  })

  // SPEC 3章「時間の重なり」、8.1「409：時間が重なる（重なっている記録をレスポンスに含める）」
  describe('時間の重なり', () => {
    it('既存の記録と一部が重なると 409 OVERLAP「他の記録と時間が重なっています」を返し、conflicts は重なる記録の全項目。記録は追加しない', async () => {
      await expectConflict(await postAt('00:30:00', '01:30:00'), OVERLAP, [MORNING])
      expect(db.tables.time_entries).toStrictEqual(FINISHED)
    })
    it('複数の記録にまたがる場合、conflicts に重なる記録すべてを含め、重ならない記録は含めない', async () => {
      await expectConflict(await postAt('00:30:00', '02:10:00'), OVERLAP, [MORNING, PREVIOUS])
      expect(db.tables.time_entries).toStrictEqual(FINISHED)
    })
    it('既存の記録を内側に含む場合も、既存の記録の内側に収まる場合も 409 OVERLAP', async () => {
      await expectConflict(await postAt('01:50:00', '02:55:00'), OVERLAP, [PREVIOUS])
      await expectConflict(await postAt('00:10:00', '00:20:00'), OVERLAP, [MORNING])
      expect(db.tables.time_entries).toStrictEqual(FINISHED)
    })
    it('前の記録の終了と同じ時刻に始まり、次の記録の開始と同じ時刻に終わる記録は 201', async () => {
      await expectCreated(
        await postAt('01:00:00', '02:00:00'),
        created({ started_at: '2026-10-24T01:00:00+00:00', ended_at: '2026-10-24T02:00:00+00:00' }),
      )
    })
    it('進行中の記録の開始より後にかかると 409 OVERLAP で、conflicts は進行中の記録', async () => {
      const running = entry(4, '2026-10-24T02:55:00+00:00', null)
      db = install([...FINISHED, running])
      await expectConflict(await postAt('02:58:00', '02:59:00'), OVERLAP, [running])
      expect(db.tables.time_entries).toStrictEqual([...FINISHED, running])
    })
    it('進行中の記録があっても、その開始ちょうどに終わる記録は 201', async () => {
      const running = entry(4, '2026-10-24T02:55:00+00:00', null)
      db = install([...FINISHED, running])
      await expectCreated(
        await postAt('02:50:00', '02:55:00'),
        created({ started_at: '2026-10-24T02:50:00+00:00', ended_at: '2026-10-24T02:55:00+00:00' }),
        [...FINISHED, running],
      )
    })
  })

  // SPEC 8.1「ルールは API と DB の二重でチェックする」、7.2
  describe('DB の制約違反', () => {
    it('追加が 23P01 になったら、500 ではなく記録を取り直して 409 OVERLAP を返し、conflicts は取り直した記録のうち重なるもの', async () => {
      const other = entry(5, '2026-10-23T23:10:00+00:00', '2026-10-23T23:20:00+00:00')
      db.before(INSERT, () => db.tables.time_entries.push({ ...other }))
      db.failOn(INSERT, { code: '23P01', message: 'constraint violation' })
      await expectConflict(await post(VALID), OVERLAP, [other])
      expect(db.requests).toContainEqual(INSERT)
      expect(db.tables.time_entries).toStrictEqual([...FINISHED, other])
    })
    it('追加が 23P01 になり、取り直しても重なる記録がなければ、409 OVERLAP を返し、conflicts は省略する', async () => {
      db.failOn(INSERT, { code: '23P01', message: 'constraint violation' })
      await expectConflict(await post(VALID), OVERLAP)
      expect(db.requests).toContainEqual(INSERT)
    })
    it('追加が 23505・23P01 以外のエラー（23514）なら 409 にせず 500 INTERNAL_ERROR を返す', async () => {
      const consoleError = muteConsoleError()
      db.failOn(INSERT, { code: '23514', message: DB_ERROR.message })
      expect(await readResponse(await post(VALID))).toStrictEqual({
        status: 500,
        body: INTERNAL_ERROR_BODY,
      })
      expect(db.requests).toContainEqual(INSERT)
      expect(consoleError).toHaveBeenCalled()
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら、本文が不正でも 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await POST(apiRequest('POST', '/api/entries', { rawBody: '{', secret }))
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('カテゴリの取得・学習内容の取得・記録の取得・記録の追加のどれかで DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めず、記録を追加しない', async () => {
      const consoleError = muteConsoleError()
      const targets: FakeRequest[] = [
        { method: 'GET', table: 'categories' },
        { method: 'GET', table: 'study_topics' },
        { method: 'GET', table: 'time_entries' },
        INSERT,
      ]
      for (const target of targets) {
        const label = `${target.method} ${target.table}`
        db = install()
        db.failOn(target, DB_ERROR)
        consoleError.mockClear()
        const res = await post({ ...VALID, category_id: STUDY.id, study_topic_id: AI.id })
        expect(await readResponse(res), label).toStrictEqual({
          status: 500,
          body: INTERNAL_ERROR_BODY,
        })
        expect(db.requests, label).toContainEqual(target)
        expect(db.tables.time_entries, label).toStrictEqual(FINISHED)
        expect(db.unsupported, label).toStrictEqual([])
        expect(consoleError, label).toHaveBeenCalled()
      }
    })
    it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
      const consoleError = muteConsoleError()
      for (const name of SUPABASE_ENV_NAMES) {
        db = install()
        vi.stubEnv(name, undefined)
        consoleError.mockClear()
        expect(await readResponse(await post(VALID))).toStrictEqual({
          status: 500,
          body: INTERNAL_ERROR_BODY,
        })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})
