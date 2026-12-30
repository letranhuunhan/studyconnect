import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  ClipboardCheck,
  FileText,
  Flag,
  FolderOpen,
  Layers,
  MessageSquare,
  PieChart,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext'
import {
  ANALYTICS_ROLES,
  GROUP_STATUS_META,
  GROUP_STATUS_ORDER,
  fetchAnalyticsDepartments,
  fetchDashboardSummary,
} from '../../services/adminAnalyticsApi'
import { buildLoginPath, getAuthSession } from '../../services/authApi'

const MUTED_TEXT = 'text-ulc-secondary dark:text-ulc-dark-secondary'
const STRONG_TEXT = 'text-ulc-text dark:text-ulc-dark-text'

const TREND_SERIES = [
  {
    key: 'messages',
    label: 'Tin nhắn thảo luận',
    shortLabel: 'Tin nhắn',
    icon: MessageSquare,
    lightColor: '#11359A',
    darkColor: '#8AB4FF',
    pillClass:
      'border-ulc-primary/30 bg-ulc-accent-soft text-ulc-primary dark:border-ulc-dark-accent/40 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
  },
  {
    key: 'files',
    label: 'Tài liệu chia sẻ',
    shortLabel: 'Tài liệu',
    icon: FileText,
    lightColor: '#0F766E',
    darkColor: '#5EEAD4',
    pillClass:
      'border-teal-600/30 bg-teal-50 text-teal-800 dark:border-teal-400/40 dark:bg-teal-950/60 dark:text-teal-200',
  },
  {
    key: 'newMembers',
    label: 'Thành viên gia nhập',
    shortLabel: 'Thành viên mới',
    icon: UserPlus,
    lightColor: '#B45309',
    darkColor: '#FCD34D',
    pillClass:
      'border-amber-600/30 bg-ulc-warning-bg text-ulc-warning dark:border-ulc-dark-warning/40 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
  },
]

function formatNumber(value) {
  return Number(value || 0).toLocaleString('vi-VN')
}

function formatPercent(value) {
  const num = Number(value || 0)
  return Number.isInteger(num) ? `${num}%` : `${num.toFixed(1)}%`
}

function formatShortDate(dateStr) {
  if (!dateStr || dateStr.length < 10) return dateStr || '—'
  const [, mm, dd] = dateStr.slice(0, 10).split('-')
  return `${dd}/${mm}`
}

function formatFullDate(dateStr) {
  if (!dateStr || dateStr.length < 10) return dateStr || '—'
  const [yyyy, mm, dd] = dateStr.slice(0, 10).split('-')
  return `${dd}/${mm}/${yyyy}`
}

function computeNiceAxisMax(maxValue) {
  if (maxValue <= 4) return 4
  const magnitude = 10 ** Math.floor(Math.log10(maxValue))
  const normalized = maxValue / magnitude
  let stepFactor = 10
  if (normalized <= 1.2) stepFactor = 1.2
  else if (normalized <= 2) stepFactor = 2
  else if (normalized <= 4) stepFactor = 4
  else if (normalized <= 5) stepFactor = 5
  else if (normalized <= 8) stepFactor = 8
  return Math.ceil((stepFactor * magnitude) / 4) * 4
}

