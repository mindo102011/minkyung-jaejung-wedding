import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, useDragControls } from 'framer-motion'
import { Play, TrainFront, BusFront, Car, SquareParking } from 'lucide-react'
import { useFadeIn } from './useFadeIn'
import { weddingDate, couple, venue, transport, accountData, naverMapKeyId, guestbookUrl as liveGuestbookUrl } from './config'

// 로컬 개발(npm run dev)에서는 실제 스프레드시트에 쓰지 않고 미리보기로만 동작
// 로컬에서도 실제 저장을 확인하려면 프로젝트 폴더에 .env.local 파일을 만들고 VITE_GUESTBOOK_LIVE=1 을 넣은 뒤 다시 실행
const guestbookUrl = import.meta.env.DEV && import.meta.env.VITE_GUESTBOOK_LIVE !== '1' ? '' : liveGuestbookUrl

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토']

const year = weddingDate.getFullYear()
const month = weddingDate.getMonth() + 1
const day = weddingDate.getDate()
const weekday = weddingDate.getDay()
const hours = weddingDate.getHours()
const minutes = weddingDate.getMinutes()
const pad = (n) => String(n).padStart(2, '0')

const timeKo = `${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}시${minutes ? ` ${minutes}분` : ''}`
const timeEn = `${hours % 12 || 12}:${pad(minutes)}${hours < 12 ? 'AM' : 'PM'}`

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const textArea = document.createElement('textarea')
    textArea.value = text
    document.body.appendChild(textArea)
    textArea.select()
    document.execCommand('copy')
    document.body.removeChild(textArea)
  }
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    await copyText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <button className="account-copy" onClick={handleCopy}>
      {copied ? '복사됨' : '복사하기'}
    </button>
  )
}

// 사진은 WebP(더 가벼움)를 먼저 쓰고, WebP를 못 읽는 옛 브라우저는 원래 JPG/PNG를 씀
const toWebp = (value) => value?.replace(/\.(jpe?g|png)(?=\s|,|$)/g, '.webp')
function Img({ src, srcSet, sizes, ...rest }) {
  return (
    <picture>
      <source type="image/webp" srcSet={toWebp(srcSet || src)} sizes={sizes} />
      <img src={src} srcSet={srcSet} sizes={sizes} {...rest} />
    </picture>
  )
}

// ─── 방명록 (Google 스프레드시트에 저장) ───
async function guestbookRequest(payload) {
  // Apps Script 는 text/plain 으로 보내야 브라우저의 사전 확인 요청 없이 바로 받아줌
  const res = await fetch(guestbookUrl, payload
    ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) }
    : undefined)
  const data = await res.json()
  if (!data.ok) throw new Error(data.error || '잠시 후 다시 시도해 주세요.')
  return data
}

const formatGuestDate = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ko-KR')
}

const GUESTBOOK_PAGE_SIZE = 5

// D안 방명록 메모지 색: 하객이 직접 고름 (저장된 색이 없으면 노랑)
// 버터밀크·파스텔 블루·올드 버건디 세 가지
// key 는 이미 스프레드시트에 저장되는 값(yellow/pink/green)을 그대로 써서, Apps Script 를 다시 배포하지 않아도 됨
const NOTE_COLORS = [
  { key: 'yellow', label: '버터밀크' },
  { key: 'green', label: '파스텔 블루' },
  { key: 'pink', label: '올드 버건디' },
]
const noteColor = (entry) => (NOTE_COLORS.some((c) => c.key === entry.color) ? entry.color : 'yellow')

