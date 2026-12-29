// @vitest-environment node
// フロントと API で共有する純粋関数なので、DOM に依存しない Node 環境で動かす
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Kind } from './types'
import { validateCategoryInput, validateEntryInput } from './validation'

// テスト用の日時。実行環境の TZ に依存しないよう、オフセット付きの ISO 文字列で書く
const NOW = new Date('2026-10-24T12:00:00+09:00')
const START = '2026-10-24T10:00:00+09:00'
const END = '2026-10-24T11:00:00+09:00'
/** 不正な ended_at を確かめるときの開始。終了がどの日付でも「終了が開始より後」に違反しないよう、十分前にする */
const EARLY_START = '2026-01-01T10:00:00+09:00'

const NO_TOPIC = { requires_topic: false }
const WITH_TOPIC = { requires_topic: true }

const INVALID_INPUT = { ok: false, message: '入力の形式が正しくありません' }
const INVALID_START = { ok: false, message: '開始日時が正しくありません' }
const INVALID_END = { ok: false, message: '終了日時が正しくありません' }
const FUTURE_START = { ok: false, message: '開始日時に未来の時刻は指定できません' }
const END_NOT_AFTER_START = { ok: false, message: '終了日時は開始日時より後にしてください' }
const TOPIC_REQUIRED = { ok: false, message: '学習内容を選択してください' }
const TOPIC_NOT_ALLOWED = { ok: false, message: 'このカテゴリには学習内容を指定できません' }
const NAME_REQUIRED = { ok: false, message: 'カテゴリの名前を入力してください' }
const INVALID_KIND = { ok: false, message: '分類が正しくありません' }
const INVALID_COLOR = { ok: false, message: '色の形式が正しくありません' }

/** すべてのルールを満たす記録の入力。確認したい項目だけを上書きする */
function entryInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { study_topic_id: null, started_at: START, ended_at: END, ...overrides }
}

/** すべてのルールを満たすカテゴリの入力。確認したい項目だけを上書きする */
function categoryInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { name: '散歩', kind: 'neutral', color: '#1A2B3C', ...overrides }
}

/** 項目そのものを持たない入力（欠落）にする */
function without(input: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(input).filter(([k]) => k !== key))
}

/** 複数の値をまとめて確認するケースで、どの値で失敗したかを表示するためのラベル */
function label(key: string, value: unknown): string {
  return `${key} = ${value === undefined ? 'undefined' : JSON.stringify(value)}`
}

/** 学習内容が不要なカテゴリ・固定した現在時刻で記録の入力をチェックする */
function validateEntry(input: unknown) {
  return validateEntryInput(input, NO_TOPIC, NOW)
}

/** 日時として不正な値が、started_at と ended_at のどちらでもエラーになることを確認する */
function expectInvalidDateTimes(values: readonly unknown[]) {
  for (const value of values) {
    expect(
      validateEntry(entryInput({ started_at: value })),
      label('started_at', value),
    ).toStrictEqual(INVALID_START)
    expect(
      validateEntry(entryInput({ started_at: EARLY_START, ended_at: value })),
      label('ended_at', value),
    ).toStrictEqual(INVALID_END)
  }
}

/** 渡した started_at / ended_at の組が受け付けられ、文字列のまま返ることを確認する */
function expectAccepted(startedAt: string, endedAt: string | null) {
  expect(
    validateEntry(entryInput({ started_at: startedAt, ended_at: endedAt })),
    `${label('started_at', startedAt)}, ${label('ended_at', endedAt)}`,
  ).toStrictEqual({
    ok: true,
    value: { study_topic_id: null, started_at: startedAt, ended_at: endedAt },
  })
}

afterEach(() => {
  vi.useRealTimers()
})

