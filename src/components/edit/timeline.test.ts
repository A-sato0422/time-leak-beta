import { describe, expect, it } from 'vitest'
import type { TimeEntry } from '../../../shared/types'
import { AI, ARCHIVED, READING, STOCK, STUDY, entry } from '../../test/entryFixtures'
import { buildTimeline, formatRowTime, type TimelineRow } from './timeline'

// テスト対象：src/components/edit/timeline.ts（buildTimeline、formatRowTime）
// タイムゾーンは JST。現在時刻は引数 now で固定する（SPEC 3章、11.7）

/** 過去の日 */
const PAST = '2026-10-14'
const TODAY = '2026-10-18'
// 2026-10-18（日）12:00 JST
const NOW = at(TODAY, '12:00')

/** JST の日時。`time` は 'HH:MM'、'HH:MM:SS'、'HH:MM:SS.sss' */
function at(date: string, time: string): Date {
  return new Date(`${date}T${time.length === 5 ? `${time}:00` : time}+09:00`)
}

/** JST の日時を API の形式（オフセット付きの ISO 8601）にする */
function iso(date: string, time: string): string {
  return `${date}T${time.length === 5 ? `${time}:00` : time}+09:00`
}

/** 過去の日の中で始まって終わる記録 */
function pastEntry(no: number, start: string, end: string): TimeEntry {
  return entry(no, iso(PAST, start), iso(PAST, end))
}

function build(date: string, entries: TimeEntry[], now: Date = NOW): TimelineRow[] {
  return buildTimeline({
    date,
    entries,
    categories: [STUDY, READING, ARCHIVED],
    studyTopics: [AI, STOCK],
    now,
  })
}

/** 読書の記録の行 */
function row(record: TimeEntry): TimelineRow {
  return { type: 'entry', entry: record, category: READING, topic: null }
}

function gap(start: Date, end: Date): TimelineRow {
  return { type: 'gap', start, end }
}

/** `date` の 0:00 〜 翌日の 0:00 の端 */
const PAST_START = at(PAST, '00:00')
const PAST_END = at('2026-10-15', '00:00')

