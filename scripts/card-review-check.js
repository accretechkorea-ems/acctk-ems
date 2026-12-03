// **명함 검토 대기** — 읽기 → 검토 → 승인 (2026-11-25).
//
//   node scripts/card-review-check.js
//
// 지키는 약속
//   ① 검토 대기(draft)는 **목록·검색·엑셀·중복 판정**에 나오지 않는다.
//   ② 승인은 status 를 active 로 바꾸고, 건너뛰기는 그 줄을 지운다(사건을 먼저 남긴다).
//   ③ 폰에는 「여러 장 등록」이 뜨지 않는다 — 검토 화면이 PC 전용이다.
//   ④ 쪽 이미지는 **브라우저 메모리**에만 있다 — 올리는 자리도 저장하는 자리도 없다.
//   ⑤ 목록 위의 띠(이어서·버리기)와 Enter/화살표.
//
// ※ 이 파일은 **열쇠 없이** 돈다(하네스 규칙) — 글자와 순수 함수만 본다.

const load = module.require.bind(module)
const path = load('path')
const fs = load('fs')
const Module = load('module')
const ROOT = path.join(__dirname, '..')
const ts = load(path.join(ROOT, 'node_modules/typescript'))

for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, filename) => {
    mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
        esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
      }, fileName: filename,
    }).outputText, filename)
  }
}
const origResolve = Module._resolveFilename
Module._resolveFilename = function (req, ...rest) {
  if (req.startsWith('@/')) req = path.join(ROOT, req.slice(2))
  return origResolve.call(this, req, ...rest)
}

const V = load(path.join(ROOT, 'lib/cardReview.ts'))
const CARD_FIELDS = load(path.join(ROOT, 'lib/businessCard.ts')).CARD_FIELDS
const READ_LIB_FACES = load(path.join(ROOT, 'lib/cardBulkRead.ts')).FACES_PER_REQUEST

let fails = 0
const eq = (name, got, want) => {
  const good = JSON.stringify(got) === JSON.stringify(want)
  if (!good) fails++
  console.log(`${good ? 'OK  ' : 'FAIL'} ${name}`)
  if (!good) console.log(`       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
}
const ok = (name, cond, hint) => {
  if (!cond) fails++
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${cond || !hint ? '' : `  — ${hint}`}`)
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
/** 키 차례는 뜻이 아니다 — 값만 견준다. */
const sortKeys = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))
const eqObj = (name, got, want) => eq(name, sortKeys(got), sortKeys(want))
const has = (p) => fs.existsSync(path.join(ROOT, p))

const SQL_PATH = 'db/business_cards_draft_20261125.sql'
const ROUTE_PATH = 'app/api/cards/import/route.ts'
const BULK_PATH = 'app/api/cards/ocr-bulk/route.ts'
const PAGE_PATH = 'app/cards/page.tsx'
const REVIEW_PATH = 'app/cards/import/page.tsx'
const MODAL_PATH = 'components/cards/BulkImportModal.tsx'
const FORM_PATH = 'components/cards/CardFormModal.tsx'

const R = has(ROUTE_PATH) ? read(ROUTE_PATH) : ''
const BULK = read(BULK_PATH)
const PAGE = read(PAGE_PATH)
const REVIEW = has(REVIEW_PATH) ? read(REVIEW_PATH) : ''
const MODAL = read(MODAL_PATH)

console.log('\n── ① 표와 칸 ──')
ok('SQL 파일이 있다', has(SQL_PATH))
const SQL = has(SQL_PATH) ? read(SQL_PATH) : ''
ok('status 와 import_page 를 더한다',
  /add column if not exists status\s+text not null default 'active'/.test(SQL)
  && /add column if not exists import_page int/.test(SQL))
ok('status 는 draft·active 둘뿐', /check \(status in \('draft', 'active'\)\)/.test(SQL))
ok('찾기 쉽게 인덱스', /create index if not exists business_cards_draft_idx/.test(SQL))
ok('스키마를 깨운다', /notify pgrst, 'reload schema'/.test(SQL))
ok('APPLIED.md 에 적용한 날을 적었다',
  /business_cards_draft_20261125\.sql[^|]*\|\s*2026-\d\d-\d\d/.test(read('db/APPLIED.md')))
eq('상태 이름', [V.STATUS_DRAFT, V.STATUS_ACTIVE], ['draft', 'active'])

console.log('\n── ② 검토 대기는 명함첩에 나오지 않는다 ──')
ok('목록이 active 만 담는다', PAGE.includes("String(r.status ?? STATUS_ACTIVE) === STATUS_ACTIVE"))
// 2026-12-03 V3 — 띠를 걷었다. 승인된 줄만 명함첩에 보이는 규칙은 그대로다
//   (목록 조회가 status 로 거른다) — 대기를 따로 들고 있지 않는다.
ok('승인된 줄만 명함첩에 보인다', PAGE.includes('STATUS_ACTIVE') && !PAGE.includes('setDrafts('))
// 2026-12-03 — 중복은 **그 주인의 명함첩**에서, 그중 등록된 줄만 본다.
//   `activeOnly` 를 ownerCards 가 받는다(lib/cardDupScope.ts).
ok('중복 판정도 active 만 본다',
  BULK.includes('ownerCards(supabaseAdmin, ownerId, { activeOnly: asDraft })'))
ok('읽은 줄은 draft 로 담는다',
  BULK.includes('...(asDraft ? { status: STATUS_DRAFT, import_page: page } : {})'))
ok('칸이 없으면 종전처럼 바로 등록', BULK.includes('hasDraftColumns'))
// 엑셀·검색은 목록이 준 줄(rows)만 본다 — rows 에 draft 가 없으므로 따라 들어가지 않는다.
// 2026-12-01 — 소유자 이름과 파일 이름을 함께 넘긴다(줄은 여전히 shown 그대로다).
ok('엑셀은 목록이 준 줄만 내보낸다', PAGE.includes('exportCardXlsx(shown, today, {')) 

