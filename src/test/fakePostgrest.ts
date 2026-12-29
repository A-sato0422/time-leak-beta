/**
 * API ハンドラーのテストで使う、メモリ上の小さな PostgREST もどき。
 *
 * supabase-js は本物を使い、`fetch` だけをこれに差し替える（`vi.stubGlobal('fetch', db.fetch)`）。
 * 確かめるのは「DB に何が残り、API が何を返すか」で、クエリの書き方（メソッドチェーンの順番など）には依存しない。
 * 実際の Supabase には接続しない。
 *
 * 対応する範囲と決まり：
 * - URL のクエリと Prefer / Accept ヘッダーを解釈する。今対応しているのは GET / POST / PATCH / DELETE、select（列の指定）、
 *   order、limit、offset、eq / lt / lte / gt / gte / is.null / or（入れ子の and・or は未対応）、
 *   return=representation、単一オブジェクトでの返却（0件・複数件は 406 PGRST116）。
 * - 本物（Supabase の Max Rows）と同じく、GET が1回で返すのは最大1000件。limit で大きい値を指定しても超えない。
 *   続きは offset（supabase-js の `range`）で取る。
 * - 制約（進行中の2件目、時間の重なりなど）は判定しない。制約違反は `failOn` で起こし、
 *   同時の操作で行が増えた・変わった状況は `before` で作る。
 * - POST の本文はオブジェクトと配列（`insert([{...}])` の形）の両方を受け付け、`columns` パラメーターにも対応する。
 * - 行の追加では、本文にない列だけ DB の既定値（id、created_at、false など）を補う。本文に id・created_at・
 *   requires_topic などがあれば、上書きせずその値で保存する（API が余分な項目を渡していないことを確かめるため）。
 * - return=representation がなければ本文なしで返す（POST は 201、PATCH は 204）。
 * - order がないときは格納順で返す。
 * - 406 を返すときは行を変えない（本物では更新ごと取り消されるため）。
 * - 日時は文字列ではなく瞬間で比較し、timestamptz は本物と同じ +00:00 の表記で返す。
 * - uuid の比較は大文字・小文字を区別しない。
 * - 本物と同じ制約エラーを返す。今あるのは型に合わない値（400、22P02 など）、必須の列の
 *   null（400、23502）、条件のない更新・削除（400、21000）。
 * - 接続先が FAKE_SUPABASE_ENV と違うリクエスト、未対応のクエリ・ヘッダー、実在しない列（select・order・条件・
 *   本文・columns）は、内容を `unsupported` に記録して
 *   501 を返す。fetch から例外を投げると、supabase-js が GET を1秒・2秒・4秒の間隔で再試行してしまうため。
 *   テスト側は afterEach で `unsupported` が空であることを確かめ、500 のテストが別の理由で通ることを防ぐ。
 */
import type { Category, StudyTopic, TimeEntry } from '../../shared/types'

/** テストで `vi.stubEnv` に渡す偽の環境変数 */
export const FAKE_SUPABASE_ENV = {
  SUPABASE_URL: 'https://fake-project.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_fake_key',
} as const

/** GET が1回で返す件数の上限 */
export const MAX_ROWS = 1000

/** テーブル名 → 行（格納順） */
export type FakeTables = {
  categories: Category[]
  study_topics: StudyTopic[]
  time_entries: TimeEntry[]
}

export type FakeRequest = {
  method: string
  table: string
}

/** DB の障害の代わりに返すエラー（PostgREST のエラー形式） */
export type FakeDbError = {
  code: string
  message: string
}

export type FakePostgrest = {
  /** グローバルの `fetch` の代わり */
  fetch: typeof fetch
  /** 現在の中身。テストではこれを見て、DB に何が残ったかを確かめる */
  tables: FakeTables
  /** 受け取ったリクエスト（DB に触れていないことの確認に使う） */
  requests: FakeRequest[]
  /** 未対応だったクエリの説明 */
  unsupported: string[]
  /** 以後、このメソッドとテーブルへのリクエストに、行を変えずに 500 とこのエラーを返す */
  failOn: (target: FakeRequest, error: FakeDbError) => void
  /**
   * 次にこのメソッドとテーブルへのリクエストが届いたとき、処理する前に一度だけ `run` を呼ぶ。
   * `tables` を書き換えて、別の操作が割り込んだ状況を作る（`failOn` と併用できる）。
   */
  before: (target: FakeRequest, run: () => void) => void
}

