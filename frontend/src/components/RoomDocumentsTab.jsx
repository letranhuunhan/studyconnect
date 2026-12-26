import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  File,
  FileImage,
  FileText,
  FlaskConical,
  FolderOpen,
  Info,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DOCUMENT_ACCEPT_ATTR,
  DOWNLOAD_REQUEST_STATUS,
  MAX_DOCUMENT_SIZE_MB,
  MOCK_VIEWER_ROLES,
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

const FILE_TYPE_FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'image', label: 'Ảnh' },
]

const ROLE_SIMULATOR_OPTIONS = [
  { value: MOCK_VIEWER_ROLES.ACTUAL, label: 'Thực tế theo phòng' },
  { value: MOCK_VIEWER_ROLES.LEADER_OWNER, label: 'Trưởng nhóm / Chủ tệp' },
  { value: MOCK_VIEWER_ROLES.VICE_LEADER, label: 'Phó nhóm' },
  { value: MOCK_VIEWER_ROLES.MEMBER, label: 'Thành viên thường' },
  { value: MOCK_VIEWER_ROLES.LEFT_MEMBER, label: 'Đã rời phòng' },
]

const WATERMARK_CELLS = Array.from({ length: 12 }, (_, index) => index)

function formatDateTime(isoString) {
  if (!isoString) return '—'
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(isoString))
  } catch {
    return '—'
  }
}

