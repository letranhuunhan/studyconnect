import {
  AlertCircle,
  Clock,
  Download,
  Eye,
  FlaskConical,
  FolderOpen,
  Loader2,
  Lock,
  LogIn,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAuthSession } from '../services/authApi'
import {
  DOWNLOAD_REQUEST_STATUS,
  MAX_DOCUMENT_SIZE_MB,
  MOCK_VIEWER_ROLES,
  USE_MOCK_API,
  createDownloadRequest,
  decideDownloadRequest,
  deleteRoomDocument,
  downloadRoomDocument,
  evaluateDeleteEligibility,
  fetchDocumentPreview,
  fetchRoomDocuments,
  formatFileSize,
  formatRemainingHours,
  getDocumentKind,
  resetMockRoomDocuments,
  resolveEffectiveViewer,
  uploadRoomDocument,
  validateDocumentFile,
} from '../services/documentApi'
import DeleteDocumentModal from './documents/DeleteDocumentModal'
import DocumentPreviewModal from './documents/DocumentPreviewModal'
import DownloadApprovalSection from './documents/DownloadApprovalSection'
import DownloadRequestModal from './documents/DownloadRequestModal'
import UploadDocumentModal from './documents/UploadDocumentModal'
import ReportButton from './ReportModal'
import {
  FILE_TYPE_FILTERS,
  OUTLINE_DANGER_BTN_CLASS,
  OUTLINE_NEUTRAL_BTN_CLASS,
  OUTLINE_SUCCESS_BTN_CLASS,
  ROLE_SIMULATOR_OPTIONS,
  formatDateTime,
  getDownloadStatusBadge,
  getFileTypeMeta,
} from './documents/documentUtils'