type Row = Record<string, unknown>
type ColumnType = 'uuid' | 'text' | 'integer' | 'boolean' | 'timestamptz'
type Column = {
  type: ColumnType
  nullable?: boolean
  /** 省略された列に入れる値。既定値のない列は null になる */
  default?: () => unknown
}

const id: Column = { type: 'uuid', default: () => crypto.randomUUID() }
const now: Column = { type: 'timestamptz', default: () => new Date().toISOString() }
const falseByDefault: Column = { type: 'boolean', default: () => false }
const sortOrder: Column = { type: 'integer', default: () => 0 }

/** 列の定義（supabase/migrations の create table と同じ） */
const SCHEMA: Record<keyof FakeTables, Record<string, Column>> = {
  categories: {
    id,
    name: { type: 'text' },
    color: { type: 'text' },
    kind: { type: 'text' },
    requires_topic: falseByDefault,
    counts_toward_goal: falseByDefault,
    is_archived: falseByDefault,
    sort_order: sortOrder,
    created_at: now,
  },
  study_topics: {
    id,
    name: { type: 'text' },
    color: { type: 'text' },
    sort_order: sortOrder,
  },
  time_entries: {
    id,
    category_id: { type: 'uuid' },
    study_topic_id: { type: 'uuid', nullable: true },
    started_at: { type: 'timestamptz' },
    ended_at: { type: 'timestamptz', nullable: true },
    created_at: now,
    updated_at: now,
  },
}

/** このもどきが対応していない使い方（テスト側か、もどき側の直しが必要） */
class UnsupportedError extends Error {}

/** 本物の DB・PostgREST も返すエラー */
class PostgrestFailure extends Error {
  readonly status: number
  readonly code: string
  readonly details: string | null

