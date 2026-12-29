// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// T28 PWA 化（SPEC 10章「非機能要件」の PWA）。
// 事前の `npm run build` に頼らず、テスト内で Vite のビルドを一時ディレクトリに出力し、その成果物を確認する。

const root = fileURLToPath(new URL('..', import.meta.url))
let outDir = ''

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'time-leak-pwa-'))
  await build({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
  })
}, 60_000)

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true })
})

type Attributes = Record<string, string>

type Manifest = {
  name?: string
  short_name?: string
  display?: string
  start_url?: string
  icons?: { src: string; sizes?: string; type?: string }[]
}

// ビルドした index.html から、指定したタグの属性を取り出す
function tags(tagName: 'link' | 'meta'): Attributes[] {
  const html = readFileSync(join(outDir, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  return [...html.matchAll(new RegExp(`<${tagName}\\b[^>]*>`, 'g'))].map(([tag]) =>
    Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
  )
}

function linkHref(rel: string): string {
  const href = tags('link').find((link) => link.rel === rel)?.href
  expect(href, `<link rel="${rel}"> の href`).toEqual(expect.stringMatching(/^\/(?!\/)/))
  return href as string
}

function metaContent(name: string): string | undefined {
  return tags('meta').find((meta) => meta.name === name)?.content
}

// URL のパス（「/」始まり）に対応する成果物を読む
function readOutput(path: string): Buffer {
  const file = join(outDir, path)
  expect(existsSync(file), `成果物に ${path} がある`).toBe(true)
  return readFileSync(file)
}

function readManifest(): { path: string; manifest: Manifest } {
  const path = linkHref('manifest')
  return { path, manifest: JSON.parse(readOutput(path).toString('utf8')) }
}

// manifest の icons の src は、manifest の URL からの相対で解決する
function manifestIcons() {
  const { path, manifest } = readManifest()
  return (manifest.icons ?? []).map((icon) => ({
    ...icon,
    path: new URL(icon.src, new URL(path, 'https://example.test')).pathname,
  }))
}

// PNG のシグネチャを確認し、IHDR から縦横を返す
function pngSize(path: string): string {
  const data = readOutput(path)
  expect(data.subarray(0, 8).toString('hex'), `${path} は PNG`).toBe('89504e470d0a1a0a')
  return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`
}

describe('PWA：ビルド成果物（SPEC 10章）', () => {
  describe('manifest', () => {
    it('ビルドした index.html が rel="manifest" で参照するファイルが成果物に含まれ、JSON として読める（SPEC 10章 PWA、T28 完了条件）', () => {
      const { manifest } = readManifest()

      expect(manifest).toEqual(expect.any(Object))
      expect(Array.isArray(manifest)).toBe(false)
    })

    it('name と short_name が「time-leak」である（SPEC 10章「アプリ名」）', () => {
      const { manifest } = readManifest()

      expect(manifest.name).toBe('time-leak')
      expect(manifest.short_name).toBe('time-leak')
    })

    it('display が「standalone」である（SPEC 10章 display: standalone）', () => {
      expect(readManifest().manifest.display).toBe('standalone')
    })

    it('start_url が「/」で、ホーム画面から記録タブが開く（SPEC 5.1、10章「ホーム画面から全画面で起動」）', () => {
      expect(readManifest().manifest.start_url).toBe('/')
    })
  })

  describe('アイコン', () => {
    it('manifest の icons に 192x192 と 512x512 の PNG がある（SPEC 10章「アイコン」）', () => {
      const pngSizes = manifestIcons()
        .filter((icon) => icon.type === 'image/png')
        .map((icon) => icon.sizes)

      expect(pngSizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    })

    it('manifest の icons のすべてが成果物に含まれ、PNG の実際の縦横が sizes と一致する（T28 完了条件）', () => {
      const icons = manifestIcons()

      expect(icons.length).toBeGreaterThan(0)
      for (const icon of icons) {
        expect(pngSize(icon.path), `${icon.path} の縦横`).toBe(icon.sizes)
      }
    })

    it('index.html の apple-touch-icon が参照する 180x180 の PNG が成果物に含まれる（SPEC 10章「iOS 向け」）', () => {
      expect(pngSize(linkHref('apple-touch-icon'))).toBe('180x180')
    })
  })

  describe('iOS 向けの meta タグ（SPEC 10章）', () => {
    it('apple-mobile-web-app-capable と mobile-web-app-capable が「yes」である', () => {
      expect(metaContent('apple-mobile-web-app-capable')).toBe('yes')
      expect(metaContent('mobile-web-app-capable')).toBe('yes')
    })

    it('apple-mobile-web-app-title が「time-leak」である', () => {
      expect(metaContent('apple-mobile-web-app-title')).toBe('time-leak')
    })

    it('apple-mobile-web-app-status-bar-style が「default」である', () => {
      expect(metaContent('apple-mobile-web-app-status-bar-style')).toBe('default')
    })
  })

  describe('配信', () => {
    it('manifest と全アイコンのパスが vercel.json の rewrite に一致せず、index.html に置き換わらない（SPEC 10章）', () => {
      const vercel: {
        rewrites: { source: string; destination: string }[]
      } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
      const rewritten = (path: string) =>
        vercel.rewrites.some(({ source }) => new RegExp(`^${source}$`).test(path))
      // 判定が効いていることの確認（画面のパスは rewrite される）
      expect(rewritten('/summary')).toBe(true)

      const paths = [
        linkHref('manifest'),
        linkHref('apple-touch-icon'),
        ...manifestIcons().map((icon) => icon.path),
      ]

      for (const path of paths) {
        expect(rewritten(path), `${path} が rewrite される`).toBe(false)
      }
    })
  })
})
