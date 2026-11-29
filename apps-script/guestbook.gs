/**
 * 청첩장 방명록 저장용 Google Apps Script
 *
 * 설치 방법
 * 1. 새 Google 스프레드시트를 만들고 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 2. 기본 코드를 모두 지우고 이 파일 내용을 그대로 붙여 넣은 뒤 저장합니다.
 * 3. [배포] > [새 배포] > 유형 '웹 앱' 선택
 *    - 다음 사용자로 실행: 나
 *    - 액세스 권한이 있는 사용자: 모든 사용자
 * 4. 권한 허용 후 나오는 '웹 앱 URL'(https://script.google.com/macros/s/.../exec)을
 *    src/config.js 의 guestbookUrl 에 넣습니다.
 *
 * 시트 구성 (처음 글이 들어올 때 'guestbook' 시트를 자동으로 만듦)
 *   id | 작성 시각 | 이름 | 메시지 | 비밀번호(암호화) | 메모지 색
 * 비밀번호는 그대로 저장하지 않고 암호화(SHA-256)한 값만 저장하며, 목록에는 절대 내보내지 않습니다.
 */

const SHEET_NAME = 'guestbook'
const MAX_NAME = 20
const MAX_MESSAGE = 500
const MAX_LIST = 300
const COLORS = ['yellow', 'pink', 'green']

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = ss.getSheetByName(SHEET_NAME)
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME)
    sheet.appendRow(['id', '작성 시각', '이름', '메시지', '비밀번호(암호화)', '메모지 색'])
    sheet.setFrozenRows(1)
  }
  return sheet
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
}

function hash_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8)
  return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('')
}

// 시트에서 수식으로 실행되지 않도록 = + - @ 로 시작하는 값 앞에 ' 를 붙임
function safeCell_(text) {
  const value = String(text)
  return /^[=+\-@]/.test(value) ? "'" + value : value
}

function clean_(text, max) {
  return String(text || '').replace(/\r\n?/g, '\n').trim().slice(0, max)
}

// 목록 보기: 최신 글이 위로
function doGet() {
  const rows = getSheet_().getDataRange().getValues().slice(1)
  const entries = rows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0]),
      createdAt: r[1] instanceof Date ? r[1].toISOString() : String(r[1]),
      name: String(r[2]).replace(/^'/, ''),
      message: String(r[3]).replace(/^'/, ''),
      color: COLORS.indexOf(String(r[5])) >= 0 ? String(r[5]) : '',
    }))
    .reverse()
    .slice(0, MAX_LIST)
  return json_({ ok: true, entries })
}

// 글 남기기 / 삭제
function doPost(e) {
  let body
  try {
    body = JSON.parse(e.postData.contents)
  } catch (err) {
    return json_({ ok: false, error: '잘못된 요청이에요.' })
  }

  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const sheet = getSheet_()

    if (body.action === 'add') {
      const name = clean_(body.name, MAX_NAME)
      const message = clean_(body.message, MAX_MESSAGE)
      const password = String(body.password || '')
      const color = COLORS.indexOf(body.color) >= 0 ? body.color : ''
      if (!name || !message) return json_({ ok: false, error: '이름과 메시지를 입력해 주세요.' })
      if (password.length < 4) return json_({ ok: false, error: '비밀번호는 4자 이상 입력해 주세요.' })

      const id = Utilities.getUuid()
      const createdAt = new Date()
      sheet.appendRow([id, createdAt, safeCell_(name), safeCell_(message), hash_(password), color])
      return json_({ ok: true, entry: { id, createdAt: createdAt.toISOString(), name, message, color } })
    }

    if (body.action === 'delete') {
      const ids = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 1).getValues()
      const index = ids.findIndex((r) => String(r[0]) === String(body.id))
      if (index < 0) return json_({ ok: false, error: '이미 삭제된 글이에요.' })
      const row = index + 2
      const savedHash = sheet.getRange(row, 5).getValue()
      if (savedHash !== hash_(body.password || '')) return json_({ ok: false, error: '비밀번호가 맞지 않아요.' })
      sheet.deleteRow(row)
      return json_({ ok: true })
    }

    return json_({ ok: false, error: '알 수 없는 요청이에요.' })
  } finally {
    lock.releaseLock()
  }
}
