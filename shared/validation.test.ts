// @vitest-environment node
// フロントと API で共有する純粋関数なので、DOM に依存しない Node 環境で動かす
import { describe, it } from 'vitest'

// 対象：shared/validation.ts の validateEntryInput / validateCategoryInput
// TASK.md T07 完了条件「各ルールの正常・異常ケースの単体テストが通る」
// - 成功は { ok: true, value }、失敗は { ok: false, message } の全体を比較する（message は「」内の文言と一致させる）
// - 失敗のケースは、確認するルール以外はすべて満たす入力にする
// - 現在時刻は引数 now で 2026-10-24T12:00:00+09:00（JST）に固定する
// - 特に断りがなければ、開始 10:00・終了 11:00（同日、+09:00）、requires_topic が false のカテゴリ、学習内容は null とする

describe('validateEntryInput', () => {
  // SPEC 8.2 POST /api/entries、SPEC 7.1「ended_at が null = 進行中」
  describe('正常な入力', () => {
    it.todo('終了した記録の入力を受け付け、study_topic_id・started_at・ended_at を渡された値のまま返す')
    it.todo('ended_at が null（進行中）の入力を受け付け、ended_at を null で返す')
    it.todo('0:00 をまたぐ記録を受け付ける（前日 23:00〜当日 7:00）')
    it.todo('余分な項目（id、category_id など）は、エラーにせず value から取り除く')
  })

  // SPEC 8.1「400：入力値の不正」。API は parse しただけの JSON を渡す
  describe('入力全体の形式', () => {
    it.todo('オブジェクトでない入力（undefined、null、文字列、数値、配列）は「入力の形式が正しくありません」を返す')
  })

  // SPEC 8.2 POST /api/entries/start「未来の時刻は不可」、TASK.md T07「開始が未来でない」
  describe('開始が未来でない', () => {
    it.todo('開始が現在時刻ちょうどの入力を受け付ける（開始 12:00:00、進行中）')
    it.todo('開始が現在時刻より1ミリ秒でも後なら「開始日時に未来の時刻は指定できません」を返す（開始 12:00:00.001、進行中）')
    it.todo('終了がある記録でも、開始が現在時刻より後なら「開始日時に未来の時刻は指定できません」を返す（開始 12:01、終了 13:00）')
    it.todo('現在時刻は引数 now を使い、実行環境の時計を使わない（時計を now の1日前と1日後に固定しても、開始 12:00 は受け付け、12:01 はエラー）')
  })

  // SPEC 7.2 CHECK (ended_at IS NULL OR ended_at > started_at)、SPEC 8.1「400：終了が開始より前」
  describe('終了が開始より後', () => {
    it.todo('終了が開始の1ミリ秒後の入力を受け付ける（10:00:00〜10:00:00.001）')
    it.todo('終了が現在時刻より後でも受け付ける（11:00〜13:00。SPEC に終了の未来を禁じる記述がないため）')
    it.todo('終了が開始と同時刻なら「終了日時は開始日時より後にしてください」を返す（10:00〜10:00）')
    it.todo('終了が開始より前なら「終了日時は開始日時より後にしてください」を返す（10:00〜9:59）')
  })

  // SPEC 8.1「日時は ISO 8601 形式の文字列」：表記ではなく瞬間として比較する
  describe('オフセットが違う日時の比較', () => {
    it.todo('文字列の辞書順では終了が前でも、瞬間で開始より後なら受け付ける（開始 10:00+09:00、終了 02:00Z = 11:00+09:00）')
    it.todo('文字列の辞書順では終了が後でも、瞬間で開始と同じならエラーを返す（開始 01:00Z、終了 10:00+09:00）')
    it.todo('開始が未来かどうかも瞬間で判定する（03:00Z = 12:00+09:00 は受け付け、03:01Z はエラー。いずれも進行中）')
  })

  // SPEC 8.1「日時は ISO 8601 形式の文字列」、SPEC 3章「タイムゾーン」。
  // 不正な started_at は「開始日時が正しくありません」、不正な ended_at は「終了日時が正しくありません」を返す
  describe('日時の形式', () => {
    it.todo('Z、+09:00、負のオフセット（-05:00）、小数部3桁、秒の省略のどの表記も、started_at と ended_at の両方で受け付け、渡された文字列のまま返す')
    it.todo('Supabase が返す timestamptz の形式（+00:00 で、小数部なし・1桁 .5・2桁 .12・6桁 .123456）を、started_at と ended_at の両方ですべて受け付ける')
    it.todo('実在するうるう日（2024-02-29）の日時を受け付ける')
    it.todo('文字列でない started_at（欠落、null、数値、真偽値、配列、オブジェクト）はエラーを返す')
    it.todo('文字列でも null でもない ended_at（欠落、数値、真偽値、配列、オブジェクト）はエラーを返す（欠落を進行中とみなさない）')
    it.todo('日時として解釈できない文字列（空文字、「abc」、日付だけ、時刻だけ、「Sat, 24 Oct 2026 01:00:00 GMT」）は、started_at と ended_at のどちらでもエラーを返す')
    it.todo('タイムゾーンのない日時（2026-10-24T10:00:00、datetime-local の 2026-10-24T10:00）は、started_at と ended_at のどちらでもエラーを返す')
    it.todo('コロンのないオフセット（+0900）は、started_at と ended_at のどちらでもエラーを返す')
    it.todo('実在しない日付（2026-02-30、うるう年でない 2026-02-29、2026-04-31、2026-13-01）は、started_at と ended_at のどちらでもエラーを返す')
    it.todo('実在しない時刻（24:00、25:00、10:60、10:00:60）と範囲外のオフセット（+25:00）は、started_at と ended_at のどちらでもエラーを返す')
  })

  // SPEC 4.4「必ず選ぶ。未選択では開始できない」、SPEC 7.2「requires_topic のカテゴリは study_topic_id 必須、それ以外は null」
  describe('学習内容', () => {
    it.todo('requires_topic が true で study_topic_id が文字列なら受け付け、その値を返す')
    it.todo('requires_topic が true で study_topic_id が未選択（欠落、null、空文字）なら「学習内容を選択してください」を返す')
    it.todo('requires_topic が true で study_topic_id が文字列でない（数値、真偽値、配列、オブジェクト）なら「学習内容を選択してください」を返す')
    it.todo('requires_topic が false で study_topic_id が欠落していれば受け付け、study_topic_id を null で返す')
    it.todo('requires_topic が false で study_topic_id に null 以外の値（文字列、空文字、数値）があれば「このカテゴリには学習内容を指定できません」を返す')
  })
})

