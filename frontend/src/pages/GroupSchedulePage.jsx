import { ArrowLeft, Clock, Star, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getAuthSession } from '../services/authApi'
import {
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
  buildRangeKey,
  buildSlotKey,
  fetchGroupAvailability,
  findBestSlots,
  formatHourRange,
  formatTimeRange,
  getDayLabel,
  saveMyAvailability,
  summarizeAvailability,
} from '../services/scheduleApi'

const MUTED_TEXT_CLASS = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT_CLASS = 'text-ulc-text dark:text-ulc-dark-text'
const EMPTY_MESSAGE = { type: '', text: '', status: 0 }
const SLOT_BASE_CLASS =
  'flex h-9 w-full items-center justify-center rounded-ulc-sm text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ulc-primary/40 dark:focus:ring-ulc-dark-accent/40'
const SLOT_SELECTED_CLASS =
  'ring-2 ring-inset ring-ulc-warning dark:ring-ulc-dark-warning'

// Càng nhiều thành viên rảnh thì ô càng đậm
const HEAT_TIERS = [
  {
    maxRatio: 0,
    className:
      'bg-ulc-muted text-ulc-secondary hover:bg-ulc-accent-soft dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-accent-soft',
  },
  {
    maxRatio: 0.25,
    className:
      'bg-ulc-primary/15 text-ulc-text dark:bg-ulc-dark-accent/20 dark:text-ulc-dark-text',
  },
  {
    maxRatio: 0.5,
    className:
      'bg-ulc-primary/30 text-ulc-text dark:bg-ulc-dark-accent/35 dark:text-ulc-dark-text',
  },
  {
    maxRatio: 0.75,
    className:
      'bg-ulc-primary/60 text-white dark:bg-ulc-dark-accent/55 dark:text-ulc-dark-text',
  },
  {
    maxRatio: 1,
    className:
      'bg-ulc-primary text-white dark:bg-ulc-dark-accent dark:text-ulc-dark-bg',
  },
]

function getHeatClass(count, memberCount) {
  const ratio = memberCount > 0 ? count / memberCount : 0
  const tier = HEAT_TIERS.find((item) => ratio <= item.maxRatio)
  return (tier ?? HEAT_TIERS[HEAT_TIERS.length - 1]).className
}

// [FR-TIME-03] Các ô đạt mốc đông thành viên rảnh nhất (cần tối thiểu 2 người khi nhóm có từ 2 người, khớp backend)
function getBestSlotKeys(summary, memberCount) {
  const threshold = memberCount >= 2 ? 2 : 1
  let maxCount = 0
  summary.forEach((entry) => {
    if (entry.count > maxCount) maxCount = entry.count
  })
  if (maxCount < threshold) return new Set()

  const keys = []
  summary.forEach((entry, slotKey) => {
    if (entry.count === maxCount) keys.push(slotKey)
  })
  return new Set(keys)
}

function SlotButton({
  slotKey,
  dayLabel,
  hour,
  entry,
  memberCount,
  isSelected,
  isBest,
  onToggle,
}) {
  const count = entry?.count ?? 0
  const names = entry?.names ?? []
  const label = `${dayLabel}, ${formatHourRange(hour)}: ${count} thành viên rảnh${isSelected ? ', bạn đã chọn' : ''}${isBest ? ', khung giờ đông người rảnh nhất' : ''}`
  const title = names.length > 0 ? `${label} (${names.join(', ')})` : label

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={label}
      title={title}
      onClick={() => onToggle(slotKey)}
      className={`relative ${SLOT_BASE_CLASS} ${getHeatClass(count, memberCount)} ${isSelected ? SLOT_SELECTED_CLASS : ''}`}
    >
      {count > 0 ? count : ''}
      {isBest && (
        <Star
          className="absolute right-0.5 top-0.5 h-2.5 w-2.5"
          fill="currentColor"
          aria-hidden="true"
        />
      )}
    </button>
  )
}