describe('buildTimeline', () => {
  describe('並び順（SPEC 5.7「時系列で一覧表示する」、TASK.md T25）', () => {
    it('順不同で渡した記録を、開始の早い順に並べる', () => {
      const a = pastEntry(1, '09:00', '10:00')
      const b = pastEntry(2, '12:00', '13:00')
      const c = pastEntry(3, '18:00', '19:00')
      const rows = build(PAST, [c, a, b])
      expect(rows.flatMap((r) => (r.type === 'entry' ? [r.entry.id] : []))).toStrictEqual([
        a.id,
        b.id,
        c.id,
      ])
    })
    it('オフセットの表記が違う記録（+00:00 と +09:00）は、文字列ではなく瞬間の順に並べる', () => {
      // 10:00+00:00 は JST の 19:00。文字列の順では 12:00+09:00 より前になる
      const later = entry(1, '2026-10-14T10:00:00+00:00', '2026-10-14T11:00:00+00:00')
      const earlier = pastEntry(2, '12:00', '13:00')
      expect(build(PAST, [later, earlier])).toStrictEqual([
        gap(PAST_START, at(PAST, '12:00')),
        row(earlier),
        gap(at(PAST, '13:00'), at(PAST, '19:00')),
        row(later),
        gap(at(PAST, '20:00'), PAST_END),
      ])
    })
  })

  describe('未記録の行（SPEC 5.7「未記録時間も行として表示する」、6「未記録」）', () => {
    it('記録と記録のあいだに、前の記録の終了から次の記録の開始までの未記録の行を挟む', () => {
      const a = pastEntry(1, '00:00', '09:00')
      const b = entry(2, iso(PAST, '10:30'), iso('2026-10-15', '00:00'))
      expect(build(PAST, [a, b])).toStrictEqual([
        row(a),
        gap(at(PAST, '09:00'), at(PAST, '10:30')),
        row(b),
      ])
    })
    it('過去の日は、最初の記録の前（0:00 から）と最後の記録の後（翌 0:00 まで）にも未記録の行を置く', () => {
      const a = pastEntry(1, '09:00', '10:00')
      expect(build(PAST, [a])).toStrictEqual([
        gap(PAST_START, at(PAST, '09:00')),
        row(a),
        gap(at(PAST, '10:00'), PAST_END),
      ])
    })
    it('端が接する記録のあいだには、未記録の行を置かない', () => {
      const a = pastEntry(1, '09:00', '10:00')
      const b = pastEntry(2, '10:00', '11:00')
      expect(build(PAST, [a, b])).toStrictEqual([
        gap(PAST_START, at(PAST, '09:00')),
        row(a),
        row(b),
        gap(at(PAST, '11:00'), PAST_END),
      ])
    })
    it('1分未満の未記録は行にせず、ちょうど1分の未記録は行にする', () => {
      const a = pastEntry(1, '09:00', '10:00')
      // a との間は 59.999 秒
      const b = pastEntry(2, '10:00:59.999', '11:00')
      // b との間はちょうど1分
      const c = pastEntry(3, '11:01', '12:00')
      expect(build(PAST, [a, b, c])).toStrictEqual([
        gap(PAST_START, at(PAST, '09:00')),
        row(a),
        row(b),
        gap(at(PAST, '11:00'), at(PAST, '11:01')),
        row(c),
        gap(at(PAST, '12:00'), PAST_END),
      ])
    })
    it('過去の日に記録がなければ、0:00 〜 翌 0:00 の未記録の行だけを返す', () => {
      expect(build(PAST, [])).toStrictEqual([gap(PAST_START, PAST_END)])
    })
    it('今日は、最後の記録の後の未記録を現在時刻までにする', () => {
      const a = entry(1, iso(TODAY, '09:00'), iso(TODAY, '10:30'))
      expect(build(TODAY, [a])).toStrictEqual([
        gap(at(TODAY, '00:00'), at(TODAY, '09:00')),
        row(a),
        gap(at(TODAY, '10:30'), NOW),
      ])
    })
    it('今日に記録がなければ、0:00 〜 現在時刻の未記録の行だけを返す', () => {
      expect(build(TODAY, [])).toStrictEqual([gap(at(TODAY, '00:00'), NOW)])
    })
    it('今日の 0:00 ちょうどで記録がなければ、空配列を返す', () => {
      expect(build(TODAY, [], at(TODAY, '00:00'))).toStrictEqual([])
    })
    it('未来の日に記録がなければ、空配列を返す', () => {
      expect(build('2026-10-19', [])).toStrictEqual([])
    })
    it('終了が現在時刻より後の記録があるとき、その記録を表示し、後ろに未記録の行を置かない', () => {
      const a = entry(1, iso(TODAY, '11:00'), iso(TODAY, '13:00'))
      expect(build(TODAY, [a])).toStrictEqual([gap(at(TODAY, '00:00'), at(TODAY, '11:00')), row(a)])
    })
  })

  describe('日付をまたぐ記録（SPEC 3章、6、TASK.md T25）', () => {
    it('前日から続く記録を最初の行にし、entry は切り取らず、未記録の行はその終了から始める', () => {
      const a = entry(1, iso('2026-10-13', '23:00'), iso(PAST, '07:00'))
      expect(build(PAST, [a])).toStrictEqual([row(a), gap(at(PAST, '07:00'), PAST_END)])
    })
    it('翌日へ続く記録を最後の行にし、entry は切り取らず、未記録の行はその開始で終わる', () => {
      const a = entry(1, iso(PAST, '23:00'), iso('2026-10-15', '07:00'))
      expect(build(PAST, [a])).toStrictEqual([gap(PAST_START, at(PAST, '23:00')), row(a)])
    })
    it('対象日をすべて覆う記録があれば、その記録の行だけを返す', () => {
      const a = entry(1, iso('2026-10-13', '23:00'), iso('2026-10-15', '01:00'))
      expect(build(PAST, [a])).toStrictEqual([row(a)])
    })
    it('前日の終わり（対象日の 0:00）に終わる記録と、翌日の 0:00 に始まる記録は含めない', () => {
      const before = entry(1, iso('2026-10-13', '23:00'), iso(PAST, '00:00'))
      const after = entry(2, iso('2026-10-15', '00:00'), iso('2026-10-15', '01:00'))
      expect(build(PAST, [before, after])).toStrictEqual([gap(PAST_START, PAST_END)])
    })
  })

  describe('進行中の記録（SPEC 5.7、6「進行中の記録」）', () => {
    it('今日の進行中の記録を行にし、後ろに未記録の行を置かない', () => {
      const a = entry(1, iso(TODAY, '09:00'), null)
      expect(build(TODAY, [a])).toStrictEqual([gap(at(TODAY, '00:00'), at(TODAY, '09:00')), row(a)])
    })
    it('前日に始まった進行中の記録は、今日の最初の行になる', () => {
      const a = entry(1, iso('2026-10-17', '23:00'), null)
      expect(build(TODAY, [a])).toStrictEqual([row(a)])
    })
    it('前日に始まった進行中の記録は、開始した日の一覧でも行になる', () => {
      const a = entry(1, iso('2026-10-17', '23:00'), null)
      expect(build('2026-10-17', [a])).toStrictEqual([
        gap(at('2026-10-17', '00:00'), at('2026-10-17', '23:00')),
        row(a),
      ])
    })
    it('開始が現在時刻より少し後の進行中の記録（端末の時計の遅れ）も行にし、前の未記録は現在時刻までにする', () => {
      const a = entry(1, iso(TODAY, '12:00:30'), null)
      expect(build(TODAY, [a])).toStrictEqual([gap(at(TODAY, '00:00'), NOW), row(a)])
    })
    it('未来の日には、進行中の記録を含めない', () => {
      const a = entry(1, iso(TODAY, '09:00'), null)
      expect(build('2026-10-19', [a])).toStrictEqual([])
    })
  })

  describe('カテゴリと学習内容（SPEC 4.3、4.4、7.2）', () => {
    it('アーカイブ済みカテゴリの記録にも、そのカテゴリを入れる', () => {
      const a = entry(1, iso(PAST, '00:00'), iso('2026-10-15', '00:00'), {
        category_id: ARCHIVED.id,
      })
      expect(build(PAST, [a])).toStrictEqual([
        { type: 'entry', entry: a, category: ARCHIVED, topic: null },
      ])
    })
    it('requires_topic のカテゴリの記録には学習内容を入れ、それ以外の記録の topic は null にする', () => {
      const study = entry(1, iso(PAST, '00:00'), iso(PAST, '12:00'), {
        category_id: STUDY.id,
        study_topic_id: AI.id,
      })
      // カテゴリの設定を DB で変えた場合など、学習内容が残っていても使わない
      const reading = entry(2, iso(PAST, '12:00'), iso('2026-10-15', '00:00'), {
        study_topic_id: STOCK.id,
      })
      expect(build(PAST, [study, reading])).toStrictEqual([
        { type: 'entry', entry: study, category: STUDY, topic: AI },
        row(reading),
      ])
    })
  })
})

