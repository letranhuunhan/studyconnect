import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { buildLoginPath } from '../../services/authApi'
import {
  REPORT_TARGET_TYPES,
  claimReport,
  fetchModerationReport,
  getReportPermissions,
} from '../../services/reportApi'
import ActionDialog from './ActionDialog'
import EvidenceView from './EvidenceView'
import StatusBadge from './StatusBadge'
import {
  ACTION_LABELS,
  DANGER_BUTTON_CLASS,
  ERROR_TEXT_CLASS,
  MUTED_TEXT_CLASS,
  SMALL_BUTTON_CLASS,
  STRONG_TEXT_CLASS,
  formatDateTime,
} from './moderationStyles'

export function LoginAgainLink({ className = 'ulc-btn-secondary' }) {
  const location = useLocation()
  return (
    <Link to={buildLoginPath(`${location.pathname}${location.search}`)} className={className}>
      Đăng nhập lại
    </Link>
  )
}

// [T-34] Chi tiết một báo cáo: bằng chứng gốc, lịch sử xử lý và các thao tác được phép (FR-REPORT-03..06)
export default function ReportDetail({ reportId, reloadKey, systemRole, userId, onChanged, onBack, onLoaded }) {
  const [retryKey, setRetryKey] = useState(0)
  const [response, setResponse] = useState({ key: null, data: null, error: null })
  const [dialogKind, setDialogKind] = useState(null)
  const [isClaiming, setIsClaiming] = useState(false)
  const [actionError, setActionError] = useState(null)
  const requestKey = `${reportId}-${reloadKey}-${retryKey}`

  useEffect(() => {
    let isCancelled = false
    fetchModerationReport(reportId)
      .then((data) => {
        if (isCancelled) return
        setResponse({ key: requestKey, data, error: null })
        onLoaded?.()
      })
      .catch((error) => {
        if (isCancelled) return
        setResponse({ key: requestKey, data: null, error })
        onLoaded?.()
      })
    return () => {
      isCancelled = true
    }
  }, [reportId, requestKey, onLoaded])

  const loadState = response.key !== requestKey ? 'loading' : response.error ? 'error' : 'ready'
  const report = response.data

  async function handleClaim() {
    setIsClaiming(true)
    setActionError(null)
    try {
      onChanged(await claimReport(reportId), { kind: 'claim' })
    } catch (error) {
      setActionError(error)
    } finally {
      setIsClaiming(false)
    }
  }

  const backButton = onBack && (
    <button type="button" className={`${SMALL_BUTTON_CLASS} self-start lg:hidden`} onClick={onBack}>
      ← Quay lại danh sách
    </button>
  )

  if (loadState === 'loading') {
    return <div className="ulc-card h-64 animate-pulse bg-ulc-muted dark:bg-ulc-dark-muted" aria-busy="true" />
  }
  if (loadState === 'error') {
    const isAuthError = response.error?.status === 401
    return (
      <div role="alert" className="ulc-card flex flex-col items-start gap-3 p-6">
        {backButton}
        <p className={`break-words ${ERROR_TEXT_CLASS}`}>{response.error?.message || 'Không thể tải chi tiết báo cáo.'}</p>
        {isAuthError ? (
          <LoginAgainLink />
        ) : (
          <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => setRetryKey((key) => key + 1)}>
            Thử lại
          </button>
        )}
      </div>
    )
  }

  const permissions = getReportPermissions(report, { systemRole, userId })

  return (
    <section className="ulc-card flex min-w-0 flex-col gap-5 p-6" aria-label="Chi tiết báo cáo">
      {backButton}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-xs font-semibold uppercase tracking-wider ${MUTED_TEXT_CLASS}`}>
            {REPORT_TARGET_TYPES[report.targetType] || report.targetType}
            {report.departmentName ? ` · ${report.departmentName}` : ''}
          </p>
          <h2 className={`break-words text-lg font-semibold ${STRONG_TEXT_CLASS}`}>{report.reason}</h2>
          <p className={`break-words text-xs ${MUTED_TEXT_CLASS}`}>
            Gửi lúc {formatDateTime(report.createdAt)}
            {report.reporterName ? ` · bởi ${report.reporterName}` : ''}
            {report.assignedToName ? ` · phụ trách: ${report.assignedToName}` : ''}
          </p>
        </div>
        <StatusBadge status={report.status} />
      </div>

      {report.description && <p className={`whitespace-pre-wrap break-words text-sm ${STRONG_TEXT_CLASS}`}>{report.description}</p>}

      <div className="flex min-w-0 flex-col gap-2">
        <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Bằng chứng gốc</h3>
        <div className="min-w-0 rounded-ulc-control border border-ulc-border p-3 dark:border-ulc-dark-border">
          <EvidenceView snapshot={report.evidenceSnapshot} targetType={report.targetType} />
        </div>
      </div>

      {report.resolutionNote && (
        <div className="flex flex-col gap-1">
          <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Kết luận</h3>
          <p className={`whitespace-pre-wrap break-words text-sm ${STRONG_TEXT_CLASS}`}>{report.resolutionNote}</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className={`text-sm font-semibold ${STRONG_TEXT_CLASS}`}>Lịch sử xử lý</h3>
        {report.actions.length === 0 ? (
          <p className={`text-sm ${MUTED_TEXT_CLASS}`}>Chưa có thao tác nào.</p>
        ) : (
          <ol className="flex flex-col gap-2 border-l-2 border-ulc-border pl-4 dark:border-ulc-dark-border">
            {report.actions.map((action, index) => (
              <li key={action.actionId || `${action.actionType}-${action.createdAt}-${index}`} className="text-sm">
                <p className={STRONG_TEXT_CLASS}>
                  <strong>{ACTION_LABELS[action.actionType] || action.actionType}</strong>
                  {action.actorName ? ` · ${action.actorName}` : ''}
                  <span className={`ml-2 text-xs ${MUTED_TEXT_CLASS}`}>{formatDateTime(action.createdAt)}</span>
                </p>
                {action.note && <p className={`whitespace-pre-wrap break-words ${MUTED_TEXT_CLASS}`}>{action.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      {actionError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className={`break-words ${ERROR_TEXT_CLASS}`}>{actionError.message || 'Không thể tiếp nhận báo cáo.'}</p>
          {actionError.status === 401 && <LoginAgainLink />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-ulc-border pt-4 dark:border-ulc-dark-border">
        {permissions.canClaim && (
          <button type="button" className="ulc-btn-primary" onClick={handleClaim} disabled={isClaiming}>
            {isClaiming ? 'Đang tiếp nhận...' : 'Tiếp nhận xử lý'}
          </button>
        )}
        {permissions.canClose && (
          <>
            <button type="button" className={DANGER_BUTTON_CLASS} onClick={() => setDialogKind('resolve')}>
              Kết luận vi phạm
            </button>
            <button type="button" className="ulc-btn-secondary" onClick={() => setDialogKind('reject')}>
              Bác bỏ
            </button>
          </>
        )}
        {permissions.escalateTargets.length > 0 && (
          <button type="button" className="ulc-btn-secondary" onClick={() => setDialogKind('escalate')}>
            Chuyển cấp
          </button>
        )}
        {permissions.blockedReason && <p className={`text-sm ${MUTED_TEXT_CLASS}`}>{permissions.blockedReason}</p>}
      </div>

      {dialogKind && (
        <ActionDialog
          kind={dialogKind}
          report={report}
          escalateTargets={permissions.escalateTargets}
          onCancel={() => setDialogKind(null)}
          onDone={(message, kind) => {
            setDialogKind(null)
            onChanged(message, { kind })
          }}
        />
      )}
    </section>
  )
}
