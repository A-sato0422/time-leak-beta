// @vitest-environment node
// サーバー側（Vercel Functions）のハンドラーなので、jsdom ではなく Node 環境で動かす
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '../../../shared/types'
import {
  apiRequest,
  BAD_SECRETS,
  DB_ERROR,
  installFakeApi,
  INTERNAL_ERROR_BODY,
  muteConsoleError,
  readResponse,
  SUPABASE_ENV_NAMES,
  UNAUTHORIZED_BODY,
  uninstallFakeApi,
} from '../../../src/test/apiTestKit'
import {
  AI,
  ARCHIVED,
  entry,
  expectConflict,
  OVERLAP,
  READING,
  STOCK,
  STUDY,
  UNKNOWN_ID,
} from '../../../src/test/entryFixtures'
import type { FakePostgrest, FakeRequest } from '../../../src/test/fakePostgrest'
import { DELETE, PATCH } from './index'

// 対象：api/entries/[id]/index.ts の PATCH・DELETE
// TASK.md T10 完了条件「モックでのテストが通る（…重なり時は409で conflicts を返す、存在しないIDは404）」
// 共通の準備：T09 と同じ（src/test/apiTestKit.ts で偽の Supabase を差し込み、
// 現在時刻を JST 2026-10-24 12:00 に固定する）。

// 現在時刻は 2026-10-24T03:00:00+00:00
const STUDIED = entry(5, '2026-10-22T00:00:00+00:00', '2026-10-22T01:00:00+00:00', {
  category_id: STUDY.id,
  study_topic_id: AI.id,
})
const YESTERDAY = entry(1, '2026-10-23T00:00:00+00:00', '2026-10-23T01:00:00+00:00')
/** 主な修正の対象 */
const MORNING = entry(2, '2026-10-24T00:00:00+00:00', '2026-10-24T01:00:00+00:00')
const PREVIOUS = entry(3, '2026-10-24T02:00:00+00:00', '2026-10-24T02:50:00+00:00')
const SEED = [STUDIED, YESTERDAY, MORNING, PREVIOUS]
/** 進行中の記録（`WITH_RUNNING` で使う） */
const RUNNING = entry(4, '2026-10-24T02:30:00+00:00', null)
const WITH_RUNNING = [STUDIED, YESTERDAY, MORNING, RUNNING]

const UPDATE: FakeRequest = { method: 'PATCH', table: 'time_entries' }
const NOT_FOUND = { error: { code: 'NOT_FOUND', message: '記録が見つかりません' } }

let db: FakePostgrest

function install(time_entries: TimeEntry[] = SEED): FakePostgrest {
  return installFakeApi({
    categories: [READING, ARCHIVED, STUDY],
    study_topics: [AI, STOCK],
    time_entries,
  })
}

beforeEach(() => {
  db = install()
})

afterEach(() => {
  uninstallFakeApi(db)
})

const patch = (json: unknown, id: string = MORNING.id) =>
  PATCH(apiRequest('PATCH', `/api/entries/${id}`, { json }))

const remove = (id: string = MORNING.id) => DELETE(apiRequest('DELETE', `/api/entries/${id}`))

/** 200 で `changes` を反映した記録が返り、DB では対象だけがその内容になることを確かめる */
async function expectUpdated(
  res: Response,
  target: TimeEntry,
  changes: Partial<TimeEntry>,
  seed: TimeEntry[] = SEED,
) {
  const updated = { ...target, ...changes }
  expect(await readResponse(res)).toStrictEqual({ status: 200, body: updated })
  expect(db.tables.time_entries).toStrictEqual(
    seed.map((row) => (row.id === target.id ? updated : row)),
  )
}

async function expectInvalid(
  res: Response,
  message: string,
  label?: string,
  seed: TimeEntry[] = SEED,
) {
  expect(await readResponse(res), label).toStrictEqual({
    status: 400,
    body: { error: { code: 'VALIDATION_ERROR', message } },
  })
  expect(db.tables.time_entries, label).toStrictEqual(seed)
}

async function expectNotFound(res: Response, label?: string) {
  expect(await readResponse(res), label).toStrictEqual({ status: 404, body: NOT_FOUND })
  expect(db.tables.time_entries, label).toStrictEqual(SEED)
}