  constructor(status: number, code: string, message: string, details: string | null = null) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** 列の型に合わせて、DB に保存・返却される表記にそろえる。JSON の値と、クエリの文字列の両方を受け取る */
function cast(type: ColumnType, value: unknown): unknown {
  if (value === null) return null
  const text = String(value)
  const invalid = (code = '22P02') =>
    new PostgrestFailure(400, code, `invalid input syntax for type ${type}: "${text}"`)
  switch (type) {
    case 'text':
      return text
    case 'uuid':
      if (!UUID_PATTERN.test(text)) throw invalid()
      return text.toLowerCase()
    case 'integer':
      if (!/^-?\d+$/.test(text)) throw invalid()
      return Number(text)
    case 'boolean':
      if (text !== 'true' && text !== 'false') throw invalid()
      return text === 'true'
    case 'timestamptz': {
      const date = new Date(text)
      if (Number.isNaN(date.getTime())) throw invalid('22007')
      // Postgres と同じく、小数部の末尾の 0 を落として +00:00 を付ける
      return date.toISOString().replace(/\.?0*Z$/, '+00:00')
    }
  }
}

/** cast 済みの2つの値を比べる（日時は瞬間で比べる）。null は渡さない */
function compare(type: ColumnType, a: unknown, b: unknown): number {
  if (type === 'timestamptz') return Date.parse(String(a)) - Date.parse(String(b))
  if (type === 'text' || type === 'uuid') return a === b ? 0 : String(a) < String(b) ? -1 : 1
  return Number(a) - Number(b)
}

/** 比較の演算子。null の列はどの演算子にも一致しない（SQL と同じ）。null の判定は is.null で行う */
const OPERATORS: Record<string, (order: number) => boolean> = {
  eq: (order) => order === 0,
  lt: (order) => order < 0,
  lte: (order) => order <= 0,
  gt: (order) => order > 0,
  gte: (order) => order >= 0,
}

/** テーブル1つ分の、列の名前を確かめる処理をまとめたもの */
function columnsOf(table: keyof FakeTables) {
  const columns = SCHEMA[table]
  const find = (name: string, where: string): Column => {
    if (!Object.hasOwn(columns, name)) {
      throw new UnsupportedError(`${table} にない列、または未対応の書き方です（${where}）: ${name}`)
    }
    return columns[name]
  }
  return { all: Object.keys(columns), find }
}

type Columns = ReturnType<typeof columnsOf>

function parseSelect(columns: Columns, value: string | null): string[] {
  if (value === null || value === '*') return columns.all
  const names = value.split(',')
  names.forEach((name) => columns.find(name, 'select'))
  return names
}

function parseFilter(columns: Columns, name: string, value: string): (row: Row) => boolean {
  if (name === 'or') return parseOr(columns, value)
  const { type } = columns.find(name, '条件')
  if (value === 'is.null') return (row) => row[name] === null
  const dot = value.indexOf('.')
  const operator = value.slice(0, dot)
  if (dot < 0 || !Object.hasOwn(OPERATORS, operator)) {
    throw new UnsupportedError(`未対応の条件です: ${name}=${value}`)
  }
  const operand = cast(type, value.slice(dot + 1))
  return (row) => row[name] !== null && OPERATORS[operator](compare(type, row[name], operand))
}

/** `or=(列.演算子.値,列.演算子.値)` の形。どれか1つに当たれば一致 */
function parseOr(columns: Columns, value: string): (row: Row) => boolean {
  if (!value.startsWith('(') || !value.endsWith(')')) {
    throw new UnsupportedError(`未対応の or です: ${value}`)
  }
  const conditions = value
    .slice(1, -1)
    .split(',')
    .map((item) => {
      const dot = item.indexOf('.')
      return parseFilter(columns, item.slice(0, dot), item.slice(dot + 1))
    })
  return (row) => conditions.some((matches) => matches(row))
}

function parseOrder(columns: Columns, value: string): (a: Row, b: Row) => number {
  const keys = value.split(',').map((item) => {
    const [name, direction = 'asc', nulls, ...rest] = item.split('.')
    const { type } = columns.find(name, 'order')
    const known =
      ['asc', 'desc'].includes(direction) &&
      [undefined, 'nullsfirst', 'nullslast'].includes(nulls) &&
      rest.length === 0
    if (!known) throw new UnsupportedError(`未対応の order です: ${item}`)
    const descending = direction === 'desc'
    // Postgres の既定：昇順なら null は最後、降順なら最初
    const nullsFirst = nulls === undefined ? descending : nulls === 'nullsfirst'
    return { name, type, sign: descending ? -1 : 1, nullOrder: nullsFirst ? -1 : 1 }
  })
  return (a, b) => {
    for (const { name, type, sign, nullOrder } of keys) {
      const [x, y] = [a[name], b[name]]
      if (x === null && y === null) continue
      if (x === null) return nullOrder
      if (y === null) return -nullOrder
      const order = compare(type, x, y) * sign
      if (order !== 0) return order
    }
    return 0
  }
}

/** limit・offset の値 */
function parseCount(value: string): number {
  if (!/^\d+$/.test(value)) throw new UnsupportedError(`未対応の limit・offset です: ${value}`)
  return Number(value)
}

/** 指定された列を型に合わせてそろえる。必須の列が null ならエラー */
function castRow(columns: Columns, values: Row): Row {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => {
      const { type, nullable } = columns.find(name, '本文')
      if (value === null && !nullable) {
        throw new PostgrestFailure(400, '23502', `null value in column "${name}"`)
      }
      return [name, cast(type, value)]
    }),
  )
}