function AvailabilityGrid({
  summary,
  selectedSet,
  bestKeys,
  memberCount,
  onToggle,
}) {
  return (
    <div className="ulc-card overflow-x-auto p-4">
      <table className="w-full min-w-[640px] border-separate border-spacing-1 text-center">
        <caption className="sr-only">
          Bảng chọn khung giờ rảnh theo ngày trong tuần
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-28">
              <span className="sr-only">Khung giờ</span>
            </th>
            {SCHEDULE_DAYS.map((day) => (
              <th
                key={day.dayOfWeek}
                scope="col"
                className={`pb-1 text-xs font-semibold ${MUTED_TEXT_CLASS}`}
              >
                {day.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SCHEDULE_HOURS.map((hour) => (
            <tr key={hour}>
              <th
                scope="row"
                className={`pr-2 text-right text-xs font-medium ${MUTED_TEXT_CLASS}`}
              >
                {formatHourRange(hour)}
              </th>
              {SCHEDULE_DAYS.map((day) => {
                const slotKey = buildSlotKey(day.dayOfWeek, hour)
                return (
                  <td key={slotKey}>
                    <SlotButton
                      slotKey={slotKey}
                      dayLabel={day.label}
                      hour={hour}
                      entry={summary.get(slotKey)}
                      memberCount={memberCount}
                      isSelected={selectedSet.has(slotKey)}
                      isBest={bestKeys.has(slotKey)}
                      onToggle={onToggle}
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function BestSlotsCard({ bestSlots, memberCount }) {
  return (
    <section
      className="ulc-card flex flex-col gap-3 p-5"
      aria-label="Khung giờ nhiều thành viên rảnh nhất"
    >
      <h2 className={`text-base font-semibold ${STRONG_TEXT_CLASS}`}>
        Khung giờ nhiều người rảnh nhất
      </h2>
      {bestSlots.length === 0 ? (
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Chưa có thành viên nào chọn giờ rảnh. Hãy chọn các ô trong bảng để bắt
          đầu.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {bestSlots.map((slot) => (
            <li key={slot.slotKey} className="flex flex-col gap-0.5 text-sm">
              <span className={`font-semibold ${STRONG_TEXT_CLASS}`}>
                {getDayLabel(slot.dayOfWeek)} · {formatHourRange(slot.hour)}
              </span>
              <span className="font-medium text-ulc-primary dark:text-ulc-dark-accent">
                {slot.count}/{memberCount} thành viên rảnh
              </span>
              <span className={`break-words text-xs ${MUTED_TEXT_CLASS}`}>
                {slot.names.join(', ')}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function PreservedSlotsCard({ preservedSlots, savedCount, onRemove }) {
  if (preservedSlots.length === 0 && savedCount === 0) return null

  return (
    <section
      className="ulc-card flex flex-col gap-3 border-ulc-warning/40 bg-ulc-warning-bg/60 p-4 dark:border-ulc-dark-warning/40 dark:bg-ulc-dark-warning-bg/60"
      aria-label="Khung giờ lẻ hoặc ngoài bảng được giữ lại"
    >
      <div className="flex items-start gap-2">
        <Clock
          className="mt-0.5 h-4 w-4 shrink-0 text-ulc-warning dark:text-ulc-dark-warning"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-1">
          <h2 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>
            Khung giờ ngoài bảng 1 giờ
          </h2>
          <p className={`text-xs leading-relaxed ${MUTED_TEXT_CLASS}`}>
            {preservedSlots.length > 0
              ? 'Các phần giờ lẻ phút hoặc ngoài 07:00–22:00 không hiện hết trên bảng sẽ tự động được giữ lại khi bạn lưu.'
              : 'Bạn đã bỏ các khung giờ ngoài bảng. Bấm "Lưu lịch rảnh" để áp dụng hoặc "Hoàn tác" để giữ lại.'}
          </p>
        </div>
      </div>
      {preservedSlots.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {preservedSlots.map((slot) => {
            const rangeKey = buildRangeKey(slot)
            const label = `${getDayLabel(slot.dayOfWeek)} · ${formatTimeRange(slot)}`
            return (
              <li
                key={rangeKey}
                className="inline-flex items-center gap-1.5 rounded-ulc-sm border border-ulc-border bg-ulc-surface px-2.5 py-1 text-xs font-medium text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text"
              >
                <span>{label}</span>
                <button
                  type="button"
                  aria-label={`Bỏ khung giờ ${label}`}
                  title={`Bỏ khung giờ ${label}`}
                  onClick={() => onRemove(rangeKey)}
                  className="rounded p-0.5 text-ulc-secondary transition-colors hover:bg-ulc-muted hover:text-ulc-danger focus:outline-none focus:ring-2 focus:ring-ulc-primary/40 dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-danger"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ScheduleSkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      aria-busy="true"
      aria-label="Đang tải lịch rảnh"
    >
      <div className="ulc-card h-96 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
    </div>
  )
}

export default function GroupSchedulePage() {
  const { roomId } = useParams()
  const location = useLocation()
  const loginPath = `/login?redirect=${encodeURIComponent(location.pathname)}`
  const [authSession] = useState(getAuthSession)
  const [loadState, setLoadState] = useState('loading')
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [data, setData] = useState(null)
  const [savedKeys, setSavedKeys] = useState([])
  const [selectedKeys, setSelectedKeys] = useState([])
  const [savedPreservedSlots, setSavedPreservedSlots] = useState([])
  const [preservedSlots, setPreservedSlots] = useState([])
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState(EMPTY_MESSAGE)

  useEffect(() => {
    if (!authSession) return undefined
    let isCancelled = false

    fetchGroupAvailability(roomId)
      .then((result) => {
        if (isCancelled) return
        const mine =
          result.members.find((member) => member.userId === result.currentUserId)
            ?.slots ?? []
        const preserved = result.preservedSlots ?? []
        setData(result)
        setSavedKeys(mine)
        setSelectedKeys(mine)
        setSavedPreservedSlots(preserved)
        setPreservedSlots(preserved)
        setLoadState('ready')
      })
      .catch((error) => {
        if (isCancelled) return
        setLoadError(error)
        setLoadState('error')
      })

    return () => {
      isCancelled = true
    }
  }, [authSession, roomId, reloadKey])

  const memberCount = data?.totalMembers ?? data?.members.length ?? 0
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys])
  const summary = useMemo(
    () =>
      data
        ? summarizeAvailability({
            members: data.members,
            currentUserId: data.currentUserId,
            mySlotKeys: selectedKeys,
          })
        : new Map(),
    [data, selectedKeys],
  )
  const bestSlots = useMemo(() => findBestSlots(summary), [summary])
  const bestKeys = useMemo(
    () => getBestSlotKeys(summary, memberCount),
    [summary, memberCount],
  )
  const savedPreservedKeySet = useMemo(
    () => new Set(savedPreservedSlots.map(buildRangeKey)),
    [savedPreservedSlots],
  )
  const isDirty =
    selectedKeys.length !== savedKeys.length ||
    selectedKeys.some((key) => !savedKeys.includes(key)) ||
    preservedSlots.length !== savedPreservedSlots.length ||
    preservedSlots.some((slot) => !savedPreservedKeySet.has(buildRangeKey(slot)))

  function reload() {
    setLoadState('loading')
    setReloadKey((key) => key + 1)
  }

  function handleToggle(slotKey) {
    setMessage(EMPTY_MESSAGE)
    setSelectedKeys((current) =>
      current.includes(slotKey)
        ? current.filter((key) => key !== slotKey)
        : [...current, slotKey],
    )
  }

  function handleRemovePreservedSlot(rangeKey) {
    setMessage(EMPTY_MESSAGE)
    setPreservedSlots((current) =>
      current.filter((slot) => buildRangeKey(slot) !== rangeKey),
    )
  }

  function handleReset() {
    setMessage(EMPTY_MESSAGE)
    setSelectedKeys(savedKeys)
    setPreservedSlots(savedPreservedSlots)
  }

  async function handleSave() {
    setIsSaving(true)
    setMessage(EMPTY_MESSAGE)
    try {
      const result = await saveMyAvailability({
        roomId,
        slotKeys: selectedKeys,
        preservedSlots,
      })
      if (result?.members) {
        // Đồng bộ lại snapshot cả nhóm từ phản hồi của server
        const mine =
          result.members.find((member) => member.userId === data.currentUserId)
            ?.slots ?? selectedKeys
        const nextPreserved = result.preservedSlots ?? []
        setData((current) =>
          current
            ? {
                ...current,
                members: result.members,
                totalMembers: result.totalMembers,
                preservedSlots: nextPreserved,
              }
            : current,
        )
        setSavedKeys(mine)
        setSelectedKeys(mine)
        setSavedPreservedSlots(nextPreserved)
        setPreservedSlots(nextPreserved)
      } else {
        setSavedKeys(selectedKeys)
        setSavedPreservedSlots(preservedSlots)
      }
      setMessage({
        type: 'success',
        text:
          result?.hasChanged === false
            ? 'Lịch rảnh không có thay đổi so với trước đó.'
            : 'Đã lưu lịch rảnh của bạn.',
        status: 0,
      })
    } catch (error) {
      setMessage({
        type: 'error',
        text: error?.message || 'Không thể lưu lịch rảnh.',
        status: error?.status ?? 0,
      })
    } finally {
      setIsSaving(false)
    }
  }

  // Chưa đăng nhập thì không dùng được chức năng yêu cầu đăng nhập [AC-02]
  if (!authSession) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-6">
        <h1 className={`text-xl font-bold ${STRONG_TEXT_CLASS}`}>
          Lịch rảnh nhóm
        </h1>
        <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
          Bạn cần đăng nhập để xem và chọn lịch rảnh.
        </p>
        <Link to={loginPath} className="ulc-btn-primary">
          Đăng nhập
        </Link>
      </div>
    )
  }

  function renderContent() {
    if (loadState === 'loading') return <ScheduleSkeleton />

    if (loadState === 'error') {
      const isUnauthorized = loadError?.status === 401
      return (
        <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
            {loadError?.message || 'Không thể tải lịch rảnh.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {isUnauthorized && (
              <Link to={loginPath} className="ulc-btn-primary">
                Đăng nhập lại
              </Link>
            )}
            {!isUnauthorized && loadError?.status !== 404 && (
              <button
                type="button"
                className="ulc-btn-primary"
                onClick={reload}
              >
                Thử lại
              </button>
            )}
            <Link to="/rooms" className="ulc-btn-secondary">
              Về danh sách phòng
            </Link>
          </div>
        </div>
      )
    }

    return (
      <div className="flex flex-col gap-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <AvailabilityGrid
            summary={summary}
            selectedSet={selectedSet}
            bestKeys={bestKeys}
            memberCount={memberCount}
            onToggle={handleToggle}
          />
          <div className="flex flex-col gap-4">
            <BestSlotsCard bestSlots={bestSlots} memberCount={memberCount} />
            <PreservedSlotsCard
              preservedSlots={preservedSlots}
              savedCount={savedPreservedSlots.length}
              onRemove={handleRemovePreservedSlot}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={`text-xs ${MUTED_TEXT_CLASS}`}>
            Ô viền vàng là giờ bạn rảnh. Màu càng đậm càng nhiều thành viên rảnh,
            số trong ô là số người rảnh. Ô có dấu sao là khung giờ đông người
            rảnh nhất.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="ulc-btn-secondary"
              onClick={handleReset}
              disabled={!isDirty || isSaving}
            >
              Hoàn tác
            </button>
            <button
              type="button"
              className="ulc-btn-primary"
              onClick={handleSave}
              disabled={!isDirty || isSaving}
            >
              {isSaving ? 'Đang lưu...' : 'Lưu lịch rảnh'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Phòng học / Lịch rảnh nhóm
          </p>
          <h1
            className={`text-3xl font-bold leading-tight ${STRONG_TEXT_CLASS}`}
          >
            Lịch rảnh nhóm
          </h1>
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>
            {data
              ? `${data.roomName} · ${memberCount} thành viên`
              : 'Chọn khung giờ bạn rảnh để cả nhóm tìm giờ học chung.'}
          </p>
        </div>
        <Link
          to={`/rooms/${roomId}`}
          className="ulc-btn-secondary px-3 py-2 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Quay lại phòng học</span>
        </Link>
      </header>

      {message.text && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`ulc-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm ${
            message.type === 'error'
              ? 'border-ulc-danger bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger'
              : 'border-ulc-success bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success'
          }`}
        >
          <span>{message.text}</span>
          {message.status === 401 && (
            <Link to={loginPath} className="ulc-btn-secondary px-3 py-2 text-xs">
              Đăng nhập lại
            </Link>
          )}
        </div>
      )}

      {renderContent()}
    </div>
  )
}