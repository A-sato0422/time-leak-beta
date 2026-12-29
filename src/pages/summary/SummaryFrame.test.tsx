import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../AppRoutes'
import { SummaryFrame } from './SummaryFrame'

// テスト対象：src/pages/summary/SummaryFrame.tsx（と AppRoutes への組み込み）
// - 現在時刻は 2026-10-18（日）12:00 JST に固定し、タイムゾーンは JST とする。
// - MemoryRouter で、SummaryFrame をレイアウトルートにして描画し、現在のパスを画面に出して確認する。
// - ビューは T22〜T24 で差し替わるため、枠のテストではテスト用のビューを子ルートに置く。

const NOW = new Date('2026-10-18T12:00:00+09:00')
const TABS = ['日', '週', '履歴']
const MOVES = ['前日', '翌日', '前週', '翌週']

function DayStub() {
  return <p>日ビュー {useParams().date}</p>
}

function WeekStub() {
  return <p>週ビュー {useParams().monday}</p>
}

function HistoryStub() {
  return <p>履歴ビュー</p>
}

// 現在のパスの表示と、ブラウザの「戻る」に当たる操作
function LocationProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <div data-testid="location">{location.pathname}</div>
      <button type="button" onClick={() => navigate(-1)}>
        戻る操作
      </button>
    </>
  )
}

/** 配列で渡すと、最後のパスを表示中の履歴になる */
function renderAt(path: string | string[]) {
  const entries = [path].flat()
  return render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Routes>
        <Route element={<SummaryFrame />}>
          <Route path="/summary/day/:date" element={<DayStub />} />
          <Route path="/summary/week/:monday" element={<WeekStub />} />
          <Route path="/summary/history" element={<HistoryStub />} />
        </Route>
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
}

function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}

function currentPath() {
  return screen.getByTestId('location').textContent
}

function link(name: string) {
  return screen.getByRole('link', { name })
}

async function clickLink(name: string) {
  await userEvent.setup().click(link(name))
}

async function goBack() {
  await userEvent.setup().click(screen.getByRole('button', { name: '戻る操作' }))
}

