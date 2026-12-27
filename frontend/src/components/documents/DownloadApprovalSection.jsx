import { Ban, Check, Info, Loader2, X } from 'lucide-react'
import { DOWNLOAD_REQUEST_STATUS } from '../../services/documentApi'
import {
  OUTLINE_DANGER_BTN_CLASS,
  OUTLINE_NEUTRAL_BTN_CLASS,
  OUTLINE_SUCCESS_BTN_CLASS,
  formatDateTime,
  getDownloadStatusBadge,
  getInitials,
} from './documentUtils'

/**
 * [BR-14 / FR-FILE-05] Hàng đợi phê duyệt yêu cầu tải dành riêng cho Chủ sở hữu tệp (scope=owned).
 * [NFR-SEC-04] Không hiển thị MSSV hay email cá nhân của người xin tải.
 */
export default function DownloadApprovalSection({
  reviewableRequests,
  pendingReviewRequests,
  requestQueueTab,
  onChangeQueueTab,
  showEmptyApprovalDetails,
  onToggleEmptyApprovalDetails,
  busyKey,
  onDecideRequest,
}) {
  const hasPendingApprovals = pendingReviewRequests.length > 0
  const isApprovalExpanded = hasPendingApprovals || showEmptyApprovalDetails
  const displayedReviewRequests =
    requestQueueTab === 'pending' ? pendingReviewRequests : reviewableRequests

  if (!isApprovalExpanded) {
    return (
      <section
        aria-label="Yêu cầu tải chờ duyệt"
        className="ulc-card flex flex-wrap items-center justify-between gap-2.5 px-5 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold text-ulc-text dark:text-ulc-dark-text">
            Yêu cầu tải tài liệu của bạn
          </h3>
          <span className="rounded-ulc-badge bg-ulc-muted px-2.5 py-0.5 text-[11px] font-semibold text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
            0 chờ duyệt
          </span>
          <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
            · Hiện không có yêu cầu nào đang chờ bạn phê duyệt.
          </span>
        </div>

        {reviewableRequests.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChangeQueueTab('all')
              onToggleEmptyApprovalDetails(true)
            }}
            className={OUTLINE_NEUTRAL_BTN_CLASS}
          >
            <span>Xem lịch sử ({reviewableRequests.length})</span>
          </button>
        )}
      </section>
    )
  }

  return (
    <section
      aria-label="Yêu cầu tải chờ duyệt"
      className="ulc-card overflow-hidden"
    >
      <div className="flex flex-col justify-between gap-2.5 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[15px] font-bold text-ulc-text dark:text-ulc-dark-text">
            Yêu cầu tải tài liệu của bạn
          </h3>
          <span
            className={[
              'rounded-ulc-badge px-2.5 py-0.5 text-[11px] font-bold',
              hasPendingApprovals
                ? 'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning'
                : 'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
            ].join(' ')}
          >
            {pendingReviewRequests.length} chờ duyệt
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-ulc-sm border border-ulc-border bg-ulc-muted p-0.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
            <button
              type="button"
              onClick={() => onChangeQueueTab('pending')}
              className={[
                'rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors',
                requestQueueTab === 'pending'
                  ? 'bg-ulc-surface text-ulc-primary shadow-sm dark:bg-ulc-dark-surface dark:text-ulc-dark-accent'
                  : 'text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
              ].join(' ')}
            >
              Chờ duyệt ({pendingReviewRequests.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeQueueTab('all')}
              className={[
                'rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors',
                requestQueueTab === 'all'
                  ? 'bg-ulc-surface text-ulc-primary shadow-sm dark:bg-ulc-dark-surface dark:text-ulc-dark-accent'
                  : 'text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
              ].join(' ')}
            >
              Lịch sử ({reviewableRequests.length})
            </button>
          </div>

          {!hasPendingApprovals && (
            <button
              type="button"
              onClick={() => onToggleEmptyApprovalDetails(false)}
              className={OUTLINE_NEUTRAL_BTN_CLASS}
            >
              Thu gọn
            </button>
          )}
        </div>
      </div>

      {displayedReviewRequests.length === 0 ? (
        <div className="px-5 py-6 text-center text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
          {requestQueueTab === 'pending'
            ? 'Hiện không có yêu cầu tải nào đang chờ bạn phê duyệt.'
            : 'Chưa phát sinh yêu cầu tải nào cho tài liệu của bạn.'}
        </div>
      ) : (
        <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
          {displayedReviewRequests.map((reqItem) => {
            const statusBadge = getDownloadStatusBadge(reqItem.status)
            const isDeciding = busyKey === `decide-${reqItem.downloadReqId}`

            return (
              <li
                key={reqItem.downloadReqId}
                className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ulc-accent-soft text-xs font-bold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    {getInitials(reqItem.requesterName)}
                  </span>

                  <div className="min-w-0 flex-1">
                    {/* [NFR-SEC-04] Chỉ hiển thị họ tên & trạng thái, không lộ MSSV/email */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ulc-text dark:text-ulc-dark-text">
                        {reqItem.requesterName}
                      </span>
                      <span
                        className={`rounded-ulc-badge px-2 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                    </div>

                    <p className="mt-0.5 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                      Xin tải:{' '}
                      <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                        {reqItem.fileTitle || reqItem.fileName}
                      </strong>{' '}
                      · {formatDateTime(reqItem.createdAt)}
                    </p>

                    {reqItem.reason && (
                      <p className="mt-1.5 rounded-ulc-sm bg-ulc-muted/80 px-2.5 py-1.5 text-xs italic text-ulc-text dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-text">
                        “{reqItem.reason}”
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {reqItem.status === DOWNLOAD_REQUEST_STATUS.PENDING && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onDecideRequest(
                            reqItem,
                            DOWNLOAD_REQUEST_STATUS.APPROVED,
                          )
                        }
                        disabled={Boolean(busyKey)}
                        className={OUTLINE_SUCCESS_BTN_CLASS}
                      >
                        {isDeciding ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>Duyệt</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onDecideRequest(
                            reqItem,
                            DOWNLOAD_REQUEST_STATUS.REJECTED,
                          )
                        }
                        disabled={Boolean(busyKey)}
                        className={OUTLINE_DANGER_BTN_CLASS}
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Từ chối</span>
                      </button>
                    </>
                  )}

                  {reqItem.status === DOWNLOAD_REQUEST_STATUS.APPROVED && (
                    <button
                      type="button"
                      onClick={() =>
                        onDecideRequest(
                          reqItem,
                          DOWNLOAD_REQUEST_STATUS.REVOKED,
                        )
                      }
                      disabled={Boolean(busyKey)}
                      className={OUTLINE_NEUTRAL_BTN_CLASS}
                    >
                      {isDeciding ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Ban className="h-3.5 w-3.5" />
                      )}
                      <span>Thu hồi quyền</span>
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex items-start gap-2 border-t border-ulc-border bg-ulc-muted/40 px-5 py-2.5 text-[11px] text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted/35 dark:text-ulc-dark-secondary">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
        <span>
          Lưu ý: Chỉ Chủ sở hữu tệp mới có quyền phê duyệt hoặc thu hồi quyền
          tải (BR-14 / FR-FILE-05). Tài liệu đã có ít nhất 1 thành viên được
          duyệt tải sẽ không thể tự xóa (OPEN-01 / BR-11).
        </span>
      </div>
    </section>
  )
}