console.log('\n── ③ 승인·건너뛰기·버리기 ──')
ok('라우트가 있다', has(ROUTE_PATH))
ok('POST · 로그인 필수', /export async function POST\(/.test(R) && /loadCaller\(\{ kind: 'login' \}/.test(R))
ok('내 대기 줄만 만진다',
  R.includes("if (data.status !== STATUS_DRAFT) return { row: null, schema: false }")
  && R.includes('Number(data.engineer_id ?? 0) !== Number(caller.engineer_id)'))
// 2026-12-03 — 승인은 status 와 **등록자 네 칸**을 함께 적는다(lib/cardRegistrar.ts).
//   전에는 status 만 바꿔서, 담을 때 등록자가 비어 있던 줄이 그대로 active 가 됐다.
ok('승인이 status 와 등록자를 함께 적는다',
  R.includes('{ ...fields, status: STATUS_ACTIVE, ...fill.fill }')
  && R.includes('registrarFill(divisionReader, caller, { rowDivision: row.division })'))
ok('승인 사건을 남긴다', R.includes('EVENT_APPROVED'))
ok('건너뛰기는 그 줄을 지운다', R.includes("action === 'skip'") && /\.delete\(\)\.eq\('card_id', cardId\)/.test(R))
ok('지우기 전에 사건을 먼저 남긴다',
  /await logEvent\(cardId, EVENT_SKIPPED[\s\S]{0,200}\.delete\(\)/.test(R))
eq('사건 이름', [V.EVENT_APPROVED, V.EVENT_SKIPPED], ['card_approved', 'card_skipped'])
ok('전부 승인', R.includes("action === 'approve_all'"))
ok('버리기', R.includes("action === 'discard'"))
ok('칸이 없으면 무엇을 돌려야 하는지 말한다',
  R.includes('business_cards_draft_20261125.sql') && R.includes('503'))

console.log('\n── ④ 검토 화면 ──')
ok('화면이 있다', has(REVIEW_PATH))
ok('세 단(목록·이미지·칸)', REVIEW.includes('쪽 목록') || REVIEW.includes('읽힌 내용'))
ok('Enter 로 승인', REVIEW.includes("if (e.key === 'Enter')") && REVIEW.includes('void approve()'))
ok('←/→ 로 이동',
  REVIEW.includes("e.key === 'ArrowLeft'") && REVIEW.includes("e.key === 'ArrowRight'"))
ok('글자를 치는 중에는 화살표를 듣지 않는다', REVIEW.includes('if (typing) return'))
/**
 * 2026-11-30 V2 — **막지 않고 묻는다**. 전에는 대기가 남으면 등록을 막았는데, 막힌
 * 사람이 할 수 있는 일은 「건너뛰기」로 그 줄을 지우는 것뿐이었다(보지 않은 것을
 * 지우게 만든다). 이제 확인 한 번을 받고 넘어간다 — 대기 줄은 **그대로 남는다**.
 */
ok('대기가 남으면 한 번 묻는다', REVIEW.includes('registerQuestion(tally.wait)') && REVIEW.includes('if (tally.wait > 0)'))
ok('그 물음이 무엇이 빠지는지 말한다', V.registerQuestion(3) === '대기 3건은 등록되지 않습니다. 계속할까요?')
ok('막던 함수는 사라졌다', V.blockedReason === undefined)
// 상단 줄 셋(단계·버리기·나중에 이어서)을 걷었다 — 나가도 대기 줄이 남으므로
// 「이어서」라고 말할 일이 없다. 「버리기」는 하단 왼쪽 **작은 빨간 링크**로 내려갔다.
ok('「나중에 이어서」 단추가 없다', !/>나중에 이어서</.test(REVIEW) && !/나중에 이어서<\/button>/.test(REVIEW))
ok('단계 줄이 없다', !/function Step\(/.test(REVIEW) && !REVIEW.includes('<Step done>올리기</Step>'))
// 가드는 경로로 판정한다 — 이 길이 없으면 「접근 권한이 없습니다」가 뜬다(2026-11-25 실측).
ok('검토 화면이 명함 권한을 따른다',
  read('lib/menuPerms.ts').includes("'/cards/import': 'business_cards'"))
ok('이미지가 없으면 안내', REVIEW.includes('을 보며 검토해 주세요'))
eq('대기만 손볼 수 있다', [V.isPending('wait'), V.isPending('approved'), V.isPending('merged')], [true, false, false])
// 2026-12-03 — 「실패」 칸이 늘었다(읽지 못한 면. scripts/card-fail-check.js 가 본다).
eq('집계', V.tallyOf(['approved', 'wait', 'skipped', 'merged', 'dup', 'none', 'empty']),
  { approved: 1, wait: 1, skipped: 1, merged: 1, dup: 1, none: 1, empty: 1, failed: 0 })
// 막던 blockedReason 은 2026-11-30 에 없앴다 — 위 ④ 에서 「사라졌다」를 본다.
eq('왼쪽 줄 글자', [
  V.rowLabel({ state: 'wait', name: '홍길동', company: '가나정밀' }),
  V.rowLabel({ state: 'merged', mergedInto: 2 }),
  V.rowLabel({ state: 'none' }),
  V.rowLabel({ state: 'empty' }),
], ['홍길동 · 가나정밀', '↳ 3쪽에 합침', '사람 없는 면', '빈 면'])
eq('쪽 글자', [V.pageLabel(13), V.pageRangeLabel(0, 19)], ['14쪽', '1~20쪽'])

console.log('\n── ④-ⓑ V2 — 한 묶음 500쪽 · 한 줄 · 칸 열셋 ──')
// ① 쪽 수 판정은 **올리기 전에** 한다(pdf-lib getPageCount). 읽지 않으므로 돈도 안 든다.
/**
 * ── 쪽 제한 40 → **500** (2026-12-02) ─────────────────────────────────
 *   조사해 보니 막는 것은 업로드도 서버도 아니었다 —
 *     업로드: PDF 를 **브라우저에서** 쪼개 **쪽마다 한 요청**으로 보낸다. 본문은 한 쪽뿐이라
 *             Vercel 4.5MB 와 무관하고, Storage 업로드도 없다.
 *     서버:   요청마다 한 쪽이라 40쪽 때와 같다. 요청은 **순차**라 동시 폭주도 없다.
 *     막힌 곳: **브라우저 메모리** — 500쪽을 미리 다 쪼개 들고 있었고(원본 크기만큼 두 배),
 *             그 반복이 메인 스레드를 수십 초 멎게 했다.
 *   그래서 쪼개기를 **게으르게** 고쳤다(보낼 때 그 쪽만). 원본 한 부는 메모리에 남으므로
 *   **파일 상한 150MB** 를 따로 두고, 쪽 이미지는 **최근 20쪽**만 들고 있는다.
 */
eq('한 번에 500쪽', V.MAX_PDF_PAGES, 500)
eq('파일 하나 150MB', V.MAX_PDF_BYTES, 150 * 1024 * 1024)
ok('고르는 즉시 쪽 수를 센다', /await pdfPageCount\(p\.file\)/.test(MODAL) && /export async function pdfPageCount/.test(read('lib/cardBulkRead.ts')))
ok('넘으면 시작이 눌리지 않는다', /const tooMany = totalPages > MAX_PDF_PAGES/.test(MODAL) && /disabled=\{picked\.length === 0 \|\| tooMany/.test(MODAL))
ok('쪽 거절 문구', V.tooManyPagesMessage(630).includes('500쪽 이하로 나눠서 올려 주세요'))
ok('크기 거절 문구', V.tooBigMessage(200 * 1024 * 1024).includes('150MB 이하로 나눠서 올려 주세요'))

// ── 한도 숫자는 **한 곳**에서만 (2026-12-03) ───────────────────────────────
/**
 * 안내문·오류 문구·검증 코드가 **같은 상수**를 본다. 숫자를 손으로 적어 두면 한도를
 * 올릴 때 한 곳이 빠진다 — 2026-12-02 에 40 → 500 으로 올리고도 「40쪽」이라 적힌
 * 자리를 찾느라 다시 훑어야 했다.
 */
eq('MB 환산도 상수다', V.MAX_PDF_MB, 150)
ok('상한을 MB 로 바꾸는 식이 한 곳뿐이다',
  (read('lib/cardReview.ts').match(/MAX_PDF_BYTES \/ \(1024 \* 1024\)/g) || []).length === 1,
  'MAX_PDF_MB 의 정의 한 줄에서만 환산한다')
ok('창은 환산하지 않는다', !/MAX_PDF_BYTES \/ \(1024 \* 1024\)/.test(MODAL))
// 창의 안내문에 숫자가 **박혀 있지 않다** — 전부 중괄호로 상수를 읽는다.
ok('안내문이 상수를 읽는다',
  MODAL.includes('한 번에 {MAX_PDF_PAGES}쪽 · 파일 하나 {MAX_PDF_MB}MB 까지'))
ok('안내문에 숫자를 적어 두지 않는다', !/한 번에 \d+쪽/.test(MODAL) && !/파일 하나 \d+MB/.test(MODAL))
// 파일 수 한도도 같은 곳에서 온다 — 쪽 한도와 **같은 수**다(400 이 박혀 있었다).
eq('파일 수 한도 = 쪽 한도', V.MAX_PICK_FILES, V.MAX_PDF_PAGES)
ok('창에 400 이 박혀 있지 않다', !/MAX_FILES = \d+/.test(MODAL) && !/slice\(0, 400\)/.test(MODAL))
ok('넘치면 조용히 버리지 않는다', /if \(all\.length > next\.length\) setNote\(tooManyFilesMessage\(all\.length\)\)/.test(MODAL))
ok('파일 수 거절 문구', V.tooManyFilesMessage(630).includes('630개') && V.tooManyFilesMessage(630).includes('500개까지만'))
// 쪽수가 적어도 파일이 크면 막는다 — 원본 한 부가 메모리에 남는다.
ok('크기로도 막는다', /const tooBig = picked\.find\(p => p\.file\.size > MAX_PDF_BYTES\)/.test(MODAL)
  && /if \(file\.size > MAX_PDF_BYTES\) \{ setNote\(tooBigMessage\(file\.size\)\); return \}/.test(MODAL))

// ①-ⓑ 준비 단계 — **쪼개지 않는다**. 원본을 한 번 열고 「뽑는 법」만 모은다.
ok('준비는 원본을 열기만 한다', /const src = await openPdf\(file\)/.test(MODAL)
  && !/splitPdf/.test(MODAL))
ok('쪽은 보낼 때 뽑는다', /get: \(\) => src\.pageFile\(i\)/.test(MODAL))
// 메인 스레드가 멎지 않게 파일마다 끊고 진행을 적는다.
ok('준비 진행을 적는다', /파일을 준비하는 중… \$\{at\}\/\$\{picked\.length\}/.test(MODAL)
  && /await new Promise\(r => setTimeout\(r, 0\)\)/.test(MODAL))
// 보내는 쪽도 그때 하나만 만든다.
{
  const BULK = read('lib/cardBulkRead.ts')
  // 2026-12-03 — 그 쪽을 **보내는 꼴로** 한 번 더 거친다(PDF → 1200px 그림).
  ok('보낼 때 한 쪽만 만든다', /const f = await forModel\(await pieceFile\(p\)\)/.test(BULK))
  ok('게으른 장을 받는다', /get\?: \(\) => Promise<File>/.test(BULK))
  ok('원본은 한 번만 연다', /export async function openPdf/.test(BULK) && /pageFile: async \(i: number\)/.test(BULK))
}

// ①-ⓒ 쪽 이미지는 **최근 20쪽**만. 넘치면 오래된 것부터 비운다.
{
  const S = load(path.join(ROOT, 'lib/cardImportSession.ts'))
  eq('캐시 상한', V.PAGE_CACHE_MAX, 20)
  S.putSession({
    batchId: 'b', fileName: 'f.pdf', total: 30, division: '계측',
    pages: Array.from({ length: 30 }, (_, i) => ({
      page: i, blob: null, piece: null, read: false, reason: null, cardId: null,
      mergedIntoPage: null, mergedBy: null, raw: null,
    })),
    usage: { input: 0, output: 0 },
  })
  for (let i = 0; i < 30; i++) S.putBlob(i, new Blob([new Uint8Array(1)]))
  eq('30쪽을 담아도 20쪽만 남는다', S.cachedPageCount(), 20)
  {
    const live = S.getSession()
    eq('남은 것은 **최근** 20쪽이다', live.pages.filter(p => p.blob != null).map(p => p.page),
      Array.from({ length: 20 }, (_, k) => 10 + k))
  }
  S.clearSession()
  eq('창을 닫으면 캐시도 빈다', S.cachedPageCount(), 0)
}
// pdf.js 문서는 쪽을 바꿀 때 거둔다 — 500쪽을 넘겨 보면 그 수만큼 쌓인다.
{
  const CANVAS = read('components/cards/PdfPageCanvas.tsx')
  ok('그린 뒤 쪽을 비운다', /page\.cleanup\(\)/.test(CANVAS))
  ok('쪽을 바꿀 때 문서를 거둔다', /doc\?\.destroy\?\.\(\)/.test(CANVAS))
}

// ② 읽는 일은 **검토 화면**이 한다 — 1쪽이 읽히면 그 줄부터 검토할 수 있다.
ok('검토 화면이 읽는다', REVIEW.includes('readCardPages({') && REVIEW.includes('onPage: r =>'))
// 「읽는 중 123/500 · 약 N분」 — 남은 시간은 어림이라 「약」을 붙인다.
eq('읽는 중 머리글', V.readingLabel(123, 500), '읽는 중 123/500 · 약 22분')
eq('다 읽으면 남은 시간이 없다', V.readingLabel(500, 500), '읽는 중 500/500')
eq('1분 미만도 약 1분', V.etaLabel(5), '약 1분')
eq('쪽당 대중 시간', V.SEC_PER_PAGE, 3.5)

// ②-ⓑ 중단·이어서 읽기 — 500쪽은 30분 전후다.
eq('멈춤 글자', V.pausedLabel(123, 500), '멈춤 123/500')
eq('단추 글자', [V.PAUSE_LABEL, V.RESUME_LABEL], ['멈추기', '이어서 읽기'])
ok('멈춤은 묶음 사이에서만 본다', /shouldStop: \(\) => getSession\(\)\?\.paused === true/.test(REVIEW))
ok('멈추면 다음 쪽부터 서지 않는다', /const pauseRead = \(\) => \{ setPaused\(true\)/.test(REVIEW))
// 이어서 읽기 — 깃발을 풀고 효과를 다시 건다(안 읽은 쪽부터).
ok('이어서 읽기가 다시 건다', /const resumeRead = \(\) => \{ setPaused\(false\); setRunAt\(n => n \+ 1\) \}/.test(REVIEW)
  && /\}, \[load, runAt\]\)/.test(REVIEW))
ok('멈춰 둔 묶음은 저절로 돌지 않는다', /if \(live\.paused\) return/.test(REVIEW))
// 탭을 닫았다 돌아오면 **원본이 없다** — 이어서 읽을 수 없고, 그 사실을 적는다.
eq('안내 글자', V.LOST_SOURCE_NOTE, '남은 쪽부터 다시 올려 주세요')
ok('그 안내를 화면이 쓴다', /\{LOST_SOURCE_NOTE\}/.test(REVIEW) && /const lostPages = useMemo/.test(REVIEW))
// 읽을 쪽은 **뽑는 법**으로 고른다(이미지를 들고 있는지는 보지 않는다).
ok('뽑는 법만 있으면 읽는다', /!p\.read && \(p\.piece \|\| p\.blob\)/.test(REVIEW))
ok('그 글자를 좌 목록 머리에 쓴다', REVIEW.includes('readingLabel(readDone, totalPages)'))
eq('요약 줄', V.listSummary({ pages: 40, cards: 15, approved: 0, wait: 15 }), '40쪽 · 명함 15장 · 승인 0 · 대기 15')

// ③ 우 칸은 **열세 칸 전부**다. 스크롤 없이 한눈에 선다.
eq('칸 열셋', CARD_FIELDS.length, 13)
ok('열세 칸이 다 선다', CARD_FIELDS.every(f => new RegExp(`f="${f}"|'${f}'`).test(REVIEW)))
ok('우 칸이 구르지 않는다', !/padding: 14, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto'/.test(REVIEW))

// ④ 단추는 **둘뿐** — 건너뛰기·다음을 걷었다.
ok('「‹ 이전」과 「승인 → 다음」', REVIEW.includes('‹ 이전') && REVIEW.includes('승인 → 다음'))
ok('건너뛰기 단추가 없다', !REVIEW.includes('>건너뛰기<') && !/const skip = useCallback/.test(REVIEW))

// ⑤ 합치기·분리 — **이웃끼리만** 잇는다(위·아래 둘 다, 2026-12-01).
eq('맨 위 줄은 위와 합칠 곳이 없다', [V.canMergeUp(0), V.canMergeUp(1)], [false, true])
eq('맨 아래 줄은 아래와 합칠 곳이 없다', [V.canMergeDown(2, 3), V.canMergeDown(1, 3)], [false, true])
ok('화면도 이웃만 잇는다', REVIEW.includes('const other = visible[spot + dir]'))
eq('쪽 칩', V.mergeChipLabel([2, 3]), '3·4')
ok('칩을 누르면 분리한다', REVIEW.includes('onClick={() => split(') && /const split = \(page: number\)/.test(REVIEW))

// ⑥ 하단 — 집계 · 버리기 링크 · 두 단추.
// 2026-12-01 — 한 장씩 버릴 수 있게 되면서 **「버림 N」**이 집계에 들어왔다.
eq('하단 집계', V.tallyLabel({ approved: 3, wait: 2, skipped: 4, merged: 1, dup: 0, none: 1, empty: 0 }), '승인 3 · 대기 2 · 버림 4 · 없음 1 · 합침 1')
eq('두 단추 글자', [V.approveAllLabel(2), V.registerLabel(3)], ['남은 2건 전부 승인', '등록 (승인 3건)'])
ok('하단이 그 글자를 쓴다', REVIEW.includes('approveAllLabel(tally.wait)') && REVIEW.includes('registerLabel(tally.approved)'))
// 2026-11-25 3차 — 앞뒷면만 합치는 것이 아니다. 「뒷면」 대신 **합쳐 들어간 쪽**을 적는다.
ok('합친 줄에 「뒷면」이라 적지 않는다', !V.rowLabel({ state: 'merged', mergedInto: 2 }).includes('뒷면'))

console.log('\n── ⑧ 이 묶음 버리기 ──')
// 2026-11-30 — 되돌릴 수 없는 일은 **하단 왼쪽 작은 링크**다(상단 큰 단추였다).
/**
 * 2026-12-03 V3 — **「이 묶음 버리기」를 걷었다.** 떠나는 것이 곧 버리는 것이다
 * (leave 가 묻고 그 묶음의 draft 를 지운다). 단추 둘이 같은 일을 하면 하나는 늘
 * 거짓말이 된다 — 「버리기」를 누르지 않고 나가도 사라졌다.
 */
// ⚠ **주석을 걷은 글**로 본다 — 「걷었다」를 적어 둔 주석이 검사에 걸리지 않게.
ok('「이 묶음 버리기」가 없다', !REVIEW
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n')
  .includes('이 묶음 버리기'))
ok('떠날 때 묻고 지운다', /message: leaveQuestion\(pending\)/.test(REVIEW)
  && /action: 'discard', import_batch_id: batchId/.test(REVIEW))
ok('그 묶음만 버린다', REVIEW.includes("action: 'discard', import_batch_id: batchId"))
// 2026-12-03 V3 — 버리고 나가는 길이 **떠나는 길 하나**로 합쳐졌다.
ok('지운 뒤 목록으로 나간다',
  /clearSession\(\)[\s\S]{0,60}router\.push\('\/cards'\)/.test(REVIEW))
ok('라우트에 버리기가 있다', read('app/api/cards/import/route.ts').includes("action === 'discard'"))
ok('물음이 **되돌릴 수 없다**를 적는다', V.discardQuestion(3).includes('되돌릴 수 없습니다'))

console.log('\n── ④-ⓓ 명함 한 장 버리기 (2026-12-01) ──')
/**
 * 묶음을 통째로 버리는 하단 링크와는 **다른 일**이다. 이쪽은 그 줄을 지우지 않는다 —
 * 「등록하지 않는다」고 표시만 하고, 좌 목록에서 그 줄을 눌러 되살린다. 그래서 묻지 않는다.
 */
eq('칩 글자', V.REVIEW_LABEL.skipped, '버림')
eq('단추 글자 둘', [V.DISCARD_ONE_LABEL, V.RESTORE_ONE_LABEL], ['버리기', '되살리기'])
// 오른쪽 아래는 **단추 셋**이다 — 이전 · 버리기 · 승인.
ok('단추 셋', REVIEW.includes('‹ 이전') && REVIEW.includes('{DISCARD_ONE_LABEL}') && REVIEW.includes('승인 → 다음'))
ok('버리기는 빨간 글자', /\{ \.\.\.btn\(\), color: DANGER \}[\s\S]{0,320}DISCARD_ONE_LABEL/.test(REVIEW))
ok('묻지 않는다', !/confirm\([\s\S]{0,120}DISCARD_ONE_LABEL/.test(REVIEW))
ok('버리면 다음 장으로', /const discardOne = useCallback\(\(\) => \{[\s\S]{0,260}goNext\(\)/.test(REVIEW))
ok('되살릴 수 있다', /const restoreOne = useCallback/.test(REVIEW) && /state: 'wait'/.test(REVIEW))
ok('Delete 키로도 버린다', /e\.key === 'Delete'[\s\S]{0,60}discardOne\(\)/.test(REVIEW))
ok('좌 목록은 회색 취소선', /textDecoration: r\.state === 'skipped' \? 'line-through'/.test(REVIEW))
// 등록에서 빠진다 — 서버에는 아무것도 보내지 않으므로 그 줄은 draft 로 남는다.
ok('버린 줄은 서버로 가지 않는다', !/action: 'skip', card_id: r\.cardId/.test(REVIEW) || /kids/.test(REVIEW))
// 2026-12-03 — 버린 줄을 빼는 길이 바뀌었다. 전에는 「버린 줄이 있으면 한 줄씩」
//   이었는데, 그 길의 필터에 `r.cardId` 가 있어 draft 줄이 없는 대기가 **조용히
//   빠졌다**(400쪽에서 4건). 이제 화면이 **승인할 번호를 골라** 보내므로 버린 줄은
//   애초에 들지 않는다 — 조건은 상태 하나다(scripts/card-approve-all-check.js).
ok('전부 승인에서도 빠진다',
  /r\.state === 'wait' && r\.mergedIntoPage == null && \(pick == null \|\| pick\.has\(r\.page\)\)/.test(REVIEW)
  && !/const dropped = rows\.some/.test(REVIEW))
// 대기 확인창의 N 은 **대기만** 센다(버린 줄은 대기가 아니다).
eq('버린 줄은 대기에 들지 않는다', V.tallyOf(['wait', 'skipped', 'skipped']).wait, 1)
eq('버림은 따로 센다', V.tallyOf(['wait', 'skipped', 'skipped']).skipped, 2)

console.log('\n── ④-ⓔ 이름은 어느 칸에 서나 (2026-12-01) ──')
/**
 * 영문 면을 먼저 읽으면 「Sin-Ae Kwon」이 **이름 칸**에 박혔다. 그러면 좌 목록에서도
 * 그 사람을 못 찾고, 나중에 한글 면을 합쳐도 이름 칸이 이미 차 있어 안 바뀐다.
 */
ok('로마자뿐인 글자를 가린다', V.isLatinText('Sin-Ae Kwon') && V.isLatinText('ACCRETECH (KOREA)'))
ok('한글·한자·가나는 아니다', !V.isLatinText('권신애') && !V.isLatinText('株式会社XYZ') && !V.isLatinText('ヤマダ'))
ok('빈 글자는 아니다', !V.isLatinText('') && !V.isLatinText('   '))
// 한 면을 읽을 때 — 로마자뿐인 이름·회사는 **영문 칸**으로 간다.
eqObj('한 면도 제 칸에', V.placeFace({ name: 'Sin-Ae Kwon', company: 'ACCRETECH KOREA', mobile: '010-1' }),
  { name_en: 'Sin-Ae Kwon', company_en: 'ACCRETECH KOREA', mobile: '010-1' })
eqObj('한글 면은 그대로', V.placeFace({ name: '권신애', company: '(주)아크레텍코리아' }),
  { name: '권신애', company: '(주)아크레텍코리아' })

// ── 권신애 케이스 — **영문 면(7쪽)이 먼저**이고 한글 면(8쪽)이 뒤다 ──
const K7 = { name: 'Sin-Ae Kwon', company: 'ACCRETECH KOREA', position: 'Manager', email: 'sa.kwon@acc.com', mobile: '010-5555-6666' }
const K8 = { name: '권신애', company: '(주)아크레텍코리아', position: '책임', department: '영업팀', address: '화성시 동탄' }
eqObj('비라틴 면이 사람 칸을 가져간다', V.mergeCardFaces([K7, K8]), {
  name: '권신애', company: '(주)아크레텍코리아', position: '책임', department: '영업팀',
  address: '화성시 동탄', name_en: 'Sin-Ae Kwon', company_en: 'ACCRETECH KOREA',
  email: 'sa.kwon@acc.com', mobile: '010-5555-6666',
})
// 차례가 바뀌어도 **같은 답**이다 — 분리했다 다시 합쳐도 제자리에 선다.
eqObj('차례가 바뀌어도 같다', V.mergeCardFaces([K8, K7]), V.mergeCardFaces([K7, K8]))
// 좌 목록의 이름도 그 규칙을 따른다(「Sin-Ae Kwon」이 아니라 「권신애」).
eq('목록 글자', V.rowLabel({ state: 'wait', name: V.mergeCardFaces([K7, K8]).name, company: V.mergeCardFaces([K7, K8]).company }),
  '권신애 · (주)아크레텍코리아')
// 연락할 길은 **주 면**(한글 면) 값이다 — 2026-12-03 에 「먼저 읽힌 값」에서 바꿨다.
//   회사 소개 면이 앞에 오는 명함에서 대표 번호·info@ 가 그 사람의 번호를 덮었다.
eq('연락할 길은 주 면 값', V.mergeCardFaces([
  { name: 'Kim', mobile: '010-1111-1111' },
  { name: '김철수', mobile: '010-2222-2222' },
]).mobile, '010-2222-2222')
// 주 면에 없으면 다른 면 값을 쓴다(떨어뜨리지 않는다).
eq('주 면에 없으면 다른 면', V.mergeCardFaces([
  { name: 'Kim', mobile: '010-1111-1111' },
  { name: '김철수' },
]).mobile, '010-1111-1111')

// ── KSTA 케이스(5·6) — 사람 없는 면이 **앞**에 온다 ──
const K5 = { company: 'KSTA', website: 'https://ksta.co.kr', email: 'info@ksta.co.kr' }
const K6 = { name: '홍길동', position: '차장', company: '(주)KSTA', email: 'gd.hong@ksta.co.kr' }
eqObj('사람 있는 면이 주인', V.mergeCardFaces([K5, K6]), {
  name: '홍길동', position: '차장', company: '(주)KSTA', company_en: 'KSTA',
  // 대표 메일(info@)이 **그 사람의 메일을 덮지 않는다** — 2026-12-03 에 고쳤다.
  email: 'gd.hong@ksta.co.kr', website: 'https://ksta.co.kr',
})
eq('칩은 쪽 순서 그대로', V.mergeChipLabel([5, 4]), '5·6')

console.log('\n── ⑤ 쪽 이미지는 서버에 가지 않는다 ──')
ok('메모리에만 둔다(모듈 변수)', read('lib/cardImportSession.ts').includes('let session: ImportSession | null = null'))
ok('object URL 로만 쓴다', REVIEW.includes('URL.createObjectURL'))
ok('떠날 때 거둔다', REVIEW.includes('URL.revokeObjectURL'))
ok('검토 화면이 파일을 올리지 않는다',
  !/fetch\([^)]*,\s*\{[^}]*body:\s*(body|form)\b/.test(REVIEW) && !/new FormData\(\)/.test(REVIEW))
ok('검토 라우트가 파일을 받지 않는다', !/formData\(\)/.test(R) && !/storage\./.test(R))

console.log('\n── ⑥ 고르면 바로 검토 화면으로 ──')
ok('20쪽씩 끊던 길은 없앴다', V.REVIEW_CHUNK === undefined && !MODAL.includes('REVIEW_CHUNK'))
ok('고르자마자 검토 화면으로', MODAL.includes("router.push('/cards/import')"))
ok('쪽 이미지를 들고 간다', MODAL.includes('putSession({') && MODAL.includes('blob: p.file'))
ok('아직 읽지 않았다고 적어 보낸다', MODAL.includes('read: false'))
// 2026-11-30(단건 6) — 단추가 아니라 **길**로 가린다. 좁은 화면에서는 검토 화면으로
// 보내지 않고(그 화면이 PC 전용이다) 그 자리에서 첫 쪽을 읽는다.
ok('폰에서는 검토 화면으로 보내지 않는다', read(FORM_PATH).includes('const toBulk = onBulk && !narrow'))

console.log('\n── ⑦ 목록 위의 띠는 **걷었다** (2026-12-03 V3) ──')
/**
 * 「검토 대기 N장 … 이어서 / 버리기」가 명함첩 위에 서 있었다. 그 길이 **쌓이기만
 * 했다** — 검토를 끝내지 않고 나가면 draft 가 남고, 「이어서」를 눌러도 쪽 이미지는
 * 메모리뿐이라 **글자만** 보며 검토해야 했다. 그리고 명함첩·검색·엑셀에 나오지
 * 않으니 아무도 치우지 않았다(255쪽·259쪽 시험으로 수백 줄이 쌓였다).
 *
 * 이제 **검토 화면을 떠나면 그 묶음이 사라진다** — 이어 볼 것이 없으므로 띠도 없다.
 * 옛 draft 는 db/cards_draft_cleanup_20261203.sql 이 한 번 치운다.
 */
ok('띠가 없다', !PAGE.includes('pendingBannerLabel'))
ok('「이어서」가 없다', !/cards\/import\?batch=/.test(PAGE))
ok('명함첩에서 대기를 버리는 길도 없다', !PAGE.includes('discardDrafts'))
ok('대기를 들고 있지 않는다', !PAGE.includes('setDrafts('))
// 글자는 남겨 둔다 — 「+ 명함」 쪽에서 쓸 수 있고, 지우면 되돌릴 때 다시 적어야 한다.
ok('글자 함수는 그대로 있다', typeof V.pendingBannerLabel === 'function')
console.log('\n── ⑨ V2 보정 — 배치·그림·합침·읽기 정확도 (2026-11-30) ──')
const READ = read('lib/cardBulkRead.ts')
const SESSION2 = read('lib/cardImportSession.ts')
const OCR = read('app/api/cards/ocr-bulk/route.ts')

// ── (e) 배치 320/520 · 브라우저 PDF 뷰어 금지 ──
// 2026-12-01 — 좌 320 에서는 「이름 · 회사」가 거의 늘 잘렸다. 400 으로 넓혔다.
ok('좌 400 · 우 520', /const LEFT_W = 400/.test(REVIEW) && /const RIGHT_W = 520/.test(REVIEW))
ok('가운데는 남는 폭 전부', /flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column'/.test(REVIEW))
// 브라우저 PDF 뷰어는 제 크롬을 들고 와 명함이 작게 박혔다 — 캔버스에 직접 그린다.
ok('iframe·embed 가 없다', !/<iframe/.test(REVIEW) && !/<embed/.test(REVIEW))
ok('캔버스로 그린다', /<PdfPageCanvas/.test(REVIEW) && /getDocument/.test(read('components/cards/PdfPageCanvas.tsx')))
ok('칸의 92% 에 맞춘다', /const FIT = 0\.92/.test(read('components/cards/PdfPageCanvas.tsx')))
ok('장치 화소로 그린다(글자가 뭉개지지 않게)', /devicePixelRatio/.test(read('components/cards/PdfPageCanvas.tsx')))
ok('좌 줄은 말줄임하지 않는다', !/textOverflow: 'ellipsis',\s*$[\s\S]{0,120}rowLabel/m.test(REVIEW))

// ── (c) 한 면씩 요청 — 옆 명함 값이 섞이지 않는다 ──
eq('한 요청에 한 면', READ_LIB_FACES, 1)
ok('그 수로 끊어 보낸다', /base \+= FACES_PER_REQUEST/.test(READ) && /slice\(base, base \+ FACES_PER_REQUEST\)/.test(READ))
// 섞임을 막는 두 번째 자리 — 합칠 때도 **앞면 값을 덮지 않는다**.
eq('뒷면이 앞면 이름을 덮지 않는다',
  V.mergeFaces({ name: '김준희', company: '가나정밀' }, { name: 'Junhee Kim', name_en: 'Junhee Kim' }),
  { name: '김준희', company: '가나정밀', name_en: 'Junhee Kim' })

// ── (a) 일본어 면 + 영문 면, 이메일이 같으면 한 명함 ──
const JP = { name: '山田太郎', company: '株式会社XYZ', email: 'T.Yamada@xyz.co.jp', mobile: '090-1234-5678' }
const EN = { name_en: 'Taro Yamada', company_en: 'XYZ Corp.', email: 't.yamada@XYZ.co.jp', fax: '03-1111-2222' }
ok('이메일이 같으면 한 사람으로 본다(대소문자 무시)', V.suggestMerge(JP, EN))
eqObj('합치면 제 칸에 선다', V.mergeFaces(JP, EN), {
  name: '山田太郎', company: '株式会社XYZ', email: 'T.Yamada@xyz.co.jp', mobile: '090-1234-5678',
  name_en: 'Taro Yamada', company_en: 'XYZ Corp.', fax: '03-1111-2222',
})
// 팩스·대표 전화만 같은 두 사람은 **합치지 않는다**(같은 회사면 늘 같은 값이다).
ok('팩스가 같다고 합치지 않는다', !V.suggestMerge(
  { name: '김준희', fax: '031-111-2222', phone: '031-111-2200' },
  { name: '박상욱', fax: '031-111-2222', phone: '031-111-2200' }))
ok('휴대폰이 같으면 합친다', V.suggestMerge({ name: '김', mobile: '010-1234-5678' }, { name_en: 'Kim', mobile: '01012345678' }))

// ── (b) 사람 없는 면 + 앞 면과 같은 회사 → 그 뒷면 ──
ok('회사가 같으면 뒷면으로 본다', V.suggestBack({ company: '(주)가나정밀' }, { company: '가나정밀' }))
ok('이메일 도메인이 같아도 뒷면', V.suggestBack({ email: 'a@gana.co.kr' }, { email: 'info@gana.co.kr' }))
ok('남의 면은 뒷면이 아니다', !V.suggestBack({ company: '가나정밀' }, { company: '다라정밀' }))
ok('사람이 있으면 뒷면이 아니다', !V.suggestBack({ company: '가나정밀' }, { company: '가나정밀', name: '박상욱' }))
ok('화면이 두 규칙으로 제안한다', /suggestMerge\(prevRaw, raw\) \|\| suggestBackBetween\(prevRaw, raw\)/.test(REVIEW))

console.log('\n── ④-ⓒ 합치는 방향 — 사람 있는 줄이 주인 (2026-12-01) ──')
/**
 * ── KSTA 케이스 ───────────────────────────────────────────────────────
 *   회사 소개 면이 **앞**에 오는 명함첩이 있다(5쪽 = 사람 없는 면, 6쪽 = 그 회사 사람).
 *   전에는 「↑ 위에 합치기」뿐이라 **사람 있는 줄을 사람 없는 줄에** 밀어 넣게 됐다 —
 *   그러면 목록에서 그 사람이 사라지고, 승인할 이름도 없어진다.
 */
const KSTA_BACK = { company: 'KSTA', website: 'https://ksta.co.kr', email: 'info@ksta.co.kr' }
const KSTA_FRONT = { name: '홍길동', position: '차장', company: '(주)KSTA', email: 'gd.hong@ksta.co.kr' }
ok('사람 없는 면이 **앞**에 와도 한 명함으로 본다', V.suggestBackBetween(KSTA_BACK, KSTA_FRONT))
ok('뒤에 와도 그대로', V.suggestBackBetween(KSTA_FRONT, KSTA_BACK))
ok('남의 면은 아니다', !V.suggestBackBetween(KSTA_BACK, { name: '김철수', company: '다라정밀', email: 'kim@dara.co.kr' }))
// 그 둘을 합치면 **사람 있는 면이 주인**이고, 뒷면은 빈 칸만 채운다.
eqObj('합친 값', V.mergeFaces(KSTA_FRONT, KSTA_BACK), {
  name: '홍길동', position: '차장', company: '(주)KSTA', email: 'gd.hong@ksta.co.kr',
  website: 'https://ksta.co.kr', company_en: 'KSTA',
})
// 화면도 그 방향으로 끌어온다(앞 면이 사람 없는 면이면 **이 줄로** 당긴다).
ok('앞 면을 뒷면으로 당긴다', /isFaceless\(prevRaw\) && !isFaceless\(raw\)/.test(REVIEW)
  && /setMerge\(prevPage, r\.page, 'suggest'\)/.test(REVIEW))

// 손으로 합칠 때의 방향 — 줄이 정한다.
eq('사람 없는 줄은 아래로', V.mergeWay({ faceless: true, prevFaceless: false, hasPrev: true, hasNext: true }), 'down')
eq('아래가 없으면 위로', V.mergeWay({ faceless: true, prevFaceless: false, hasPrev: true, hasNext: false }), 'up')
eq('위가 사람 없는 면이면 끌어온다', V.mergeWay({ faceless: false, prevFaceless: true, hasPrev: true, hasNext: true }), 'pull')
eq('그 밖에는 위로', V.mergeWay({ faceless: false, prevFaceless: false, hasPrev: true, hasNext: true }), 'up')
eq('맨 위의 사람 있는 줄은 합칠 곳이 없다', V.mergeWay({ faceless: false, prevFaceless: false, hasPrev: false, hasNext: true }), null)
eq('줄에 뜨는 글자 셋', [V.MERGE_WAY_LABEL.up, V.MERGE_WAY_LABEL.down, V.MERGE_WAY_LABEL.pull],
  ['↑ 위 명함에 합치기', '↓ 아래 명함에 합치기', '↑ 위 면을 뒷면으로'])
/**
 * 2026-12-01 — 방향을 **사람이 고른다**. 규칙으로 하나를 골라 주던 길(mergeWay)은 걷었다:
 * 「없음」 줄에서도 아래와 합칠 수 있어야 하고, 무엇이 될지는 누르기 전에 보여야 한다.
 *
 * ⚠ 그 단추는 **늘 보인다**. 전에는 줄 안에 두고 호버 때만 켰는데, 그 규칙(.row-act)은
 *   .site-row·.tl-row 아래에서만 켜진다 — 이 줄은 .card-row 라 **opacity 0 그대로**였다.
 */
ok('단추 셋이 늘 보인다', REVIEW.includes('↑ 위와 합치기') && REVIEW.includes('↓ 아래와 합치기') && REVIEW.includes('>분리</button>'))
ok('줄 안의 호버 단추는 걷었다', !/className="row-act"/.test(REVIEW))
ok('할 수 있는 것만 눌린다', /const mergeAbility = useMemo/.test(REVIEW)
  && /disabled=\{!mergeAbility\.up\}/.test(REVIEW) && /disabled=\{!mergeAbility\.down\}/.test(REVIEW)
  && /disabled=\{!mergeAbility\.split\}/.test(REVIEW))
// 이미 다른 줄에 합쳐진 줄이면 **푸는 일만**.
ok('합쳐진 줄은 분리만', /if \(row\.mergedIntoPage != null\) return \{ up: false, down: false, split: true \}/.test(REVIEW))
// 「없음」 줄도 아래와 합칠 수 있다 — 방향을 규칙이 막지 않는다.
ok('없음 줄도 아래와 합친다', /up: spot > 0,/.test(REVIEW) && /down: spot >= 0 && spot < visible\.length - 1,/.test(REVIEW))
ok('M = 위 · Shift+M = 아래', /mergeToward\(e\.shiftKey \? 1 : -1\)/.test(REVIEW))

// 칩과 앞|뒤 토글 — **쪽 순서**로 적고, 이름은 사람 있는 면이 「앞」이다.
eq('칩은 쪽 순서', V.mergeChipLabel([5, 4]), '5·6')
ok('토글도 쪽 순서', /\[cur\.page, \.\.\.group\]\.sort\(\(a, b\) => a - b\)/.test(REVIEW))
ok('사람 있는 면이 「앞」', /p === cur\.page \? '앞' : '뒤'/.test(REVIEW))

// ── (d) 서버가 합친 것도 분리된다 ──
ok('라우트가 면의 원본을 함께 내려보낸다', /const face = \{ \.\.\.row \}/.test(OCR) && /fields: face/.test(OCR))
ok('세션이 면의 원본을 들고 있다', /raw: FaceRaw \| null/.test(SESSION2))
ok('합침은 묶음 정보일 뿐이다', /export function setMerge/.test(SESSION2) && /mergedIntoPage: parent/.test(SESSION2))
// 2026-12-01 — 떼어 낸 면도 **제 칸에** 놓는다(로마자뿐인 이름은 영문 이름으로).
// 2026-12-03(3절 3-2) — 떼어 낸 면은 제 원본으로 돌아가되 **손댄 칸은 남는다**.
ok('분리하면 그 면의 원본으로 돌아간다', REVIEW.includes('placeFace(r.raw)'))
ok('「다시 읽어야 합니다」 토스트가 사라졌다', !REVIEW.includes('읽을 때 합쳐진 면입니다'))
ok('떼어 낸 면도 승인된다(줄을 세운다)', /action: 'create_draft'/.test(REVIEW) && read('app/api/cards/import/route.ts').includes("action === 'create_draft'"))
ok('합친 상태는 나갔다 와도 남는다', /setMerge\(page, parent, 'user'\)/.test(REVIEW) && /setMerge\(r\.page, r\.mergedIntoPage, 'ocr'\)/.test(REVIEW))
ok('키 M 으로도 합친다', /e\.key === 'm' \|\| e\.key === 'M'/.test(REVIEW))

// ── 회사명 제안 — 자동으로 바꾸지 않는다 ──
eq('같은 회사로 보이면 권한다', V.suggestCompany('대진정밀', ['대진정밀(주)', '다라전자']), '대진정밀(주)')
eq('품는 관계도 권한다', V.suggestCompany('가나', ['가나정밀']), '가나정밀')
eq('남이면 권하지 않는다', V.suggestCompany('대진정밀', ['다라전자']), null)
eq('이미 같은 글자면 권하지 않는다', V.suggestCompany('가나정밀', ['가나정밀']), null)
eq('제안 줄 글자', V.companySuggestLabel('대진정밀(주)'), '기존: 대진정밀(주) ← 이걸로')
ok('누를 때만 바뀐다', /onClick=\{\(\) => setField\('company', companyHit\)\}/.test(REVIEW))

console.log('\n── 손으로 고친 값은 합치고 풀어도 남는다 (2026-12-03, 3절 3-2) ──')
/**
 * ── 무엇이 잘못돼 있었나 ───────────────────────────────────────────────
 *   합치거나 풀 때마다 보이는 값이 **원본으로 돌아갔다**. 이름을 고쳐 둔 뒤 뒷면을
 *   붙이면 고친 것이 사라진다 — 고치고 합치고를 오가는 화면에서 그것은
 *   「고치지 말고 기다려라」는 말과 같다.
 *
 * ── 지금 지키는 것 ─────────────────────────────────────────────────────
 *   합치기·분리 모두 **손댄 칸을 덮지 않는다**(pickEdited). 손댄 표시도 이어진다
 *   (autoOf) — 그래야 다음 합치기에서도 그 칸을 다시 지킨다.
 *   되돌리려면 **「원본으로」**를 누른다.
 */
ok('합칠 때 손댄 칸을 덮지 않는다', /const form = \{ \.\.\.mergeCardFaces\(faces\), \.\.\.pickEdited\(r\) \}/.test(REVIEW))
ok('풀 때도 덮지 않는다', /const form = \{ \.\.\.placeFace\(r\.raw\), \.\.\.pickEdited\(r\) \}/.test(REVIEW))
ok('손댄 표시가 이어진다', /function autoOf\(form: Record<string, string>, row: Row\): Set<string>/.test(REVIEW)
  && (REVIEW.match(/auto: autoOf\(form, r\)/g) || []).length === 3)
ok('「원본으로」가 있다', /onClick=\{\(\) => \{ const row = rows\[at\]; if \(row\) resetRow\(row\.page\) \}\}/.test(REVIEW)
  && /style=\{faceBtn\(hasEdits\)\}>원본으로<\/button>/.test(REVIEW))
ok('고친 칸이 없으면 눌리지 않는다', /disabled=\{!hasEdits\}/.test(REVIEW))
ok('되돌리면 읽힌 값이다', /const resetRow = \(page: number\) => \{/.test(REVIEW)
  && /const form = faces\.length > 1 \? mergeCardFaces\(faces\) : placeFace\(r\.raw\)/.test(REVIEW))

console.log('\n── ⑥ 검토 V2 버그 넷 (2026-12-03) ──')

// ── [1] 사람 없는 면에서도 **버릴 수 있다** ──────────────────────────────
//   전에는 「대기」만 버려졌다. 사람 없는 면에서 단추는 눌리는데 아무 일도 없었다.
ok('대기는 버린다', V.canDiscard('wait', false))
ok('사람 없는 면도 버린다', V.canDiscard('none', false))
ok('빈 면도 버린다', V.canDiscard('empty', false))
ok('중복도 버린다', V.canDiscard('dup', false))
ok('읽는 중은 못 버린다', !V.canDiscard('reading', false))
ok('이미 승인한 줄은 못 버린다', !V.canDiscard('approved', false))
ok('이미 버린 줄은 되살리기다', !V.canDiscard('skipped', false))
ok('남의 줄에 합쳐진 면은 못 버린다', !V.canDiscard('wait', true))
// 화면도 그 함수로 가린다 — 단추와 Delete 가 같은 길을 쓴다.
ok('단추가 canDiscard 로 막힌다', /disabled=\{busy \|\| !cur \|\| !canDiscard\(cur\.state, cur\.mergedIntoPage != null\)\}/.test(REVIEW))
ok('Delete 도 같은 길', /if \(!row \|\| !canDiscard\(row\.state, row\.mergedIntoPage != null\)\) return/.test(REVIEW))

// ── [2] 지어낸 이름을 막는다 ────────────────────────────────────────────
{
  const OCR = read('lib/cardOcrServer.ts')
  const JSONLIB = load(path.join(ROOT, 'lib/businessCardOcr.ts'))
  // ⓐ 프롬프트 — 「보이는 글자만」과 person 칸.
  ok('보이는 글자만 적으라고 **먼저** 말한다', /\*\*사진에 보이는 글자만\*\*/.test(OCR))
  ok('이름이 없으면 person: false', /person 을 false 로/.test(OCR) && /"person": true/.test(OCR))
  ok('지어내지 말라고 못 박는다', /지어내지 않는다/.test(OCR) && /null 이 \*\*언제나 낫다\*\*/.test(OCR))
  // 지시문의 **보기 이름**이 그대로 답으로 나오던 자리 — 사람 이름 보기를 걷었다.
  ok('지시문에 지어낼 이름 보기를 두지 않는다', !/김재동|고교시/.test(OCR))
  ok('보기 글자는 답이 아니라고 적는다', /보기 글자는 \*\*답이 아니다\*\*/.test(OCR))
  // ⓑ 코드 — 모델이 아니라고 하면 이름 칸을 비운다.
  ok('없다고 하면 이름 칸을 비운다', /const person = personFromJson\(json\)/.test(OCR)
    && /if \(!person\) \{[\s\S]{0,90}fields\.name = ''[\s\S]{0,60}fields\.name_en = ''/.test(OCR))
  ok('사람 없는 면으로도 센다', /back: backSideFromJson\(json\) \|\| !person/.test(OCR))
  ok('칸이 없는 옛 응답은 종전대로', JSONLIB.personFromJson({}) === true)
  ok('false 면 거짓', JSONLIB.personFromJson({ person: false }) === false)
  ok('글자 \'false\' 도 거짓', JSONLIB.personFromJson({ person: 'false' }) === false)
  ok('true 면 참', JSONLIB.personFromJson({ person: true }) === true)
  // ⓒ 판정이 틀렸을 때 **사람이 뒤집는 길** — 전에는 「고칠 수 없습니다」뿐이었다.
  eq('단추 글자', V.MAKE_PERSON_LABEL, '사람 있음으로 바꾸기')
  ok('사람 없는 면·빈 면에만 뜬다', V.canMakePerson('none') && V.canMakePerson('empty')
    && !V.canMakePerson('wait') && !V.canMakePerson('approved') && !V.canMakePerson('dup'))
  ok('화면에 그 단추가 있다', /\{canMakePerson\(cur\.state\) && \(/.test(REVIEW) && /\{MAKE_PERSON_LABEL\}/.test(REVIEW))
  ok('누르면 대기가 된다', /const makePerson = useCallback/.test(REVIEW))
  // 되읽기가 그 대기를 다시 「없음」으로 내리지 않는다(적던 폼이 사라지지 않게).
  //   「그래도 등록」을 누른 중복도 같다(2026-12-03) — 사람이 한 일이라 그대로 둔다.
  ok('되읽기가 되돌리지 않는다',
    /old\.state === 'wait' && \(state === 'none' \|\| state === 'empty' \|\| state === 'dup'\)/.test(REVIEW))
}

// ── [3]·[4] 합치기 — 네 경우 모두 이름=한글 · 영문 이름=라틴 · 대기 ──────
//   [3] 5쪽(없음) + 6쪽(정두현)을 합치면 결과가 「사람 없는 면 · 없음」이 됐다.
//   [4] 9쪽(JD Kim) + 10쪽(김종덕)을 합치면 이름·영문 이름이 둘 다 JD Kim 이 됐다
//       (모델이 영문 면의 name 과 name_en 에 **같은 글자를 둘 다** 적는다).
const F_NONE = { company: '산업보건협회', website: 'https://kiha21.or.kr' }
const F_KO = { name: '정두현', name_en: 'Doo-Hyun Jung', company: '산업보건협회', mobile: '010-3333-4444' }
const F_EN = { name: 'JD Kim', name_en: 'JD Kim', company: 'ACCRETECH', company_en: 'ACCRETECH' }
const F_KO2 = { name: '김종덕', company: '아크레텍코리아', mobile: '010-1111-2222' }
const CASES = [
  ['없음 + 사람', V.mergeFaces(F_NONE, F_KO), '정두현', 'Doo-Hyun Jung'],
  ['사람 + 없음', V.mergeFaces(F_KO, F_NONE), '정두현', 'Doo-Hyun Jung'],
  ['영문면 + 한글면', V.mergeFaces(F_EN, F_KO2), '김종덕', 'JD Kim'],
  ['한글면 + 영문면', V.mergeFaces(F_KO2, F_EN), '김종덕', 'JD Kim'],
]
for (const [label, got, name, nameEn] of CASES) {
  eq(`${label} — 이름은 한글`, got.name, name)
  eq(`${label} — 영문 이름은 라틴`, got.name_en, nameEn)
  eq(`${label} — 상태는 대기`, V.stateAfterMerge('none', got), 'wait')
}
// 영문 면만 둘이면 이름 칸은 비고 영문 칸만 선다(종전 규칙).
eq('영문 면뿐이면 이름 칸은 비운다', V.mergeFaces(F_EN, { company_en: 'ACCRETECH' }).name, undefined)
// 주인은 **사람이 있는 면**이다 — 사람이 어느 쪽을 눌렀든.
ok('사람 없는 줄이 주인이면 바꾼다', V.shouldSwapOwner(F_KO, F_NONE))
ok('영문 면도 사람이다', V.shouldSwapOwner(F_EN, F_NONE))
ok('둘 다 사람이면 누른 그대로', !V.shouldSwapOwner(F_KO, F_KO2))
ok('둘 다 없으면 누른 그대로', !V.shouldSwapOwner(F_NONE, { company: 'KSTA' }))
ok('사람 줄에 없음 줄을 넣는 것은 그대로', !V.shouldSwapOwner(F_NONE, F_KO))
ok('화면이 방향을 바로잡는다', /const swap = shouldSwapOwner\(childRow\.raw, parentRow\.raw\)/.test(REVIEW)
  && /setAt\(swap \? childIndex : parentIndex\)/.test(REVIEW))
ok('주인 줄은 대기가 된다', /state: stateAfterMerge\(r\.state, form\)/.test(REVIEW))
// 사람 있는 면에서 온 값은 **덮이지 않는다** — 직급·부서·회사도 주 면 것이다.
eqObj('주 면의 칸을 지킨다', V.mergeFaces(
  { name: 'JD Kim', name_en: 'JD Kim', position: 'Manager', company_en: 'ACCRETECH' },
  { name: '김종덕', position: '부장', department: '영업팀', company: '아크레텍코리아' },
), {
  name: '김종덕', name_en: 'JD Kim', position: '부장', department: '영업팀',
  company: '아크레텍코리아', company_en: 'ACCRETECH',
})
// 메모는 **주 면 것만** — 두 면의 메모를 이어 붙이지 않는다.
eq('메모는 주 면 것만', V.mergeFaces(
  { company: 'KSTA', memo: '뒷면 광고' },
  { name: '홍길동', memo: '전시회에서 받음' },
).memo, '전시회에서 받음')
eq('주 면에 메모가 없으면 비운다', V.mergeFaces(
  { company: 'KSTA', memo: '뒷면 광고' },
  { name: '홍길동' },
).memo, undefined)

console.log('\n── 팩스 (3절 3-1 · 이미 되어 있었다) ──')
// 2026-11-26 지시로 이미 들어가 있던 둘을 **못 박아 둔다** — 되돌아가지 않게.
{
  const FORM = read('components/cards/CardFormModal.tsx')
  ok('값이 없으면 열람에서 자리를 차지하지 않는다', /if \(f === 'fax' && !v\) return null/.test(FORM))
  ok('폼에서는 맨 아래다', FORM.indexOf("{row('fax')}") > FORM.indexOf("{row('website')}"))
}

console.log(fails === 0 ? '\n전부 통과' : `\n${fails}건 실패`)
process.exit(fails === 0 ? 0 : 1)