beforeEach(() => {
  // Date だけを偽装する（user-event のタイマー待ちを止めないため）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  // 組み込み後のビューが記録を取得しても、応答を返さず読み込み中のままにする
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(() => new Promise<Response>(() => {})),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('SummaryFrame（集計タブの枠）', () => {
  describe('切り替え「日｜週｜履歴」（SPEC 5.4）', () => {
    it('日・週・履歴の各 URL で「日」「週」「履歴」が表示され、対応する1つだけが aria-current="page" になる', () => {
      const cases = [
        ['/summary/day/2026-10-14', '日'],
        ['/summary/week/2026-10-12', '週'],
        ['/summary/history', '履歴'],
      ]
      for (const [path, selected] of cases) {
        const { unmount } = renderAt(path)
        const current = TABS.filter((name) => link(name).getAttribute('aria-current') === 'page')
        expect(current, path).toEqual([selected])
        unmount()
      }
    })

    it('日 `2026-10-14` で「週」を押すと `/summary/week/2026-10-12` になる', async () => {
      renderAt('/summary/day/2026-10-14')
      await clickLink('週')
      expect(currentPath()).toBe('/summary/week/2026-10-12')
      expect(screen.getByText('週ビュー 2026-10-12')).toBeInTheDocument()
    })

    // SPEC 6「週の範囲」（月曜の区切り）
    it('日 `2026-10-18`（日曜）で「週」を押すと、その前の月曜の `/summary/week/2026-10-12` になる', async () => {
      renderAt('/summary/day/2026-10-18')
      await clickLink('週')
      expect(currentPath()).toBe('/summary/week/2026-10-12')
    })

    it('日・週の画面で「履歴」を押すと `/summary/history` になる', async () => {
      for (const path of ['/summary/day/2026-10-14', '/summary/week/2026-10-05']) {
        const { unmount } = renderAt(path)
        await clickLink('履歴')
        expect(currentPath(), path).toBe('/summary/history')
        expect(screen.getByText('履歴ビュー')).toBeInTheDocument()
        unmount()
      }
    })

    it('今日を含む週 `2026-10-12` で「日」を押すと、今日の `/summary/day/2026-10-18` になる', async () => {
      renderAt('/summary/week/2026-10-12')
      await clickLink('日')
      expect(currentPath()).toBe('/summary/day/2026-10-18')
      expect(screen.getByText('日ビュー 2026-10-18')).toBeInTheDocument()
    })

    it('今日を含まない週 `2026-10-05` で「日」を押すと、その週の月曜の `/summary/day/2026-10-05` になる', async () => {
      renderAt('/summary/week/2026-10-05')
      await clickLink('日')
      expect(currentPath()).toBe('/summary/day/2026-10-05')
    })

    it('履歴で「日」を押すと今日の `/summary/day/2026-10-18`、「週」を押すと今週の `/summary/week/2026-10-12` になる', async () => {
      const first = renderAt('/summary/history')
      await clickLink('日')
      expect(currentPath()).toBe('/summary/day/2026-10-18')
      first.unmount()

      renderAt('/summary/history')
      await clickLink('週')
      expect(currentPath()).toBe('/summary/week/2026-10-12')
    })
  })

  describe('前後への移動（SPEC 5.4、5.5）', () => {
    it('日 `2026-10-14` で「前日」は `2026-10-13`、「翌日」は `2026-10-15` の日の URL になる', async () => {
      const first = renderAt('/summary/day/2026-10-14')
      await clickLink('前日')
      expect(currentPath()).toBe('/summary/day/2026-10-13')
      expect(screen.getByText('日ビュー 2026-10-13')).toBeInTheDocument()
      first.unmount()

      renderAt('/summary/day/2026-10-14')
      await clickLink('翌日')
      expect(currentPath()).toBe('/summary/day/2026-10-15')
      expect(screen.getByText('日ビュー 2026-10-15')).toBeInTheDocument()
    })

    it('日の移動は月と年をまたげる（`2026-11-01` の前日は `2026-10-31`、`2026-12-31` の翌日は `2027-01-01`）', async () => {
      const first = renderAt('/summary/day/2026-11-01')
      await clickLink('前日')
      expect(currentPath()).toBe('/summary/day/2026-10-31')
      first.unmount()

      renderAt('/summary/day/2026-12-31')
      await clickLink('翌日')
      expect(currentPath()).toBe('/summary/day/2027-01-01')
    })

    it('週 `2026-10-12` で「前週」は `2026-10-05`、「翌週」は `2026-10-19` の週の URL になる', async () => {
      const first = renderAt('/summary/week/2026-10-12')
      await clickLink('前週')
      expect(currentPath()).toBe('/summary/week/2026-10-05')
      expect(screen.getByText('週ビュー 2026-10-05')).toBeInTheDocument()
      first.unmount()

      renderAt('/summary/week/2026-10-12')
      await clickLink('翌週')
      expect(currentPath()).toBe('/summary/week/2026-10-19')
      expect(screen.getByText('週ビュー 2026-10-19')).toBeInTheDocument()
    })

    // SPEC 6「未来の時間は数えない」（移動は制限しない）
    it('今日の日・今週の週でも「翌日」「翌週」で先へ移動できる', async () => {
      const first = renderAt('/summary/day/2026-10-18')
      await clickLink('翌日')
      expect(currentPath()).toBe('/summary/day/2026-10-19')
      first.unmount()

      renderAt('/summary/week/2026-10-12')
      await clickLink('翌週')
      expect(currentPath()).toBe('/summary/week/2026-10-19')
    })

    it('履歴には「前日」「翌日」「前週」「翌週」が表示されない', () => {
      renderAt('/summary/history')
      expect(screen.getByText('履歴ビュー')).toBeInTheDocument()
      for (const name of MOVES) {
        expect(screen.queryByRole('link', { name }), name).not.toBeInTheDocument()
      }
    })
  })

  describe('URL からの復元（SPEC 5.1「再読み込みや戻る操作で状態が保たれる」）', () => {
    it('`/summary/day/2026-10-14` を直接開くと、対象日 2026-10-14 の日ビューが表示され、「前日」「翌日」の移動先がその日を基準にする', () => {
      renderAt('/summary/day/2026-10-14')
      expect(screen.getByText('日ビュー 2026-10-14')).toBeInTheDocument()
      expect(link('前日')).toHaveAttribute('href', '/summary/day/2026-10-13')
      expect(link('翌日')).toHaveAttribute('href', '/summary/day/2026-10-15')
    })

    it('`/summary/week/2026-10-05` を直接開くと、2026-10-05 の週ビューが表示され、「前週」「翌週」の移動先がその週を基準にする', () => {
      renderAt('/summary/week/2026-10-05')
      expect(screen.getByText('週ビュー 2026-10-05')).toBeInTheDocument()
      expect(link('前週')).toHaveAttribute('href', '/summary/week/2026-09-28')
      expect(link('翌週')).toHaveAttribute('href', '/summary/week/2026-10-12')
    })

    it('「前日」を2回押したあと戻る操作をすると、1つ前の日の URL と表示に戻る', async () => {
      renderAt('/summary/day/2026-10-14')
      await clickLink('前日')
      await clickLink('前日')
      expect(currentPath()).toBe('/summary/day/2026-10-12')

      await goBack()
      expect(currentPath()).toBe('/summary/day/2026-10-13')
      expect(screen.getByText('日ビュー 2026-10-13')).toBeInTheDocument()
    })
  })

  describe('URL の不正な日付（SPEC 5.1「`:date` は YYYY-MM-DD 形式」）', () => {
    function expectNotFound(path: string) {
      const { unmount } = renderAt(path)
      expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()
      for (const name of [...TABS, ...MOVES]) {
        expect(screen.queryByRole('link', { name }), `${path} ${name}`).not.toBeInTheDocument()
      }
      expect(screen.queryByText(/ビュー/), path).not.toBeInTheDocument()
      expect(currentPath()).toBe(path)
      unmount()
    }

    it('日の URL が形式違い（`2026-1-5`、`abc`）や実在しない日付（`2026-02-30`）のとき、「ページが見つかりません」を表示し、切り替えとビューは表示しない', () => {
      for (const date of ['2026-1-5', 'abc', '2026-02-30']) {
        expectNotFound(`/summary/day/${date}`)
      }
    })

    it('週の URL が形式違いや実在しない日付のときも、同じく「ページが見つかりません」を表示する', () => {
      for (const monday of ['2026-1-5', 'abc', '2026-02-30']) {
        expectNotFound(`/summary/week/${monday}`)
      }
    })

    // SPEC 5.1「`:monday` は週の月曜日の日付」
    it('週の URL が月曜でない日付（`2026-10-18`）のとき、`/summary/week/2026-10-12` に置き換わり、その週が表示される', () => {
      renderAt('/summary/week/2026-10-18')
      expect(currentPath()).toBe('/summary/week/2026-10-12')
      expect(screen.getByText('週ビュー 2026-10-12')).toBeInTheDocument()
    })

    it('置き換えのあとに戻る操作をすると、不正な URL ではなく、その前の画面に戻る', async () => {
      renderAt(['/summary/history', '/summary/week/2026-10-18'])
      expect(currentPath()).toBe('/summary/week/2026-10-12')

      await goBack()
      expect(currentPath()).toBe('/summary/history')
      expect(screen.getByText('履歴ビュー')).toBeInTheDocument()
    })
  })

  describe('AppRoutes への組み込み（SPEC 5.1）', () => {
    it('AppRoutes の日・週・履歴に切り替えが表示され、下部タブ（navigation）は1つのままになる', () => {
      for (const path of [
        '/summary/day/2026-10-14',
        '/summary/week/2026-10-12',
        '/summary/history',
      ]) {
        const { unmount } = renderApp(path)
        for (const name of TABS) {
          expect(link(name), `${path} ${name}`).toBeInTheDocument()
        }
        expect(screen.getAllByRole('navigation'), path).toHaveLength(1)
        unmount()
      }
    })

    it('AppRoutes のタイムライン編集（`/summary/day/2026-10-14/edit`）には、切り替えと前後の移動が表示されない', () => {
      renderApp('/summary/day/2026-10-14/edit')
      expect(screen.getByRole('heading', { name: 'タイムライン編集' })).toBeInTheDocument()
      for (const name of [...TABS, ...MOVES]) {
        expect(screen.queryByRole('link', { name }), name).not.toBeInTheDocument()
      }
    })
  })
})