export default function RoomDocumentsTab({
  room,
  currentUser,
  isAuthenticated = false,
  isMember = false,
  isPendingApproval = false,
  onNotify,
  onNavigateOverview,
  onRequireLogin,
  onDocumentCountChange,
}) {
  // Bộ chuyển vai trò chỉ có tác dụng khi VITE_USE_MOCK_API === 'true'
  const [mockRole, setMockRole] = useState(MOCK_VIEWER_ROLES.ACTUAL)
  const activeMockRole = USE_MOCK_API ? mockRole : MOCK_VIEWER_ROLES.ACTUAL

  const [files, setFiles] = useState([])
  const [reviewableRequests, setReviewableRequests] = useState([])
  const [myRequests, setMyRequests] = useState([])

  const [loadedKey, setLoadedKey] = useState('')
  const [loadError, setLoadError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)
  const [busyKey, setBusyKey] = useState('')

  // Bộ lọc tìm kiếm danh sách tài liệu & danh sách yêu cầu duyệt
  const [searchKeyword, setSearchKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [requestQueueTab, setRequestQueueTab] = useState('pending')
  const [showEmptyApprovalDetails, setShowEmptyApprovalDetails] = useState(false)

  // Trạng thái Modal Upload
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDescription, setUploadDescription] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [isDragActive, setIsDragActive] = useState(false)
  const fileInputRef = useRef(null)

  // Trạng thái Modal Xem trước bảo mật (AC-08)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [previewContent, setPreviewContent] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [previewPageIndex, setPreviewPageIndex] = useState(0)
  const [previewZoom, setPreviewZoom] = useState(100)
  const [previewOpenedAt, setPreviewOpenedAt] = useState('')
  const [securityWarning, setSecurityWarning] = useState('')
  const previewRevokeRef = useRef(null)
  const securityTimerRef = useRef(null)

  // Trạng thái Modal Yêu cầu tải (FR-FILE-04 / BR-14 / AC-08)
  const [requestTargetDoc, setRequestTargetDoc] = useState(null)
  const [requestReason, setRequestReason] = useState('')
  const [requestModalError, setRequestModalError] = useState('')

  // Trạng thái Modal Xác nhận xóa mềm (OPEN-01 / BR-11)
  const [deleteTargetDoc, setDeleteTargetDoc] = useState(null)

  // Đồng hồ cập nhật mốc 24 giờ cho điều kiện xóa mềm
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now())
    }, 60000)
    return () => window.clearInterval(intervalId)
  }, [])

  const effectiveViewer = useMemo(
    () =>
      resolveEffectiveViewer({
        mockRole: activeMockRole,
        currentUser: isAuthenticated ? currentUser : null,
        room,
        isMember: isAuthenticated && isMember,
      }),
    [activeMockRole, isAuthenticated, currentUser, room, isMember],
  )

  const notify = useCallback(
    (type, message) => {
      if (onNotify) {
        onNotify(type, message)
      }
    },
    [onNotify],
  )

  const handleAuthError = useCallback(
    (error) => {
      if (error?.requiresAuth || error?.status === 401) {
        notify(
          'warning',
          error?.message ||
            'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
        )
        onRequireLogin?.()
        return true
      }
      return false
    },
    [notify, onRequireLogin],
  )

  // [NFR-SEC-02] Chặn mọi thao tác tài liệu khi chưa đăng nhập và điều hướng sang /login?redirect=...
  const ensureAuthenticated = useCallback(() => {
    if (USE_MOCK_API) {
      if (effectiveViewer.isAuthenticated) return true
    } else {
      const session = getAuthSession?.()
      const hasToken = Boolean(session?.accessToken || session?.token)
      if (isAuthenticated && hasToken) return true
    }
    notify('warning', 'Vui lòng đăng nhập để sử dụng kho tài liệu phòng học.')
    onRequireLogin?.()
    return false
  }, [effectiveViewer.isAuthenticated, isAuthenticated, notify, onRequireLogin])

  // Chỉ gọi API tải danh sách tài liệu khi là thành viên đang hoạt động (tránh 401/403 thừa cho khách / người ngoài phòng)
  const shouldFetchDocuments = Boolean(
    room?.id &&
      !isPendingApproval &&
      (USE_MOCK_API ? effectiveViewer.isMember : isAuthenticated && isMember),
  )

  const currentFetchKey = `${room?.id || ''}|${activeMockRole}|${isAuthenticated ? '1' : '0'}|${isMember ? '1' : '0'}|${currentUser?.id || ''}|${refreshTick}`
  const isLoading =
    shouldFetchDocuments && loadedKey !== currentFetchKey && !loadError

  useEffect(() => {
    if (!shouldFetchDocuments) return undefined

    let isCancelled = false

    fetchRoomDocuments(room.id, {
      room,
      currentUser: isAuthenticated ? currentUser : null,
      isMember: isAuthenticated && isMember,
      mockRole: activeMockRole,
    })
      .then((response) => {
        if (isCancelled) return
        const nextFiles = response?.data?.files || []
        setFiles(nextFiles)
        setReviewableRequests(response?.data?.reviewableRequests || [])
        setMyRequests(response?.data?.myRequests || [])
        setLoadError('')
        setLoadedKey(currentFetchKey)
        if (onDocumentCountChange) {
          onDocumentCountChange(nextFiles.length)
        }
      })
      .catch((error) => {
        if (isCancelled) return
        setLoadedKey(currentFetchKey)
        if (handleAuthError(error)) {
          setLoadError('')
          return
        }
        setLoadError(
          error?.message ||
            'Không thể tải danh sách tài liệu phòng học. Vui lòng thử lại.',
        )
      })

    return () => {
      isCancelled = true
    }
  }, [
    shouldFetchDocuments,
    room,
    currentUser,
    isAuthenticated,
    isMember,
    activeMockRole,
    currentFetchKey,
    onDocumentCountChange,
    handleAuthError,
  ])

  const triggerReload = useCallback(() => {
    setLoadError('')
    setRefreshTick((prev) => prev + 1)
    setNowMs(Date.now())
  }, [])

  const flashSecurityWarning = useCallback((message) => {
    setSecurityWarning(message)
    if (securityTimerRef.current) {
      window.clearTimeout(securityTimerRef.current)
    }
    securityTimerRef.current = window.setTimeout(() => {
      setSecurityWarning('')
    }, 3200)
  }, [])

  const closePreviewModal = useCallback(() => {
    if (previewRevokeRef.current) {
      previewRevokeRef.current()
      previewRevokeRef.current = null
    }
    setPreviewDoc(null)
    setPreviewContent(null)
    setPreviewError('')
    setPreviewPageIndex(0)
    setPreviewZoom(100)
    setSecurityWarning('')
  }, [])

  useEffect(() => {
    return () => {
      if (previewRevokeRef.current) {
        previewRevokeRef.current()
        previewRevokeRef.current = null
      }
      if (securityTimerRef.current) {
        window.clearTimeout(securityTimerRef.current)
      }
    }
  }, [])

  // Đóng modal bằng phím Escape & chặn phím tắt lưu/in trong trình xem trước bảo mật (AC-08)
  useEffect(() => {
    const hasOpenModal =
      showUploadModal ||
      Boolean(previewDoc) ||
      Boolean(requestTargetDoc) ||
      Boolean(deleteTargetDoc)

    if (!hasOpenModal) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (deleteTargetDoc) {
          if (busyKey !== 'delete') setDeleteTargetDoc(null)
        } else if (requestTargetDoc) {
          if (busyKey !== 'request') setRequestTargetDoc(null)
        } else if (showUploadModal) {
          if (busyKey !== 'upload') setShowUploadModal(false)
        } else if (previewDoc) {
          closePreviewModal()
        }
        return
      }

      if (previewDoc && (event.ctrlKey || event.metaKey)) {
        const keyLower = event.key.toLowerCase()
        if (keyLower === 's' || keyLower === 'p' || keyLower === 'u') {
          event.preventDefault()
          flashSecurityWarning(
            'Chức năng lưu trang và in ấn bị hạn chế trong chế độ xem trước bảo mật.',
          )
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    showUploadModal,
    previewDoc,
    requestTargetDoc,
    deleteTargetDoc,
    busyKey,
    closePreviewModal,
    flashSecurityWarning,
  ])

  const resetUploadForm = () => {
    setSelectedFile(null)
    setUploadTitle('')
    setUploadDescription('')
    setUploadError('')
    setIsDragActive(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleOpenUploadModal = () => {
    if (!ensureAuthenticated()) return
    resetUploadForm()
    setShowUploadModal(true)
  }

  const handleOpenPreview = async (doc) => {
    if (!ensureAuthenticated()) return

    if (previewRevokeRef.current) {
      previewRevokeRef.current()
      previewRevokeRef.current = null
    }

    setPreviewDoc(doc)
    setPreviewContent(null)
    setPreviewError('')
    setPreviewPageIndex(0)
    setPreviewZoom(100)
    setPreviewOpenedAt(formatDateTime(new Date().toISOString()))
    setPreviewLoading(true)

    try {
      const response = await fetchDocumentPreview(room.id, doc.fileId, {
        room,
        currentUser: isAuthenticated ? currentUser : null,
        isMember: isAuthenticated && isMember,
        mockRole: activeMockRole,
        fallbackFileName: doc.fileName,
        fallbackMimeType: doc.mimeType,
      })
      const content = response?.data || null
      if (content?.revoke) {
        previewRevokeRef.current = content.revoke
      }
      setPreviewContent(content)
    } catch (error) {
      if (handleAuthError(error)) {
        closePreviewModal()
        return
      }
      setPreviewError(
        error?.message ||
          'Không thể tải nội dung xem trước bảo mật cho tài liệu này.',
      )
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleSelectUploadFile = (file) => {
    setUploadError('')
    if (!file) {
      setSelectedFile(null)
      return
    }
    const validation = validateDocumentFile(file)
    if (!validation.valid) {
      setSelectedFile(null)
      setUploadError(validation.message)
      return
    }
    setSelectedFile(file)
    if (!uploadTitle.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')
      setUploadTitle(baseName)
    }
  }

  const handleSubmitUpload = async (event) => {
    event.preventDefault()
    if (!ensureAuthenticated()) return

    const validation = validateDocumentFile(selectedFile)
    if (!validation.valid) {
      setUploadError(validation.message)
      return
    }

    setBusyKey('upload')
    setUploadError('')
    try {
      const response = await uploadRoomDocument(
        room.id,
        {
          file: selectedFile,
          title: uploadTitle,
          description: uploadDescription,
        },
        {
          room,
          currentUser: isAuthenticated ? currentUser : null,
          isMember: isAuthenticated && isMember,
          mockRole: activeMockRole,
        },
      )
      notify('success', response?.message || 'Đã tải tài liệu lên thành công.')
      resetUploadForm()
      setShowUploadModal(false)
      triggerReload()
    } catch (error) {
      if (handleAuthError(error)) {
        setShowUploadModal(false)
        return
      }
      const msg =
        error?.message || 'Không thể tải tài liệu lên. Vui lòng thử lại.'
      setUploadError(msg)
      notify('error', msg)
    } finally {
      setBusyKey('')
    }
  }

  const handleOpenDownloadRequest = (doc) => {
    if (!ensureAuthenticated()) return
    setRequestTargetDoc(doc)
    setRequestReason('')
    setRequestModalError('')
  }

  const handleSubmitDownloadRequest = async (event) => {
    event.preventDefault()
    if (!requestTargetDoc) return
    if (!ensureAuthenticated()) return

    setBusyKey('request')
    setRequestModalError('')
    try {
      const response = await createDownloadRequest(
        room.id,
        requestTargetDoc.fileId,
        { reason: requestReason },
        {
          room,
          currentUser: isAuthenticated ? currentUser : null,
          isMember: isAuthenticated && isMember,
          mockRole: activeMockRole,
        },
      )
      notify(
        'success',
        response?.message || 'Đã gửi yêu cầu tải tài liệu thành công.',
      )
      setRequestTargetDoc(null)
      setRequestReason('')
      // Cập nhật trạng thái nếu đang mở cùng file trong trình xem trước
      if (previewDoc && previewDoc.fileId === requestTargetDoc.fileId) {
        setPreviewDoc((prev) =>
          prev
            ? { ...prev, myDownloadStatus: DOWNLOAD_REQUEST_STATUS.PENDING }
            : null,
        )
      }
      triggerReload()
    } catch (error) {
      if (handleAuthError(error)) {
        setRequestTargetDoc(null)
        return
      }
      const msg = error?.message || 'Không thể gửi yêu cầu tải tài liệu.'
      setRequestModalError(msg)
      notify('error', msg)
    } finally {
      setBusyKey('')
    }
  }

  const handleDecideRequest = async (reqItem, nextStatus) => {
    if (!ensureAuthenticated()) return

    setBusyKey(`decide-${reqItem.downloadReqId}`)
    try {
      const response = await decideDownloadRequest(
        room.id,
        reqItem.downloadReqId,
        { status: nextStatus },
        {
          room,
          currentUser: isAuthenticated ? currentUser : null,
          isMember: isAuthenticated && isMember,
          mockRole: activeMockRole,
        },
      )
      notify(
        nextStatus === DOWNLOAD_REQUEST_STATUS.APPROVED ? 'success' : 'warning',
        response?.message || 'Đã cập nhật quyết định yêu cầu tải.',
      )
      triggerReload()
    } catch (error) {
      if (handleAuthError(error)) return
      notify(
        'error',
        error?.message || 'Không thể xử lý yêu cầu tải tài liệu.',
      )
    } finally {
      setBusyKey('')
    }
  }

  const handleDownloadFile = async (doc) => {
    if (!ensureAuthenticated()) return

    setBusyKey(`download-${doc.fileId}`)
    try {
      const response = await downloadRoomDocument(room.id, doc.fileId, {
        room,
        currentUser: isAuthenticated ? currentUser : null,
        isMember: isAuthenticated && isMember,
        mockRole: activeMockRole,
        fallbackFileName: doc.fileName,
      })
      notify('success', response?.message || `Đang tải "${doc.fileName}".`)
    } catch (error) {
      if (handleAuthError(error)) return
      notify(
        'error',
        error?.message || 'Bạn chưa được cấp quyền tải xuống tài liệu này.',
      )
    } finally {
      setBusyKey('')
    }
  }

  const handleOpenDeleteModal = (doc) => {
    if (!ensureAuthenticated()) return
    setDeleteTargetDoc(doc)
  }

  const handleConfirmDelete = async () => {
    if (!deleteTargetDoc) return
    if (!ensureAuthenticated()) return

    setBusyKey('delete')
    try {
      const response = await deleteRoomDocument(
        room.id,
        deleteTargetDoc.fileId,
        {
          room,
          currentUser: isAuthenticated ? currentUser : null,
          isMember: isAuthenticated && isMember,
          mockRole: activeMockRole,
        },
      )
      notify(
        'success',
        response?.message || 'Đã xóa tài liệu khỏi danh sách phòng.',
      )
      if (previewDoc?.fileId === deleteTargetDoc.fileId) {
        closePreviewModal()
      }
      setDeleteTargetDoc(null)
      triggerReload()
    } catch (error) {
      if (handleAuthError(error)) {
        setDeleteTargetDoc(null)
        return
      }
      notify('error', error?.message || 'Không thể xóa tài liệu này.')
      setDeleteTargetDoc(null)
    } finally {
      setBusyKey('')
    }
  }

  const handleResetMockDocuments = async () => {
    if (!USE_MOCK_API) return
    setBusyKey('reset-docs')
    try {
      const response = await resetMockRoomDocuments(room.id, room, currentUser)
      notify('success', response.message)
      closePreviewModal()
      triggerReload()
    } catch (error) {
      notify('error', error?.message || 'Không thể đặt lại tài liệu mẫu.')
    } finally {
      setBusyKey('')
    }
  }

  const activeFiles = useMemo(
    () => (shouldFetchDocuments ? files : []),
    [shouldFetchDocuments, files],
  )
  const activeReviewableRequests = useMemo(
    () => (shouldFetchDocuments ? reviewableRequests : []),
    [shouldFetchDocuments, reviewableRequests],
  )
  const activeMyRequests = useMemo(
    () => (shouldFetchDocuments ? myRequests : []),
    [shouldFetchDocuments, myRequests],
  )

  const filteredFiles = useMemo(() => {
    const query = searchKeyword.trim().toLowerCase()
    return activeFiles.filter((doc) => {
      const kind = getDocumentKind(doc.mimeType, doc.fileName)
      if (typeFilter !== 'all' && kind !== typeFilter) return false
      if (!query) return true
      const haystack =
        `${doc.title || ''} ${doc.fileName || ''} ${doc.description || ''} ${doc.ownerName || ''}`.toLowerCase()
      return haystack.includes(query)
    })
  }, [activeFiles, searchKeyword, typeFilter])

  const pendingReviewRequests = useMemo(
    () =>
      activeReviewableRequests.filter(
        (req) => req.status === DOWNLOAD_REQUEST_STATUS.PENDING,
      ),
    [activeReviewableRequests],
  )

  const myOwnedCount = useMemo(
    () =>
      activeFiles.filter(
        (doc) =>
          doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.OWNER ||
          (effectiveViewer.id && doc.ownerId === effectiveViewer.id),
      ).length,
    [activeFiles, effectiveViewer.id],
  )

  const myApprovedCount = useMemo(
    () =>
      activeFiles.filter(
        (doc) => doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.APPROVED,
      ).length,
    [activeFiles],
  )

  // [BR-14 / FR-FILE-05] Chỉ Chủ sở hữu tệp xem hàng đợi phê duyệt yêu cầu tải (scope=owned)
  const showApprovalSection =
    effectiveViewer.isMember &&
    (myOwnedCount > 0 || activeReviewableRequests.length > 0)

  const hasPendingApprovals = pendingReviewRequests.length > 0

  const approvalSection = showApprovalSection ? (
    <DownloadApprovalSection
      reviewableRequests={activeReviewableRequests}
      pendingReviewRequests={pendingReviewRequests}
      requestQueueTab={requestQueueTab}
      onChangeQueueTab={setRequestQueueTab}
      showEmptyApprovalDetails={showEmptyApprovalDetails}
      onToggleEmptyApprovalDetails={setShowEmptyApprovalDetails}
      busyKey={busyKey}
      onDecideRequest={handleDecideRequest}
    />
  ) : null

  return (
    <div className="flex flex-col gap-5">
      {/* Banner chế độ giả lập + Bộ chuyển vai trò: CHỈ hiển thị khi VITE_USE_MOCK_API === 'true' */}
      {USE_MOCK_API && !isPendingApproval && (
        <section
          aria-label="Chế độ giả lập và bộ chuyển vai trò kiểm thử tài liệu"
          className="flex flex-col gap-3 rounded-ulc-card border border-dashed border-ulc-border bg-ulc-muted/70 p-4 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
              <div className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[13px] font-bold text-ulc-text dark:text-ulc-dark-text">
                    Chế độ giả lập dữ liệu Tài liệu (VITE_USE_MOCK_API=true)
                  </h3>
                  <span className="rounded-ulc-badge bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    Đang xem với: {effectiveViewer.roleLabel}
                    {effectiveViewer.fullName
                      ? ` (${effectiveViewer.fullName})`
                      : ''}
                  </span>
                </div>
                <p className="text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  Hỗ trợ chuyển nhanh vai trò để kiểm thử tải lên, xem trước bảo
                  mật (AC-08), duyệt tải bởi Chủ tệp (BR-14), xóa trong 24 giờ
                  (OPEN-01) và thu hồi quyền khi rời phòng (OPEN-05).
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetMockDocuments}
              disabled={Boolean(busyKey)}
              className={`${OUTLINE_NEUTRAL_BTN_CLASS} shrink-0 self-start sm:self-center`}
            >
              {busyKey === 'reset-docs' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>Đặt lại tài liệu mẫu</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ROLE_SIMULATOR_OPTIONS.map((option) => {
              const isSelected = mockRole === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    closePreviewModal()
                    setMockRole(option.value)
                  }}
                  className={[
                    'rounded-ulc-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                    isSelected
                      ? 'border-ulc-primary bg-ulc-primary text-white dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                      : 'border-ulc-border bg-ulc-surface text-ulc-secondary hover:text-ulc-text dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
                  ].join(' ')}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Trạng thái 1: Phòng đang chờ phê duyệt */}
      {isPendingApproval && (
        <section className="ulc-card flex flex-col items-start gap-3 p-6">
          <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
            <Clock className="h-3.5 w-3.5" />
            <span>Chờ phê duyệt</span>
          </span>
          <h2 className="text-base font-bold text-ulc-text dark:text-ulc-dark-text">
            Kho tài liệu chưa mở do phòng đang chờ phê duyệt
          </h2>
          <p className="text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
            Sau khi nhà trường phê duyệt phòng học, thành viên có thể tải lên,
            xem trước bảo mật và yêu cầu tải tài liệu tại đây.
          </p>
        </section>
      )}

      {/* Trạng thái 2A: Khách chưa đăng nhập (NFR-SEC-02) */}
      {!isPendingApproval && !effectiveViewer.isAuthenticated && (
        <section className="ulc-card flex flex-col items-start gap-4 p-6 sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-ulc-md bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
            <Lock className="h-5 w-5" />
          </div>

          <div className="flex flex-col gap-1.5">
            <h2 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
              Đăng nhập để truy cập kho tài liệu phòng học
            </h2>
            <p className="max-w-2xl text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Kho tài liệu nội bộ chỉ dành cho thành viên đã xác thực tài khoản
              và đang hoạt động trong phòng học. Vui lòng đăng nhập để xem trước
              bảo mật, tải lên hoặc gửi yêu cầu tải tài liệu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onRequireLogin && (
              <button
                type="button"
                onClick={onRequireLogin}
                className="ulc-btn-primary py-2.5 text-xs"
              >
                <LogIn className="h-4 w-4" />
                <span>Đăng nhập để tiếp tục</span>
              </button>
            )}

            {onNavigateOverview && (
              <button
                type="button"
                onClick={onNavigateOverview}
                className={OUTLINE_NEUTRAL_BTN_CLASS}
              >
                <span>Về Tổng quan phòng</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Trạng thái 2B: Đã đăng nhập nhưng không phải thành viên đang hoạt động (OPEN-05) */}
      {!isPendingApproval &&
        effectiveViewer.isAuthenticated &&
        !effectiveViewer.isMember && (
          <section className="ulc-card flex flex-col items-start gap-4 p-6 sm:p-8">
            <div className="flex h-11 w-11 items-center justify-center rounded-ulc-md bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
              <ShieldAlert className="h-5 w-5" />
            </div>

            <div className="flex flex-col gap-1.5">
              <h2 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
                Quyền xem và tải tài liệu chỉ dành cho thành viên đang hoạt động
              </h2>
              <p className="max-w-2xl text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Chỉ thành viên đang hoạt động trong phòng mới được xem danh
                sách, xem trước bảo mật hoặc tải tài liệu. Ngay khi bạn rời
                phòng, toàn bộ quyền xem và các yêu cầu tải đang chờ hoặc đã
                duyệt sẽ tự động bị thu hồi (OPEN-05 / FR-FILE-07).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {onNavigateOverview && (
                <button
                  type="button"
                  onClick={onNavigateOverview}
                  className="ulc-btn-primary py-2.5 text-xs"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Về Tổng quan để tham gia phòng</span>
                </button>
              )}

              {USE_MOCK_API && (
                <>
                  <button
                    type="button"
                    onClick={() => setMockRole(MOCK_VIEWER_ROLES.MEMBER)}
                    className="ulc-btn-secondary py-2.5 text-xs"
                  >
                    <span>Giả lập Thành viên thường</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMockRole(MOCK_VIEWER_ROLES.LEADER_OWNER)}
                    className={OUTLINE_NEUTRAL_BTN_CLASS}
                  >
                    <span>Giả lập Chủ tài liệu (Trưởng nhóm)</span>
                  </button>
                </>
              )}
            </div>
          </section>
        )}

      {/* Trạng thái 3: Thành viên đang hoạt động xem Tab Tài liệu */}
      {!isPendingApproval && effectiveViewer.isMember && (
        <>
          {/* Thanh tiêu đề + thống kê nhanh + bộ lọc + nút Upload */}
          <section className="ulc-card flex flex-col gap-4 p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-ulc-text dark:text-ulc-dark-text">
                    Kho tài liệu học tập
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    <ShieldCheck className="h-3 w-3" />
                    <span>Xem trước bảo mật</span>
                  </span>
                </div>
                <p className="text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  Xem trước trực tiếp có dấu định danh bảo mật. Muốn tải tệp gốc
                  cần được Chủ sở hữu tài liệu phê duyệt (BR-14 / AC-08).
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenUploadModal}
                className="ulc-btn-primary shrink-0 py-2.5 text-xs"
              >
                <Upload className="h-4 w-4" />
                <span>Tải tài liệu lên</span>
              </button>
            </div>

            {/* Thống kê gọn 4 chỉ số */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-muted/50 px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50">
                <p className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Tổng tài liệu
                </p>
                <p className="mt-0.5 text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
                  {activeFiles.length}
                </p>
              </div>

              <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-muted/50 px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50">
                <p className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Tài liệu của bạn
                </p>
                <p className="mt-0.5 text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
                  {myOwnedCount}
                </p>
              </div>

              <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-muted/50 px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50">
                <p className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Chờ bạn duyệt tải
                </p>
                <p
                  className={[
                    'mt-0.5 text-lg font-bold',
                    pendingReviewRequests.length > 0
                      ? 'text-ulc-warning dark:text-ulc-dark-warning'
                      : 'text-ulc-text dark:text-ulc-dark-text',
                  ].join(' ')}
                >
                  {pendingReviewRequests.length}
                </p>
              </div>

              <div className="rounded-ulc-sm border border-ulc-border/80 bg-ulc-muted/50 px-3 py-2.5 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/50">
                <p className="text-[11px] font-medium text-ulc-secondary dark:text-ulc-dark-secondary">
                  Đã được duyệt tải
                </p>
                <p className="mt-0.5 text-lg font-bold text-ulc-success dark:text-ulc-dark-success">
                  {myApprovedCount}
                </p>
              </div>
            </div>

            {/* Thanh tìm kiếm & lọc định dạng */}
            <div className="flex flex-col gap-2.5 border-t border-ulc-border pt-3.5 dark:border-ulc-dark-border sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ulc-secondary dark:text-ulc-dark-secondary" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(event) => setSearchKeyword(event.target.value)}
                  placeholder="Tìm theo tiêu đề, tên tệp hoặc người tải lên..."
                  aria-label="Tìm kiếm tài liệu"
                  className="ulc-input py-2 pl-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {FILE_TYPE_FILTERS.map((filterItem) => {
                  const isActive = typeFilter === filterItem.value
                  return (
                    <button
                      key={filterItem.value}
                      type="button"
                      onClick={() => setTypeFilter(filterItem.value)}
                      className={[
                        'rounded-ulc-sm border px-3 py-1.5 text-xs font-semibold transition-colors',
                        isActive
                          ? 'border-ulc-primary bg-ulc-primary text-white dark:border-ulc-dark-accent/35 dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent'
                          : 'border-transparent bg-ulc-muted text-ulc-secondary hover:text-ulc-text dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text',
                      ].join(' ')}
                    >
                      {filterItem.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          {/* Chỉ đưa khối Duyệt yêu cầu tải lên trên khi đang có yêu cầu chờ xử lý */}
          {hasPendingApprovals && approvalSection}

          {/* Danh sách tài liệu — Đủ 4 trạng thái Loading / Error / Empty / Success */}
          <section
            aria-label="Danh sách tài liệu trong phòng"
            className="ulc-card overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
              <h3 className="text-[15px] font-bold text-ulc-text dark:text-ulc-dark-text">
                Danh sách tài liệu ({filteredFiles.length})
              </h3>
              <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                Hỗ trợ PDF, DOCX, PNG, JPG, WEBP ≤ {MAX_DOCUMENT_SIZE_MB}MB
              </span>
            </div>

            {isLoading ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 p-8 text-ulc-secondary dark:text-ulc-dark-secondary">
                <Loader2 className="h-6 w-6 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
                <p className="text-sm font-medium">
                  Đang tải danh sách tài liệu học tập...
                </p>
              </div>
            ) : loadError ? (
              <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <p className="max-w-md text-sm font-medium text-ulc-danger dark:text-ulc-dark-danger">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={triggerReload}
                  className={OUTLINE_NEUTRAL_BTN_CLASS}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Thử tải lại</span>
                </button>
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-ulc-md bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                  <FolderOpen className="h-6 w-6" />
                </div>
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-bold text-ulc-text dark:text-ulc-dark-text">
                    {activeFiles.length === 0
                      ? 'Phòng học chưa có tài liệu nào'
                      : 'Không tìm thấy tài liệu khớp bộ lọc'}
                  </p>
                  <p className="max-w-md text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    {activeFiles.length === 0
                      ? 'Hãy tải lên slide bài giảng, đề cương hoặc sơ đồ ôn tập đầu tiên cho nhóm học của bạn.'
                      : 'Thử xóa từ khóa tìm kiếm hoặc chọn định dạng "Tất cả".'}
                  </p>
                </div>
                {activeFiles.length === 0 ? (
                  <button
                    type="button"
                    onClick={handleOpenUploadModal}
                    className="ulc-btn-primary py-2 text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Tải tài liệu đầu tiên</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchKeyword('')
                      setTypeFilter('all')
                    }}
                    className={OUTLINE_NEUTRAL_BTN_CLASS}
                  >
                    <span>Xóa bộ lọc</span>
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
                {filteredFiles.map((doc) => {
                  const typeMeta = getFileTypeMeta(doc.mimeType, doc.fileName)
                  const TypeIcon = typeMeta.Icon
                  const statusBadge = getDownloadStatusBadge(
                    doc.myDownloadStatus,
                  )
                  const deleteCheck = evaluateDeleteEligibility(
                    doc,
                    effectiveViewer.id,
                    nowMs,
                  )
                  const isOwner = deleteCheck.isOwner
                  const canDownload =
                    isOwner ||
                    doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.APPROVED
                  const isPendingRequest =
                    doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.PENDING
                  const canReRequest =
                    doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.REJECTED ||
                    doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.REVOKED ||
                    doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.EXPIRED

                  return (
                    <li
                      key={doc.fileId}
                      className="flex flex-col gap-3.5 px-5 py-4 transition-colors hover:bg-ulc-muted/35 dark:hover:bg-ulc-dark-muted/30"
                    >
                      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                        {/* Thông tin tệp */}
                        <div className="flex min-w-0 flex-1 items-start gap-3.5">
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-ulc-md ${typeMeta.tileClass}`}
                          >
                            <TypeIcon className="h-5 w-5" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="break-words text-sm font-bold leading-5 text-ulc-text dark:text-ulc-dark-text">
                                {doc.title || doc.fileName}
                              </h4>
                              <span
                                className={`rounded-ulc-badge px-2 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
                              >
                                {statusBadge.label}
                              </span>
                            </div>

                            {doc.title && doc.title !== doc.fileName && (
                              <p className="mt-0.5 truncate font-mono text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                                {doc.fileName}
                              </p>
                            )}

                            {doc.description && (
                              <p className="mt-1 text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                                {doc.description}
                              </p>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                              <span className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                                {typeMeta.label} ·{' '}
                                {formatFileSize(doc.fileSizeBytes)}
                              </span>
                              <span>
                                Đăng bởi:{' '}
                                <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                                  {doc.ownerName}
                                </strong>
                                {isOwner && ' (Bạn)'}
                              </span>
                              <span>Lúc {formatDateTime(doc.createdAt)}</span>
                              {typeof doc.approvedDownloadCount === 'number' &&
                                doc.approvedDownloadCount > 0 && (
                                  <span className="text-ulc-success dark:text-ulc-dark-success">
                                    {doc.approvedDownloadCount} lượt đã duyệt
                                    tải
                                  </span>
                                )}
                            </div>

                            {/* Trạng thái điều kiện xóa 24h (OPEN-01 / BR-11) cho chủ sở hữu */}
                            {isOwner && (
                              <p
                                className={[
                                  'mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium',
                                  deleteCheck.canDelete
                                    ? 'text-ulc-primary dark:text-ulc-dark-accent'
                                    : 'text-ulc-warning dark:text-ulc-dark-warning',
                                ].join(' ')}
                              >
                                {deleteCheck.canDelete ? (
                                  <>
                                    <Clock className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                      {deleteCheck.remainingMs <= 0
                                        ? 'Đủ điều kiện xóa tài liệu'
                                        : deleteCheck.remainingMs < 60000
                                          ? 'Còn dưới 1 phút để xóa tài liệu (chưa có thành viên nào được duyệt tải).'
                                          : `Còn ${formatRemainingHours(deleteCheck.remainingMs)} để xóa tài liệu (chưa có thành viên nào được duyệt tải).`}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5 shrink-0" />
                                    <span>{deleteCheck.reason}</span>
                                  </>
                                )}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Nhóm nút thao tác */}
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(doc)}
                            disabled={Boolean(busyKey)}
                            className={OUTLINE_NEUTRAL_BTN_CLASS}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Xem trước</span>
                          </button>

                          {canDownload ? (
                            <button
                              type="button"
                              onClick={() => handleDownloadFile(doc)}
                              disabled={Boolean(busyKey)}
                              className={OUTLINE_SUCCESS_BTN_CLASS}
                            >
                              {busyKey === `download-${doc.fileId}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              <span>Tải xuống</span>
                            </button>
                          ) : isPendingRequest ? (
                            <button
                              type="button"
                              disabled
                              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-ulc-sm border border-ulc-warning/40 bg-ulc-warning-bg px-3 py-1.5 text-xs font-semibold text-ulc-warning opacity-90 dark:border-ulc-dark-warning/40 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span>Đang chờ duyệt</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenDownloadRequest(doc)}
                              disabled={Boolean(busyKey)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-ulc-control bg-ulc-primary px-3 py-1.5 text-xs font-semibold leading-4 text-white transition-colors hover:bg-ulc-primary-hover focus:outline-none focus:ring-2 focus:ring-ulc-primary/35 disabled:cursor-not-allowed disabled:opacity-55 dark:focus:ring-ulc-dark-accent/35"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>
                                {canReRequest
                                  ? 'Gửi lại yêu cầu tải'
                                  : 'Gửi yêu cầu tải'}
                              </span>
                            </button>
                          )}

                          {isOwner ? (
                            <button
                              type="button"
                              onClick={() => handleOpenDeleteModal(doc)}
                              disabled={
                                !deleteCheck.canDelete || Boolean(busyKey)
                              }
                              title={
                                deleteCheck.canDelete
                                  ? 'Xóa tài liệu (trong vòng 24 giờ và chưa có lượt duyệt tải)'
                                  : deleteCheck.reason
                              }
                              className={OUTLINE_DANGER_BTN_CLASS}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
                          ) : (
                            <ReportButton
                              targetType="File"
                              targetId={doc.fileId}
                              targetLabel={doc.title || doc.fileName}
                              label="Báo cáo"
                            />
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {/* Khi chưa có yêu cầu chờ duyệt, đặt thanh thu gọn dưới Danh sách tài liệu */}
          {!hasPendingApprovals && approvalSection}

          {/* Lịch sử yêu cầu tải của chính người dùng hiện tại */}
          {activeMyRequests.length > 0 && (
            <section
              aria-label="Yêu cầu tải của bạn"
              className="ulc-card overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
                <h3 className="text-[15px] font-bold text-ulc-text dark:text-ulc-dark-text">
                  Trạng thái yêu cầu tải của bạn ({activeMyRequests.length})
                </h3>
                <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                  Theo dõi kết quả phê duyệt
                </span>
              </div>

              <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
                {activeMyRequests.map((reqItem) => {
                  const statusBadge = getDownloadStatusBadge(reqItem.status)
                  return (
                    <li
                      key={reqItem.downloadReqId}
                      className="flex flex-col justify-between gap-2 px-5 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ulc-text dark:text-ulc-dark-text">
                          {reqItem.fileTitle || reqItem.fileName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                          Gửi lúc {formatDateTime(reqItem.createdAt)}
                          {reqItem.reason ? ` · Lý do: "${reqItem.reason}"` : ''}
                        </p>
                      </div>

                      <span
                        className={`inline-flex shrink-0 self-start rounded-ulc-badge px-2.5 py-0.5 text-[11px] font-semibold sm:self-center ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Modal 1: Tải tài liệu lên phòng (FR-FILE-01 / NFR-SEC-03) */}
      <UploadDocumentModal
        isOpen={showUploadModal}
        busyKey={busyKey}
        selectedFile={selectedFile}
        uploadTitle={uploadTitle}
        uploadDescription={uploadDescription}
        uploadError={uploadError}
        isDragActive={isDragActive}
        fileInputRef={fileInputRef}
        onDragActiveChange={setIsDragActive}
        onSelectFile={handleSelectUploadFile}
        onClearSelectedFile={() => {
          setSelectedFile(null)
          if (fileInputRef.current) fileInputRef.current.value = ''
        }}
        onTitleChange={setUploadTitle}
        onDescriptionChange={setUploadDescription}
        onClose={() => setShowUploadModal(false)}
        onSubmit={handleSubmitUpload}
      />

      {/* Modal 2: Trình xem trước bảo mật (FR-FILE-03 / BR-14 / AC-08) */}
      <DocumentPreviewModal
        previewDoc={previewDoc}
        previewContent={previewContent}
        previewLoading={previewLoading}
        previewError={previewError}
        previewPageIndex={previewPageIndex}
        previewZoom={previewZoom}
        previewOpenedAt={previewOpenedAt}
        securityWarning={securityWarning}
        effectiveViewer={effectiveViewer}
        roomSubject={room?.subject}
        busyKey={busyKey}
        onChangePage={setPreviewPageIndex}
        onChangeZoom={setPreviewZoom}
        onFlashSecurityWarning={flashSecurityWarning}
        onDownload={handleDownloadFile}
        onOpenDownloadRequest={handleOpenDownloadRequest}
        onClose={closePreviewModal}
      />

      {/* Modal 3: Gửi yêu cầu tải tài liệu gốc (FR-FILE-04 / BR-14 / AC-08) */}
      <DownloadRequestModal
        targetDoc={requestTargetDoc}
        reason={requestReason}
        error={requestModalError}
        busyKey={busyKey}
        onReasonChange={setRequestReason}
        onClose={() => setRequestTargetDoc(null)}
        onSubmit={handleSubmitDownloadRequest}
      />

      {/* Modal 4: Xác nhận xóa mềm tài liệu (OPEN-01 / BR-11 / FR-FILE-02) */}
      <DeleteDocumentModal
        targetDoc={deleteTargetDoc}
        busyKey={busyKey}
        onClose={() => setDeleteTargetDoc(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