describe('PATCH /api/entries/:id', () => {
  // SPEC 8.2「記録の修正：変更する項目のみ」、5.7「カテゴリ・学習内容・開始日時・終了日時の変更」
  describe('修正', () => {
    it('started_at だけを送ると 200 で更新後の TimeEntry の全項目を返し、ほかの項目と他の記録は変わらない', async () => {
      const res = await patch({ started_at: '2026-10-24T09:10:00+09:00' })
      await expectUpdated(res, MORNING, { started_at: '2026-10-24T00:10:00+00:00' })
    })
    it('ended_at だけを送ると、ended_at だけが変わる', async () => {
      const res = await patch({ ended_at: '2026-10-24T10:30:00+09:00' })
      await expectUpdated(res, MORNING, { ended_at: '2026-10-24T01:30:00+00:00' })
    })
    it('started_at と ended_at を両方送ると、今の ended_at より後の時間帯へ移せる（片方だけなら不正になる値の組でも 200）', async () => {
      const res = await patch({
        started_at: '2026-10-24T01:10:00+00:00',
        ended_at: '2026-10-24T01:40:00+00:00',
      })
      await expectUpdated(res, MORNING, {
        started_at: '2026-10-24T01:10:00+00:00',
        ended_at: '2026-10-24T01:40:00+00:00',
      })
    })
    it('学習内容が不要な別のカテゴリに category_id だけで変更できる', async () => {
      const res = await patch({ category_id: ARCHIVED.id })
      await expectUpdated(res, MORNING, { category_id: ARCHIVED.id })
    })
    it('自己学習の記録は study_topic_id だけで学習内容を変更できる（SPEC 4.4「後から変更できる」）', async () => {
      const res = await patch({ study_topic_id: STOCK.id }, STUDIED.id)
      await expectUpdated(res, STUDIED, { study_topic_id: STOCK.id })
    })
    it('自己学習の記録の日時だけを修正すると、study_topic_id は保たれる', async () => {
      const res = await patch({ ended_at: '2026-10-22T01:30:00+00:00' }, STUDIED.id)
      await expectUpdated(res, STUDIED, { ended_at: '2026-10-22T01:30:00+00:00' })
    })
    it('学習内容が必須のカテゴリへは、category_id と study_topic_id を一緒に送ると変更できる', async () => {
      const res = await patch({ category_id: STUDY.id, study_topic_id: AI.id })
      await expectUpdated(res, MORNING, { category_id: STUDY.id, study_topic_id: AI.id })
    })
    it('学習内容が不要なカテゴリへの変更で study_topic_id を省略すると、study_topic_id は null になる', async () => {
      const res = await patch({ category_id: READING.id }, STUDIED.id)
      await expectUpdated(res, STUDIED, { category_id: READING.id, study_topic_id: null })
    })
    it('学習内容が不要なカテゴリへの変更で study_topic_id に null を指定しても 200', async () => {
      const res = await patch({ category_id: READING.id, study_topic_id: null }, STUDIED.id)
      await expectUpdated(res, STUDIED, { category_id: READING.id, study_topic_id: null })
    })
    it('{} を送ると 200 で今の記録を返し、何も変えない', async () => {
      await expectUpdated(await patch({}), MORNING, {})
    })
    it('本文の id・created_at・updated_at は無視する', async () => {
      const res = await patch({
        id: UNKNOWN_ID,
        created_at: '2020-01-01T00:00:00+00:00',
        updated_at: '2020-01-01T00:00:00+00:00',
      })
      await expectUpdated(res, MORNING, {})
    })
    it('過去の日付の記録を、日付（JST 0:00）をまたぐ時間帯に修正でき、1件のまま保存する（SPEC 3章）', async () => {
      const res = await patch({
        started_at: '2026-10-22T23:00:00+09:00',
        ended_at: '2026-10-23T01:00:00+09:00',
      })
      await expectUpdated(res, MORNING, {
        started_at: '2026-10-22T14:00:00+00:00',
        ended_at: '2026-10-22T16:00:00+00:00',
      })
    })
  })

  // SPEC 3章、7.2、8.1「400」。今の記録に変更する項目を合わせてチェックする
  describe('入力の不正', () => {
    it('本文が空、または JSON として読めなければ 400「リクエストの本文が JSON として正しくありません」で、記録を変えない', async () => {
      for (const rawBody of ['', '{ "started_at": ']) {
        const res = await PATCH(apiRequest('PATCH', `/api/entries/${MORNING.id}`, { rawBody }))
        await expectInvalid(res, 'リクエストの本文が JSON として正しくありません', rawBody)
      }
    })
    it('本文がオブジェクトでない（null、配列、文字列、数値）なら 400「入力の形式が正しくありません」', async () => {
      for (const body of [null, [{}], 'text', 1]) {
        await expectInvalid(await patch(body), '入力の形式が正しくありません', JSON.stringify(body))
      }
    })
    it('category_id が null・uuid 形式でないなら 400「カテゴリを指定してください」、存在しない uuid なら 400「カテゴリが見つかりません」', async () => {
      for (const category_id of [null, 'not-a-uuid']) {
        const res = await patch({ category_id })
        await expectInvalid(res, 'カテゴリを指定してください', String(category_id))
      }
      await expectInvalid(await patch({ category_id: UNKNOWN_ID }), 'カテゴリが見つかりません')
    })
    it('started_at が null・タイムゾーンのない日時なら 400「開始日時が正しくありません」', async () => {
      for (const started_at of [null, '2026-10-24T09:00:00']) {
        const res = await patch({ started_at })
        await expectInvalid(res, '開始日時が正しくありません', String(started_at))
      }
    })
    it('終了した記録の ended_at に null を指定すると、進行中に戻さず 400「終了日時が正しくありません」', async () => {
      await expectInvalid(await patch({ ended_at: null }), '終了日時が正しくありません')
    })
    it('started_at を未来にすると 400「開始日時に未来の時刻は指定できません」', async () => {
      const res = await patch({ started_at: '2026-10-24T03:00:00.001+00:00' })
      await expectInvalid(res, '開始日時に未来の時刻は指定できません')
    })
    it('started_at だけを今の ended_at 以降にする、または ended_at だけを今の started_at 以前にすると、400「終了日時は開始日時より後にしてください」', async () => {
      const message = '終了日時は開始日時より後にしてください'
      await expectInvalid(await patch({ started_at: MORNING.ended_at }), message, 'started_at')
      await expectInvalid(await patch({ ended_at: MORNING.started_at }), message, 'ended_at')
    })
    it('学習内容が必須のカテゴリへの変更で study_topic_id がなければ 400「学習内容を選択してください」', async () => {
      await expectInvalid(await patch({ category_id: STUDY.id }), '学習内容を選択してください')
    })
    it('自己学習の記録の study_topic_id に null を指定すると 400「学習内容を選択してください」', async () => {
      const res = await patch({ study_topic_id: null }, STUDIED.id)
      await expectInvalid(res, '学習内容を選択してください')
    })
    it('自己学習の記録の study_topic_id に空文字を指定すると 400「学習内容を選択してください」', async () => {
      const res = await patch({ study_topic_id: '' }, STUDIED.id)
      await expectInvalid(res, '学習内容を選択してください')
    })
    it('学習内容が不要なカテゴリ（変更後を含む）に study_topic_id を明示的に指定すると 400「このカテゴリには学習内容を指定できません」で、記録を変えない', async () => {
      const message = 'このカテゴリには学習内容を指定できません'
      await expectInvalid(await patch({ study_topic_id: AI.id }), message, '今のカテゴリ')
      const res = await patch({ category_id: READING.id, study_topic_id: AI.id }, STUDIED.id)
      await expectInvalid(res, message, '変更後のカテゴリ')
    })
    it('study_topic_id が uuid 形式でなければ 400「学習内容が正しくありません」、存在しない uuid なら 400「学習内容が見つかりません」', async () => {
      const malformed = await patch({ study_topic_id: 'not-a-uuid' }, STUDIED.id)
      await expectInvalid(malformed, '学習内容が正しくありません')
      const unknown = await patch({ study_topic_id: UNKNOWN_ID }, STUDIED.id)
      await expectInvalid(unknown, '学習内容が見つかりません')
    })
  })

  // SPEC 5.7「進行中の記録は…開始時刻・カテゴリ・学習内容のみ変更できる」
  describe('進行中の記録', () => {
    it('started_at を変更でき、ended_at は null のまま 200', async () => {
      db = install(WITH_RUNNING)
      const res = await patch({ started_at: '2026-10-24T11:00:00+09:00' }, RUNNING.id)
      await expectUpdated(res, RUNNING, { started_at: '2026-10-24T02:00:00+00:00' }, WITH_RUNNING)
    })
    it('category_id と study_topic_id を変更でき、ended_at は null のまま 200', async () => {
      db = install(WITH_RUNNING)
      const res = await patch({ category_id: STUDY.id, study_topic_id: AI.id }, RUNNING.id)
      await expectUpdated(
        res,
        RUNNING,
        { category_id: STUDY.id, study_topic_id: AI.id },
        WITH_RUNNING,
      )
    })
    it('ended_at の指定（日時でも null でも）は 400「進行中の記録の終了日時は指定できません」で、記録を変えない', async () => {
      db = install(WITH_RUNNING)
      for (const ended_at of ['2026-10-24T02:55:00+00:00', null]) {
        const res = await patch({ ended_at }, RUNNING.id)
        const message = '進行中の記録の終了日時は指定できません'
        await expectInvalid(res, message, String(ended_at), WITH_RUNNING)
      }
    })
    it('started_at を前の記録の終了ちょうどにすると 200、それより1ミリ秒前にすると 409 OVERLAP で conflicts は前の記録', async () => {
      db = install(WITH_RUNNING)
      const early = await patch({ started_at: '2026-10-24T00:59:59.999+00:00' }, RUNNING.id)
      await expectConflict(early, OVERLAP, [MORNING])
      expect(db.tables.time_entries).toStrictEqual(WITH_RUNNING)
      const touching = await patch({ started_at: MORNING.ended_at }, RUNNING.id)
      await expectUpdated(
        touching,
        RUNNING,
        { started_at: '2026-10-24T01:00:00+00:00' },
        WITH_RUNNING,
      )
    })
    it('started_at を現在時刻より後にすると 400「開始日時に未来の時刻は指定できません」', async () => {
      db = install(WITH_RUNNING)
      const res = await patch({ started_at: '2026-10-24T03:00:00.001+00:00' }, RUNNING.id)
      await expectInvalid(res, '開始日時に未来の時刻は指定できません', undefined, WITH_RUNNING)
    })
    it('取得の後、更新の前に別の操作で停止されても、ended_at を null に戻さない', async () => {
      db = install(WITH_RUNNING)
      const stoppedAt = '2026-10-24T02:58:00+00:00'
      db.before(UPDATE, () => {
        db.tables.time_entries.find((row) => row.id === RUNNING.id)!.ended_at = stoppedAt
      })
      const res = await patch({ category_id: ARCHIVED.id }, RUNNING.id)
      await expectUpdated(
        res,
        RUNNING,
        { category_id: ARCHIVED.id, ended_at: stoppedAt },
        WITH_RUNNING,
      )
    })
  })

  // SPEC 3章「追加・修正によって他の記録と時間が重なる場合はエラーとし、保存しない」、8.1「409」
  describe('時間の重なり', () => {
    it('ほかの記録と重なる修正は 409 OVERLAP「他の記録と時間が重なっています」を返し、conflicts は重なる記録の全項目。記録を変えない', async () => {
      const res = await patch({ ended_at: '2026-10-24T02:10:00+00:00' })
      await expectConflict(res, OVERLAP, [PREVIOUS])
      expect(db.tables.time_entries).toStrictEqual(SEED)
    })
    it('修正前の自分自身の時間帯と重なる修正は 200（自分は conflicts に含めない）', async () => {
      const changes = {
        started_at: '2026-10-24T00:30:00+00:00',
        ended_at: '2026-10-24T01:30:00+00:00',
      }
      await expectUpdated(await patch(changes), MORNING, changes)
    })
    it('前後の記録と端が接するように修正すると 200', async () => {
      const changes = { started_at: YESTERDAY.ended_at!, ended_at: PREVIOUS.started_at }
      await expectUpdated(await patch(changes), MORNING, changes)
    })
    it('終了した記録の ended_at を進行中の記録の開始より後にすると 409 OVERLAP で、conflicts は進行中の記録', async () => {
      db = install(WITH_RUNNING)
      const res = await patch({ ended_at: '2026-10-24T02:40:00+00:00' })
      await expectConflict(res, OVERLAP, [RUNNING])
      expect(db.tables.time_entries).toStrictEqual(WITH_RUNNING)
    })
  })

  // SPEC 8.1、7.2
  describe('DB の制約違反', () => {
    it('更新が 23P01 になったら、500 ではなく記録を取り直して 409 OVERLAP を返し、conflicts は取り直した記録のうち重なるもの（自分は含めない）', async () => {
      const other = entry(6, '2026-10-24T01:10:00+00:00', '2026-10-24T01:20:00+00:00')
      db.before(UPDATE, () => db.tables.time_entries.push({ ...other }))
      db.failOn(UPDATE, { code: '23P01', message: 'constraint violation' })
      const res = await patch({ ended_at: '2026-10-24T01:30:00+00:00' })
      await expectConflict(res, OVERLAP, [other])
      expect(db.requests).toContainEqual(UPDATE)
      expect(db.tables.time_entries).toStrictEqual([...SEED, other])
    })
    it('更新が 23P01 になり、取り直しても重なる記録がなければ、409 OVERLAP を返し、conflicts は省略する', async () => {
      db.failOn(UPDATE, { code: '23P01', message: 'constraint violation' })
      await expectConflict(await patch({ ended_at: '2026-10-24T01:30:00+00:00' }), OVERLAP)
      expect(db.requests).toContainEqual(UPDATE)
    })
    it('更新が 23505・23P01 以外のエラー（23514）なら 409 にせず 500 INTERNAL_ERROR を返す', async () => {
      const consoleError = muteConsoleError()
      db.failOn(UPDATE, { code: '23514', message: DB_ERROR.message })
      const res = await patch({ ended_at: '2026-10-24T01:30:00+00:00' })
      expect(await readResponse(res)).toStrictEqual({ status: 500, body: INTERNAL_ERROR_BODY })
      expect(db.requests).toContainEqual(UPDATE)
      expect(consoleError).toHaveBeenCalled()
    })
  })

  // TASK.md T10「存在しないIDは404」、SPEC 8.1
  describe('対象がない', () => {
    it('存在しない id なら 404 NOT_FOUND「記録が見つかりません」で、どの記録も変えない', async () => {
      await expectNotFound(await patch({ ended_at: '2026-10-24T01:30:00+00:00' }, UNKNOWN_ID))
    })
    it('id が uuid 形式でなければ、500 ではなく 404 NOT_FOUND を返す', async () => {
      await expectNotFound(await patch({}, 'not-a-uuid'))
    })
    it('取得の後、更新の前に別の操作で削除されたら 404 NOT_FOUND', async () => {
      db.before(UPDATE, () => {
        const index = db.tables.time_entries.findIndex((row) => row.id === MORNING.id)
        db.tables.time_entries.splice(index, 1)
      })
      const res = await patch({ ended_at: '2026-10-24T01:30:00+00:00' })
      expect(await readResponse(res)).toStrictEqual({ status: 404, body: NOT_FOUND })
      expect(db.tables.time_entries).toStrictEqual([STUDIED, YESTERDAY, PREVIOUS])
    })
  })

  // SPEC 8.1
  describe('合言葉と DB の障害', () => {
    it('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない', async () => {
      for (const secret of BAD_SECRETS) {
        const res = await PATCH(
          apiRequest('PATCH', `/api/entries/${MORNING.id}`, { rawBody: '{', secret }),
        )
        expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
      }
      expect(db.requests).toStrictEqual([])
    })
    it('記録の取得・カテゴリの取得・学習内容の取得・重なりの確認・更新のどれかで DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めず、記録を変えない', async () => {
      const consoleError = muteConsoleError()
      const get = (table: string): FakeRequest => ({ method: 'GET', table })
      const failOn = (target: FakeRequest) => () => db.failOn(target, DB_ERROR)
      const cases: [string, () => void][] = [
        ['記録の取得', failOn(get('time_entries'))],
        ['カテゴリの取得', failOn(get('categories'))],
        ['学習内容の取得', failOn(get('study_topics'))],
        // 記録の取得は通し、2回目の time_entries の取得（重なりの確認）だけを失敗させる
        [
          '重なりの確認',
          () =>
            db.before(get('time_entries'), () =>
              db.before(get('time_entries'), failOn(get('time_entries'))),
            ),
        ],
        ['更新', failOn(UPDATE)],
      ]
      for (const [label, arrange] of cases) {
        db = install()
        arrange()
        consoleError.mockClear()
        const res = await patch({ ended_at: '2026-10-22T01:30:00+00:00' }, STUDIED.id)
        expect(await readResponse(res), label).toStrictEqual({
          status: 500,
          body: INTERNAL_ERROR_BODY,
        })
        expect(db.tables.time_entries, label).toStrictEqual(SEED)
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
        expect(await readResponse(await patch({}))).toStrictEqual({
          status: 500,
          body: INTERNAL_ERROR_BODY,
        })
        expect(consoleError).toHaveBeenCalled()
        expect(db.requests).toStrictEqual([])
      }
    })
  })
})