// 特に断りがなければ、名前「散歩」・分類 neutral・色 #1A2B3C とする
describe('validateCategoryInput', () => {
  // SPEC 8.2 POST /api/categories「{ name, kind, color }」
  describe('入力全体の形式', () => {
    it.todo('正しい入力を受け付け、name・kind・color を返す')
    it.todo('余分な項目（id、requires_topic、is_archived など）は、エラーにせず value から取り除く')
    it.todo('オブジェクトでない入力（undefined、null、文字列、数値、配列）は「入力の形式が正しくありません」を返す')
  })

  // SPEC 7.1 categories.name「text not null」、TASK.md T07「名前必須」
  describe('名前', () => {
    it.todo('前後の空白（半角・全角）を除いた名前を返し、途中の空白は残す（「 　朝の 散歩　 」→「朝の 散歩」）')
    it.todo('空文字、または空白だけ（半角・全角・タブ・改行）の名前は「カテゴリの名前を入力してください」を返す')
    it.todo('文字列でない名前（欠落、null、数値、配列）は「カテゴリの名前を入力してください」を返す')
  })

  // SPEC 4.1、SPEC 7.2 CHECK (kind IN ('productive', 'neutral', 'waste'))
  describe('分類', () => {
    it.todo('productive・neutral・waste のどれも受け付け、その値を返す')
    it.todo('3値以外の分類（空文字、「other」、大文字の「Productive」、前後に空白のある「waste 」、「toString」、欠落、null、数値、配列 [\'waste\']）は「分類が正しくありません」を返す')
  })

  // SPEC 7.1 categories.color「'#RRGGBB'」
  describe('色', () => {
    it.todo('#RRGGBB の色を、大文字・小文字・混在のどれでも受け付け、渡された文字列のまま返す（#A1B2C3、#a1b2c3、#A1b2C3）')
    it.todo('#RRGGBB でない色（空文字、3桁 #ABC、# なし A1B2C3、8桁 #A1B2C3FF、16進数でない #GGGGGG、色名 red、前後に空白のある「 #A1B2C3 」）は「色の形式が正しくありません」を返す')
    it.todo('文字列でない色（欠落、null、数値、配列 [\'#A1B2C3\']）は「色の形式が正しくありません」を返す')
  })
})