function Guestbook() {
  const [entries, setEntries] = useState([])
  const [loadError, setLoadError] = useState(false)
  const [form, setForm] = useState({ name: '', message: '', password: '', color: 'yellow' })
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState(false)
  // D안: 작성 시트 열림 여부 (손잡이로 끌어내려 닫기)
  const [writing, setWriting] = useState(false)
  const sheetDrag = useDragControls()
  // 메시지가 길어지면 메모지(와 시트)가 글 길이만큼 늘어나게
  const composeRef = useRef(null)
  useLayoutEffect(() => {
    const el = composeRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [form.message, writing])

  // 시트가 열려 있는 동안 뒤 페이지가 스크롤되지 않게
  useEffect(() => {
    if (!writing) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [writing])
  const [page, setPage] = useState(0)
  // 삭제 확인 창: 대상 글, 입력한 비밀번호, 오류 문구, 진행 중
  const [target, setTarget] = useState(null)
  const [deletePw, setDeletePw] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deletingNow, setDeletingNow] = useState(false)

  useEffect(() => {
    if (!guestbookUrl) return
    guestbookRequest()
      .then((data) => setEntries(data.entries))
      .catch(() => setLoadError(true))
  }, [])

  // 페이지 번호를 누르면 방명록 목록 맨 위로 스크롤
  const listRef = useRef(null)
  const goPage = (i) => {
    setPage(i)
    requestAnimationFrame(() => {
      const el = listRef.current
      if (!el) return
      // D안은 목록 위쪽에 흰색으로 녹는 여백이 있어서 첫 메모지 바로 위까지만
      const firstNote = el.querySelector('.guestbook-entry') || el
      const top = firstNote.getBoundingClientRect().top + window.scrollY - 24
      window.scrollTo({ top, behavior: 'smooth' })
    })
  }

  const update = (key, errorKey) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }))
    setErrors((er) => ({ ...er, [errorKey]: undefined, submit: undefined }))
  }

  const submit = async () => {
    const name = form.name.trim()
    const message = form.message.trim()
    const next = {}
    if (!name) next.name = '이름을 입력해주세요'
    if (!message) next.message = '축하 메시지를 입력해주세요'
    if (!form.password.trim()) next.password = '비밀번호를 입력해주세요'
    else if (form.password.length < 4) next.password = '비밀번호는 4자 이상 입력해주세요'
    setErrors(next)
    if (Object.keys(next).length) return

    setSending(true)
    try {
      const entry = guestbookUrl
        ? (await guestbookRequest({ action: 'add', name, message, password: form.password, color: form.color })).entry
        : { id: String(Date.now()), createdAt: new Date().toISOString(), name, message, color: form.color, password: form.password }
      setEntries((list) => [entry, ...list])
      setPage(0)
      setForm((f) => ({ name: '', message: '', password: '', color: f.color }))
      setWriting(false)
      setToast(true)
      setTimeout(() => setToast(false), 2000)
    } catch (err) {
      setErrors({ submit: err.message })
    } finally {
      setSending(false)
    }
  }

  const openDelete = (entry) => {
    setTarget(entry)
    setDeletePw('')
    setDeleteError('')
  }

  const confirmDelete = async () => {
    if (!deletePw.trim() || deletingNow) return
    setDeletingNow(true)
    setDeleteError('')
    try {
      if (guestbookUrl) await guestbookRequest({ action: 'delete', id: target.id, password: deletePw })
      else if (target.password !== deletePw) throw new Error('비밀번호가 일치하지 않습니다.')
      setEntries((list) => list.filter((x) => x.id !== target.id))
      setTarget(null)
    } catch (err) {
      setDeleteError(err.message === '비밀번호가 맞지 않아요.' ? '비밀번호가 일치하지 않습니다.' : err.message)
    } finally {
      setDeletingNow(false)
    }
  }

  const formFields = (
    <div className="guestbook-form">
      {isVariantD ? (
        // D안: 이름·메시지를 한 장의 메모지에 바로 쓰는 모양 (고른 색으로 미리 보여줌)
        <>
          <div className={`note-compose note-${form.color}`}>
            <input
              className="note-compose-name"
              type="text"
              placeholder="이름"
              maxLength={20}
              value={form.name}
              onChange={update('name', 'name')}
            />
            <textarea
              ref={composeRef}
              className="note-compose-message"
              placeholder="축하 메시지를 남겨주세요"
              maxLength={500}
              rows={5}
              value={form.message}
              onChange={update('message', 'message')}
            />
          </div>
          {errors.name && <p className="guestbook-error">{errors.name}</p>}
          {errors.message && <p className="guestbook-error">{errors.message}</p>}
        </>
      ) : (
        <>
          <input className="guestbook-input" type="text" placeholder="이름" maxLength={20} value={form.name} onChange={update('name', 'name')} />
          {errors.name && <p className="guestbook-error">{errors.name}</p>}
          <textarea className="guestbook-textarea" placeholder="축하 메시지를 남겨주세요" maxLength={500} rows={3} value={form.message} onChange={update('message', 'message')} />
          {errors.message && <p className="guestbook-error">{errors.message}</p>}
        </>
      )}
      {isVariantD && (
        <div className="guestbook-colors" role="radiogroup" aria-label="메모지 색">
          <span className="guestbook-colors-label">메모지 색</span>
          {NOTE_COLORS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={form.color === c.key}
              aria-label={c.label}
              className={`guestbook-color-swatch note-${c.key}${form.color === c.key ? ' selected' : ''}`}
              onClick={() => setForm((f) => ({ ...f, color: c.key }))}
            />
          ))}
        </div>
      )}
      <div className="guestbook-form-row">
        <input
          className="guestbook-input guestbook-password"
          type="password"
          placeholder="비밀번호 (삭제 시 필요)"
          maxLength={20}
          autoComplete="new-password"
          value={form.password}
          onChange={update('password', 'password')}
        />
        <button className="guestbook-submit" onClick={submit} disabled={sending}>
          {sending ? '등록 중…' : '등록하기'}
        </button>
      </div>
      {errors.password && <p className="guestbook-error">{errors.password}</p>}
      {errors.submit && <p className="guestbook-error">{errors.submit}</p>}
    </div>
  )

  const pageCount = Math.ceil(entries.length / GUESTBOOK_PAGE_SIZE)
  const visible = entries.slice(page * GUESTBOOK_PAGE_SIZE, (page + 1) * GUESTBOOK_PAGE_SIZE)

  return (
    // D안만 하객이 고른 색의 메모지 카드, 나머지는 줄로 구분한 목록
    <div className={`guestbook${isVariantD ? ' organic' : ''}`}>
      <AnimatePresence>
        {toast && (
          <motion.div
            className="guestbook-toast"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            등록 완료! 감사합니다.
          </motion.div>
        )}
      </AnimatePresence>

      {isVariantD ? (
        // D안: 버튼을 누르면 작성 창(모달)이 뜸
        <button className="guestbook-write-btn" onClick={() => setWriting(true)}>
          메시지 작성하기
        </button>
      ) : (
        formFields
      )}

      {loadError && <p className="guestbook-load-error">방명록을 불러오지 못했어요. 잠시 후 다시 열어주세요.</p>}

      {/* D안은 글이 없어도 사진 배경과 안내 문구를 보여줌 */}
      {(entries.length > 0 || isVariantD) && (
        <>
          <div className="guestbook-list" ref={listRef}>
            {/* D안: 메모지 뒤에 화면 크기로 고정된 사진 (메모지가 그 위로 스크롤되며 지나감) */}
            {isVariantD && <div className="guestbook-bg" aria-hidden="true" />}
            {isVariantD && entries.length === 0 && (
              <p className="guestbook-empty-note">첫 번째 축하 메시지를 남겨주세요</p>
            )}
            {visible.map((entry) => {
              return (
              <div
                key={entry.id}
                className={`guestbook-entry${isVariantD ? ` note-${noteColor(entry)}` : ''}`}
              >
                <div className="guestbook-entry-header">
                  <span className="guestbook-entry-name">{entry.name}</span>
                  <div className="guestbook-entry-right">
                    <span className="guestbook-entry-date">{formatGuestDate(entry.createdAt)}</span>
                    <button className="guestbook-delete-btn" onClick={() => openDelete(entry)} aria-label="삭제">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                </div>
                <p className="guestbook-entry-message">{entry.message}</p>
              </div>
              )
            })}
          </div>
          {pageCount > 1 && (
            <div className="guestbook-pagination">
              {Array.from({ length: pageCount }, (_, i) => (
                <button key={i} className={`guestbook-page-btn${page === i ? ' active' : ''}`} onClick={() => goPage(i)}>
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* D안 작성 시트: 화면 아래에서 올라옴 */}
      {isVariantD &&
        createPortal(
          <AnimatePresence>
            {writing && (
              <motion.div
                className="guestbook-modal-overlay guestbook-sheet-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setWriting(false)}
              >
                {/* 아래에서 올라오는 작성 시트: 손잡이를 아래로 끌어내리면 닫힘 */}
                <motion.div
                  className="guestbook-sheet"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', damping: 32, stiffness: 320 }}
                  drag="y"
                  dragListener={false}
                  dragControls={sheetDrag}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.6 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 100 || info.velocity.y > 500) setWriting(false)
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="guestbook-sheet-grab" onPointerDown={(e) => sheetDrag.start(e)}>
                    <span className="guestbook-sheet-handle" />
                  </div>
                  <div className="guestbook-write-head">
                    <p className="guestbook-modal-title">축하 메시지 남기기</p>
                    <button className="guestbook-write-close" onClick={() => setWriting(false)} aria-label="닫기">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                  {formFields}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {/* 삭제 확인 창: 화면 전체 위에 띄움 */}
      {createPortal(
        <AnimatePresence>
          {target && (
            <motion.div
              className="guestbook-modal-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setTarget(null)}
            >
              <motion.div
                className="guestbook-modal"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                onClick={(e) => e.stopPropagation()}
              >
                <p className="guestbook-modal-title">메시지 삭제</p>
                <p className="guestbook-modal-desc">비밀번호를 입력해주세요.</p>
                <input
                  className="guestbook-input"
                  type="password"
                  placeholder="비밀번호"
                  autoFocus
                  value={deletePw}
                  onChange={(e) => { setDeletePw(e.target.value); setDeleteError('') }}
                  onKeyDown={(e) => e.key === 'Enter' && confirmDelete()}
                />
                {deleteError && <p className="guestbook-modal-error">{deleteError}</p>}
                <div className="guestbook-modal-buttons">
                  <button className="guestbook-modal-cancel" onClick={() => setTarget(null)}>취소</button>
                  <button className="guestbook-modal-confirm" onClick={confirmDelete} disabled={deletingNow}>
                    {deletingNow ? '삭제 중...' : '삭제'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}

function CopyIcon({ text, label }) {
  return (
    <button className="copy-icon" onClick={() => copyText(text)} aria-label={label}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
    </button>
  )
}

function AccountAccordion({ data }) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="account-toggle">
      <button className="account-toggle-btn" onClick={() => setIsOpen(!isOpen)}>
        <span>{data.label}</span>
        <motion.svg
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.3 }}
          className="account-chevron"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </motion.svg>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            style={{ overflow: 'hidden' }}
          >
            <div className="account-list">
              {data.accounts.map((acc, i) => (
                <div key={i} className="account-row">
                  <div className="account-info-col">
                    <span className="account-label">{acc.relation}</span>
                    <span className="account-name">{acc.name}</span>
                    <span className="account-number">{acc.bank}{acc.bank ? ' ' : ''}{acc.account}</span>
                  </div>
                  <CopyButton text={acc.raw} />
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function AttendanceForm() {
  const [side, setSide] = useState('')
  const [attending, setAttending] = useState('')
  const [count, setCount] = useState('1')
  const [name, setName] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [errors, setErrors] = useState({})
  const successRef = useRef(null)

  const handleSubmit = () => {
    const newErrors = {}
    if (!side) newErrors.side = '구분을 선택해주세요'
    if (!attending) newErrors.attending = '참석 여부를 선택해주세요'
    if (!name.trim()) newErrors.name = '이름을 입력해주세요'
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }
    // TODO: 스프레드시트 연동 (현재는 UI만 동작)
    setSubmitted(true)
  }

  if (submitted) {
    return (
      <motion.div
        ref={successRef}
        className="attendance-success"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
        onAnimationComplete={() => successRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
      >
        <div className="attendance-success-icon">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#e8888a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <p className="attendance-success-text">
          {attending === 'yes' ? '참석 의사가 전달되었습니다.' : '소중한 답변 감사합니다.'}
        </p>
        <p className="attendance-success-sub">
          {attending === 'yes'
            ? '당일 뵙겠습니다. 감사합니다.'
            : '마음만으로도 충분히 감사드립니다.'}
        </p>
      </motion.div>
    )
  }

  return (
    <div className="attendance-form">
      <div className="attendance-field">
        <label className="attendance-label">구분</label>
        <div className="attendance-options">
          <button className={`attendance-option${side === 'groom' ? ' selected' : ''}`} onClick={() => { setSide('groom'); setErrors(e => ({ ...e, side: undefined })) }}>신랑측</button>
          <button className={`attendance-option${side === 'bride' ? ' selected' : ''}`} onClick={() => { setSide('bride'); setErrors(e => ({ ...e, side: undefined })) }}>신부측</button>
        </div>
        {errors.side && <p className="attendance-error">{errors.side}</p>}
      </div>
      <div className="attendance-field">
        <label className="attendance-label">참석 여부</label>
        <div className="attendance-options">
          <button className={`attendance-option${attending === 'yes' ? ' selected' : ''}`} onClick={() => { setAttending('yes'); setErrors(e => ({ ...e, attending: undefined })) }}>참석할게요</button>
          <button className={`attendance-option${attending === 'no' ? ' selected' : ''}`} onClick={() => { setAttending('no'); setErrors(e => ({ ...e, attending: undefined })) }}>참석이 어려워요</button>
        </div>
        {errors.attending && <p className="attendance-error">{errors.attending}</p>}
      </div>
      <div className={`attendance-collapse${attending === 'yes' ? ' open' : ''}`}>
        <div className="attendance-collapse-inner">
          <div className="attendance-field">
            <label className="attendance-label">참석 인원</label>
            <select className="attendance-select" value={count} onChange={(e) => setCount(e.target.value)}>
              {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}명</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="attendance-field">
        <label className="attendance-label">이름</label>
        <input className="attendance-input" type="text" placeholder="이름을 입력해주세요" value={name} onChange={(e) => { setName(e.target.value); setErrors(er => ({ ...er, name: undefined })) }} />
        {errors.name && <p className="attendance-error">{errors.name}</p>}
      </div>
      <button className="attendance-submit" onClick={handleSubmit}>참석 의사 전달하기</button>
    </div>
  )
}

const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function Calendar() {
  const firstDay = new Date(year, month - 1, 1).getDay()
  const daysInMonth = new Date(year, month, 0).getDate()

  return (
    <div className="calendar-grid">
      <div className="calendar-header">
        {DAY_NAMES.map((d) => (
          <span key={d} className={`cal-day-name ${d === '일' ? 'sunday' : ''}`}>
            {d}
          </span>
        ))}
      </div>
      <div className="calendar-body">
        {Array.from({ length: firstDay }, (_, i) => (
          <span key={`empty-${i}`} className="cal-day empty" />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
          <span
            key={d}
            className={`cal-day ${d === day ? 'highlight' : ''} ${(d + firstDay - 1) % 7 === 0 ? 'sunday' : ''}`}
          >
            {d === day && (
              // 손으로 동그라미 친 느낌의 표시
              <svg className="cal-circle" viewBox="0 0 60 60" aria-hidden="true">
                <path d="M45 13C36 5 15 6 9 21 3 37 17 53 33 52 50 51 57 35 51 21 47 12 38 8 26 10" pathLength="1" />
              </svg>
            )}
            <span className="cal-day-num">{d}</span>
            {d === day && <span className="cal-highlight-time">{timeEn.replace(/(AM|PM)$/, ' $1')}</span>}
          </span>
        ))}
      </div>
    </div>
  )
}


// 일요일 시작 달력 칸 (앞뒤로 지난달·다음달 날짜를 채워 주 단위로 맞춤)
function monthCells(y, m) {
  const lead = new Date(y, m - 1, 1).getDay()
  const total = new Date(y, m, 0).getDate()
  const prevTotal = new Date(y, m - 1, 0).getDate()
  const cells = []
  for (let i = lead; i > 0; i--) cells.push({ d: prevTotal - i + 1, out: true })
  for (let d = 1; d <= total; d++) cells.push({ d, out: false })
  for (let d = 1; cells.length % 7; d++) cells.push({ d, out: true })
  return cells
}

// B안 달력: 포스터 스타일 (큰 영문 월 + 칸 나뉜 달력)
function PosterCalendar() {
  const yearStr = String(year)

  return (
    <div className="poster-cal">
      <div className="poster-top">
        <span className="poster-month">{month}월</span>
        <div className="poster-meta">
          <span className="poster-month-num">{pad(month)}</span>
          <span className="poster-year">
            {yearStr.slice(0, 2)}
            <br />
            {yearStr.slice(2)}
          </span>
        </div>
      </div>

      <div className="poster-grid">
        {DAY_NAMES.map((w) => <span key={w} className="poster-head">{w}</span>)}
        {monthCells(year, month).map((c, i) => {
          const isDay = !c.out && c.d === day
          return (
            <span key={i} className={`poster-cell ${c.out ? 'out' : ''} ${isDay ? 'wedding' : ''}`}>
              {isDay && <span className="poster-dot" aria-hidden="true" />}
              <span className="poster-num">{c.d}</span>
              {isDay && <span className="poster-time">{hours < 12 ? '오전' : '오후'} {hours % 12 || 12}:{pad(minutes)}</span>}
            </span>
          )
        })}
      </div>
    </div>
  )
}

// C안 달력: 깔끔한 벽걸이 달력 스타일 (예식 일시 + 가는 가로줄)
function MinimalCalendar() {
  const cells = monthCells(year, month)

  return (
    <div className="mc">
      <p className="mc-date">
        {year}년 {month}월 {day}일 {DAY_NAMES[weekday]}요일 {timeKo}
      </p>
      <div className="mc-week">
        {DAY_NAMES.map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="mc-grid">
        {cells.map((c, i) => {
          const isDay = !c.out && c.d === day
          return (
            <span key={i} className={`mc-cell ${c.out ? 'out' : ''} ${isDay ? 'wedding' : ''}`}>
              {isDay ? (
                // 숫자와 시간을 세로로 쌓아 시간이 숫자 가운데 아래에 오도록 (칸 높이도 내용만큼 늘어남)
                <span className="mc-mark">
                  <span className="mc-num">
                    {/* 시안 A 처럼 손으로 동그라미 친 표시 */}
                    <svg className="mc-circle" viewBox="0 0 60 60" aria-hidden="true">
                      <path d="M45 13C36 5 15 6 9 21 3 37 17 53 33 52 50 51 57 35 51 21 47 12 38 8 26 10" pathLength="1" />
                    </svg>
                    {c.d}
                  </span>
                  <span className="mc-time">{hours < 12 ? '오전' : '오후'} {hours % 12 || 12}:{pad(minutes)}</span>
                </span>
              ) : (
                c.d
              )}
            </span>
          )
        })}
      </div>
    </div>
  )
}

const GALLERY_COUNT = 30
const GALLERY_PREVIEW = 10
// B안(2열)은 사진이 커서 접힌 상태에서 보여줄 사진 수를 줄임
const GALLERY_PREVIEW_B = 6
// 3:4 썸네일에서 얼굴이 잘리는 사진은 보이는 위치를 따로 지정 (사진 번호: object-position)
const GALLERY_POSITION = { 6: 'center top', 12: 'center top', 16: 'center top', 23: 'center 40%', 24: 'center 25%', 25: 'center 35%', 26: 'center 85%', 27: 'center 70%', 29: 'center 80%', 30: 'center 85%' }
// 가로 사진은 그리드 한 줄을 통째로 쓰고, 지정한 사진 번호 뒤에 배치 (가로 사진 번호: 앞 사진 번호)
const GALLERY_WIDE = { 27: 6 }
// B안: 주소 뒤에 ?gallery=b 를 붙이면 2열 갤러리 + 표지 미러볼이 빙글빙글 도는 버전 + 포스터 달력
// 주소에 시안이 없으면 C안으로 열림 (예전 기본 버전은 ?gallery=a)
const variantParam = new URLSearchParams(window.location.search).get('gallery') || 'c'
const isVariantB = variantParam === 'b'
// C안: 주소 뒤에 ?gallery=c 를 붙이면 깔끔한 벽걸이 스타일 달력 + 캐러셀 갤러리
// D안: ?gallery=d — C안과 모두 같고 표지만 흑백으로 춤추는 갤러리 28번 사진
const isVariantD = variantParam === 'd'
const isVariantC = variantParam === 'c' || isVariantD
// A안: ?gallery=a — 예전 기본 버전
const isVariantA = !isVariantB && !isVariantC
// 표지 미러볼: B안·C안은 흔들림 없이 제자리에서 빙글빙글 회전
const spinningDisco = isVariantB || isVariantC
const galleryVariant = isVariantB ? 'masonry' : isVariantC ? 'slides' : 'grid'
const galleryOrder = Array.from({ length: GALLERY_COUNT }, (_, i) => i + 1)
  .filter((n) => !GALLERY_WIDE[n])
  .flatMap((n) => [n, ...Object.keys(GALLERY_WIDE).filter((w) => GALLERY_WIDE[w] === n).map(Number)])
// 고화질(lg, 긴 변 2400px)이 있는 사진. C안 캐러셀은 처음부터 이 사진을 씀. 원본이 작거나(08·13·18·19·21·29) 원본과 구도가 다른(24) 사진은 없음
const GALLERY_HIRES = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 20, 22, 23, 25, 26, 27, 28, 30]
const galleryPhotos = galleryOrder.map((num) => {
  const n = pad(num)
  return {
    thumb: GALLERY_WIDE[num] ? `/image/gallery-web/${n}.jpg` : `/image/gallery-web/thumb/${n}.jpg`,
    md: `/image/gallery-web/md/${n}.jpg`,
    full: `/image/gallery-web/${n}.jpg`,
    hires: GALLERY_HIRES.includes(num) ? `/image/gallery-web/lg/${n}.jpg` : null,
    position: GALLERY_POSITION[num],
    wide: Boolean(GALLERY_WIDE[num]),
  }
})

// C안 캐러셀 사진 한 장: 두 손가락으로 벌려 그 자리에서 확대, 확대한 채로 한 손가락으로 이동, 두 번 톡 치면 확대/원래대로
const ZOOM_MAX = 4
const ZOOM_DOUBLE_TAP = 2.5
function ZoomableSlide({ active, onZoomChange, children }) {
  const ref = useRef(null)
  const [zoom, setZoom] = useState({ scale: 1, x: 0, y: 0 })
  // 손가락을 대고 있는 동안은 transition 없이 바로 따라오게
  const [gesturing, setGesturing] = useState(false)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const zoomed = zoom.scale > 1

  useEffect(() => {
    if (active) onZoomChange(zoomed)
  }, [zoomed, active])
  // 다른 사진으로 넘어가면 원래 크기로
  useEffect(() => {
    if (!active) setZoom({ scale: 1, x: 0, y: 0 })
  }, [active])

  useEffect(() => {
    const el = ref.current
    let start = null
    // 짧게 톡 친 것만 두 번 톡으로 셈 (넘기려고 쓸어 넘긴 건 제외)
    let tap = null
    let lastTap = 0

    // 사진이 틀 밖으로 빠져 빈 곳이 보이지 않게 이동 범위 제한
    const clamp = (scale, x, y) => {
      const maxX = ((scale - 1) * el.clientWidth) / 2
      const maxY = ((scale - 1) * el.clientHeight) / 2
      return { scale, x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) }
    }
    // 틀 가운데를 기준으로 한 손가락 위치
    const point = (t) => {
      const r = el.getBoundingClientRect()
      return { x: t.clientX - r.left - r.width / 2, y: t.clientY - r.top - r.height / 2 }
    }
    const begin = (touches) => {
      const z = zoomRef.current
      if (touches.length >= 2) {
        const a = point(touches[0])
        const b = point(touches[1])
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        start = {
          pinch: true,
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          scale: z.scale,
          // 두 손가락 가운데에 있는 사진의 지점 (확대 전 기준)
          ux: (mid.x - z.x) / z.scale,
          uy: (mid.y - z.y) / z.scale,
        }
      } else if (touches.length === 1 && z.scale > 1) {
        const p = point(touches[0])
        start = { pinch: false, px: p.x, py: p.y, x: z.x, y: z.y, scale: z.scale }
      } else {
        start = null
      }
    }

    const onStart = (e) => {
      tap = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null
      begin(e.touches)
      if (start) setGesturing(true)
    }
    const onMove = (e) => {
      if (!start) return
      if (e.cancelable) e.preventDefault()
      if (start.pinch && e.touches.length >= 2) {
        const a = point(e.touches[0])
        const b = point(e.touches[1])
        const scale = Math.min(ZOOM_MAX, Math.max(1, (start.scale * Math.hypot(a.x - b.x, a.y - b.y)) / start.dist))
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        setZoom(clamp(scale, mid.x - start.ux * scale, mid.y - start.uy * scale))
      } else if (!start.pinch && e.touches.length === 1) {
        const p = point(e.touches[0])
        setZoom(clamp(start.scale, start.x + p.x - start.px, start.y + p.y - start.py))
      }
    }
    const onEnd = (e) => {
      // 두 손가락 중 하나만 떼면 남은 손가락으로 이어서 이동
      if (e.touches.length > 0) {
        begin(e.touches)
        return
      }
      start = null
      setGesturing(false)
      const z = zoomRef.current
      if (z.scale < 1.05) setZoom({ scale: 1, x: 0, y: 0 })

      // 두 번 톡: 확대돼 있으면 원래대로, 아니면 누른 곳을 기준으로 확대
      const t = e.changedTouches[0]
      const now = Date.now()
      if (!tap || now - tap.t > 300 || Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10) {
        lastTap = 0
        return
      }
      if (now - lastTap < 300) {
        lastTap = 0
        if (z.scale > 1) {
          setZoom({ scale: 1, x: 0, y: 0 })
        } else {
          const p = point(t)
          setZoom(clamp(ZOOM_DOUBLE_TAP, -p.x * (ZOOM_DOUBLE_TAP - 1), -p.y * (ZOOM_DOUBLE_TAP - 1)))
        }
      } else {
        lastTap = now
      }
    }
    // 아이폰 사파리가 페이지 전체를 확대하지 않게
    const stopGesture = (e) => e.preventDefault()

    // preventDefault 를 쓰려면 passive: false 로 직접 등록해야 함
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    el.addEventListener('gesturestart', stopGesture)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
      el.removeEventListener('gesturestart', stopGesture)
    }
  }, [])

  return (
    <div ref={ref} className="carousel-slide">
      <div
        className="carousel-zoom"
        style={{
          transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
          transition: gesturing ? 'none' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  )
}

// C안 갤러리: 큰 사진 한 장 + 좌우 넘기기 + 아래 썸네일 줄 (캐러셀)
function GalleryCarousel() {
  const photos = galleryPhotos
  const [index, setIndex] = useState(0)
  // 사진을 확대한 동안은 좌우로 넘어가지 않게 막음
  const [zoomed, setZoomed] = useState(false)
  // 화살표: 첫 장에서는 계속 보이고, 한 번 넘긴 뒤부터는 보였다가 1초 후 사라짐
  const [navVisible, setNavVisible] = useState(true)
  const navTimer = useRef(null)
  const trackRef = useRef(null)
  const thumbsRef = useRef(null)
  // 갤러리 근처까지 내려오면 true. 그 전에는 큰 사진을 받지 않아 표지 등 위쪽이 먼저 뜸
  const [near, setNear] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setNear(true)
        observer.disconnect()
      },
      { rootMargin: '800px 0px' }
    )
    observer.observe(trackRef.current)
    return () => observer.disconnect()
  }, [])
  // 지금 사진과 바로 앞뒤 사진은 미리 받아둠 (넘길 때 빈 칸이 보이지 않게, 처음↔끝도 이어짐)
  const preload = (i) => near && [0, 1, -1].some((d) => (index + d + photos.length) % photos.length === i)

  const flashNav = () => {
    setNavVisible(true)
    clearTimeout(navTimer.current)
    navTimer.current = setTimeout(() => setNavVisible(false), 1000)
  }
  useEffect(() => () => clearTimeout(navTimer.current), [])

  const go = (i) => {
    const track = trackRef.current
    const next = (i + photos.length) % photos.length
    track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' })
  }

  // 손으로 넘겨도 현재 위치를 따라감
  const onScroll = () => {
    const track = trackRef.current
    const i = Math.round(track.scrollLeft / track.clientWidth)
    if (i !== index) {
      setIndex(i)
      flashNav()
    }
  }

  // 선택된 썸네일을 썸네일 줄 가운데로 (페이지 전체는 움직이지 않게 줄 안에서만 스크롤)
  useEffect(() => {
    const strip = thumbsRef.current
    const thumb = strip?.children[index]
    if (!thumb) return
    strip.scrollTo({ left: thumb.offsetLeft - (strip.clientWidth - thumb.clientWidth) / 2, behavior: 'smooth' })
  }, [index])

  return (
    <div className="carousel fade-in" style={{ transitionDelay: '0.2s' }}>
      {/* 화살표가 숨겨진 뒤에도 사진을 만지면 다시 잠깐 보여줌 (첫 장에서 아직 안 넘겼으면 그대로 유지) */}
      <div className={`carousel-main ${navVisible ? '' : 'nav-hidden'}`} onPointerDown={() => !navVisible && flashNav()}>
        <div className={`carousel-track ${zoomed ? 'zoomed' : ''}`} ref={trackRef} onScroll={onScroll}>
          {photos.map((p, i) => (
            <ZoomableSlide key={p.md} active={i === index} onZoomChange={setZoomed}>
              {/* 고화질(lg)이 있으면 처음부터 그 사진을, 없으면 화면 폭·해상도에 맞춰 md / 큰 사진 중 선명한 쪽을 고름 */}
              <Img
                src={p.hires ?? p.full}
                srcSet={p.hires || p.wide ? undefined : `${p.md} 666w, ${p.full} 1066w`}
                sizes="(max-width: 480px) 100vw, 480px"
                alt={`웨딩 사진 ${i + 1}`}
                loading={preload(i) ? 'eager' : 'lazy'}
              />
            </ZoomableSlide>
          ))}
        </div>
        {/* <span className="carousel-count">
          {index + 1} / {photos.length}
        </span> */}
        <button className="carousel-nav prev" onClick={() => go(index - 1)} aria-label="이전 사진">
          <svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8" /></svg>
        </button>
        <button className="carousel-nav next" onClick={() => go(index + 1)} aria-label="다음 사진">
          <svg viewBox="0 0 24 24"><path d="m9 4 8 8-8 8" /></svg>
        </button>
      </div>
      <div className="carousel-thumbs" ref={thumbsRef}>
        {photos.map((p, i) => (
          <button
            key={p.thumb}
            className={`carousel-thumb ${i === index ? 'active' : ''}`}
            onClick={() => go(i)}
            aria-label={`${i + 1}번 사진 보기`}
          >
            <Img src={p.thumb} alt="" loading="lazy" style={{ objectPosition: p.position }} />
          </button>
        ))}
      </div>
    </div>
  )
}

function Gallery() {
  const [expanded, setExpanded] = useState(false)
  const [current, setCurrent] = useState(null)
  // 접힌 높이 / 전체 높이 (px). 사진은 항상 다 그려두고 높이만 접었다 펼침
  const [heights, setHeights] = useState({ collapsed: null, full: null })
  const boxRef = useRef(null)
  const photos = galleryPhotos
  // 마지막 줄이 2장만 남으면 빈칸 없이 반반으로 크게 채움
  const lastWide = photos.findLastIndex((p) => p.wide)
  const halfFrom = (photos.length - lastWide - 1) % 3 === 2 ? photos.length - 2 : photos.length

  // 2열: 가로 사진은 두 열을 가로질러 크게 놓고, 그 사이 구간은 왼쪽·오른쪽 번갈아 같은 비율(2:3)로 쌓음
  const segments = []
  photos.forEach((p, i) => {
    const item = { ...p, index: i }
    if (p.wide) {
      segments.push({ wide: item })
      return
    }
    let seg = segments[segments.length - 1]
    if (!seg || seg.wide) {
      seg = { columns: [[], []] }
      segments.push(seg)
    }
    seg.columns[(seg.columns[0].length + seg.columns[1].length) % 2].push(item)
  })

  // 접힌 상태: GALLERY_PREVIEW 번째 사진의 60% 지점에서 잘라 아래로 흐려지게
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    const measure = () => {
      const previewCount = galleryVariant === 'masonry' ? GALLERY_PREVIEW_B : GALLERY_PREVIEW
      const last = box.querySelector(`[data-index="${previewCount - 1}"]`)
      const boxTop = box.getBoundingClientRect().top
      const rect = last.getBoundingClientRect()
      const next = { collapsed: rect.top - boxTop + rect.height * 0.6, full: box.scrollHeight }
      setHeights((prev) => (prev.collapsed === next.collapsed && prev.full === next.full ? prev : next))
    }
    measure()
    // 접고 펼 때 바깥 상자 크기는 바뀌므로, 안쪽 사진 영역의 크기 변화만 감지
    const observer = new ResizeObserver(measure)
    observer.observe(box.firstElementChild)
    return () => observer.disconnect()
  }, [])

  const move = (dir) => setCurrent((i) => (i + dir + GALLERY_COUNT) % GALLERY_COUNT)

  useEffect(() => {
    if (current === null) return
    const onKey = (e) => {
      if (e.key === 'Escape') setCurrent(null)
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [current])

  return (
    <>
      {/* fade-in 은 useFadeIn 이 클래스를 직접 붙이므로, 다시 그려질 때 className 이 바뀌지 않는 바깥 요소에 둠 */}
      <div className="gallery-reveal fade-in" style={{ transitionDelay: '0.2s' }}>
      <div
        ref={boxRef}
        className={`gallery-collapse ${expanded ? 'expanded' : ''}`}
        style={{ maxHeight: (expanded ? heights.full : heights.collapsed) ?? undefined }}
      >
      {galleryVariant === 'masonry' ? (
        <div className="gallery-masonry">
          {segments.map((seg, s) =>
            seg.wide ? (
              <button key={seg.wide.md} data-index={seg.wide.index} className="gallery-masonry-item wide" onClick={() => setCurrent(seg.wide.index)}>
                <Img src={seg.wide.full} alt={`웨딩 사진 ${seg.wide.index + 1}`} loading="lazy" style={{ objectPosition: seg.wide.position }} />
              </button>
            ) : (
              <div key={s} className="gallery-masonry-row">
                {seg.columns.map((col, c) => (
                  <div key={c} className="gallery-masonry-col">
                    {col.map((p) => (
                      <button key={p.md} data-index={p.index} className="gallery-masonry-item" onClick={() => setCurrent(p.index)}>
                        <Img src={p.md} alt={`웨딩 사진 ${p.index + 1}`} loading="lazy" style={{ objectPosition: p.position }} />
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      ) : (
        <div className="gallery-grid">
          {photos.map((p, i) => (
            <button key={p.thumb} data-index={i} className={`gallery-item ${p.wide ? 'wide' : ''} ${i >= halfFrom ? 'half' : ''}`} onClick={() => setCurrent(i)}>
              <Img
                src={p.thumb}
                // 반반 칸은 일반 칸보다 커서 더 큰 파일이 필요 → 브라우저가 크기에 맞게 고름
                srcSet={p.wide ? undefined : `${p.thumb} 400w, ${p.md} 666w`}
                sizes={i >= halfFrom ? '(max-width: 480px) 50vw, 240px' : '(max-width: 480px) 33vw, 160px'}
                alt={`웨딩 사진 ${i + 1}`}
                loading="lazy"
                style={{ objectPosition: p.position }}
              />
            </button>
          ))}
        </div>
      )}
      </div>
      </div>
      {!expanded && (
        <button className="gallery-more" onClick={() => setExpanded(true)}>
          사진 더보기
        </button>
      )}

      <AnimatePresence>
        {current !== null && (
          <motion.div
            className="lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCurrent(null)}
          >
            <motion.img
              key={current}
              className="lightbox-img"
              src={galleryPhotos[current].full}
              alt={`웨딩 사진 ${current + 1}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.6}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60) move(1)
                else if (info.offset.x > 60) move(-1)
              }}
              onClick={(e) => e.stopPropagation()}
            />
            <button className="lightbox-close" onClick={() => setCurrent(null)} aria-label="닫기">×</button>
            <button className="lightbox-nav prev" onClick={(e) => { e.stopPropagation(); move(-1) }} aria-label="이전 사진">‹</button>
            <button className="lightbox-nav next" onClick={(e) => { e.stopPropagation(); move(1) }} aria-label="다음 사진">›</button>
            <p className="lightbox-counter">{current + 1} / {GALLERY_COUNT}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

// 인사말 일러스트(02_illustration.png, 1022×1398)를 영역별로 잘라 따로 움직임. 좌표는 원본 px
const ILLUST_W = 1022
const ILLUST_H = 1398
const pct = (v, total) => `${((v / total) * 100).toFixed(2)}%`
const illustBox = (x1, y1, x2, y2) =>
  `inset(${pct(y1, ILLUST_H)} ${pct(ILLUST_W - x2, ILLUST_W)} ${pct(ILLUST_H - y2, ILLUST_H)} ${pct(x1, ILLUST_W)})`
const illustOrigin = (x, y) => `${pct(x, ILLUST_W)} ${pct(y, ILLUST_H)}`
// 신랑·신부(면사포 포함). 주변 하트는 빠지도록 다각형으로 감쌈
const ILLUST_COUPLE = `polygon(${[[350, 700], [380, 520], [700, 430], [820, 430], [820, 1350], [270, 1350], [110, 1060], [200, 900]]
  .map(([x, y]) => `${pct(x, ILLUST_W)} ${pct(y, ILLUST_H)}`)
  .join(', ')})`
const ILLUST_HEARTS = [
  [185, 360, 290, 465],
  [850, 368, 948, 467],
  [80, 625, 172, 712],
  [905, 728, 990, 820],
  [35, 910, 125, 1003],
  [885, 1035, 972, 1122],
]

function DancingIllustration() {
  const src = '/image/02_illustration.png'
  return (
    <div className="dancing-illust" role="img" aria-label="춤추는 신랑 신부 일러스트">
      {/* 크기를 잡아주는 투명한 바탕 */}
      <Img className="dancing-illust-base" src={src} alt="" />
      <Img
        className="dancing-illust-layer disco"
        src={src}
        alt=""
        style={{ clipPath: illustBox(360, 0, 700, 415), transformOrigin: illustOrigin(530, 70) }}
      />
      <Img
        className="dancing-illust-layer couple"
        src={src}
        alt=""
        style={{ clipPath: ILLUST_COUPLE, transformOrigin: illustOrigin(560, 1340) }}
      />
      {ILLUST_HEARTS.map(([x1, y1, x2, y2], i) => (
        <Img
          key={i}
          className="dancing-illust-layer heart"
          src={src}
          alt=""
          style={{
            clipPath: illustBox(x1, y1, x2, y2),
            transformOrigin: illustOrigin((x1 + x2) / 2, (y1 + y2) / 2),
            animationDelay: `${i * 0.35}s`,
          }}
        />
      ))}
    </div>
  )
}

const DOODLE_HEARTS = [
  { left: '21.5%', top: '34.5%', size: '7%', rotate: -12, delay: '0s' },
  { left: '18.5%', top: '48.5%', size: '5.5%', rotate: 8, delay: '-0.15s' },
  { left: '23%', top: '63.5%', size: '6.5%', rotate: -6, delay: '-0.3s' },
  { left: '74%', top: '30.5%', size: '6%', rotate: 10, delay: '-0.1s' },
  { left: '80%', top: '47%', size: '6.5%', rotate: -10, delay: '-0.25s' },
]
// D안 표지(28번)는 인물 위치가 달라서, 얼굴·몸을 가리지 않는 빈 벽 쪽에 하트를 둠
const DOODLE_HEARTS_D = [
  { left: '27%', top: '17%', size: '6%', rotate: -12, delay: '0s' },
  { left: '82%', top: '24%', size: '7%', rotate: 10, delay: '-0.15s' },
  { left: '90%', top: '42%', size: '5.5%', rotate: -8, delay: '-0.3s' },
  { left: '68%', top: '15%', size: '5%', rotate: 8, delay: '-0.1s' },
  { left: '12%', top: '52%', size: '6%', rotate: -10, delay: '-0.25s' },
]

// 디스코볼 위도선 (구 위의 수평 원을 아래쪽 호로 표현)
const DISCO_LATITUDES = [-17, -6, 6, 17].map((dy) => {
  const rx = Math.sqrt(26 * 26 - dy * dy)
  return `M${(50 - rx).toFixed(2)} ${100 + dy} A${rx.toFixed(2)} ${(rx * 0.2).toFixed(2)} 0 0 0 ${(50 + rx).toFixed(2)} ${100 + dy}`
})

// 디스코볼 빛줄기: [각도, 길이, 그룹] — 두 그룹이 번갈아 깜빡임
const DISCO_RAYS = [
  [-150, 10, 'a'], [-30, 10, 'a'], [150, 10, 'a'], [30, 10, 'a'],
  [180, 6, 'b'], [0, 6, 'b'], [112, 6, 'b'], [68, 6, 'b'],
].map(([deg, len, group]) => {
  const rad = (deg * Math.PI) / 180
  const p = (r) => `${(50 + Math.cos(rad) * r).toFixed(2)} ${(100 + Math.sin(rad) * r).toFixed(2)}`
  return [`M${p(33)} L${p(33 + len)}`, group]
})

// 미러볼 회전: 경도선을 구 둘레로 이동시켜 도는 것처럼 보이게 함 (앞면 반구만 그림)
const DISCO_MERIDIAN_STEP = 30
const DISCO_SPIN_SECONDS = 12

function discoMeridians(phase) {
  const paths = []
  for (let deg = -90 + (phase % DISCO_MERIDIAN_STEP); deg < 90; deg += DISCO_MERIDIAN_STEP) {
    const rx = 26 * Math.sin((deg * Math.PI) / 180)
    paths.push(`M50 74 A${Math.abs(rx).toFixed(2)} 26 0 0 ${rx > 0 ? 1 : 0} 50 126`)
  }
  return paths
}

function SpinningMeridians() {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame
    let last = 0
    const start = performance.now()
    const tick = (now) => {
      // 손그림 스톱모션 느낌을 위해 초당 12프레임으로 끊어서 갱신
      if (now - last >= 1000 / 12) {
        last = now
        setPhase((((now - start) / 1000) * 360) / DISCO_SPIN_SECONDS)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return discoMeridians(phase).map((d, i) => <path key={i} d={d} />)
}

// 설정 문구에서 **굵게** 표시한 부분을 <strong> 으로 바꿔줌
function richText(text) {
  return text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))
}

// D안 표지 하단: 큰 필기체 Save the date + 아래는 C안처럼 날짜·선·이름·시간
function CoverBottomD() {
  const { groom, bride } = couple
  return (
    <div className="cover-bottom-d">
      <p className="cover-d-title cover-fade" style={{ animationDelay: '0.2s' }}>
        Save the date
      </p>
      <p className="cover-date cover-fade" style={{ animationDelay: '0.35s' }}>
        {String(year).slice(2)}.{pad(month)}.{pad(day)}
      </p>
      <div className="cover-line cover-fade" style={{ animationDelay: '0.45s' }} />
      <p className="cover-names cover-fade" style={{ animationDelay: '0.55s' }}>
        {groom.name} <span className="cover-amp">&</span> {bride.name}
      </p>
      <p className="cover-time cover-fade" style={{ animationDelay: '0.65s' }}>
        {DAY_NAMES[weekday]}요일 {timeKo} · {venue.shortName}
      </p>
    </div>
  )
}

function CoverDoodles() {
  return (
    <div className="cover-doodles" aria-hidden="true">
      {/* D안은 미러볼 없이 하트만 */}
      {!isVariantD && (
        <div className={`doodle-disco ${spinningDisco ? 'no-swing' : ''}`}>
          <svg viewBox="0 35 100 115" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {/* 안쪽 격자선이 공 테두리 밖으로 삐져나오지 않게 공 안쪽만 보이도록 자름 */}
            <defs>
              <clipPath id="disco-inside">
                <circle cx="50" cy="100" r="25.4" />
              </clipPath>
            </defs>
            {isVariantC ? (
              <>
                {/* C안: 천장에 달린 것처럼 줄 위에 작은 반원 꼭지 하나 */}
                <path d="M45 36.5 H55 C55 41 45 41 45 36.5 Z" strokeWidth="1.5" />
                <path d="M50 39.9 V69" strokeWidth="1.4" />
              </>
            ) : (
              <path d="M50 35 V69" strokeWidth="1.4" />
            )}
            <rect x="45.5" y="69" width="9" height="6" rx="1.5" />

            <g clipPath="url(#disco-inside)" strokeWidth="1.3">
              {/* 경도선 */}
              {spinningDisco ? (
                <SpinningMeridians />
              ) : (
                <>
                  <path d="M50 74 V126" />
                  <ellipse cx="50" cy="100" rx="9.5" ry="26" />
                  <ellipse cx="50" cy="100" rx="18.5" ry="26" />
                </>
              )}
              {/* 위도선 */}
              {DISCO_LATITUDES.map((d) => <path key={d} d={d} />)}
            </g>
            {/* 테두리는 격자선 위에 그려서 깔끔하게 마감 */}
            <circle cx="50" cy="100" r="26" />

            {DISCO_RAYS.map(([d, group]) => (
              <path key={d} d={d} className={`disco-ray disco-ray-${group}`} />
            ))}
          </svg>
        </div>
      )}

      {(isVariantD ? DOODLE_HEARTS_D : DOODLE_HEARTS).map((h, i) => (
        <svg
          key={i}
          className="doodle-heart"
          viewBox="0 0 24 22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ left: h.left, top: h.top, width: h.size, '--r': `${h.rotate}deg`, animationDelay: h.delay }}
        >
          <path d="M12.4 20.3C8.2 17.1 2.6 13.2 2.2 8.1 1.9 4.7 4.4 2.4 7.3 2.6c2.3.2 3.9 1.8 4.7 3.8.9-2.2 2.7-3.9 5.1-4 2.9-.1 5 2.2 4.8 5.4-.3 4.8-5.5 8.9-10.4 12.9" />
        </svg>
      ))}
    </div>
  )
}

// 네이버 지도 스크립트는 한 번만 불러옴
let naverMapsLoader = null
function loadNaverMaps() {
  if (window.naver?.maps) return Promise.resolve(window.naver.maps)
  if (!naverMapsLoader) {
    naverMapsLoader = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${naverMapKeyId}`
      script.onload = () => resolve(window.naver.maps)
      script.onerror = reject
      document.head.appendChild(script)
    })
  }
  return naverMapsLoader
}

// C안 약도: 네이버 지도 (키가 없거나 불러오기 실패하면 약도 이미지로 대신)
function NaverMap({ fallback }) {
  const boxRef = useRef(null)
  const [failed, setFailed] = useState(!naverMapKeyId)

  useEffect(() => {
    if (failed) return
    let cancelled = false
    // 키가 틀렸거나 등록되지 않은 주소면 네이버 지도가 이 함수를 불러줌 → 약도 이미지로 전환
    window.navermap_authFailure = () => !cancelled && setFailed(true)
    loadNaverMaps()
      .then((maps) => {
        if (cancelled || !boxRef.current) return
        const position = new maps.LatLng(venue.lat, venue.lng)
        // 예식장보다 약간 북쪽(약 130m)을 가운데로 → 위쪽 수원시청역 출구까지 함께 보이게
        const center = new maps.LatLng(venue.lat + 0.0012, venue.lng)
        const map = new maps.Map(boxRef.current, {
          center,
          zoom: 16,
          // 고정된 지도: 끌기·확대·축소 모두 막고 위치만 보여줌 (길찾기는 아래 지도 버튼으로)
          draggable: false,
          pinchZoom: false,
          scrollWheel: false,
          keyboardShortcuts: false,
          disableDoubleClickZoom: true,
          disableDoubleTapZoom: true,
          disableTwoFingerTapZoom: true,
          zoomControl: false,
        })
        new maps.Marker({ position, map })
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [failed])

  if (failed) return fallback
  return <div ref={boxRef} className="naver-map" role="img" aria-label={`${venue.name} 위치 지도`} />
}

function Wedding() {
  const wrapperRef = useFadeIn()
  const [isMuted, setIsMuted] = useState(true)
  const audioRef = useRef(null)

  // 배경음악: 곡 정해질 때까지 잠시 꺼둠 (아래 주석과 음악 버튼 주석을 함께 풀면 다시 켜짐)
  /*
  useEffect(() => {
    const audio = new Audio('/music/alex-morgan-stride-piano-sunny-cafe-568149.mp3')
    audio.loop = true
    audio.volume = 0.4
    audio.preload = 'auto'
    audio.load()
    audioRef.current = audio

    const playOnInteraction = () => {
      events.forEach(e => window.removeEventListener(e, playOnInteraction))
      audio.currentTime = 0
      audio.play().then(() => setIsMuted(false)).catch(() => {})
    }
    const events = ['touchstart', 'click']
    events.forEach(e => window.addEventListener(e, playOnInteraction))

    return () => {
      audio.pause()
      events.forEach(e => window.removeEventListener(e, playOnInteraction))
    }
  }, [])
  */

  const toggleMute = () => {
    if (!audioRef.current) return
    if (isMuted) {
      audioRef.current.play().catch(() => {})
      audioRef.current.muted = false
    } else {
      audioRef.current.muted = true
    }
    setIsMuted(!isMuted)
  }

  const calculateTimeLeft = () => {
    const now = new Date()
    const diff = weddingDate - now
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0 }
    return {
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / (1000 * 60)) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    }
  }

  const [timeLeft, setTimeLeft] = useState(calculateTimeLeft)

  useEffect(() => {
    const timer = setInterval(() => setTimeLeft(calculateTimeLeft()), 1000)
    return () => clearInterval(timer)
  }, [])

  const { groom, bride } = couple
  const mapQuery = encodeURIComponent(venue.name)

  return (
    <div className="wrapper" ref={wrapperRef}>
      {/* 음악 토글: 곡 정해질 때까지 잠시 숨김
      <button className="music-toggle" onClick={toggleMute} aria-label={isMuted ? '음악 켜기' : '음악 끄기'}>
        {isMuted ? (
          <Play size={14} fill="currentColor" />
        ) : (
          <div className="audio-bars">
            <span className="audio-bar bar-1" />
            <span className="audio-bar bar-2" />
            <span className="audio-bar bar-3" />
            <span className="audio-bar bar-4" />
            <span className="audio-bar bar-5" />
          </div>
        )}
      </button>
      */}

      {/* 표지 섹션 */}
      <section className="section cover">
        <div className="cover-image">
          {/* D안 표지는 흑백으로 춤추는 갤러리 28번 사진 */}
          {isVariantD ? (
            <Img className="cover-photo-d" src="/image/gallery-web/28.jpg" alt="흑백으로 춤추는 신랑 신부 커버 사진" fetchPriority="high" decoding="async" />
          ) : (
            <Img src="/image/cover.jpg" alt="웨딩 커버 사진" fetchPriority="high" decoding="async" />
          )}
        </div>
        <CoverDoodles />
        <div className={`cover-content ${isVariantD ? 'cover-content-d' : ''}`}>
          <p className="cover-subtitle cover-fade">We're getting married</p>
          {isVariantD ? (
            <CoverBottomD />
          ) : (
            <div className="cover-bottom">
              <p className="cover-save cover-fade" style={{ animationDelay: '0.2s' }}>Save the date</p>
              <p className="cover-date cover-fade" style={{ animationDelay: '0.3s' }}>
                {String(year).slice(2)}.{pad(month)}.{pad(day)}
              </p>
              <div className="cover-line cover-fade" style={{ animationDelay: '0.4s' }} />
              <p className="cover-names cover-fade" style={{ animationDelay: '0.5s' }}>
                {groom.name} <span className="cover-amp">&</span> {bride.name}
              </p>
              <p className="cover-time cover-fade" style={{ animationDelay: '0.6s' }}>
                {DAY_NAMES[weekday]}요일 {timeKo} · {venue.shortName}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 인사말 섹션 */}
      {/* A안: 어릴 적 사진 바로 아래에서 달력 섹션이 이어지게 (아래 여백 없음) */}
      <section className={`section greeting${isVariantA ? ' flush-bottom' : ''}`}>
        <div className="section-inner">
          <p className="section-title-en fade-in">Invitation</p>
          <Img
            className="greeting-handwriting fade-in"
            style={{ transitionDelay: '0.4s' }}
            src="/image/02_handwriting_centered_ruled.png"
            width="2020"
            height="1320"
            alt="안녕하세요. 신랑 김재정, 신부 최민경입니다. 서로에게 가장 든든한 내 편을 만나 이제 한 집에서 살아가려 합니다. 둘이 합쳐 한 평생 잘 살아보겠습니다. 오셔서 맛있는 식사도 하시고, 저희의 새로운 출발을 응원해 주세요!"
          />
          <div className="greeting-parents fade-in" style={{ transitionDelay: '0.55s' }}>
            <div className="parent-row">
              <span className="parent-highlight">
                {groom.fatherDeceased && <span className="parent-deceased">故</span>}
                {groom.father}
              </span>
              <span className="parent-dot">·</span>
              <span className="parent-highlight">{groom.mother}</span>
              <span>의</span>
              <span className="parent-relation">아들</span>
              <strong>{groom.firstName}</strong>
            </div>
            <div className="parent-row">
              <span className="parent-highlight">{bride.father}</span>
              <span className="parent-dot">·</span>
              <span className="parent-highlight">{bride.mother}</span>
              <span>의</span>
              <span className="parent-relation">딸</span>
              <strong>{bride.firstName}</strong>
            </div>
          </div>
          {/* 신랑·신부 어릴 적 사진 — A안: 화면 끝까지 붙인 두 장 / 그 외: 폴라로이드 */}
          <div className={`greeting-kids${isVariantA ? ' overlay' : ''}`}>
            {[
              { key: 'groom', src: '/image/kid_groom.jpg', role: '신랑', name: groom.firstName },
              { key: 'bride', src: '/image/kid_bride.jpg', role: '신부', name: bride.firstName },
            ].map((p, i) => (
              // 바깥 figure는 나타나는 움직임(fade-in), 안쪽 div는 폴라로이드 기울기
              <figure key={p.key} className={`greeting-kid ${p.key} fade-in`} style={{ transitionDelay: `${0.2 + i * 0.15}s` }}>
                <div className={isVariantA ? 'kid-photo' : 'polaroid'}>
                  {/* 사진 틀: 안쪽 사진을 확대해도 틀 밖으로 넘치지 않게 잘라냄 */}
                  <div className="kid-frame">
                    <img src={p.src} width="720" height="960" loading="lazy" decoding="async" alt={`${p.role} ${p.name} 어릴 적 사진`} />
                  </div>
                </div>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* 달력 & 카운트다운 섹션 */}
      <section className={`section calendar ${isVariantB ? 'poster' : ''} ${isVariantC ? 'minimal' : ''}`}>
        <div className="section-inner">
          <div className="date-illustration fade-in">
            <DancingIllustration />
          </div>
          <p className="section-title-en fade-in">Wedding Day</p>
          {isVariantC ? (
            <div className="fade-in" style={{ transitionDelay: '0.15s', width: '100%' }}>
              <MinimalCalendar />
            </div>
          ) : isVariantB ? (
            <>
              <div className="fade-in" style={{ transitionDelay: '0.15s', width: '100%' }}>
                <PosterCalendar />
              </div>
              <p className="calendar-date-label fade-in" style={{ transitionDelay: '0.25s' }}>
                {year}년 {month}월 {day}일 {DAY_NAMES[weekday]}요일 {timeKo}
              </p>
            </>
          ) : (
            <div className="calendar-card fade-in" style={{ transitionDelay: '0.15s' }}>
              <div className="calendar-month">
                <span className="calendar-month-num">{month}</span>
                <span className="calendar-month-en">{MONTH_NAMES_EN[month - 1]} {year}</span>
              </div>
              <p className="calendar-date-label">
                {year}년 {month}월 {day}일 {DAY_NAMES[weekday]}요일 {timeKo}
              </p>
              <Calendar />
            </div>
          )}

          <div className="countdown fade-in" style={{ transitionDelay: '0.3s' }}>
            <div className="countdown-row">
              {[
                [timeLeft.days, '일'],
                [String(timeLeft.hours).padStart(2, '0'), '시간'],
                [String(timeLeft.minutes).padStart(2, '0'), '분'],
                [String(timeLeft.seconds).padStart(2, '0'), '초'],
              ].map(([value, unit]) => (
                <div key={unit} className="countdown-item">
                  <span className="countdown-number">{value}</span>
                  <span className="countdown-unit">{unit}</span>
                </div>
              ))}
            </div>
            <p className="countdown-label">
              {groom.firstName} <span className="countdown-heart">♥</span> {bride.firstName}의 결혼식이{' '}
              <strong>{timeLeft.days}일</strong> 남았어요
            </p>
          </div>
        </div>
      </section>

      {/* 갤러리 섹션 */}
      <section className={`section gallery ${galleryVariant}`}>
        <div className="section-inner">
          <p className="section-title-en fade-in">Gallery</p>
          {isVariantC ? <GalleryCarousel /> : <Gallery />}
        </div>
      </section>

      {/* 오시는 길 섹션 */}
      <section className="section location">
        <div className="section-inner">
          <p className="section-title-en fade-in">Location</p>
          {/* 예식장 이름·홀은 카드 밖에, 주소·전화만 카드에 항목별로 정렬 */}
          <div className="location-head fade-in" style={{ transitionDelay: '0.25s' }}>
            <p className="location-venue">{venue.name}</p>
            <p className="location-hall">{venue.hall}</p>
          </div>
          <div className="location-info fade-in" style={{ transitionDelay: '0.3s' }}>
            <dl className="location-rows">
              <div className="location-row">
                <dt>주소</dt>
                <dd>
                  {venue.address}
                  {venue.jibun && <span className="location-jibun">(지번) {venue.jibun.replace(/^경기 수원시 /, '')}</span>}
                </dd>
                <CopyIcon text={venue.address} label="주소 복사" />
              </div>
              <div className="location-row">
                <dt>전화</dt>
                <dd>
                  <a href={`tel:${venue.tel.replace(/-/g, '')}`}>{venue.tel}</a>
                </dd>
                <CopyIcon text={venue.tel} label="전화번호 복사" />
              </div>
            </dl>
          </div>
          {/* fade-in 은 처음 그려질 때만 붙으므로, 지도↔약도 이미지가 나중에 바뀌어도 보이도록 바깥 틀에 둠 */}
          <div className="location-map-wrap fade-in" style={{ transitionDelay: '0.4s' }}>
            {(() => {
              const mapImage = (
                <Img
                  className="location-map"
                  src="/image/08_map.png"
                  width="1892"
                  height="1540"
                  alt="약도: 수인분당선 수원시청역 2번 출구 근처 더앙코르웨딩 (벽산그랜드코아·서울보증보험 버스 하차)"
                />
              )
              // C안은 네이버 지도, 나머지는 약도 이미지
              return isVariantC ? <NaverMap fallback={mapImage} /> : mapImage
            })()}
          </div>
          <div className="map-buttons fade-in" style={{ transitionDelay: '0.45s' }}>
            <a href={`https://map.naver.com/p/search/${mapQuery}`} target="_blank" rel="noopener noreferrer" className="map-btn">
              <svg className="map-btn-icon" viewBox="0 0 18 18" fill="none"><path d="M11.1 10.8 7.4 5.4H5.4v7.2h1.5V7.2l3.7 5.4h2V5.4h-1.5v5.4Z" fill="#03C75A"/></svg>
              네이버 지도
            </a>
            <a href={`https://map.kakao.com/link/search/${mapQuery}`} target="_blank" rel="noopener noreferrer" className="map-btn">
              <img src="https://map.kakao.com/favicon.ico" alt="" className="map-btn-icon" />
              카카오맵
            </a>
          </div>
          <div className="location-guide fade-in" style={{ transitionDelay: '0.6s' }}>
            {transport.subway && (
              <div className="guide-block">
                <p className="guide-title"><TrainFront size={14} /> 지하철</p>
                {transport.subway.map((t, i) => <p key={i} className="guide-text">{richText(t)}</p>)}
              </div>
            )}
            {transport.bus && (
              <div className="guide-block">
                <p className="guide-title"><BusFront size={14} /> 버스</p>
                {transport.bus.map((t, i) => (
                  <div key={i} className="guide-item">
                    <p className="guide-text">• {richText(t.stop)}</p>
                    <p className="guide-text guide-sub">{t.routes}</p>
                  </div>
                ))}
              </div>
            )}
            {transport.car && (
              <div className="guide-block">
                <p className="guide-title"><Car size={14} /> 자가용</p>
                {transport.car.map((c, i) => (
                  <div key={i} className="guide-item">
                    <p className="guide-text">{richText(c.road)}</p>
                    {c.steps.map((t, j) => <p key={j} className="guide-text">• {t}</p>)}
                  </div>
                ))}
              </div>
            )}
            {transport.notice && (
              <div className="guide-block">
                <p className="guide-title"><SquareParking size={14} /> 안내사항</p>
                {transport.notice.map((t, i) => <p key={i} className="guide-text">{richText(t)}</p>)}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 마음 전하실 곳 섹션 */}
      <section className="section account">
        <div className="section-inner">
          <p className="section-title-en fade-in">Gift</p>
          <h2 className="section-title fade-in" style={{ transitionDelay: '0.15s' }}>마음 전하실 곳</h2>
          <p className="account-desc fade-in" style={{ transitionDelay: '0.3s' }}>
            축하의 마음을 전해주시면<br />감사히 간직하겠습니다.
          </p>
          <div className="account-group fade-in" style={{ transitionDelay: '0.4s' }}>
            <AccountAccordion data={accountData.groom} />
            <AccountAccordion data={accountData.bride} />
          </div>
        </div>
      </section>

      {/* 방명록 섹션 */}
      <section className={`section guestbook-section${isVariantD ? ' guestbook-section-d' : ''}`}>
        <div className="section-inner">
          <p className="section-title-en fade-in">Guestbook</p>
          <h2 className="section-title fade-in" style={{ transitionDelay: '0.15s' }}>축하 메시지</h2>
          <p className="account-desc fade-in" style={{ transitionDelay: '0.25s' }}>
            {groom.firstName} ෆ {bride.firstName}에게 축하의 메시지를 남겨주세요.
          </p>
          <div className="fade-in" style={{ transitionDelay: '0.3s', width: '100%' }}>
            <Guestbook />
          </div>
        </div>
      </section>

      {/* 마무리 사진 */}
      <section className={`closing-section${isVariantD ? ' closing-section-d' : ''}`}>
        {/* D안: 방명록과 마무리 사진 사이에 춤추는 일러스트 */}
        {isVariantD && (
          <div className="closing-illustration fade-in">
            <DancingIllustration />
          </div>
        )}
        {/* 맨 아래 마무리 사진 + 사진 위 흰 글씨 인사 */}
        <div className="closing-photo fade-in">
          <Img
            className="fade-photo"
            src="/image/gallery-web/13.jpg"
            width="1066"
            height="1600"
            srcSet="/image/gallery-web/md/13.jpg 666w, /image/gallery-web/13.jpg 1066w"
            sizes="(max-width: 480px) 100vw, 480px"
            alt="팔짱을 끼고 나란히 선 신랑과 신부"
            loading="lazy"
          />
          <p className="closing-message">잘 살겠습니다.</p>
        </div>
      </section>

      {/* 맨 아래 한 줄 */}
      {/* 페이지 맨 끝이라 스크롤로 나타나는 효과를 주면 끝까지 내려도 안 보일 수 있어 효과 없이 둠 */}
      <footer className="credit">
        <p>민경이의 절친한 친구가 만들었습니다.</p>
        <p>결혼 축하해!</p>
      </footer>
    </div>
  )
}

export default Wedding