/** 本文にない列に既定値を補って、追加する行を作る */
function buildRow(columns: Columns, values: Row): Row {
  // 必須の列の null より先に、実在しない列を見つける
  Object.keys(values).forEach((name) => columns.find(name, '本文'))
  const defaults = Object.fromEntries(
    columns.all.map((name) => [name, columns.find(name, '既定値').default?.() ?? null]),
  )
  return castRow(columns, { ...defaults, ...values })
}

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readRows(request: Request): Promise<Row[]> {
  const body: unknown = JSON.parse(await request.text())
  const rows: unknown[] = Array.isArray(body) ? body : [body]
  if (!rows.every(isRow)) throw new UnsupportedError('本文がオブジェクトかその配列ではありません')
  return rows
}

/** `columns` があるとき：その列だけを使い、行にない列は null（missing=default なら既定値）にする */
function pickColumns(
  columns: Columns,
  rows: Row[],
  value: string | null,
  missingIsDefault: boolean,
): Row[] {
  if (value === null) return rows
  const names = value.split(',').map((name) => name.replace(/^"(.*)"$/, '$1'))
  names.forEach((name) => columns.find(name, 'columns'))
  return rows.map((row) => {
    const present = names.filter((name) => Object.hasOwn(row, name) || !missingIsDefault)
    return Object.fromEntries(present.map((name) => [name, row[name] ?? null]))
  })
}

const SUPPORTED_PREFER = ['return=representation', 'return=minimal', 'missing=default']
const SINGLE = 'application/vnd.pgrst.object+json'

