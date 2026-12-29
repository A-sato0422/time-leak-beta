/**
 * カテゴリの操作の設定値（SPEC 4.3、5.2、6.1）。
 */

/** 追加するカテゴリの色のプリセット（SPEC 4.3「色はプリセット（8色程度）から選ぶ」）。先頭が初期値 */
export const CATEGORY_COLORS = [
  { name: '青', value: '#2563EB' },
  { name: '緑', value: '#16A34A' },
  { name: '青緑', value: '#0D9488' },
  { name: '紫', value: '#7C3AED' },
  { name: '桃', value: '#DB2777' },
  { name: '赤', value: '#DC2626' },
  { name: '橙', value: '#EA580C' },
  { name: '灰', value: '#64748B' },
] as const

/** カテゴリボタンを押し続けて、長押しとみなすまでの時間（ミリ秒） */
export const LONG_PRESS_MS = 500

/** 押した位置からこの距離（px）を超えて動いたら、長押しを取り消す（スクロール操作とみなす） */
export const LONG_PRESS_MOVE_TOLERANCE_PX = 10