function getInitials(fullName) {
  const parts = (fullName || 'SV').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function getFileTypeMeta(mimeType, fileName) {
  const kind = getDocumentKind(mimeType, fileName)
  if (kind === 'pdf') {
    return {
      kind,
      label: 'PDF',
      Icon: FileText,
      tileClass:
        'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
    }
  }
  if (kind === 'docx') {
    return {
      kind,
      label: 'DOCX',
      Icon: FileText,
      tileClass:
        'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
    }
  }
  if (kind === 'image') {
    return {
      kind,
      label: 'Ảnh',
      Icon: FileImage,
      tileClass:
        'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
    }
  }
  return {
    kind: 'other',
    label: 'Tệp',
    Icon: File,
    tileClass:
      'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
  }
}

function getDownloadStatusBadge(status) {
  switch (status) {
    case DOWNLOAD_REQUEST_STATUS.OWNER:
      return {
        label: 'Chủ sở hữu',
        className:
          'bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent',
      }
    case DOWNLOAD_REQUEST_STATUS.APPROVED:
      return {
        label: 'Đã duyệt tải',
        className:
          'bg-ulc-success-bg text-ulc-success dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success',
      }
    case DOWNLOAD_REQUEST_STATUS.PENDING:
      return {
        label: 'Chờ duyệt tải',
        className:
          'bg-ulc-warning-bg text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning',
      }
    case DOWNLOAD_REQUEST_STATUS.REJECTED:
      return {
        label: 'Bị từ chối',
        className:
          'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
      }
    case DOWNLOAD_REQUEST_STATUS.REVOKED:
      return {
        label: 'Đã thu hồi quyền',
        className:
          'bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger',
      }
    default:
      return {
        label: 'Chỉ xem trước',
        className:
          'bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary',
      }
  }
}

export default function RoomDocumentsTab({
  room,
  currentUser,
  isMember,
  isPendingApproval,
  onNotify,
  onNavigateOverview,
  onDocumentCountChange,
}) {
  const [mockRole, setMockRole] = useState(MOCK_VIEWER_ROLES.ACTUAL)
  const [isMockMode, setIsMockMode] = useState(false)
  const [fallbackReason, setFallbackReason] = useState('')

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

  // Trạng thái Modal Yêu cầu tải (OPEN-01 / BR-14)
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
        mockRole,
        currentUser,
        room,
        isMember,
      }),
    [mockRole, currentUser, room, isMember],
  )

  const currentFetchKey = `${room?.id || ''}|${mockRole}|${isMember ? '1' : '0'}|${currentUser?.id || ''}|${refreshTick}`
  const isLoading = !isPendingApproval && loadedKey !== currentFetchKey && !loadError

  useEffect(() => {
    if (!room?.id || isPendingApproval) return undefined

    let isCancelled = false

    fetchRoomDocuments(room.id, {
      room,
      currentUser,
      isMember,
      mockRole,
      forceMock: mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
    })
      .then((response) => {
        if (isCancelled) return
        setIsMockMode(Boolean(response.isMockMode))
        setFallbackReason(response.fallbackReason || '')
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
        setLoadError(
          error?.message ||
            'Không thể tải danh sách tài liệu phòng học. Vui lòng thử lại.',
        )
        setLoadedKey(currentFetchKey)
      })

    return () => {
      isCancelled = true
    }
  }, [
    room,
    currentUser,
    isMember,
    mockRole,
    isPendingApproval,
    currentFetchKey,
    onDocumentCountChange,
  ])

  const triggerReload = useCallback(() => {
    setLoadError('')
    setRefreshTick((prev) => prev + 1)
    setNowMs(Date.now())
  }, [])

  const notify = useCallback(
    (type, message) => {
      if (onNotify) {
        onNotify(type, message)
      }
    },
    [onNotify],
  )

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

  const handleOpenPreview = async (doc) => {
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
        currentUser,
        isMember,
        mockRole,
        forceMock: isMockMode || mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
      })
      const content = response?.data || null
      if (content?.revoke) {
        previewRevokeRef.current = content.revoke
      }
      setPreviewContent(content)
    } catch (error) {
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

  const handleSubmitUpload = async (event) => {
    event.preventDefault()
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
          currentUser,
          isMember,
          mockRole,
          forceMock: isMockMode || mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
        },
      )
      notify('success', response?.message || 'Đã tải tài liệu lên thành công.')
      resetUploadForm()
      setShowUploadModal(false)
      triggerReload()
    } catch (error) {
      const msg = error?.message || 'Không thể tải tài liệu lên. Vui lòng thử lại.'
      setUploadError(msg)
      notify('error', msg)
    } finally {
      setBusyKey('')
    }
  }

  const handleSubmitDownloadRequest = async (event) => {
    event.preventDefault()
    if (!requestTargetDoc) return

    setBusyKey('request')
    setRequestModalError('')
    try {
      const response = await createDownloadRequest(
        room.id,
        requestTargetDoc.fileId,
        { reason: requestReason },
        {
          room,
          currentUser,
          isMember,
          mockRole,
          forceMock: isMockMode || mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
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
      const msg = error?.message || 'Không thể gửi yêu cầu tải tài liệu.'
      setRequestModalError(msg)
      notify('error', msg)
    } finally {
      setBusyKey('')
    }
  }

  const handleDecideRequest = async (reqItem, nextStatus) => {
    setBusyKey(`decide-${reqItem.downloadReqId}`)
    try {
      const response = await decideDownloadRequest(
        room.id,
        reqItem.downloadReqId,
        { status: nextStatus },
        {
          room,
          currentUser,
          isMember,
          mockRole,
          forceMock: isMockMode || mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
        },
      )
      notify(
        nextStatus === DOWNLOAD_REQUEST_STATUS.APPROVED ? 'success' : 'warning',
        response?.message || 'Đã cập nhật quyết định yêu cầu tải.',
      )
      triggerReload()
    } catch (error) {
      notify(
        'error',
        error?.message || 'Không thể xử lý yêu cầu tải tài liệu.',
      )
    } finally {
      setBusyKey('')
    }
  }

  const handleDownloadFile = async (doc) => {
    setBusyKey(`download-${doc.fileId}`)
    try {
      const response = await downloadRoomDocument(room.id, doc.fileId, {
        room,
        currentUser,
        isMember,
        mockRole,
        forceMock: isMockMode || mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
        fallbackFileName: doc.fileName,
      })
      notify('success', response?.message || `Đang tải "${doc.fileName}".`)
    } catch (error) {
      notify(
        'error',
        error?.message || 'Bạn chưa được cấp quyền tải xuống tài liệu này.',
      )
    } finally {
      setBusyKey('')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTargetDoc) return

    setBusyKey('delete')
    try {
      const response = await deleteRoomDocument(
        room.id,
        deleteTargetDoc.fileId,
        {
          room,
          currentUser,
          isMember,
          mockRole,
          forceMock: isMockMode || mockRole !== MOCK_VIEWER_ROLES.ACTUAL,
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
      notify('error', error?.message || 'Không thể xóa tài liệu này.')
      setDeleteTargetDoc(null)
    } finally {
      setBusyKey('')
    }
  }

  const handleResetMockDocuments = async () => {
    setBusyKey('reset-docs')
    try {
      const response = await resetMockRoomDocuments(room.id, room, currentUser)
      notify('success', response.message)
      closePreviewModal()
      triggerReload()
    } finally {
      setBusyKey('')
    }
  }

  const filteredFiles = useMemo(() => {
    const query = searchKeyword.trim().toLowerCase()
    return files.filter((doc) => {
      const kind = getDocumentKind(doc.mimeType, doc.fileName)
      if (typeFilter !== 'all' && kind !== typeFilter) return false
      if (!query) return true
      const haystack =
        `${doc.title || ''} ${doc.fileName || ''} ${doc.description || ''} ${doc.ownerName || ''}`.toLowerCase()
      return haystack.includes(query)
    })
  }, [files, searchKeyword, typeFilter])

  const pendingReviewRequests = useMemo(
    () =>
      reviewableRequests.filter(
        (req) => req.status === DOWNLOAD_REQUEST_STATUS.PENDING,
      ),
    [reviewableRequests],
  )

  const displayedReviewRequests = useMemo(
    () =>
      requestQueueTab === 'pending'
        ? pendingReviewRequests
        : reviewableRequests,
    [requestQueueTab, pendingReviewRequests, reviewableRequests],
  )

  const myOwnedCount = useMemo(
    () => files.filter((doc) => doc.ownerId === effectiveViewer.id).length,
    [files, effectiveViewer.id],
  )

  const myApprovedCount = useMemo(
    () =>
      files.filter(
        (doc) => doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.APPROVED,
      ).length,
    [files],
  )

  const showApprovalSection =
    effectiveViewer.isMember &&
    (effectiveViewer.isLeaderOrVice ||
      myOwnedCount > 0 ||
      reviewableRequests.length > 0)

  const outlineNeutralBtnClass =
    'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-border bg-ulc-surface px-3 py-1.5 text-xs font-semibold leading-4 text-ulc-text transition-colors hover:bg-ulc-muted focus:outline-none focus:ring-2 focus:ring-ulc-primary/20 disabled:cursor-not-allowed disabled:opacity-55 dark:border-ulc-dark-border dark:bg-ulc-dark-surface dark:text-ulc-dark-text dark:hover:bg-ulc-dark-muted dark:focus:ring-ulc-dark-accent/20'

  const outlineSuccessBtnClass =
    'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-success/55 bg-ulc-success-bg px-3 py-1.5 text-xs font-semibold leading-4 text-ulc-success transition-colors hover:bg-ulc-success/15 focus:outline-none focus:ring-2 focus:ring-ulc-success/25 disabled:cursor-not-allowed disabled:opacity-55 dark:border-ulc-dark-success/45 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success dark:hover:bg-ulc-dark-success/20'

  const outlineDangerBtnClass =
    'inline-flex items-center justify-center gap-1.5 rounded-ulc-sm border border-ulc-danger/70 bg-ulc-surface px-3 py-1.5 text-xs font-semibold leading-4 text-ulc-danger transition-colors hover:bg-ulc-danger-bg focus:outline-none focus:ring-2 focus:ring-ulc-danger/25 disabled:cursor-not-allowed disabled:opacity-50 dark:border-ulc-dark-danger/60 dark:bg-transparent dark:text-ulc-dark-danger dark:hover:bg-ulc-dark-danger-bg/55'

  const previewCanDownload = Boolean(
    previewDoc &&
      (previewDoc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.OWNER ||
        previewDoc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.APPROVED),
  )

  const previewCanRequest = Boolean(
    previewDoc &&
      [
        DOWNLOAD_REQUEST_STATUS.NONE,
        DOWNLOAD_REQUEST_STATUS.REJECTED,
        DOWNLOAD_REQUEST_STATUS.REVOKED,
      ].includes(previewDoc.myDownloadStatus),
  )

  const activePreviewPages = previewContent?.previewPages || []
  const currentPreviewPage = activePreviewPages[previewPageIndex] || null

  const hasPendingApprovals = pendingReviewRequests.length > 0
  const isApprovalExpanded = hasPendingApprovals || showEmptyApprovalDetails

  const approvalSection = showApprovalSection ? (
    isApprovalExpanded ? (
      <section
        aria-label="Yêu cầu tải chờ duyệt"
        className="ulc-card overflow-hidden"
      >
        <div className="flex flex-col justify-between gap-2.5 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-bold text-ulc-text dark:text-ulc-dark-text">
              Yêu cầu tải chờ duyệt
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
                onClick={() => setRequestQueueTab('pending')}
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
                onClick={() => setRequestQueueTab('all')}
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
                onClick={() => setShowEmptyApprovalDetails(false)}
                className={outlineNeutralBtnClass}
              >
                Thu gọn
              </button>
            )}
          </div>
        </div>

        {displayedReviewRequests.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
            {requestQueueTab === 'pending'
              ? 'Hiện không có yêu cầu tải nào đang chờ phê duyệt.'
              : 'Chưa phát sinh yêu cầu tải tài liệu nào trong phòng.'}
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ulc-text dark:text-ulc-dark-text">
                          {reqItem.requesterName}
                        </span>
                        {reqItem.requesterStudentId && (
                          <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                            ({reqItem.requesterStudentId})
                          </span>
                        )}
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
                            handleDecideRequest(
                              reqItem,
                              DOWNLOAD_REQUEST_STATUS.APPROVED,
                            )
                          }
                          disabled={Boolean(busyKey)}
                          className={outlineSuccessBtnClass}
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
                            handleDecideRequest(
                              reqItem,
                              DOWNLOAD_REQUEST_STATUS.REJECTED,
                            )
                          }
                          disabled={Boolean(busyKey)}
                          className={outlineDangerBtnClass}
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
                          handleDecideRequest(
                            reqItem,
                            DOWNLOAD_REQUEST_STATUS.REVOKED,
                          )
                        }
                        disabled={Boolean(busyKey)}
                        className={outlineNeutralBtnClass}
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
            Lưu ý: Tài liệu đã có ít nhất 1 thành viên được duyệt quyền tải sẽ không thể tự xóa bởi chủ sở hữu.
          </span>
        </div>
      </section>
    ) : (
      <section
        aria-label="Yêu cầu tải chờ duyệt"
        className="ulc-card flex flex-wrap items-center justify-between gap-2.5 px-5 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold text-ulc-text dark:text-ulc-dark-text">
            Yêu cầu tải chờ duyệt
          </h3>
          <span className="rounded-ulc-badge bg-ulc-muted px-2.5 py-0.5 text-[11px] font-semibold text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
            0 chờ duyệt
          </span>
          <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
            · Hiện không có yêu cầu nào đang chờ xử lý.
          </span>
        </div>

        {reviewableRequests.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setRequestQueueTab('all')
              setShowEmptyApprovalDetails(true)
            }}
            className={outlineNeutralBtnClass}
          >
            <span>Xem lịch sử ({reviewableRequests.length})</span>
          </button>
        )}
      </section>
    )
  ) : null

  return (
    <div className="flex flex-col gap-5">
      {/* Banner chế độ giả lập + Bộ chuyển vai trò cho Reviewer */}
      {isMockMode && !isPendingApproval && (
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
                    Chế độ giả lập dữ liệu Tài liệu (Mock Fallback · localStorage)
                  </h3>
                  <span className="rounded-ulc-badge bg-ulc-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                    Đang xem với: {effectiveViewer.roleLabel} ({effectiveViewer.fullName})
                  </span>
                </div>
                <p className="text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  {fallbackReason ||
                    'Hỗ trợ chuyển nhanh vai trò để kiểm thử tải lên, xem trước bảo mật, duyệt tải, xóa trong 24 giờ và thu hồi quyền khi rời phòng.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetMockDocuments}
              disabled={Boolean(busyKey)}
              className={`${outlineNeutralBtnClass} shrink-0 self-start sm:self-center`}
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
            Sau khi nhà trường phê duyệt phòng học, thành viên có thể tải lên, xem trước bảo mật và yêu cầu tải tài liệu tại đây.
          </p>
        </section>
      )}

      {/* Trạng thái 2: Chặn truy cập khi không phải thành viên đang hoạt động */}
      {!isPendingApproval && !effectiveViewer.isMember && (
        <section className="ulc-card flex flex-col items-start gap-4 p-6 sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-ulc-md bg-ulc-danger-bg text-ulc-danger dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger">
            <ShieldAlert className="h-5 w-5" />
          </div>

          <div className="flex flex-col gap-1.5">
            <h2 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
              Quyền xem và tải tài liệu chỉ dành cho thành viên đang hoạt động
            </h2>
            <p className="max-w-2xl text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Chỉ thành viên đang hoạt động trong phòng mới được xem danh sách, xem trước bảo mật hoặc tải tài liệu. Ngay khi bạn rời phòng, toàn bộ quyền xem và các yêu cầu tải đang chờ hoặc đã duyệt sẽ tự động bị thu hồi.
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

            {isMockMode && (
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
                  className={outlineNeutralBtnClass}
                >
                  <span>Giả lập Trưởng nhóm / Chủ tài liệu</span>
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
                  Xem trước trực tiếp có dấu định danh bảo mật. Muốn tải tệp gốc cần được Chủ tài liệu hoặc Trưởng/Phó nhóm phê duyệt.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  resetUploadForm()
                  setShowUploadModal(true)
                }}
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
                  {files.length}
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
                  className={outlineNeutralBtnClass}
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
                    {files.length === 0
                      ? 'Phòng học chưa có tài liệu nào'
                      : 'Không tìm thấy tài liệu khớp bộ lọc'}
                  </p>
                  <p className="max-w-md text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    {files.length === 0
                      ? 'Hãy tải lên slide bài giảng, đề cương hoặc sơ đồ ôn tập đầu tiên cho nhóm học của bạn.'
                      : 'Thử xóa từ khóa tìm kiếm hoặc chọn định dạng "Tất cả".'}
                  </p>
                </div>
                {files.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      resetUploadForm()
                      setShowUploadModal(true)
                    }}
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
                    className={outlineNeutralBtnClass}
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
                    doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.REVOKED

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
                                {typeMeta.label} · {formatFileSize(doc.fileSizeBytes)}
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
                                    {doc.approvedDownloadCount} lượt đã duyệt tải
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
                                      Còn {formatRemainingHours(deleteCheck.remainingMs)} để xóa tài liệu (chưa có thành viên nào được duyệt tải).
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
                            className={outlineNeutralBtnClass}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Xem trước</span>
                          </button>

                          {canDownload ? (
                            <button
                              type="button"
                              onClick={() => handleDownloadFile(doc)}
                              disabled={Boolean(busyKey)}
                              className={outlineSuccessBtnClass}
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
                              onClick={() => {
                                setRequestTargetDoc(doc)
                                setRequestReason('')
                                setRequestModalError('')
                              }}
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

                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => setDeleteTargetDoc(doc)}
                              disabled={!deleteCheck.canDelete || Boolean(busyKey)}
                              title={
                                deleteCheck.canDelete
                                  ? 'Xóa tài liệu (trong vòng 24 giờ và chưa có lượt duyệt tải)'
                                  : deleteCheck.reason
                              }
                              className={outlineDangerBtnClass}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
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
          {myRequests.length > 0 && (
            <section
              aria-label="Yêu cầu tải của bạn"
              className="ulc-card overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
                <h3 className="text-[15px] font-bold text-ulc-text dark:text-ulc-dark-text">
                  Trạng thái yêu cầu tải của bạn ({myRequests.length})
                </h3>
                <span className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                  Theo dõi kết quả phê duyệt
                </span>
              </div>

              <ul className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
                {myRequests.map((reqItem) => {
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

      {/* ==================== MODAL 1: TẢI TÀI LIỆU LÊN ==================== */}
      {showUploadModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-doc-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.5)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.76)]"
          onClick={() => {
            if (busyKey !== 'upload') setShowUploadModal(false)
          }}
        >
          <div
            className="w-full max-w-lg rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="upload-doc-modal-title"
                  className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text"
                >
                  Tải tài liệu học tập lên phòng
                </h2>
                <p className="mt-0.5 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                  Chấp nhận .pdf, .docx và ảnh (.png, .jpg, .jpeg, .webp) · Dung lượng tối đa {MAX_DOCUMENT_SIZE_MB}MB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                disabled={busyKey === 'upload'}
                aria-label="Đóng hộp thoại tải tài liệu"
                className="rounded-ulc-sm p-1 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitUpload} className="mt-4 flex flex-col gap-4">
              {/* Vùng kéo thả & chọn tệp */}
              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDragActive(true)
                }}
                onDragLeave={() => setIsDragActive(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsDragActive(false)
                  const droppedFile = event.dataTransfer.files?.[0]
                  if (droppedFile) handleSelectUploadFile(droppedFile)
                }}
                className={[
                  'flex flex-col items-center justify-center gap-2 rounded-ulc-md border-2 border-dashed px-4 py-6 text-center transition-colors',
                  isDragActive
                    ? 'border-ulc-primary bg-ulc-accent-soft/50 dark:border-ulc-dark-accent dark:bg-ulc-dark-accent-soft/40'
                    : 'border-ulc-border bg-ulc-muted/60 dark:border-ulc-dark-border dark:bg-ulc-dark-muted/60',
                ].join(' ')}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={DOCUMENT_ACCEPT_ATTR}
                  onChange={(event) =>
                    handleSelectUploadFile(event.target.files?.[0] || null)
                  }
                  className="hidden"
                  id="room-doc-file-input"
                />

                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                  <Upload className="h-5 w-5" />
                </div>

                <p className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Kéo thả tệp vào đây hoặc{' '}
                  <label
                    htmlFor="room-doc-file-input"
                    className="cursor-pointer text-ulc-primary underline hover:text-ulc-primary-hover dark:text-ulc-dark-accent"
                  >
                    chọn từ thiết bị
                  </label>
                </p>
                <p className="text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  PDF, DOCX, PNG, JPG, JPEG, WEBP · Tối đa {MAX_DOCUMENT_SIZE_MB}MB
                </p>
              </div>

              {/* Thông tin tệp đã chọn */}
              {selectedFile && (
                <div className="flex items-center justify-between gap-3 rounded-ulc-sm border border-ulc-success/35 bg-ulc-success-bg px-3.5 py-2.5 text-ulc-success dark:border-ulc-dark-success/35 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] opacity-90">
                        {formatFileSize(selectedFile.size)} · Đã đạt kiểm tra định dạng &amp; dung lượng
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null)
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    }}
                    aria-label="Bỏ chọn tệp"
                    className="rounded p-1 hover:bg-black/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Lỗi validation */}
              {uploadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-ulc-sm border border-ulc-danger/45 bg-ulc-danger-bg px-3.5 py-2.5 text-xs text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Tiêu đề & Mô tả tùy chọn */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="upload-doc-title"
                  className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
                >
                  Tiêu đề tài liệu (không bắt buộc)
                </label>
                <input
                  id="upload-doc-title"
                  type="text"
                  maxLength={150}
                  value={uploadTitle}
                  onChange={(event) => setUploadTitle(event.target.value)}
                  placeholder="VD: Slide Chương 5 — Quy hoạch động"
                  className="ulc-input py-2.5 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="upload-doc-desc"
                  className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
                >
                  Mô tả ngắn (không bắt buộc)
                </label>
                <textarea
                  id="upload-doc-desc"
                  rows={2}
                  maxLength={500}
                  value={uploadDescription}
                  onChange={(event) => setUploadDescription(event.target.value)}
                  placeholder="Ghi chú phạm vi kiến thức hoặc lưu ý cho thành viên..."
                  className="ulc-input resize-none py-2.5 text-xs"
                />
              </div>

              <p className="rounded-ulc-sm bg-ulc-muted/70 px-3 py-2 text-[11px] leading-[16px] text-ulc-secondary dark:bg-ulc-dark-muted/70 dark:text-ulc-dark-secondary">
                Tài liệu sau khi tải lên sẽ hiển thị ở chế độ <strong>Xem trước bảo mật</strong>. Bạn có thể xóa tài liệu trong vòng <strong>24 giờ</strong> khi chưa có thành viên nào được duyệt tải.
              </p>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  disabled={busyKey === 'upload'}
                  className={outlineNeutralBtnClass}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!selectedFile || Boolean(busyKey)}
                  className="ulc-btn-primary py-2 text-xs"
                >
                  {busyKey === 'upload' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>Tải lên phòng học</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: XEM TRƯỚC BẢO MẬT (AC-08) ==================== */}
      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="secure-preview-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.68)] p-3 backdrop-blur-[2px] dark:bg-[rgba(5,9,18,0.82)] sm:p-5"
          onClick={closePreviewModal}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-ulc-lg border border-ulc-border bg-ulc-surface shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Header trình xem trước */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-ulc-sm bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="secure-preview-modal-title"
                    className="truncate text-sm font-bold text-ulc-text dark:text-ulc-dark-text sm:text-base"
                  >
                    {previewDoc.title || previewDoc.fileName}
                  </h2>
                  <p className="truncate text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    {previewDoc.fileName} · {formatFileSize(previewDoc.fileSizeBytes)} · Đăng bởi {previewDoc.ownerName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Điều khiển phóng to / thu nhỏ */}
                {previewContent && previewContent.kind !== 'pdf' && (
                  <div className="mr-1 inline-flex items-center gap-1 rounded-ulc-sm border border-ulc-border bg-ulc-muted px-1.5 py-1 dark:border-ulc-dark-border dark:bg-ulc-dark-muted">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewZoom((z) => Math.max(75, z - 15))
                      }
                      aria-label="Thu nhỏ"
                      className="rounded p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[40px] text-center font-mono text-[11px] font-semibold text-ulc-text dark:text-ulc-dark-text">
                      {previewZoom}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewZoom((z) => Math.min(150, z + 15))
                      }
                      aria-label="Phóng to"
                      className="rounded p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={closePreviewModal}
                  aria-label="Đóng trình xem trước"
                  className="rounded-ulc-sm p-1.5 text-ulc-secondary hover:bg-ulc-muted hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:bg-ulc-dark-muted dark:hover:text-ulc-dark-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Thanh chú thích xem trước bảo mật */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ulc-border bg-ulc-accent-soft/70 px-5 py-2 text-[11px] text-ulc-primary dark:border-ulc-dark-border dark:bg-ulc-dark-accent-soft/60 dark:text-ulc-dark-accent">
              <div className="flex items-center gap-2 font-medium">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Chế độ xem trước bảo mật: Ẩn đường dẫn tệp gốc, hạn chế sao chép/chuột phải và gắn dấu định danh người xem.
                </span>
              </div>
              <span className="font-mono font-semibold">
                {effectiveViewer.email}
              </span>
            </div>

            {securityWarning && (
              <div
                role="alert"
                className="flex items-center gap-2 border-b border-ulc-warning/35 bg-ulc-warning-bg px-5 py-2 text-xs font-medium text-ulc-warning dark:border-ulc-dark-warning/35 dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{securityWarning}</span>
              </div>
            )}

            {/* Khung nội dung xem trước (chặn chuột phải, copy, drag & phủ watermark) */}
            <div
              onContextMenu={(event) => {
                event.preventDefault()
                flashSecurityWarning(
                  'Chuột phải bị vô hiệu hóa trong chế độ xem trước bảo mật.',
                )
              }}
              onCopy={(event) => {
                event.preventDefault()
                flashSecurityWarning(
                  'Sao chép nội dung bị hạn chế trong chế độ xem trước bảo mật.',
                )
              }}
              onDragStart={(event) => event.preventDefault()}
              className="relative flex-1 select-none overflow-auto bg-ulc-muted/80 p-4 dark:bg-ulc-dark-bg/85 sm:p-6"
            >
              {previewLoading ? (
                <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 text-ulc-secondary dark:text-ulc-dark-secondary">
                  <Loader2 className="h-7 w-7 animate-spin text-ulc-primary dark:text-ulc-dark-accent" />
                  <p className="text-sm font-medium">
                    Đang tải luồng xem trước bảo mật...
                  </p>
                </div>
              ) : previewError ? (
                <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-center">
                  <AlertCircle className="h-7 w-7 text-ulc-danger dark:text-ulc-dark-danger" />
                  <p className="max-w-md text-sm font-medium text-ulc-danger dark:text-ulc-dark-danger">
                    {previewError}
                  </p>
                </div>
              ) : (
                <div className="relative mx-auto min-h-[380px] max-w-3xl overflow-hidden rounded-ulc-md border border-ulc-border bg-ulc-surface shadow-sm dark:border-ulc-dark-border dark:bg-ulc-dark-surface">
                  {/* Nội dung PDF thật từ Blob stream */}
                  {previewContent?.kind === 'pdf' && previewContent?.blobUrl ? (
                    <iframe
                      title={`Xem trước ${previewDoc.title || previewDoc.fileName}`}
                      src={`${previewContent.blobUrl}#toolbar=0&navpanes=0&scrollbar=1`}
                      className="h-[520px] w-full border-0"
                    />
                  ) : previewContent?.kind === 'image' &&
                    previewContent?.blobUrl ? (
                    <div className="flex min-h-[380px] overflow-auto p-4">
                      <img
                        src={previewContent.blobUrl}
                        alt={previewDoc.title || previewDoc.fileName}
                        draggable={false}
                        style={{
                          width: `${previewZoom}%`,
                          maxWidth: 'none',
                        }}
                        className="pointer-events-none m-auto shrink-0 select-none rounded-ulc-sm object-contain transition-all duration-150"
                      />
                    </div>
                  ) : currentPreviewPage ? (
                    <article
                      style={{
                        fontSize: `${Math.round((14 * previewZoom) / 100)}px`,
                      }}
                      className="flex min-h-[420px] flex-col justify-between gap-6 p-6 sm:p-8"
                    >
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center justify-between border-b border-ulc-border pb-3 dark:border-ulc-dark-border">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
                            StudyConnect Secure Reader · {room?.subject}
                          </span>
                          <span className="font-mono text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                            Trang {currentPreviewPage.pageNumber}/{activePreviewPages.length}
                          </span>
                        </div>

                        <h3 className="text-lg font-bold leading-snug text-ulc-text dark:text-ulc-dark-text">
                          {currentPreviewPage.heading}
                        </h3>

                        <ul className="flex list-disc flex-col gap-2.5 pl-5 leading-relaxed text-ulc-text dark:text-ulc-dark-text">
                          {(currentPreviewPage.bullets || []).map(
                            (bulletText, idx) => (
                              <li key={idx}>{bulletText}</li>
                            ),
                          )}
                        </ul>
                      </div>

                      {currentPreviewPage.note && (
                        <div className="rounded-ulc-sm border border-ulc-border bg-ulc-muted/70 px-3.5 py-2.5 text-xs text-ulc-secondary dark:border-ulc-dark-border dark:bg-ulc-dark-muted/70 dark:text-ulc-dark-secondary">
                          {currentPreviewPage.note}
                        </div>
                      )}
                    </article>
                  ) : (
                    <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 p-8 text-center text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
                      <FileText className="h-8 w-8" />
                      <p>Không có dữ liệu trang xem trước cho tệp này.</p>
                    </div>
                  )}

                  {/* Lớp Watermark chéo phủ toàn khung xem trước (AC-08) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 grid grid-cols-2 gap-6 overflow-hidden p-4 sm:grid-cols-3"
                  >
                    {WATERMARK_CELLS.map((cell) => (
                      <div
                        key={cell}
                        className="flex -rotate-[24deg] select-none flex-col items-center justify-center text-center opacity-[0.16] dark:opacity-[0.2]"
                      >
                        <span className="text-xs font-bold tracking-wide text-ulc-primary dark:text-ulc-dark-accent">
                          {effectiveViewer.fullName}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-ulc-text dark:text-ulc-dark-text">
                          {effectiveViewer.email}
                        </span>
                        <span className="text-[9px] text-ulc-secondary dark:text-ulc-dark-secondary">
                          Chỉ xem trước · {previewOpenedAt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Điều hướng trang nếu tài liệu có nhiều trang */}
              {activePreviewPages.length > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPageIndex((idx) => Math.max(0, idx - 1))
                    }
                    disabled={previewPageIndex === 0}
                    className={outlineNeutralBtnClass}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Trang trước</span>
                  </button>
                  <span className="px-2 font-mono text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                    {previewPageIndex + 1} / {activePreviewPages.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPageIndex((idx) =>
                        Math.min(activePreviewPages.length - 1, idx + 1),
                      )
                    }
                    disabled={previewPageIndex >= activePreviewPages.length - 1}
                    className={outlineNeutralBtnClass}
                  >
                    <span>Trang sau</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Footer trình xem trước — Không hiển thị nút tải cho người chưa được duyệt (AC-08) */}
            <div className="flex flex-col justify-between gap-3 border-t border-ulc-border px-5 py-3.5 dark:border-ulc-dark-border sm:flex-row sm:items-center">
              <div className="flex items-center gap-2 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                <ShieldCheck className="h-4 w-4 shrink-0 text-ulc-primary dark:text-ulc-dark-accent" />
                <span>
                  Watermark đang gắn cho{' '}
                  <strong className="text-ulc-text dark:text-ulc-dark-text">
                    {effectiveViewer.fullName}
                  </strong>{' '}
                  ({effectiveViewer.email})
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {previewCanDownload ? (
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(previewDoc)}
                    disabled={Boolean(busyKey)}
                    className={outlineSuccessBtnClass}
                  >
                    {busyKey === `download-${previewDoc.fileId}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>Tải tệp gốc</span>
                  </button>
                ) : previewCanRequest ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRequestTargetDoc(previewDoc)
                      setRequestReason('')
                      setRequestModalError('')
                    }}
                    className="ulc-btn-primary py-2 text-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Gửi yêu cầu tải</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-warning-bg px-3 py-1 text-xs font-semibold text-ulc-warning dark:bg-ulc-dark-warning-bg dark:text-ulc-dark-warning">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Đang chờ phê duyệt quyền tải</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={closePreviewModal}
                  className={outlineNeutralBtnClass}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: GỬI YÊU CẦU TẢI ==================== */}
      {requestTargetDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-download-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.5)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.76)]"
          onClick={() => {
            if (busyKey !== 'request') setRequestTargetDoc(null)
          }}
        >
          <div
            className="w-full max-w-md rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="request-download-modal-title"
              className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text"
            >
              Gửi yêu cầu tải tài liệu gốc
            </h2>
            <p className="mt-1.5 text-xs leading-[18px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Tài liệu:{' '}
              <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                {requestTargetDoc.title || requestTargetDoc.fileName}
              </strong>{' '}
              (Chủ sở hữu: {requestTargetDoc.ownerName}).
            </p>

            <form
              onSubmit={handleSubmitDownloadRequest}
              className="mt-4 flex flex-col gap-3.5"
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="download-request-reason"
                  className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text"
                >
                  Lý do xin tải (không bắt buộc)
                </label>
                <textarea
                  id="download-request-reason"
                  rows={3}
                  maxLength={300}
                  value={requestReason}
                  onChange={(event) => setRequestReason(event.target.value)}
                  placeholder="VD: Em cần tải về để in ôn tập trước buổi thảo luận cuối tuần..."
                  className="ulc-input resize-none py-2.5 text-xs"
                />
              </div>

              {requestModalError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-ulc-sm border border-ulc-danger/45 bg-ulc-danger-bg px-3 py-2 text-xs text-ulc-danger dark:border-ulc-dark-danger/45 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{requestModalError}</span>
                </div>
              )}

              <p className="text-[11px] leading-[16px] text-ulc-secondary dark:text-ulc-dark-secondary">
                Sau khi Chủ tài liệu hoặc Trưởng/Phó nhóm chấp thuận, nút <strong>Tải xuống</strong> sẽ xuất hiện ngay trên mục tài liệu này.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setRequestTargetDoc(null)}
                  disabled={busyKey === 'request'}
                  className={outlineNeutralBtnClass}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyKey)}
                  className="ulc-btn-primary py-2 text-xs"
                >
                  {busyKey === 'request' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Gửi yêu cầu</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: XÁC NHẬN XÓA MỀM (OPEN-01 / BR-11) ==================== */}
      {deleteTargetDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(17,29,53,0.45)] p-4 backdrop-blur-[1px] dark:bg-[rgba(5,9,18,0.72)]"
          onClick={() => {
            if (busyKey !== 'delete') setDeleteTargetDoc(null)
          }}
        >
          <div
            className="w-full max-w-[440px] rounded-ulc-lg border border-ulc-border bg-ulc-surface p-6 shadow-2xl dark:border-ulc-dark-border dark:bg-ulc-dark-surface"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 text-ulc-danger dark:text-ulc-dark-danger">
              <XCircle className="h-5 w-5 shrink-0" />
              <h2
                id="delete-doc-modal-title"
                className="text-lg font-bold leading-6 text-ulc-text dark:text-ulc-dark-text"
              >
                Xác nhận xóa tài liệu
              </h2>
            </div>

            <p className="mt-2.5 text-sm leading-[21px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Bạn có chắc chắn muốn xóa tài liệu{' '}
              <strong className="font-semibold text-ulc-text dark:text-ulc-dark-text">
                {deleteTargetDoc.title || deleteTargetDoc.fileName}
              </strong>
              ?
            </p>

            <p className="mt-2 rounded-ulc-sm bg-ulc-muted/80 px-3 py-2 text-xs leading-[18px] text-ulc-secondary dark:bg-ulc-dark-muted/80 dark:text-ulc-dark-secondary">
              Tài liệu sẽ bị ẩn ngay khỏi danh sách tài liệu của phòng học, đồng thời hệ thống vẫn lưu lại thông tin lịch sử phục vụ đối soát khi cần.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTargetDoc(null)}
                disabled={busyKey === 'delete'}
                className={outlineNeutralBtnClass}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(busyKey)}
                className={outlineDangerBtnClass}
              >
                {busyKey === 'delete' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Xác nhận xóa tài liệu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