// SPEC 8.2「DELETE /api/entries/:id：記録の削除」、5.7
describe('DELETE /api/entries/:id', () => {
  it('204 を本文なしで返し、指定した記録だけを削除する', async () => {
    const res = await remove()
    expect({ status: res.status, body: await res.text() }).toStrictEqual({ status: 204, body: '' })
    expect(db.tables.time_entries).toStrictEqual([STUDIED, YESTERDAY, PREVIOUS])
  })
  it('進行中の記録も削除できる', async () => {
    db = install(WITH_RUNNING)
    expect((await remove(RUNNING.id)).status).toBe(204)
    expect(db.tables.time_entries).toStrictEqual([STUDIED, YESTERDAY, MORNING])
  })
  it('存在しない id なら 404 NOT_FOUND「記録が見つかりません」で、どの記録も削除しない', async () => {
    await expectNotFound(await remove(UNKNOWN_ID))
  })
  it('同じ id をもう一度削除すると 404 NOT_FOUND', async () => {
    expect((await remove()).status).toBe(204)
    expect(await readResponse(await remove())).toStrictEqual({ status: 404, body: NOT_FOUND })
    expect(db.tables.time_entries).toStrictEqual([STUDIED, YESTERDAY, PREVIOUS])
  })
  it('id が uuid 形式でなければ、500 ではなく 404 NOT_FOUND を返し、どの記録も削除しない', async () => {
    await expectNotFound(await remove('not-a-uuid'))
  })
  it('合言葉が不正または未指定なら 401 UNAUTHORIZED を返し、DB に触れない', async () => {
    for (const secret of BAD_SECRETS) {
      const res = await DELETE(apiRequest('DELETE', `/api/entries/${MORNING.id}`, { secret }))
      expect(await readResponse(res)).toStrictEqual({ status: 401, body: UNAUTHORIZED_BODY })
    }
    expect(db.requests).toStrictEqual([])
  })
  it('削除で DB がエラーを返したら 500 INTERNAL_ERROR を返し、本文に DB のメッセージを含めず、記録を残す', async () => {
    const consoleError = muteConsoleError()
    const target: FakeRequest = { method: 'DELETE', table: 'time_entries' }
    db.failOn(target, DB_ERROR)
    expect(await readResponse(await remove())).toStrictEqual({
      status: 500,
      body: INTERNAL_ERROR_BODY,
    })
    expect(db.requests).toContainEqual(target)
    expect(db.tables.time_entries).toStrictEqual(SEED)
    expect(consoleError).toHaveBeenCalled()
  })
  it('SUPABASE_URL または SUPABASE_SECRET_KEY が未設定なら、例外を投げずに 500 INTERNAL_ERROR の固定の本文を返す', async () => {
    const consoleError = muteConsoleError()
    for (const name of SUPABASE_ENV_NAMES) {
      db = install()
      vi.stubEnv(name, undefined)
      consoleError.mockClear()
      expect(await readResponse(await remove())).toStrictEqual({
        status: 500,
        body: INTERNAL_ERROR_BODY,
      })
      expect(consoleError).toHaveBeenCalled()
      expect(db.requests).toStrictEqual([])
    }
  })
})