function parseHeaders(headers: Headers) {
  if (headers.get('apikey') !== FAKE_SUPABASE_ENV.SUPABASE_SECRET_KEY) {
    throw new UnsupportedError('apikey が FAKE_SUPABASE_ENV の値と違います')
  }
  const prefer = (headers.get('prefer') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
  const unknownPrefer = prefer.filter((item) => !SUPPORTED_PREFER.includes(item))
  if (unknownPrefer.length > 0) {
    throw new UnsupportedError(`未対応の Prefer です: ${unknownPrefer.join(', ')}`)
  }
  const accept = headers.get('accept') ?? '*/*'
  if (!['*/*', 'application/json', SINGLE].includes(accept)) {
    throw new UnsupportedError(`未対応の Accept です: ${accept}`)
  }
  return {
    representation: prefer.includes('return=representation'),
    missingIsDefault: prefer.includes('missing=default'),
    single: accept === SINGLE,
  }
}

/** メソッドごとに使えるクエリのパラメーター。これ以外は列の条件とみなす */
const RESERVED: Record<string, readonly string[]> = {
  GET: ['select', 'order', 'limit', 'offset'],
  POST: ['select', 'columns'],
  PATCH: ['select'],
  DELETE: ['select'],
}

async function execute(
  request: Request,
  params: URLSearchParams,
  name: string,
  tables: FakeTables,
) {
  const table = name as keyof FakeTables
  const reserved = RESERVED[request.method]
  if (!reserved) throw new UnsupportedError(`未対応のメソッドです: ${request.method}`)
  const columns = columnsOf(table)
  const { representation, missingIsDefault, single } = parseHeaders(request.headers)
  const selected = parseSelect(columns, params.get('select'))
  const filterParams = [...params].filter(([key]) => !reserved.includes(key))
  if (request.method === 'POST' && filterParams.length > 0) {
    throw new UnsupportedError(`POST で未対応のパラメーターです: ${filterParams.join(' ')}`)
  }
  const filters = filterParams.map(([key, value]) => parseFilter(columns, key, value))
  const rows: Row[] = tables[table]
  const matched = rows.filter((row) => filters.every((matches) => matches(row)))

  /** 結果を JSON にする。単一オブジェクトの指定で1件でなければ 406（行を変える前に呼ぶ） */
  const respond = (status: number, result: Row[]): Response => {
    const body = result.map((row) =>
      Object.fromEntries(selected.map((column) => [column, row[column]])),
    )
    if (!single) return Response.json(body, { status })
    if (body.length !== 1) {
      throw new PostgrestFailure(
        406,
        'PGRST116',
        'Cannot coerce the result to a single JSON object',
        `The result contains ${body.length} rows`,
      )
    }
    return Response.json(body[0], { status })
  }

  if (request.method === 'GET') {
    const order = params.get('order')
    const limit = params.get('limit')
    const sorted = order === null ? matched : matched.toSorted(parseOrder(columns, order))
    const offset = parseCount(params.get('offset') ?? '0')
    const count = limit === null ? MAX_ROWS : Math.min(parseCount(limit), MAX_ROWS)
    return respond(200, sorted.slice(offset, offset + count))
  }

  if (request.method === 'POST') {
    const inputs = pickColumns(
      columns,
      await readRows(request),
      params.get('columns'),
      missingIsDefault,
    )
    const added = inputs.map((input) => buildRow(columns, input))
    const response = representation ? respond(201, added) : new Response(null, { status: 201 })
    rows.push(...added)
    return response
  }

  // Supabase は条件のない更新・削除を拒否する
  if (filters.length === 0) {
    const verb = request.method === 'DELETE' ? 'DELETE' : 'UPDATE'
    throw new PostgrestFailure(400, '21000', `${verb} requires a WHERE clause`)
  }
  if (request.method === 'DELETE') {
    const response = representation ? respond(200, matched) : new Response(null, { status: 204 })
    matched.forEach((row) => rows.splice(rows.indexOf(row), 1))
    return response
  }
  const inputs = await readRows(request)
  if (inputs.length !== 1) throw new UnsupportedError('PATCH の本文は1件だけに対応しています')
  const changes = castRow(columns, inputs[0])
  const response = representation
    ? respond(
        200,
        matched.map((row) => ({ ...row, ...changes })),
      )
    : new Response(null, { status: 204 })
  matched.forEach((row) => Object.assign(row, changes))
  return response
}

function errorBody(status: number, code: string, message: string, details: string | null = null) {
  return Response.json({ code, message, details, hint: null }, { status })
}

/** `initial` を初期データとして作る（渡された配列と行はコピーし、書き換えない） */
export function createFakePostgrest(initial: Partial<FakeTables> = {}): FakePostgrest {
  // 本物の DB から返る表記にそろえるため、初期データも列の型に合わせて変換する
  const load = <T extends Row>(table: keyof FakeTables, rows: readonly T[] = []): T[] =>
    rows.map((row) => buildRow(columnsOf(table), row) as T)
  const tables: FakeTables = {
    categories: load('categories', initial.categories),
    study_topics: load('study_topics', initial.study_topics),
    time_entries: load('time_entries', initial.time_entries),
  }
  const requests: FakeRequest[] = []
  const unsupported: string[] = []
  const failures: { target: FakeRequest; error: FakeDbError }[] = []
  const hooks: { target: FakeRequest; run: () => void }[] = []

  const handle: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const { method } = request
    const url = new URL(request.url)
    const prefix = `${FAKE_SUPABASE_ENV.SUPABASE_URL}/rest/v1/`
    const table = request.url.startsWith(prefix)
      ? url.pathname.slice('/rest/v1/'.length)
      : request.url
    requests.push({ method, table })
    try {
      if (!Object.hasOwn(SCHEMA, table)) {
        throw new UnsupportedError('接続先かテーブルが未対応です')
      }
      const hook = hooks.findIndex(
        ({ target }) => target.method === method && target.table === table,
      )
      if (hook >= 0) hooks.splice(hook, 1)[0].run()
      const failure = failures.find(
        ({ target }) => target.method === method && target.table === table,
      )
      if (failure) return errorBody(500, failure.error.code, failure.error.message)
      return await execute(request, url.searchParams, table, tables)
    } catch (error) {
      if (error instanceof PostgrestFailure) {
        return errorBody(error.status, error.code, error.message, error.details)
      }
      // 想定外の例外（もどき自体の誤りなど）も、見落とさないように記録する
      const description = `${method} ${request.url}: ${String(error)}`
      unsupported.push(description)
      return errorBody(501, 'UNSUPPORTED', description)
    }
  }

  return {
    fetch: handle,
    tables,
    requests,
    unsupported,
    failOn: (target, error) => {
      failures.push({ target, error })
    },
    before: (target, run) => {
      hooks.push({ target, run })
    },
  }
}
