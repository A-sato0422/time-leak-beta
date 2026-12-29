// @vitest-environment node
// サーバー側の共通処理なので、jsdom ではなく Node 環境で動かす
import { describe, expect, it } from 'vitest'
import { ALREADY_RUNNING, entry, expectConflict, OVERLAP } from '../src/test/entryFixtures'
import { findConflict, violationResponse } from './entries'

// 対象：server/entries.ts の findConflict・violationResponse（T09 で実装済み）
// SPEC 3章「同時進行」「時間の重なり」、7.2「制約」、8.1「409」

const FIRST = entry(1, '2026-10-24T00:00:00+00:00', '2026-10-24T01:00:00+00:00')
const SECOND = entry(2, '2026-10-24T02:00:00+00:00', '2026-10-24T03:00:00+00:00')
const RUNNING = entry(3, '2026-10-24T04:00:00+00:00', null)

const target = (started_at: string, ended_at: string | null, id?: string) => ({
  id,
  started_at: `2026-10-24T${started_at}+00:00`,
  ended_at: ended_at === null ? null : `2026-10-24T${ended_at}+00:00`,
})

describe('findConflict', () => {
  it('記録がなければ null', async () => {
    expect(findConflict(target('00:00:00', '01:00:00'), [])).toBeNull()
    expect(findConflict(target('00:00:00', null), [])).toBeNull()
  })
  it('重ならない記録と端が接する記録だけなら null', async () => {
    expect(findConflict(target('01:00:00', '02:00:00'), [FIRST, SECOND, RUNNING])).toBeNull()
  })
  it('重なる記録があれば 409 OVERLAP「他の記録と時間が重なっています」で、conflicts は重なる記録だけ', async () => {
    const res = findConflict(target('00:30:00', '01:30:00'), [FIRST, SECOND])
    await expectConflict(res!, OVERLAP, [FIRST])
  })
  it('target が進行中で、別の進行中の記録があれば、ほかに重なる記録があっても 409 ALREADY_RUNNING「すでに進行中の記録があります」で、conflicts は進行中の記録だけ', async () => {
    const res = findConflict(target('00:30:00', null), [FIRST, SECOND, RUNNING])
    await expectConflict(res!, ALREADY_RUNNING, [RUNNING])
  })
  it('target が進行中で、進行中の記録がなく、終了した記録と重なれば 409 OVERLAP', async () => {
    const res = findConflict(target('00:30:00', null), [FIRST])
    await expectConflict(res!, OVERLAP, [FIRST])
  })
  it('target が終了した記録で、進行中の記録と重なれば、ALREADY_RUNNING ではなく 409 OVERLAP で、conflicts は進行中の記録', async () => {
    const res = findConflict(target('04:30:00', '05:00:00'), [FIRST, RUNNING])
    await expectConflict(res!, OVERLAP, [RUNNING])
  })
  it('target と同じ id の記録は、進行中でも重なりとみなさず null', async () => {
    expect(findConflict(target('04:00:00', null, RUNNING.id), [RUNNING])).toBeNull()
  })
})

describe('violationResponse', () => {
  it('23505 で、取り直した記録に進行中の記録があれば 409 ALREADY_RUNNING で、conflicts はその記録', async () => {
    const res = violationResponse('23505', target('05:00:00', null), [FIRST, RUNNING])
    await expectConflict(res, ALREADY_RUNNING, [RUNNING])
  })
  it('23505 で、取り直した記録に重なるものがなければ 409 ALREADY_RUNNING で、conflicts のキーを含めない', async () => {
    const res = violationResponse('23505', target('05:00:00', null), [FIRST])
    await expectConflict(res, ALREADY_RUNNING)
  })
  it('23505 で、取り直した記録に進行中の記録はなく重なる記録だけがあれば 409 OVERLAP で、conflicts は重なる記録', async () => {
    const res = violationResponse('23505', target('00:30:00', null), [FIRST])
    await expectConflict(res, OVERLAP, [FIRST])
  })
  it('23P01 で、取り直した記録に重なるものがあれば 409 OVERLAP で、conflicts は重なる記録（target と同じ id は含めない）', async () => {
    const res = violationResponse('23P01', target('00:30:00', '01:30:00', SECOND.id), [
      FIRST,
      SECOND,
    ])
    await expectConflict(res, OVERLAP, [FIRST])
  })
  it('23P01 で、target と取り直した記録の両方が進行中なら 409 ALREADY_RUNNING', async () => {
    const res = violationResponse('23P01', target('05:00:00', null), [RUNNING])
    await expectConflict(res, ALREADY_RUNNING, [RUNNING])
  })
  it('23P01 で、取り直した記録に重なるものがなければ 409 OVERLAP で、conflicts のキーを含めない', async () => {
    const res = violationResponse('23P01', target('01:00:00', '02:00:00'), [FIRST, SECOND])
    await expectConflict(res, OVERLAP)
  })
})