function CircularRateGauge({ rate, isDark }) {
  const clamped = Math.max(0, Math.min(100, Number(rate) || 0))
  const size = 56
  const strokeWidth = 6
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference
  const trackColor = isDark ? '#27303F' : '#E5ECF6'
  const progressColor = isDark ? '#6EE7B7' : '#166148'

  return (
    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={progressColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <span className={`absolute text-[11px] font-bold ${STRONG_TEXT}`}>
        {Math.round(clamped)}%
      </span>
    </div>
  )
}

function KpiSection({ summary, totalInteractions7d, isSchoolAdmin, isDark }) {
  const activeUserRate =
    summary.totalUsers > 0
      ? Math.round((summary.activeUsers / summary.totalUsers) * 1000) / 10
      : 0
  const pendingApprovalGroups =
    summary.groupsByStatus?.['Pending Approval'] ?? 0

  return (
    <section
      aria-label="Các chỉ số thống kê trọng yếu"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5"
    >
      {/* KPI 1: Người dùng */}
      <article className="ulc-card flex flex-col justify-between gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className={`text-xs font-semibold ${MUTED_TEXT}`}>
              Người dùng hệ thống
            </span>
            <span
              className={`text-2xl font-bold tracking-tight ${STRONG_TEXT}`}
            >
              {formatNumber(summary.totalUsers)}
            </span>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ulc-md bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <Users className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className={MUTED_TEXT}>
              Đang hoạt động:{' '}
              <strong className={STRONG_TEXT}>
                {formatNumber(summary.activeUsers)}
              </strong>
            </span>
            <span className="font-semibold text-ulc-success dark:text-ulc-dark-success">
              {formatPercent(activeUserRate)}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ulc-muted dark:bg-ulc-dark-muted">
            <div
              className="h-full rounded-full bg-ulc-primary transition-all duration-500 dark:bg-ulc-dark-accent"
              style={{ width: `${Math.min(100, activeUserRate)}%` }}
            />
          </div>
          {isSchoolAdmin && (
            <Link
              to="/admin/accounts"
              className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
            >
              <span>Quản lý tài khoản</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </article>

      {/* KPI 2: Tổng số phòng học */}
      <article className="ulc-card flex flex-col justify-between gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className={`text-xs font-semibold ${MUTED_TEXT}`}>
              Tổng số phòng học
            </span>
            <span
              className={`text-2xl font-bold tracking-tight ${STRONG_TEXT}`}
            >
              {formatNumber(summary.totalGroups)}
            </span>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ulc-md bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
            <FolderOpen className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-col gap-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-ulc-badge bg-ulc-success-bg px-2 py-0.5 font-semibold text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
              {formatNumber(summary.activeGroups)} đang mở
            </span>
            {pendingApprovalGroups > 0 && (
              <span className="rounded-ulc-badge bg-ulc-warning-bg px-2 py-0.5 font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                {formatNumber(pendingApprovalGroups)} chờ duyệt
              </span>
            )}
          </div>
          <Link
            to="/admin/rooms/approval"
            className="mt-0.5 inline-flex items-center gap-1 font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
          >
            <span>Hàng đợi duyệt phòng</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </article>

      {/* KPI 3: Tỷ lệ phòng hoạt động */}
      <article className="ulc-card flex flex-col justify-between gap-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className={`text-xs font-semibold ${MUTED_TEXT}`}>
              Tỷ lệ phòng hoạt động
            </span>
            <span
              className={`text-2xl font-bold tracking-tight ${STRONG_TEXT}`}
            >
              {formatPercent(summary.activeGroupRate)}
            </span>
          </div>
          <CircularRateGauge rate={summary.activeGroupRate} isDark={isDark} />
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span className={MUTED_TEXT}>
            Gồm phòng <strong className={STRONG_TEXT}>Hoạt động</strong> &amp;{' '}
            <strong className={STRONG_TEXT}>Đủ chỗ</strong>
          </span>
          <Link
            to="/admin/rooms/lifecycle"
            className="inline-flex items-center gap-1 font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
          >
            <span>Vòng đời &amp; Lưu trữ phòng</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </article>

      {/* KPI 4: Báo cáo chờ xử lý */}
      <article
        className={[
          'ulc-card flex flex-col justify-between gap-3 p-5',
          summary.pendingReportsCount > 0
            ? 'border-ulc-warning/45 dark:border-ulc-dark-warning/40'
            : '',
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className={`text-xs font-semibold ${MUTED_TEXT}`}>
              Báo cáo chờ xử lý
            </span>
            <span
              className={`text-2xl font-bold tracking-tight ${STRONG_TEXT}`}
            >
              {formatNumber(summary.pendingReportsCount)}
            </span>
          </div>
          <span
            className={[
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-ulc-md',
              summary.pendingReportsCount > 0
                ? 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
            ].join(' ')}
          >
            <Flag className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span className={MUTED_TEXT}>
            {summary.pendingReportsCount > 0
              ? 'Trạng thái Mới, Đang xử lý hoặc Chuyển cấp'
              : 'Không có báo cáo tồn đọng'}
          </span>
          <Link
            to="/moderation/reports"
            className="inline-flex items-center gap-1 font-semibold text-ulc-primary hover:underline dark:text-ulc-dark-accent"
          >
            <span>Mở hàng đợi kiểm duyệt</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </article>

      {/* KPI 5: Tương tác 7 ngày */}
      <article className="ulc-card flex flex-col justify-between gap-3 p-5 sm:col-span-2 xl:col-span-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className={`text-xs font-semibold ${MUTED_TEXT}`}>
              Tương tác 7 ngày qua
            </span>
            <span
              className={`text-2xl font-bold tracking-tight ${STRONG_TEXT}`}
            >
              {formatNumber(totalInteractions7d.total)}
            </span>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-ulc-md bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <Activity className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className={`grid grid-cols-3 gap-1.5 text-[11px] ${MUTED_TEXT}`}>
          <div className="rounded-ulc-sm bg-ulc-muted px-2 py-1 dark:bg-ulc-dark-muted">
            <div className={`font-bold ${STRONG_TEXT}`}>
              {formatNumber(totalInteractions7d.messages)}
            </div>
            <div>Tin nhắn</div>
          </div>
          <div className="rounded-ulc-sm bg-ulc-muted px-2 py-1 dark:bg-ulc-dark-muted">
            <div className={`font-bold ${STRONG_TEXT}`}>
              {formatNumber(totalInteractions7d.files)}
            </div>
            <div>Tài liệu</div>
          </div>
          <div className="rounded-ulc-sm bg-ulc-muted px-2 py-1 dark:bg-ulc-dark-muted">
            <div className={`font-bold ${STRONG_TEXT}`}>
              {formatNumber(totalInteractions7d.newMembers)}
            </div>
            <div>Thành viên</div>
          </div>
        </div>
      </article>
    </section>
  )
}

function ActivityTrendChart({ trendPoints, isDark }) {
  const [chartType, setChartType] = useState('area') // 'area' | 'bar'
  const [visibleKeys, setVisibleKeys] = useState(() =>
    TREND_SERIES.map((item) => item.key),
  )
  const [activeDayIndex, setActiveDayIndex] = useState(null)

  const points = useMemo(
    () => (Array.isArray(trendPoints) ? trendPoints : []),
    [trendPoints],
  )

  const activeSeries = useMemo(
    () => TREND_SERIES.filter((s) => visibleKeys.includes(s.key)),
    [visibleKeys],
  )

  const maxVal = useMemo(() => {
    let peak = 0
    points.forEach((pt) => {
      activeSeries.forEach((s) => {
        const val = Number(pt[s.key]) || 0
        if (val > peak) peak = val
      })
    })
    return computeNiceAxisMax(peak)
  }, [points, activeSeries])

  const yTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxVal * ratio)),
    [maxVal],
  )

  const effectiveIndex =
    activeDayIndex !== null && points[activeDayIndex]
      ? activeDayIndex
      : points.length > 0
        ? points.length - 1
        : -1
  const focusedPoint = effectiveIndex >= 0 ? points[effectiveIndex] : null

  function toggleSeries(key) {
    setVisibleKeys((current) => {
      if (current.includes(key)) {
        return current.length > 1 ? current.filter((k) => k !== key) : current
      }
      return [...current, key]
    })
  }

  const width = 680
  const height = 248
  const padLeft = 44
  const padRight = 20
  const padTop = 18
  const padBottom = 34
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const getX = (index) => {
    if (points.length <= 1) return padLeft + plotW / 2
    return padLeft + (index / (points.length - 1)) * plotW
  }
  const getY = (val) => {
    const ratio = maxVal > 0 ? Math.max(0, Math.min(1, val / maxVal)) : 0
    return padTop + plotH - ratio * plotH
  }

  const gridStroke = isDark ? '#2B3443' : '#E3E9F3'
  const axisTextFill = isDark ? '#B1BED1' : '#4D5D76'
  const focusBandFill = isDark
    ? 'rgba(158, 182, 255, 0.09)'
    : 'rgba(17, 53, 154, 0.06)'

  return (
    <section
      className="ulc-card flex flex-col gap-4 p-5 sm:p-6"
      aria-label="Biểu đồ xu hướng tương tác 7 ngày"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <TrendingUp
              className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent"
              aria-hidden="true"
            />
            <h2 className={`text-base font-bold ${STRONG_TEXT}`}>
              Xu hướng tương tác học tập (7 ngày gần nhất)
            </h2>
          </div>
          <p className={`text-xs ${MUTED_TEXT}`}>
            Theo dõi tin nhắn hợp lệ, tài liệu chia sẻ và lượt thành viên mới
            gia nhập nhóm theo ngày (UTC).
          </p>
        </div>

        <div
          role="group"
          aria-label="Kiểu hiển thị biểu đồ tương tác"
          className="inline-flex shrink-0 self-start rounded-ulc-control border border-ulc-border bg-ulc-muted p-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted"
        >
          <button
            type="button"
            aria-pressed={chartType === 'area'}
            onClick={() => setChartType('area')}
            className={[
              'rounded-ulc-sm px-2.5 py-1 text-xs font-semibold transition-colors',
              chartType === 'area'
                ? 'bg-ulc-surface text-ulc-primary shadow-sm dark:bg-ulc-dark-surface dark:text-ulc-dark-accent'
                : `${MUTED_TEXT} hover:text-ulc-text dark:hover:text-ulc-dark-text`,
            ].join(' ')}
          >
            Đường &amp; Vùng
          </button>
          <button
            type="button"
            aria-pressed={chartType === 'bar'}
            onClick={() => setChartType('bar')}
            className={[
              'rounded-ulc-sm px-2.5 py-1 text-xs font-semibold transition-colors',
              chartType === 'bar'
                ? 'bg-ulc-surface text-ulc-primary shadow-sm dark:bg-ulc-dark-surface dark:text-ulc-dark-accent'
                : `${MUTED_TEXT} hover:text-ulc-text dark:hover:text-ulc-dark-text`,
            ].join(' ')}
          >
            Cột nhóm
          </button>
        </div>
      </div>

      {/* Bộ lọc chuỗi dữ liệu + Tóm tắt ngày đang trỏ */}
      <div className="flex flex-col justify-between gap-3 rounded-ulc-md border border-ulc-border/80 bg-ulc-muted/70 px-3.5 py-2.5 dark:border-ulc-dark-border/80 dark:bg-ulc-dark-muted/70 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2">
          {TREND_SERIES.map((series) => {
            const isVisible = visibleKeys.includes(series.key)
            const color = isDark ? series.darkColor : series.lightColor
            return (
              <button
                key={series.key}
                type="button"
                aria-pressed={isVisible}
                onClick={() => toggleSeries(series.key)}
                className={[
                  'inline-flex items-center gap-1.5 rounded-ulc-badge border px-2.5 py-1 text-xs font-semibold transition-opacity',
                  isVisible
                    ? series.pillClass
                    : 'border-ulc-border bg-ulc-surface text-ulc-secondary opacity-55 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary',
                ].join(' ')}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span>{series.shortLabel}</span>
              </button>
            )
          })}
        </div>

        {focusedPoint && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className={`font-bold ${STRONG_TEXT}`}>
              Ngày {formatFullDate(focusedPoint.date)}:
            </span>
            {TREND_SERIES.map((series) => {
              const color = isDark ? series.darkColor : series.lightColor
              return (
                <span
                  key={series.key}
                  className="inline-flex items-center gap-1"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  <span className={MUTED_TEXT}>{series.shortLabel}:</span>
                  <strong className={STRONG_TEXT}>
                    {formatNumber(focusedPoint[series.key])}
                  </strong>
                </span>
              )
            })}
          </div>
        )}
      </div>

      {points.length === 0 ? (
        <div
          className={`flex h-56 items-center justify-center rounded-ulc-md border border-dashed border-ulc-border text-sm dark:border-ulc-dark-border ${MUTED_TEXT}`}
        >
          Chưa có dữ liệu xu hướng tương tác trong 7 ngày qua.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Biểu đồ tương tác 7 ngày theo tin nhắn, tài liệu và thành viên mới"
            className="h-64 min-w-[540px] w-full select-none"
          >
            <defs>
              {TREND_SERIES.map((series) => {
                const color = isDark ? series.darkColor : series.lightColor
                return (
                  <linearGradient
                    key={series.key}
                    id={`grad-${series.key}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor={color}
                      stopOpacity={isDark ? '0.28' : '0.22'}
                    />
                    <stop offset="100%" stopColor={color} stopOpacity="0.0" />
                  </linearGradient>
                )
              })}
            </defs>

            {/* Lưới ngang & nhãn trục tung */}
            {yTicks.map((tick) => {
              const y = getY(tick)
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke={gridStroke}
                    strokeWidth="1"
                    strokeDasharray={tick === 0 ? undefined : '4 4'}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fontWeight="500"
                    fill={axisTextFill}
                  >
                    {tick}
                  </text>
                </g>
              )
            })}

            {/* Dải highlight ngày đang chọn */}
            {effectiveIndex >= 0 && (
              <rect
                x={
                  chartType === 'bar'
                    ? padLeft +
                      (effectiveIndex / points.length) * plotW +
                      4
                    : Math.max(
                        padLeft,
                        getX(effectiveIndex) -
                          plotW / Math.max(2, (points.length - 1) * 2),
                      )
                }
                y={padTop}
                width={
                  chartType === 'bar'
                    ? plotW / points.length - 8
                    : Math.min(
                        plotW / Math.max(1, points.length - 1),
                        width -
                          padRight -
                          Math.max(
                            padLeft,
                            getX(effectiveIndex) -
                              plotW / Math.max(2, (points.length - 1) * 2),
                          ),
                      )
                }
                height={plotH}
                rx="6"
                fill={focusBandFill}
              />
            )}

            {chartType === 'area'
              ? activeSeries.map((series) => {
                  const color = isDark ? series.darkColor : series.lightColor
                  const coords = points.map((pt, idx) => ({
                    x: getX(idx),
                    y: getY(Number(pt[series.key]) || 0),
                    val: Number(pt[series.key]) || 0,
                  }))
                  const linePath = coords
                    .map(
                      (c, idx) =>
                        `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`,
                    )
                    .join(' ')
                  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`

                  return (
                    <g key={series.key}>
                      <path d={areaPath} fill={`url(#grad-${series.key})`} />
                      <path
                        d={linePath}
                        fill="none"
                        stroke={color}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {coords.map((c, idx) => {
                        const isFocused = idx === effectiveIndex
                        return (
                          <circle
                            key={`${series.key}-${points[idx].date}`}
                            cx={c.x}
                            cy={c.y}
                            r={isFocused ? 5 : 3.5}
                            fill={isDark ? '#14171D' : '#FFFFFF'}
                            stroke={color}
                            strokeWidth={isFocused ? 2.75 : 2}
                          />
                        )
                      })}
                    </g>
                  )
                })
              : points.map((pt, idx) => {
                  const groupSlotW = plotW / points.length
                  const groupCenterX = padLeft + (idx + 0.5) * groupSlotW
                  const barCount = Math.max(1, activeSeries.length)
                  const barW = Math.min(
                    18,
                    Math.max(8, (groupSlotW - 18) / barCount),
                  )
                  const totalBarsW = barCount * barW + (barCount - 1) * 3
                  const startX = groupCenterX - totalBarsW / 2

                  return (
                    <g key={pt.date}>
                      {activeSeries.map((series, sIdx) => {
                        const color = isDark
                          ? series.darkColor
                          : series.lightColor
                        const val = Number(pt[series.key]) || 0
                        const y = getY(val)
                        const barH = Math.max(
                          val > 0 ? 3 : 0,
                          padTop + plotH - y,
                        )
                        return (
                          <rect
                            key={series.key}
                            x={startX + sIdx * (barW + 3)}
                            y={padTop + plotH - barH}
                            width={barW}
                            height={barH}
                            rx="3"
                            fill={color}
                          />
                        )
                      })}
                    </g>
                  )
                })}

            {/* Nhãn ngày trục hoành & vùng tương tác trỏ chuột */}
            {points.map((pt, idx) => {
              const slotW = plotW / points.length
              const labelX =
                chartType === 'bar'
                  ? padLeft + (idx + 0.5) * slotW
                  : getX(idx)
              const hitX =
                chartType === 'bar'
                  ? padLeft + idx * slotW
                  : idx === 0
                    ? padLeft
                    : (getX(idx - 1) + getX(idx)) / 2
              const hitEnd =
                chartType === 'bar'
                  ? padLeft + (idx + 1) * slotW
                  : idx === points.length - 1
                    ? width - padRight
                    : (getX(idx) + getX(idx + 1)) / 2

              return (
                <g key={`axis-${pt.date}`}>
                  <text
                    x={labelX}
                    y={height - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={idx === effectiveIndex ? '700' : '500'}
                    fill={
                      idx === effectiveIndex
                        ? isDark
                          ? '#F3F6FC'
                          : '#111D35'
                        : axisTextFill
                    }
                  >
                    {formatShortDate(pt.date)}
                  </text>
                  <rect
                    x={hitX}
                    y={padTop}
                    width={Math.max(8, hitEnd - hitX)}
                    height={plotH + 24}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveDayIndex(idx)}
                    onClick={() => setActiveDayIndex(idx)}
                  />
                </g>
              )
            })}
          </svg>
        </div>
      )}
    </section>
  )
}

function GroupStatusDonutChart({ groupsByStatus, totalGroups, isDark }) {
  const [hoveredStatus, setHoveredStatus] = useState(null)

  const segments = useMemo(() => {
    return GROUP_STATUS_ORDER.reduce(
      (acc, statusKey) => {
        const count = Number(groupsByStatus?.[statusKey]) || 0
        const fraction = totalGroups > 0 ? count / totalGroups : 0
        const startFraction = acc.totalFraction
        const meta = GROUP_STATUS_META[statusKey]
        acc.items.push({
          statusKey,
          label: meta.label,
          count,
          percent: totalGroups > 0 ? Math.round(fraction * 1000) / 10 : 0,
          fraction,
          startFraction,
          color: isDark ? meta.darkColor : meta.lightColor,
          badgeClass: meta.badgeClass,
        })
        acc.totalFraction = startFraction + fraction
        return acc
      },
      { totalFraction: 0, items: [] },
    ).items
  }, [groupsByStatus, totalGroups, isDark])

  const activeSegment = hoveredStatus
    ? segments.find((item) => item.statusKey === hoveredStatus)
    : null

  const size = 188
  const strokeWidth = 24
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const emptyRingColor = isDark ? '#27303F' : '#E5ECF6'

  return (
    <section
      className="ulc-card flex flex-col gap-4 p-5 sm:p-6"
      aria-label="Biểu đồ cơ cấu phòng học theo trạng thái"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <PieChart
            className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent"
            aria-hidden="true"
          />
          <h2 className={`text-base font-bold ${STRONG_TEXT}`}>
            Phân bố phòng theo trạng thái
          </h2>
        </div>
        <p className={`text-xs ${MUTED_TEXT}`}>
          Chạm hoặc di chuột vào từng nhóm trạng thái để xem tỷ trọng chi tiết.
        </p>
      </div>

      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <div className="relative flex h-[188px] w-[188px] shrink-0 items-center justify-center">
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="-rotate-90"
            role="img"
            aria-label="Biểu đồ vòng tròn tỷ lệ phòng học theo 6 trạng thái"
          >
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={emptyRingColor}
              strokeWidth={strokeWidth}
            />
            {totalGroups > 0 &&
              segments
                .filter((seg) => seg.count > 0)
                .map((seg) => {
                  const segLength = seg.fraction * circumference
                  const dashArray = `${segLength} ${circumference - segLength}`
                  const dashOffset = -seg.startFraction * circumference
                  const isDimmed =
                    hoveredStatus && hoveredStatus !== seg.statusKey

                  return (
                    <circle
                      key={seg.statusKey}
                      cx={size / 2}
                      cy={size / 2}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={
                        hoveredStatus === seg.statusKey
                          ? strokeWidth + 3
                          : strokeWidth
                      }
                      strokeDasharray={dashArray}
                      strokeDashoffset={dashOffset}
                      opacity={isDimmed ? 0.35 : 1}
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => setHoveredStatus(seg.statusKey)}
                      onMouseLeave={() => setHoveredStatus(null)}
                    />
                  )
                })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <span className={`text-2xl font-bold leading-none ${STRONG_TEXT}`}>
              {formatNumber(
                activeSegment ? activeSegment.count : totalGroups,
              )}
            </span>
            <span className={`mt-1 text-[11px] font-semibold ${MUTED_TEXT}`}>
              {activeSegment
                ? `${activeSegment.label} (${formatPercent(activeSegment.percent)})`
                : 'Tổng số phòng'}
            </span>
          </div>
        </div>

        <ul className="flex w-full flex-1 flex-col gap-2">
          {segments.map((seg) => {
            const isActive = hoveredStatus === seg.statusKey
            return (
              <li key={seg.statusKey}>
                <button
                  type="button"
                  onMouseEnter={() => setHoveredStatus(seg.statusKey)}
                  onMouseLeave={() => setHoveredStatus(null)}
                  onFocus={() => setHoveredStatus(seg.statusKey)}
                  onBlur={() => setHoveredStatus(null)}
                  className={[
                    'flex w-full items-center justify-between gap-2 rounded-ulc-sm px-2.5 py-1.5 text-left text-xs transition-colors',
                    isActive
                      ? 'bg-ulc-muted dark:bg-ulc-dark-muted'
                      : 'hover:bg-ulc-muted/60 dark:hover:bg-ulc-dark-muted/60',
                  ].join(' ')}
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className={`truncate font-medium ${STRONG_TEXT}`}>
                      {seg.label}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-2">
                    <strong className={STRONG_TEXT}>
                      {formatNumber(seg.count)}
                    </strong>
                    <span
                      className={`w-12 text-right tabular-nums ${MUTED_TEXT}`}
                    >
                      {formatPercent(seg.percent)}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function DepartmentDistributionChart({
  departments,
  totalGroups,
  selectedDepartmentId,
  canSelectDepartment,
  onSelectDepartment,
}) {
  const sorted = useMemo(
    () =>
      [...(departments || [])].sort(
        (a, b) => b.count - a.count || a.departmentName.localeCompare(b.departmentName, 'vi'),
      ),
    [departments],
  )
  const peakCount = useMemo(
    () => sorted.reduce((max, item) => Math.max(max, item.count), 0),
    [sorted],
  )

  return (
    <section
      className="ulc-card flex flex-col gap-4 p-5 sm:p-6"
      aria-label="Biểu đồ phân bố phòng học theo Khoa"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Building2
              className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent"
              aria-hidden="true"
            />
            <h2 className={`text-base font-bold ${STRONG_TEXT}`}>
              Phân bố phòng theo Khoa
            </h2>
          </div>
          <p className={`text-xs ${MUTED_TEXT}`}>
            {canSelectDepartment
              ? 'Bấm vào một Khoa để lọc nhanh số liệu Dashboard theo Khoa đó.'
              : 'Thống kê số lượng phòng học trong phạm vi Khoa được phân công.'}
          </p>
        </div>

        {canSelectDepartment && selectedDepartmentId && (
          <button
            type="button"
            onClick={() => onSelectDepartment('')}
            className="rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-1 text-xs font-semibold text-ulc-primary hover:opacity-90 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent"
          >
            Xem lại toàn trường
          </button>
        )}
      </div>

      {sorted.length === 0 ? (
        <div
          className={`flex h-44 items-center justify-center rounded-ulc-md border border-dashed border-ulc-border text-sm dark:border-ulc-dark-border ${MUTED_TEXT}`}
        >
          Chưa có dữ liệu phòng học theo Khoa.
        </div>
      ) : (
        <ul className="flex max-h-[300px] flex-col gap-3 overflow-y-auto pr-1">
          {sorted.map((dept) => {
            const barRatio =
              peakCount > 0 ? Math.max(4, (dept.count / peakCount) * 100) : 0
            const sharePercent =
              totalGroups > 0
                ? Math.round((dept.count / totalGroups) * 1000) / 10
                : 0
            const isSelected =
              Boolean(selectedDepartmentId) &&
              dept.departmentId === selectedDepartmentId

            const rowContent = (
              <>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded bg-ulc-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                      {dept.departmentCode}
                    </span>
                    <span className={`truncate font-semibold ${STRONG_TEXT}`}>
                      {dept.departmentName}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <strong className={STRONG_TEXT}>
                      {formatNumber(dept.count)}
                    </strong>{' '}
                    <span className={MUTED_TEXT}>
                      phòng ({formatPercent(sharePercent)})
                    </span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-ulc-muted dark:bg-ulc-dark-muted">
                  <div
                    className={[
                      'h-full rounded-full transition-all duration-500',
                      isSelected
                        ? 'bg-ulc-success dark:bg-ulc-dark-success'
                        : 'bg-ulc-primary dark:bg-ulc-dark-accent',
                    ].join(' ')}
                    style={{ width: `${dept.count > 0 ? barRatio : 0}%` }}
                  />
                </div>
              </>
            )

            return (
              <li key={dept.departmentId}>
                {canSelectDepartment ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectDepartment(isSelected ? '' : dept.departmentId)
                    }
                    className={[
                      'flex w-full flex-col gap-1.5 rounded-ulc-md border p-2.5 text-left transition-colors',
                      isSelected
                        ? 'border-ulc-primary bg-ulc-accent-soft/45 dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft/40'
                        : 'border-transparent hover:border-ulc-border hover:bg-ulc-muted/50 dark:hover:border-ulc-dark-border dark:hover:bg-ulc-dark-muted/50',
                    ].join(' ')}
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className="flex flex-col gap-1.5 rounded-ulc-md p-1.5">
                    {rowContent}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function DashboardSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      aria-label="Đang tải dữ liệu thống kê Dashboard"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((idx) => (
          <div
            key={idx}
            className="ulc-card h-32 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted"
          />
        ))}
      </div>
      <div className="ulc-card h-80 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="ulc-card h-72 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
        <div className="ulc-card h-72 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" />
      </div>
    </div>
  )
}

export default function AdminDashboardPage() {
  const { isDark } = useTheme()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const session = getAuthSession()
  const role = session?.user?.role || ''
  const isSchoolAdmin = role === 'SchoolAdmin'
  const hasRoleAccess = ANALYTICS_ROLES.includes(role)
  const loginPath = buildLoginPath(location.pathname + location.search)

  const selectedDepartmentId = isSchoolAdmin
    ? searchParams.get('departmentId') || ''
    : ''

  const [departments, setDepartments] = useState([])
  const [summary, setSummary] = useState(null)
  const [loadState, setLoadState] = useState('loading') // 'loading' | 'ready' | 'error'
  const [loadError, setLoadError] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!session || !hasRoleAccess || !isSchoolAdmin) return undefined
    const controller = new AbortController()
    fetchAnalyticsDepartments({ signal: controller.signal })
      .then((list) => setDepartments(list))
      .catch(() => {
        // Không chặn Dashboard nếu danh mục khoa phụ tải chậm
      })
    return () => controller.abort()
  }, [session, hasRoleAccess, isSchoolAdmin])

  useEffect(() => {
    if (!session || !hasRoleAccess) return undefined
    const controller = new AbortController()

    fetchDashboardSummary({
      departmentId: selectedDepartmentId,
      signal: controller.signal,
    })
      .then((data) => {
        setSummary(data)
        setLoadError(null)
        setLoadState('ready')
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return
        setLoadError(err)
        setLoadState('error')
      })

    return () => controller.abort()
  }, [session, hasRoleAccess, selectedDepartmentId, reloadKey])

  const totalInteractions7d = useMemo(() => {
    const pts = summary?.activityTrend7Days ?? []
    return pts.reduce(
      (acc, item) => {
        const m = Number(item.messages) || 0
        const f = Number(item.files) || 0
        const n = Number(item.newMembers) || 0
        return {
          messages: acc.messages + m,
          files: acc.files + f,
          newMembers: acc.newMembers + n,
          total: acc.total + m + f + n,
        }
      },
      { messages: 0, files: 0, newMembers: 0, total: 0 },
    )
  }, [summary])

  const scopeBadgeText = useMemo(() => {
    if (!summary) return isSchoolAdmin ? 'Toàn trường' : 'Phạm vi Khoa'
    if (summary.scope === 'school') return 'Phạm vi: Toàn trường'
    const matched = departments.find(
      (d) => d.departmentId === selectedDepartmentId,
    )
    if (matched) return `Phạm vi: Khoa ${matched.name} (${matched.code})`
    if (summary.groupsByDepartment?.length === 1) {
      const only = summary.groupsByDepartment[0]
      return `Phạm vi: Khoa ${only.departmentName} (${only.departmentCode})`
    }
    return 'Phạm vi: Khoa được phân công'
  }, [summary, isSchoolAdmin, departments, selectedDepartmentId])

  function handleDepartmentChange(nextDeptId) {
    setLoadState('loading')
    const next = new URLSearchParams(searchParams)
    if (nextDeptId) next.set('departmentId', nextDeptId)
    else next.delete('departmentId')
    setSearchParams(next, { replace: true })
  }

  function handleRefresh() {
    setLoadState('loading')
    setReloadKey((k) => k + 1)
  }

  if (!session) {
    return (
      <div className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-4 p-6">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-ulc-warning dark:text-ulc-dark-warning" />
          <h1 className={`text-xl font-bold ${STRONG_TEXT}`}>
            Yêu cầu đăng nhập quản trị
          </h1>
        </div>
        <p className={`text-sm ${MUTED_TEXT}`}>
          Vui lòng đăng nhập bằng tài khoản Admin trường hoặc Admin khoa để xem
          Dashboard thống kê hệ thống.
        </p>
        <Link to={loginPath} className="ulc-btn-primary">
          Đăng nhập ngay
        </Link>
      </div>
    )
  }

  if (!hasRoleAccess) {
    return (
      <div
        role="alert"
        className="ulc-card mx-auto flex w-full max-w-xl flex-col items-start gap-4 p-6"
      >
        <div className="flex items-center gap-2.5 text-ulc-danger dark:text-ulc-dark-danger">
          <ShieldAlert className="h-5 w-5" />
          <h1 className="text-xl font-bold">Không đủ quyền truy cập</h1>
        </div>
        <p className={`text-sm ${MUTED_TEXT}`}>
          Trang Dashboard thống kê chỉ dành cho <strong>Admin trường</strong> và{' '}
          <strong>Admin khoa</strong> (AC-10).
        </p>
        <Link to="/rooms" className="ulc-btn-secondary">
          Quay về Khám phá phòng học
        </Link>
      </div>
    )
  }

  const auditLogsLink = selectedDepartmentId
    ? `/admin/audit-logs?departmentId=${encodeURIComponent(selectedDepartmentId)}`
    : '/admin/audit-logs'

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      {/* Header trang Dashboard (theo Figma Page 6 · Dashboard thống kê) */}
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tổng quan hệ thống</span>
            </span>
            <span className="rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
              {scopeBadgeText}
            </span>
          </div>
          <h1
            className={`text-3xl font-bold tracking-tight sm:text-[38px] sm:leading-[52px] ${STRONG_TEXT}`}
          >
            Dashboard thống kê
          </h1>
          <p className={`text-[15px] leading-[21px] ${MUTED_TEXT}`}>
            Tổng hợp trực quan quy mô người dùng, trạng thái phòng học, báo cáo
            kiểm duyệt và xu hướng tương tác học tập theo thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSchoolAdmin && (
            <div className="min-w-[220px]">
              <label htmlFor="dashboard-dept-filter" className="sr-only">
                Lọc theo Khoa
              </label>
              <select
                id="dashboard-dept-filter"
                value={selectedDepartmentId}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                className="ulc-select py-2.5 text-xs font-semibold"
              >
                <option value="">Toàn trường (Tất cả các khoa)</option>
                {departments.map((dept) => (
                  <option key={dept.departmentId} value={dept.departmentId}>
                    {dept.code ? `${dept.code} — ${dept.name}` : dept.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleRefresh}
            disabled={loadState === 'loading'}
            className="ulc-btn-secondary px-3.5 py-2.5 text-xs"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadState === 'loading' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>

          <Link
            to={auditLogsLink}
            className="ulc-btn-primary px-4 py-2.5 text-xs"
          >
            <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nhật ký hệ thống (AuditLog)</span>
          </Link>
        </div>
      </header>

      {/* Nội dung chính */}
      {loadState === 'loading' && <DashboardSkeleton />}

      {loadState === 'error' && (
        <div
          role="alert"
          className="ulc-card flex flex-col items-start gap-3 border-ulc-danger/45 bg-ulc-danger-bg/60 p-6 dark:border-ulc-dark-danger/40 dark:bg-ulc-dark-danger-bg/45"
        >
          <div className="flex items-center gap-2 text-ulc-danger dark:text-ulc-dark-danger">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 className="text-base font-bold">
              Không thể tải số liệu Dashboard
            </h2>
          </div>
          <p className={`text-sm ${STRONG_TEXT}`}>
            {loadError?.message ||
              'Đã xảy ra lỗi khi truy vấn dữ liệu thống kê.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {loadError?.status === 401 ? (
              <Link to={loginPath} className="ulc-btn-primary text-xs">
                Đăng nhập lại
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleRefresh}
                className="ulc-btn-primary text-xs"
              >
                Thử lại
              </button>
            )}
            {isSchoolAdmin && selectedDepartmentId && (
              <button
                type="button"
                onClick={() => handleDepartmentChange('')}
                className="ulc-btn-secondary text-xs"
              >
                Xóa bộ lọc Khoa
              </button>
            )}
          </div>
        </div>
      )}

      {loadState === 'ready' && summary && (
        <div className="flex flex-col gap-6">
          <KpiSection
            summary={summary}
            totalInteractions7d={totalInteractions7d}
            isSchoolAdmin={isSchoolAdmin}
            isDark={isDark}
          />

          <ActivityTrendChart
            trendPoints={summary.activityTrend7Days}
            isDark={isDark}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <GroupStatusDonutChart
              groupsByStatus={summary.groupsByStatus}
              totalGroups={summary.totalGroups}
              isDark={isDark}
            />
            <DepartmentDistributionChart
              departments={summary.groupsByDepartment}
              totalGroups={summary.totalGroups}
              selectedDepartmentId={selectedDepartmentId}
              canSelectDepartment={isSchoolAdmin}
              onSelectDepartment={handleDepartmentChange}
            />
          </div>

          {/* Lối tắt tác vụ quản trị liên quan */}
          <section
            aria-label="Lối tắt quản trị nhanh"
            className="ulc-card flex flex-wrap items-center justify-between gap-3 px-5 py-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Layers
                className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent"
                aria-hidden="true"
              />
              <span className={STRONG_TEXT}>Điều hướng quản trị nhanh:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/rooms/approval"
                className="inline-flex items-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-muted px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
              >
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Duyệt phòng mới</span>
              </Link>
              <Link
                to="/moderation/reports"
                className="inline-flex items-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-muted px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hàng đợi báo cáo</span>
              </Link>
              <Link
                to={auditLogsLink}
                className="inline-flex items-center gap-1.5 rounded-ulc-control border border-ulc-border bg-ulc-muted px-3 py-1.5 text-xs font-semibold text-ulc-text transition-colors hover:bg-ulc-accent-soft hover:text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-muted dark:text-ulc-dark-text dark:hover:bg-ulc-dark-accent-soft dark:hover:text-ulc-dark-accent"
              >
                <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tra cứu AuditLog</span>
              </Link>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