// 対象：shared/validation.ts の validateEntryInput / validateCategoryInput
// TASK.md T07 完了条件「各ルールの正常・異常ケースの単体テストが通る」
// - 成功は { ok: true, value }、失敗は { ok: false, message } の全体を比較する（message は「」内の文言と一致させる）
// - 失敗のケースは、確認するルール以外はすべて満たす入力にする
// - 現在時刻は引数 now で 2026-10-24T12:00:00+09:00（JST）に固定する
// - 特に断りがなければ、開始 10:00・終了 11:00（同日、+09:00）、requires_topic が false のカテゴリ、学習内容は null とする

describe('validateEntryInput', () => {
  // SPEC 8.2 POST /api/entries、SPEC 7.1「ended_at が null = 進行中」
  describe('正常な入力', () => {
    it('終了した記録の入力を受け付け、study_topic_id・started_at・ended_at を渡された値のまま返す', () => {
      expectAccepted(START, END)
    })
    it('ended_at が null（進行中）の入力を受け付け、ended_at を null で返す', () => {
      expectAccepted(START, null)
    })
    it('0:00 をまたぐ記録を受け付ける（前日 23:00〜当日 7:00）', () => {
      expectAccepted('2026-10-23T23:00:00+09:00', '2026-10-24T07:00:00+09:00')
    })
    it('余分な項目（id、category_id など）は、エラーにせず value から取り除く', () => {
      const input = entryInput({ id: 'entry-1', category_id: 'category-1', created_at: START })
      expect(validateEntry(input)).toStrictEqual({
        ok: true,
        value: { study_topic_id: null, started_at: START, ended_at: END },
      })
    })
  })

  // SPEC 8.1「400：入力値の不正」。API は parse しただけの JSON を渡す
  describe('入力全体の形式', () => {
    it('オブジェクトでない入力（undefined、null、文字列、数値、配列）は「入力の形式が正しくありません」を返す', () => {
      for (const value of [undefined, null, 'abc', 123, [entryInput()]]) {
        expect(validateEntry(value), label('input', value)).toStrictEqual(INVALID_INPUT)
      }
    })
  })

  // SPEC 8.2 POST /api/entries/start「未来の時刻は不可」、TASK.md T07「開始が未来でない」
  describe('開始が未来でない', () => {
    it('開始が現在時刻ちょうどの入力を受け付ける（開始 12:00:00、進行中）', () => {
      expectAccepted('2026-10-24T12:00:00+09:00', null)
    })
    it('開始が現在時刻より1ミリ秒でも後なら「開始日時に未来の時刻は指定できません」を返す（開始 12:00:00.001、進行中）', () => {
      expect(
        validateEntry(entryInput({ started_at: '2026-10-24T12:00:00.001+09:00', ended_at: null })),
      ).toStrictEqual(FUTURE_START)
    })
    it('終了がある記録でも、開始が現在時刻より後なら「開始日時に未来の時刻は指定できません」を返す（開始 12:01、終了 13:00）', () => {
      expect(
        validateEntry(
          entryInput({
            started_at: '2026-10-24T12:01:00+09:00',
            ended_at: '2026-10-24T13:00:00+09:00',
          }),
        ),
      ).toStrictEqual(FUTURE_START)
    })
    it('現在時刻は引数 now を使い、実行環境の時計を使わない（時計を now の1日前と1日後に固定しても、開始 12:00 は受け付け、12:01 はエラー）', () => {
      vi.useFakeTimers()
      for (const clock of ['2026-10-23T12:00:00+09:00', '2026-10-25T12:00:00+09:00']) {
        vi.setSystemTime(new Date(clock))
        const atNow = '2026-10-24T12:00:00+09:00'
        expect(
          validateEntry(entryInput({ started_at: atNow, ended_at: null })),
          label('時計', clock),
        ).toStrictEqual({
          ok: true,
          value: { study_topic_id: null, started_at: atNow, ended_at: null },
        })
        expect(
          validateEntry(entryInput({ started_at: '2026-10-24T12:01:00+09:00', ended_at: null })),
          label('時計', clock),
        ).toStrictEqual(FUTURE_START)
      }
    })
  })

  // SPEC 7.2 CHECK (ended_at IS NULL OR ended_at > started_at)、SPEC 8.1「400：終了が開始より前」
  describe('終了が開始より後', () => {
    it('終了が開始の1ミリ秒後の入力を受け付ける（10:00:00〜10:00:00.001）', () => {
      expectAccepted('2026-10-24T10:00:00+09:00', '2026-10-24T10:00:00.001+09:00')
    })
    it('終了が現在時刻より後でも受け付ける（11:00〜13:00。SPEC に終了の未来を禁じる記述がないため）', () => {
      expectAccepted('2026-10-24T11:00:00+09:00', '2026-10-24T13:00:00+09:00')
    })
    it('終了が開始と同時刻なら「終了日時は開始日時より後にしてください」を返す（10:00〜10:00）', () => {
      expect(validateEntry(entryInput({ started_at: START, ended_at: START }))).toStrictEqual(
        END_NOT_AFTER_START,
      )
    })
    it('終了が開始より前なら「終了日時は開始日時より後にしてください」を返す（10:00〜9:59）', () => {
      expect(
        validateEntry(entryInput({ started_at: START, ended_at: '2026-10-24T09:59:00+09:00' })),
      ).toStrictEqual(END_NOT_AFTER_START)
    })
  })

  // SPEC 8.1「日時は ISO 8601 形式の文字列」：表記ではなく瞬間として比較する
  describe('オフセットが違う日時の比較', () => {
    it('文字列の辞書順では終了が前でも、瞬間で開始より後なら受け付ける（開始 10:00+09:00、終了 02:00Z = 11:00+09:00）', () => {
      expectAccepted('2026-10-24T10:00:00+09:00', '2026-10-24T02:00:00Z')
    })
    it('文字列の辞書順では終了が後でも、瞬間で開始と同じならエラーを返す（開始 01:00Z、終了 10:00+09:00）', () => {
      expect(
        validateEntry(
          entryInput({ started_at: '2026-10-24T01:00:00Z', ended_at: '2026-10-24T10:00:00+09:00' }),
        ),
      ).toStrictEqual(END_NOT_AFTER_START)
    })
    it('開始が未来かどうかも瞬間で判定する（03:00Z = 12:00+09:00 は受け付け、03:01Z はエラー。いずれも進行中）', () => {
      expectAccepted('2026-10-24T03:00:00Z', null)
      expect(
        validateEntry(entryInput({ started_at: '2026-10-24T03:01:00Z', ended_at: null })),
      ).toStrictEqual(FUTURE_START)
    })
  })

  // SPEC 8.1「日時は ISO 8601 形式の文字列」、SPEC 3章「タイムゾーン」。
  // 不正な started_at は「開始日時が正しくありません」、不正な ended_at は「終了日時が正しくありません」を返す
  describe('日時の形式', () => {
    it('Z、+09:00、負のオフセット（-05:00）、小数部3桁、秒の省略のどの表記も、started_at と ended_at の両方で受け付け、渡された文字列のまま返す', () => {
      // 開始はすべて 10:00（JST）、終了はすべて 11:00（JST）を表す
      const starts = [
        '2026-10-24T01:00:00Z',
        '2026-10-24T10:00:00+09:00',
        '2026-10-23T20:00:00-05:00',
        '2026-10-24T10:00:00.000+09:00',
        '2026-10-24T10:00+09:00',
      ]
      const ends = [
        '2026-10-24T02:00:00Z',
        '2026-10-24T11:00:00+09:00',
        '2026-10-23T21:00:00-05:00',
        '2026-10-24T11:00:00.000+09:00',
        '2026-10-24T11:00+09:00',
      ]
      for (const startedAt of starts) expectAccepted(startedAt, END)
      for (const endedAt of ends) expectAccepted(START, endedAt)
    })
    it('Supabase が返す timestamptz の形式（+00:00 で、小数部なし・1桁 .5・2桁 .12・6桁 .123456）を、started_at と ended_at の両方ですべて受け付ける', () => {
      for (const fraction of ['', '.5', '.12', '.123456']) {
        expectAccepted(`2026-10-24T01:00:00${fraction}+00:00`, END)
        expectAccepted(START, `2026-10-24T02:00:00${fraction}+00:00`)
      }
    })
    it('実在するうるう日（2024-02-29）の日時を受け付ける', () => {
      expectAccepted('2024-02-29T10:00:00+09:00', '2024-02-29T11:00:00+09:00')
    })
    it('文字列でない started_at（欠落、null、数値、真偽値、配列、オブジェクト）はエラーを返す', () => {
      expect(validateEntry(without(entryInput(), 'started_at')), 'started_at が欠落').toStrictEqual(
        INVALID_START,
      )
      // 数値と配列は、Date に渡すと正しい日時として解釈できてしまう値にする
      for (const value of [null, Date.parse(START), true, [START], {}]) {
        expect(
          validateEntry(entryInput({ started_at: value })),
          label('started_at', value),
        ).toStrictEqual(INVALID_START)
      }
    })
    it('文字列でも null でもない ended_at（欠落、数値、真偽値、配列、オブジェクト）はエラーを返す（欠落を進行中とみなさない）', () => {
      expect(validateEntry(without(entryInput(), 'ended_at')), 'ended_at が欠落').toStrictEqual(
        INVALID_END,
      )
      // 数値と配列は、Date に渡すと正しい日時として解釈できてしまう値にする
      for (const value of [Date.parse(END), true, [END], {}]) {
        expect(
          validateEntry(entryInput({ ended_at: value })),
          label('ended_at', value),
        ).toStrictEqual(INVALID_END)
      }
    })
    it('日時として解釈できない文字列（空文字、「abc」、日付だけ、時刻だけ、「Sat, 24 Oct 2026 01:00:00 GMT」）は、started_at と ended_at のどちらでもエラーを返す', () => {
      expectInvalidDateTimes([
        '',
        'abc',
        '2026-10-24',
        '10:00:00+09:00',
        'Sat, 24 Oct 2026 01:00:00 GMT',
      ])
    })
    it('タイムゾーンのない日時（2026-10-24T10:00:00、datetime-local の 2026-10-24T10:00）は、started_at と ended_at のどちらでもエラーを返す', () => {
      expectInvalidDateTimes(['2026-10-24T10:00:00', '2026-10-24T10:00'])
    })
    it('コロンのないオフセット（+0900）は、started_at と ended_at のどちらでもエラーを返す', () => {
      expectInvalidDateTimes(['2026-10-24T10:00:00+0900'])
    })
    it('実在しない日付（2026-02-30、うるう年でない 2026-02-29、2026-04-31、2026-13-01）は、started_at と ended_at のどちらでもエラーを返す', () => {
      expectInvalidDateTimes([
        '2026-02-30T10:00:00+09:00',
        '2026-02-29T10:00:00+09:00',
        '2026-04-31T10:00:00+09:00',
        '2026-13-01T10:00:00+09:00',
      ])
    })
    it('実在しない時刻（24:00、25:00、10:60、10:00:60）と範囲外のオフセット（+25:00）は、started_at と ended_at のどちらでもエラーを返す', () => {
      // 繰り上げて解釈しても未来にならないよう、現在時刻より前の日付にする
      expectInvalidDateTimes([
        '2026-10-20T24:00:00+09:00',
        '2026-10-20T25:00:00+09:00',
        '2026-10-20T10:60:00+09:00',
        '2026-10-20T10:00:60+09:00',
        '2026-10-20T10:00:00+25:00',
      ])
    })
  })

  // SPEC 4.4「必ず選ぶ。未選択では開始できない」、SPEC 7.2「requires_topic のカテゴリは study_topic_id 必須、それ以外は null」
  describe('学習内容', () => {
    it('requires_topic が true で study_topic_id が文字列なら受け付け、その値を返す', () => {
      expect(
        validateEntryInput(entryInput({ study_topic_id: 'topic-ai' }), WITH_TOPIC, NOW),
      ).toStrictEqual({
        ok: true,
        value: { study_topic_id: 'topic-ai', started_at: START, ended_at: END },
      })
    })
    it('requires_topic が true で study_topic_id が未選択（欠落、null、空文字）なら「学習内容を選択してください」を返す', () => {
      expect(
        validateEntryInput(without(entryInput(), 'study_topic_id'), WITH_TOPIC, NOW),
        'study_topic_id が欠落',
      ).toStrictEqual(TOPIC_REQUIRED)
      for (const value of [null, '']) {
        expect(
          validateEntryInput(entryInput({ study_topic_id: value }), WITH_TOPIC, NOW),
          label('study_topic_id', value),
        ).toStrictEqual(TOPIC_REQUIRED)
      }
    })
    it('requires_topic が true で study_topic_id が文字列でない（数値、真偽値、配列、オブジェクト）なら「学習内容を選択してください」を返す', () => {
      for (const value of [1, true, ['topic-ai'], {}]) {
        expect(
          validateEntryInput(entryInput({ study_topic_id: value }), WITH_TOPIC, NOW),
          label('study_topic_id', value),
        ).toStrictEqual(TOPIC_REQUIRED)
      }
    })
    it('requires_topic が false で study_topic_id が欠落していれば受け付け、study_topic_id を null で返す', () => {
      expect(validateEntry(without(entryInput(), 'study_topic_id'))).toStrictEqual({
        ok: true,
        value: { study_topic_id: null, started_at: START, ended_at: END },
      })
    })
    it('requires_topic が false で study_topic_id に null 以外の値（文字列、空文字、数値）があれば「このカテゴリには学習内容を指定できません」を返す', () => {
      for (const value of ['topic-ai', '', 1]) {
        expect(
          validateEntry(entryInput({ study_topic_id: value })),
          label('study_topic_id', value),
        ).toStrictEqual(TOPIC_NOT_ALLOWED)
      }
    })
  })
})

