import { ArrowRight, Globe, Lock, Search, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { buildLoginPath, getAuthSession } from '../services/authApi'
import { formatGroupRoleLabel, getMyStudyGroups } from '../services/roomApi'

const STATUS_META = {
  'Pending Approval': {
    label: 'Chờ phê duyệt',
    cls: 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  },
  Active: {
    label: 'Đang hoạt động',
    cls: 'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
  },
  Full: {
    label: 'Đã đầy',
    cls: 'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  },
  Locked: {
    label: 'Đang khóa',
    cls: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  },
  Archived: {
    label: 'Lưu trữ',
    cls: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  },
  Rejected: {
    label: 'Từ chối',
    cls: 'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
  },
}

export default function JoinedRoomsPage() {
  const navigate = useNavigate()
  const session = getAuthSession()
  const isAuthenticated = Boolean(session?.accessToken || session?.token)

  const [state, setState] = useState(isAuthenticated ? 'loading' : 'guest') // guest | loading | ready | error
  const [errorMessage, setErrorMessage] = useState('')
  const [groups, setGroups] = useState([])
  const [quota, setQuota] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!isAuthenticated) {
      return undefined
    }
    let cancelled = false

    const load = async () => {
      setState('loading')
      setErrorMessage('')
      try {
        const data = await getMyStudyGroups()
        if (cancelled) return
        setGroups(Array.isArray(data?.joinedGroups) ? data.joinedGroups : [])
        setQuota({
          active: Number(data?.activeGroupCount ?? 0),
          max: Number(data?.maxActiveGroups ?? 10),
        })
        setState('ready')
      } catch (err) {
        if (cancelled) return
        setErrorMessage(err?.message || 'Không thể tải danh sách phòng học đã tham gia.')
        setState('error')
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, reloadKey])

  if (!isAuthenticated) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-lg flex-col items-center gap-4 p-8 text-center">
        <Users className="h-10 w-10 text-ulc-primary dark:text-ulc-dark-accent" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-ulc-text dark:text-ulc-dark-text">
          Phòng học đã tham gia
        </h1>
        <p className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
          Vui lòng đăng nhập để xem các phòng học bạn đang tham gia.
        </p>
        <Link to={buildLoginPath('/rooms/joined')} className="ulc-btn-primary">
          Đăng nhập ngay
        </Link>
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <header className="ulc-card flex flex-wrap items-end justify-between gap-4 px-6 py-5">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            PHÒNG HỌC / ĐÃ THAM GIA
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
              Phòng học đã tham gia
            </h1>
            {quota && (
              <span className="rounded-ulc-badge bg-ulc-accent-soft px-3 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                {quota.active}/{quota.max} phòng
              </span>
            )}
          </div>
        </div>

        <Link to="/rooms" className="ulc-btn-secondary shrink-0">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Khám phá phòng khác</span>
        </Link>
      </header>

      {state === 'loading' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ulc-card h-44 animate-pulse p-5" />
          ))}
        </div>
      )}

      {state === 'error' && (
        <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">{errorMessage}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="ulc-btn-primary"
          >
            Thử lại
          </button>
        </div>
      )}

      {state === 'ready' && groups.length === 0 && (
        <div className="ulc-card flex flex-col items-center gap-4 p-10 text-center">
          <Users className="h-10 w-10 text-ulc-secondary dark:text-ulc-dark-secondary" aria-hidden="true" />
          <p className="text-base font-semibold text-ulc-text dark:text-ulc-dark-text">
            Bạn chưa tham gia phòng học nào.
          </p>
          <Link to="/rooms" className="ulc-btn-primary">
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Khám phá phòng học</span>
          </Link>
        </div>
      )}

      {state === 'ready' && groups.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((room) => {
            const roomId = room.groupId || room.id
            const statusMeta = STATUS_META[room.status] || {
              label: room.status,
              cls: 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
            }
            const isPrivate = room.privacy === 'Private'
            const roleText = formatGroupRoleLabel(room.groupRole)
            return (
              <article
                key={roomId}
                onClick={() => navigate(`/rooms/${encodeURIComponent(roomId)}`)}
                className="ulc-card group flex cursor-pointer flex-col justify-between gap-4 p-5 transition-all hover:-translate-y-0.5 hover:border-ulc-primary/50 dark:hover:border-ulc-dark-accent/50"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-nowrap items-center justify-between gap-1.5">
                    <div className="flex flex-nowrap items-center gap-1.5">
                      <span className={`shrink-0 whitespace-nowrap rounded-ulc-badge px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.cls}`}>
                        {statusMeta.label}
                      </span>
                      <span className="shrink-0 whitespace-nowrap rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                        {roleText}
                      </span>
                    </div>
                    <span
                      title={isPrivate ? 'Riêng tư' : 'Công khai'}
                      aria-label={isPrivate ? 'Riêng tư' : 'Công khai'}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary"
                    >
                      {isPrivate ? (
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                  </div>

                  <h2 className="line-clamp-2 text-lg font-bold leading-snug text-ulc-text dark:text-ulc-dark-text">
                    <Link
                      to={`/rooms/${encodeURIComponent(roomId)}`}
                      onClick={(e) => e.stopPropagation()}
                      className="transition-colors hover:text-ulc-primary hover:underline dark:hover:text-ulc-dark-accent"
                    >
                      {room.name}
                    </Link>
                  </h2>

                  {room.subjectName && (
                    <p className="text-xs font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                      {room.subjectName}
                      {room.groupType ? ` · ${room.groupType}` : ''}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-ulc-border pt-3.5 dark:border-ulc-dark-border">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ulc-secondary dark:text-ulc-dark-secondary">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {room.currentMembers ?? 0}/{room.maxMembers ?? 0} thành viên
                    </span>
                  </span>

                  <Link
                    to={`/rooms/${encodeURIComponent(roomId)}`}
                    onClick={(e) => e.stopPropagation()}
                    className="ulc-btn-primary px-3.5 py-2 text-xs"
                  >
                    <span>Vào phòng</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