describe('formatRowTime（SPEC 5.7、3章「日付をまたぐ記録」）', () => {
  it('対象日の中の時刻は2桁ずつの HH:MM で表し、秒は切り捨てる', () => {
    expect(formatRowTime(at(PAST, '09:05:59.999'), PAST, 'start')).toBe('09:05')
    expect(formatRowTime(at(PAST, '23:59:59'), PAST, 'end')).toBe('23:59')
  })
  it('対象日の 0:00 は、開始でも終了でも 00:00 と表す', () => {
    expect(formatRowTime(PAST_START, PAST, 'start')).toBe('00:00')
    expect(formatRowTime(PAST_START, PAST, 'end')).toBe('00:00')
  })
  it('翌日の 0:00 ちょうどは、終了なら 24:00、開始なら日付を付けて表す', () => {
    expect(formatRowTime(PAST_END, PAST, 'end')).toBe('24:00')
    expect(formatRowTime(PAST_END, PAST, 'start')).toBe('10/15 00:00')
  })
  it('前日の時刻は、日付を付けて M/D HH:MM と表す', () => {
    expect(formatRowTime(at('2026-10-13', '23:00'), PAST, 'start')).toBe('10/13 23:00')
    // 月と日は0埋めしない
    expect(formatRowTime(at('2026-02-03', '07:05'), '2026-02-04', 'start')).toBe('2/3 07:05')
  })
  it('翌日の 0:00 より後の時刻は、日付を付けて M/D HH:MM と表す', () => {
    expect(formatRowTime(at('2026-10-15', '00:01'), PAST, 'end')).toBe('10/15 00:01')
    expect(formatRowTime(at('2026-10-15', '07:00'), PAST, 'end')).toBe('10/15 07:00')
  })
})