// 特に断りがなければ、名前「散歩」・分類 neutral・色 #1A2B3C とする
describe('validateCategoryInput', () => {
  // SPEC 8.2 POST /api/categories「{ name, kind, color }」
  describe('入力全体の形式', () => {
    it('正しい入力を受け付け、name・kind・color を返す', () => {
      expect(validateCategoryInput(categoryInput())).toStrictEqual({
        ok: true,
        value: { name: '散歩', kind: 'neutral', color: '#1A2B3C' },
      })
    })
    it('余分な項目（id、requires_topic、is_archived など）は、エラーにせず value から取り除く', () => {
      const input = categoryInput({
        id: 'category-1',
        requires_topic: true,
        counts_toward_goal: true,
        is_archived: true,
        sort_order: 1,
      })
      expect(validateCategoryInput(input)).toStrictEqual({
        ok: true,
        value: { name: '散歩', kind: 'neutral', color: '#1A2B3C' },
      })
    })
    it('オブジェクトでない入力（undefined、null、文字列、数値、配列）は「入力の形式が正しくありません」を返す', () => {
      for (const value of [undefined, null, 'abc', 123, [categoryInput()]]) {
        expect(validateCategoryInput(value), label('input', value)).toStrictEqual(INVALID_INPUT)
      }
    })
  })

  // SPEC 7.1 categories.name「text not null」、TASK.md T07「名前必須」
  describe('名前', () => {
    it('前後の空白（半角・全角）を除いた名前を返し、途中の空白は残す（「 　朝の 散歩　 」→「朝の 散歩」）', () => {
      // \u3000 は全角の空白
      expect(
        validateCategoryInput(categoryInput({ name: ' \u3000朝の 散歩\u3000 ' })),
      ).toStrictEqual({ ok: true, value: { name: '朝の 散歩', kind: 'neutral', color: '#1A2B3C' } })
    })
    it('空文字、または空白だけ（半角・全角・タブ・改行）の名前は「カテゴリの名前を入力してください」を返す', () => {
      // \u3000 は全角の空白
      for (const value of ['', ' ', '\u3000', '\t', '\n', ' \u3000\t\n']) {
        expect(
          validateCategoryInput(categoryInput({ name: value })),
          label('name', value),
        ).toStrictEqual(NAME_REQUIRED)
      }
    })
    it('文字列でない名前（欠落、null、数値、配列）は「カテゴリの名前を入力してください」を返す', () => {
      expect(validateCategoryInput(without(categoryInput(), 'name')), 'name が欠落').toStrictEqual(
        NAME_REQUIRED,
      )
      for (const value of [null, 123, ['散歩']]) {
        expect(
          validateCategoryInput(categoryInput({ name: value })),
          label('name', value),
        ).toStrictEqual(NAME_REQUIRED)
      }
    })
  })

  // SPEC 4.1、SPEC 7.2 CHECK (kind IN ('productive', 'neutral', 'waste'))
  describe('分類', () => {
    it('productive・neutral・waste のどれも受け付け、その値を返す', () => {
      const kinds: Kind[] = ['productive', 'neutral', 'waste']
      for (const kind of kinds) {
        expect(validateCategoryInput(categoryInput({ kind })), label('kind', kind)).toStrictEqual({
          ok: true,
          value: { name: '散歩', kind, color: '#1A2B3C' },
        })
      }
    })
    it("3値以外の分類（空文字、「other」、大文字の「Productive」、前後に空白のある「waste 」、「toString」、欠落、null、数値、配列 ['waste']）は「分類が正しくありません」を返す", () => {
      expect(validateCategoryInput(without(categoryInput(), 'kind')), 'kind が欠落').toStrictEqual(
        INVALID_KIND,
      )
      for (const value of [
        '',
        'other',
        'Productive',
        'waste ',
        ' waste',
        'toString',
        null,
        1,
        ['waste'],
      ]) {
        expect(
          validateCategoryInput(categoryInput({ kind: value })),
          label('kind', value),
        ).toStrictEqual(INVALID_KIND)
      }
    })
  })

  // SPEC 7.1 categories.color「'#RRGGBB'」
  describe('色', () => {
    it('#RRGGBB の色を、大文字・小文字・混在のどれでも受け付け、渡された文字列のまま返す（#A1B2C3、#a1b2c3、#A1b2C3）', () => {
      for (const color of ['#A1B2C3', '#a1b2c3', '#A1b2C3']) {
        expect(
          validateCategoryInput(categoryInput({ color })),
          label('color', color),
        ).toStrictEqual({ ok: true, value: { name: '散歩', kind: 'neutral', color } })
      }
    })
    it('#RRGGBB でない色（空文字、3桁 #ABC、# なし A1B2C3、8桁 #A1B2C3FF、16進数でない #GGGGGG、色名 red、前後に空白のある「 #A1B2C3 」）は「色の形式が正しくありません」を返す', () => {
      for (const value of ['', '#ABC', 'A1B2C3', '#A1B2C3FF', '#GGGGGG', 'red', ' #A1B2C3 ']) {
        expect(
          validateCategoryInput(categoryInput({ color: value })),
          label('color', value),
        ).toStrictEqual(INVALID_COLOR)
      }
    })
    it("文字列でない色（欠落、null、数値、配列 ['#A1B2C3']）は「色の形式が正しくありません」を返す", () => {
      expect(
        validateCategoryInput(without(categoryInput(), 'color')),
        'color が欠落',
      ).toStrictEqual(INVALID_COLOR)
      for (const value of [null, 123456, ['#A1B2C3']]) {
        expect(
          validateCategoryInput(categoryInput({ color: value })),
          label('color', value),
        ).toStrictEqual(INVALID_COLOR)
      }
    })
  })
})
