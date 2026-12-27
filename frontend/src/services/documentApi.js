import {
  API_BASE_URL,
  ApiError,
  USE_MOCK_API,
  clearAuthSession,
  getAuthSession,
} from './authApi'
import {
  MOCK_VIEWER_ROLES,
  mockCreateDownloadRequest,
  mockDecideDownloadRequest,
  mockDeleteRoomDocument,
  mockDownloadRoomDocument,
  mockFetchDocumentPreview,
  mockFetchRoomDocuments,
  mockResetRoomDocuments,
  mockRevokeMemberDocumentAccess,
  mockUploadRoomDocument,
  resolveMockViewer,
} from './documentMockApi'

// Re-export cờ Mock và enum vai trò giả lập để component kiểm tra đồng nhất
export { USE_MOCK_API, MOCK_VIEWER_ROLES }

// [NFR-SEC-03] Khớp giới hạn trong backend/app/middlewares/upload_security.py
export const MAX_DOCUMENT_SIZE_MB = 5
export const MAX_DOCUMENT_SIZE_BYTES = MAX_DOCUMENT_SIZE_MB * 1024 * 1024

// [OPEN-01 / BR-11] Thời hạn chủ sở hữu được phép xóa mềm tài liệu (24 giờ)
export const FILE_DELETE_WINDOW_HOURS = 24
export const FILE_DELETE_WINDOW_MS = FILE_DELETE_WINDOW_HOURS * 60 * 60 * 1000

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]

export const ALLOWED_MIME_BY_EXTENSION = {
  '.pdf': ['application/pdf'],
  '.docx': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
}

export const DOCUMENT_ACCEPT_ATTR =
  '.pdf,.docx,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg,image/webp'

export const DOWNLOAD_REQUEST_STATUS = {
  OWNER: 'Owner',
  NONE: 'None',
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
}

function getBaseUrl() {
  return (API_BASE_URL || 'http://localhost:8000').trim().replace(/\/+$/, '')
}

function createAuthRequiredError(
  message = 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập. Vui lòng đăng nhập lại.',
  errorCode = 'UNAUTHORIZED',
) {
  const err = new ApiError(message, { status: 401, errorCode })
  err.requiresAuth = true
  return err
}

function getAuthToken() {
  const session = getAuthSession?.()
  return session?.accessToken || session?.token || ''
}

function requireAuthToken() {
  const token = getAuthToken()
  if (!token) {
    throw createAuthRequiredError(
      'Vui lòng đăng nhập để truy cập kho tài liệu phòng học.',
      'AUTH_REQUIRED',
    )
  }
  return token
}

function buildAuthHeaders({ json = true, token } = {}) {
  const headers = { Accept: 'application/json' }
  if (json) {
    headers['Content-Type'] = 'application/json'
  }
  const activeToken = token || getAuthToken()
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`
  }
  return headers
}

function isSafePreviewUrl(rawUrl) {
  const value = String(rawUrl || '').trim()
  if (!value) return false
  return /^(https?:\/\/|blob:|\/(?!\/))/i.test(value)
}

function isSafeHttpUrl(rawUrl) {
  const value = String(rawUrl || '').trim()
  if (!value) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function extractFileNameFromDisposition(dispositionHeader) {
  if (!dispositionHeader) return ''

  // Ưu tiên định dạng RFC 5987: filename*=UTF-8''...
  const utf8Match = dispositionHeader.match(
    /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\n]+)/i,
  )
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''))
      const cleanName = decoded.replace(/[/\\]/g, '_').trim()
      if (cleanName) return cleanName
    } catch {
      // Fallback sang định dạng filename="..."
    }
  }

  const asciiMatch = dispositionHeader.match(
    /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\n]+)/i,
  )
  const rawName = (asciiMatch?.[1] || asciiMatch?.[2] || '').trim()
  return rawName.replace(/^"|"$/g, '').replace(/[/\\]/g, '_').trim()
}

export function getFileExtension(fileName = '') {
  const cleanName = String(fileName || '').trim()
  const dotIndex = cleanName.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === cleanName.length - 1) return ''
  return cleanName.slice(dotIndex).toLowerCase()
}

export function getDocumentKind(mimeType = '', fileName = '') {
  const normalizedMime = String(mimeType || '').toLowerCase()
  const ext = getFileExtension(fileName)

  if (normalizedMime === 'application/pdf' || ext === '.pdf') return 'pdf'
  if (
    normalizedMime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.docx'
  ) {
    return 'docx'
  }
  if (
    normalizedMime.startsWith('image/') ||
    ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)
  ) {
    return 'image'
  }
  return 'other'
}

export function formatFileSize(bytes = 0) {
  const safeBytes = Math.max(0, Number(bytes) || 0)
  if (safeBytes < 1024) return `${safeBytes} B`
  if (safeBytes < 1024 * 1024) return `${(safeBytes / 1024).toFixed(1)} KB`
  return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * [FR-FILE-01 / NFR-SEC-03] Validate định dạng và dung lượng tệp ngay trên Frontend
 * trước khi gửi lên Backend API.
 */
export function validateDocumentFile(file) {
  if (!file) {
    return {
      valid: false,
      errorCode: 'FILE_REQUIRED',
      message: 'Vui lòng chọn một tệp tài liệu để tải lên.',
    }
  }

  const ext = getFileExtension(file.name)
  const allowedMimes = ALLOWED_MIME_BY_EXTENSION[ext]

  if (!allowedMimes) {
    return {
      valid: false,
      errorCode: 'INVALID_FILE_TYPE',
      message:
        'Định dạng tệp không được hỗ trợ. Chỉ chấp nhận .pdf, .docx và ảnh (.png, .jpg, .jpeg, .webp).',
    }
  }

  const normalizedMime = String(file.type || '')
    .split(';')[0]
    .trim()
    .toLowerCase()

  if (normalizedMime && !allowedMimes.includes(normalizedMime)) {
    return {
      valid: false,
      errorCode: 'INVALID_MIME_TYPE',
      message:
        'Loại nội dung (MIME type) của tệp không khớp với phần mở rộng cho phép.',
    }
  }

  if (file.size <= 0) {
    return {
      valid: false,
      errorCode: 'EMPTY_FILE',
      message: 'Tệp đang rỗng (0 byte), không thể tải lên.',
    }
  }

  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return {
      valid: false,
      errorCode: 'FILE_TOO_LARGE',
      message: `Tệp vượt quá dung lượng tối đa cho phép (${MAX_DOCUMENT_SIZE_MB}MB — NFR-SEC-03).`,
    }
  }

  return {
    valid: true,
    extension: ext,
    mimeType: normalizedMime || allowedMimes[0],
    kind: getDocumentKind(normalizedMime || allowedMimes[0], file.name),
  }
}

/**
 * [OPEN-01 / BR-11 / FR-FILE-02] Đánh giá điều kiện xóa mềm tài liệu:
 * Chủ sở hữu chỉ được xóa trong vòng 24 giờ kể từ lúc tải lên VÀ chưa có ai được duyệt tải.
 */
export function evaluateDeleteEligibility(doc, viewerId, nowMs = Date.now()) {
  const isOwner = Boolean(
    doc &&
      (doc.myDownloadStatus === DOWNLOAD_REQUEST_STATUS.OWNER ||
        (viewerId && doc.ownerId === viewerId)),
  )

  const createdMs = doc?.createdAt ? new Date(doc.createdAt).getTime() : 0
  const ageMs =
    createdMs > 0 ? Math.max(0, nowMs - createdMs) : FILE_DELETE_WINDOW_MS + 1
  const remainingMs = Math.max(0, FILE_DELETE_WINDOW_MS - ageMs)
  const within24h = ageMs <= FILE_DELETE_WINDOW_MS

  const hasKnownApprovedCount = typeof doc?.approvedDownloadCount === 'number'
  const approvedCount = hasKnownApprovedCount ? doc.approvedDownloadCount : 0
  const hasApprovedDownloads = approvedCount > 0

  if (!isOwner) {
    return {
      canDelete: false,
      isOwner: false,
      within24h,
      remainingMs,
      approvedCount,
      reason: 'Chỉ chủ sở hữu tài liệu mới có quyền xóa.',
    }
  }

  if (!hasKnownApprovedCount && typeof doc?.canDelete === 'boolean') {
    const canDelete = doc.canDelete
    let reason = ''
    if (!canDelete) {
      reason = !within24h
        ? 'Không thể xóa: Đã quá thời hạn 24 giờ kể từ lúc tải lên (OPEN-01 / BR-11).'
        : 'Không thể xóa: Đã có thành viên được duyệt quyền tải hoặc đã hết hạn xóa (OPEN-01 / BR-11).'
    }
    return {
      canDelete,
      isOwner: true,
      within24h,
      remainingMs,
      approvedCount,
      reason,
    }
  }

  const canDelete = within24h && !hasApprovedDownloads
  let reason = ''
  if (!within24h && hasApprovedDownloads) {
    reason = `Không thể xóa: Đã quá 24 giờ kể từ lúc tải lên và đã có ${approvedCount} lượt duyệt tải (OPEN-01 / BR-11).`
  } else if (!within24h) {
    reason =
      'Không thể xóa: Đã quá thời hạn 24 giờ kể từ lúc tải lên (OPEN-01 / BR-11).'
  } else if (hasApprovedDownloads) {
    reason = `Không thể xóa: Đã có ${approvedCount} thành viên được duyệt quyền tải tài liệu này (OPEN-01 / BR-11).`
  }

  return {
    canDelete,
    isOwner: true,
    within24h,
    remainingMs,
    approvedCount,
    reason,
  }
}

export function formatRemainingHours(remainingMs) {
  const totalMinutes = Math.max(0, Math.floor(remainingMs / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours <= 0) return `${minutes} phút`
  return `${hours} giờ ${minutes} phút`
}

/**
 * Xác định danh tính & vai trò người xem hiện tại.
 * - Khi VITE_USE_MOCK_API !== 'true': tuyệt đối không tạo user giả và bỏ qua mockRole.
 * - Chỉ hỗ trợ giả lập vai trò khi VITE_USE_MOCK_API === 'true'.
 */
export function resolveEffectiveViewer({
  mockRole = MOCK_VIEWER_ROLES.ACTUAL,
  currentUser,
  room,
  isMember = false,
}) {
  if (USE_MOCK_API) {
    return resolveMockViewer({ mockRole, currentUser, room, isMember })
  }

  if (!currentUser?.id) {
    return {
      id: '',
      fullName: '',
      email: '',
      groupRole: null,
      isAuthenticated: false,
      isMember: false,
      isSimulatedRole: false,
      roleLabel: 'Khách (chưa đăng nhập)',
    }
  }

  const matchedMember = (room?.members || []).find(
    (member) => member.id === currentUser.id,
  )
  const rawRole = String(matchedMember?.role || '')
  let groupRole = matchedMember?.groupRole || 'Member'
  let roleLabel = isMember ? 'Thành viên' : 'Chưa tham gia phòng'
  if (groupRole === 'Leader' || rawRole.includes('Trưởng nhóm')) {
    groupRole = 'Leader'
    roleLabel = 'Trưởng nhóm'
  } else if (groupRole === 'ViceLeader' || rawRole.includes('Phó nhóm')) {
    groupRole = 'ViceLeader'
    roleLabel = 'Phó nhóm'
  }

  return {
    id: currentUser.id,
    fullName: currentUser.fullName || 'Thành viên phòng',
    email: currentUser.email || '',
    groupRole,
    isAuthenticated: true,
    isMember: Boolean(isMember),
    isSimulatedRole: false,
    roleLabel,
  }
}

async function parseErrorResponse(response, fallbackMessage) {
  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  // [NFR-SEC-02] Xóa ngay JWT hết hạn khỏi localStorage để tránh vòng lặp redirect /login
  if (response.status === 401) {
    clearAuthSession()
    throw createAuthRequiredError(
      payload?.message ||
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
      payload?.errorCode || 'UNAUTHORIZED',
    )
  }

  const isUnmountedFastApiRoute =
    response.status === 404 &&
    !payload?.errorCode &&
    payload?.detail === 'Not Found'

  const detailMessage =
    Array.isArray(payload?.details) && payload.details.length > 0
      ? payload.details[0]?.message
      : typeof payload?.detail === 'string' && !isUnmountedFastApiRoute
        ? payload.detail
        : ''

  throw new ApiError(
    isUnmountedFastApiRoute
      ? 'API tài liệu phòng học (T-25) chưa khả dụng trên máy chủ Backend.'
      : detailMessage || payload?.message || fallbackMessage,
    {
      status: response.status,
      errorCode: isUnmountedFastApiRoute
        ? 'ROUTE_NOT_FOUND'
        : payload?.errorCode || `HTTP_${response.status}`,
    },
  )
}

async function requestDocumentApi(
  path,
  { method = 'GET', body, isFormData = false } = {},
) {
  const token = requireAuthToken()

  let response
  try {
    response = await fetch(`${getBaseUrl()}${path}`, {
      method,
      headers: buildAuthHeaders({
        json: !isFormData && body !== undefined,
        token,
      }),
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend. Vui lòng kiểm tra Backend đã chạy (cổng 8000) và cấu hình CORS.',
      { status: 0, errorCode: 'NETWORK_ERROR' },
    )
  }

  if (!response.ok) {
    await parseErrorResponse(
      response,
      'Yêu cầu tài liệu thất bại. Vui lòng thử lại.',
    )
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (payload?.success === false) {
    throw new ApiError(
      payload?.message || 'Yêu cầu tài liệu thất bại. Vui lòng thử lại.',
      {
        status: response.status,
        errorCode: payload?.errorCode || 'HTTP_ERROR',
      },
    )
  }

  return payload
}

function normalizeFileDto(raw = {}) {
  const fileId = raw.fileId || raw.file_id || raw.id
  const fileName = raw.fileName || raw.file_name || 'tai-lieu'
  return {
    fileId,
    groupId: raw.groupId || raw.group_id || '',
    title: raw.title || fileName,
    description: raw.description || '',
    fileName,
    mimeType: raw.mimeType || raw.mime_type || 'application/octet-stream',
    fileSizeBytes: Number(raw.fileSizeBytes ?? raw.file_size_bytes ?? 0),
    ownerId: raw.ownerId || raw.owner_id || '',
    ownerName: raw.ownerName || raw.owner_name || 'Thành viên nhóm',
    canDelete:
      typeof raw.canDelete === 'boolean'
        ? raw.canDelete
        : typeof raw.can_delete === 'boolean'
          ? raw.can_delete
          : undefined,
    myDownloadStatus:
      raw.myDownloadStatus ||
      raw.my_download_status ||
      DOWNLOAD_REQUEST_STATUS.NONE,
    approvedDownloadCount:
      typeof raw.approvedDownloadCount === 'number'
        ? raw.approvedDownloadCount
        : typeof raw.approved_download_count === 'number'
          ? raw.approved_download_count
          : undefined,
    pendingRequestCount:
      typeof raw.pendingRequestCount === 'number'
        ? raw.pendingRequestCount
        : typeof raw.pending_request_count === 'number'
          ? raw.pending_request_count
          : undefined,
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
  }
}

// [NFR-SEC-04] Không map hay hiển thị MSSV / email cá nhân của người xin tải
function normalizeDownloadRequestDto(raw = {}) {
  const fileName = raw.fileName || raw.file_name || 'Tài liệu'
  return {
    downloadReqId:
      raw.downloadReqId || raw.download_req_id || raw.id || `req-${Date.now()}`,
    groupId: raw.groupId || raw.group_id || '',
    fileId: raw.fileId || raw.file_id || '',
    fileName,
    fileTitle: raw.fileTitle || raw.file_title || fileName,
    ownerId: raw.ownerId || raw.owner_id || '',
    requesterId: raw.requesterId || raw.requester_id || '',
    requesterName:
      raw.requesterName || raw.requester_name || 'Thành viên nhóm',
    reason: raw.reason || '',
    status: raw.status || DOWNLOAD_REQUEST_STATUS.PENDING,
    decidedBy: raw.decidedBy || raw.decided_by || null,
    decidedByName: raw.decidedByName || raw.decided_by_name || null,
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    updatedAt:
      raw.updatedAt ||
      raw.updated_at ||
      raw.createdAt ||
      raw.created_at ||
      new Date().toISOString(),
  }
}

function triggerBrowserBlobDownload(blob, fileName) {
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = fileName || 'tai-lieu-studyconnect'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

function triggerBrowserUrlDownload(downloadUrl, fileName) {
  const anchor = document.createElement('a')
  anchor.href = downloadUrl
  anchor.rel = 'noopener noreferrer'
  anchor.target = '_blank'
  if (fileName) {
    anchor.download = fileName
  }
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
}

// =============================================================================
// PUBLIC API TÀI LIỆU PHÒNG HỌC (THẬT 100% KHI VITE_USE_MOCK_API !== 'true')
// =============================================================================

/**
 * GET /api/study-groups/{group_id}/files
 * & GET /api/study-groups/{group_id}/download-requests?scope=owned|requested
 */
export async function fetchRoomDocuments(groupId, options = {}) {
  if (USE_MOCK_API) {
    return mockFetchRoomDocuments(groupId, options, evaluateDeleteEligibility)
  }

  const encodedGroupId = encodeURIComponent(groupId)
  const filesRes = await requestDocumentApi(
    `/api/study-groups/${encodedGroupId}/files`,
  )
  const rawFiles = Array.isArray(filesRes?.data)
    ? filesRes.data
    : Array.isArray(filesRes?.data?.items)
      ? filesRes.data.items
      : []

  const [ownedRes, requestedRes] = await Promise.allSettled([
    requestDocumentApi(
      `/api/study-groups/${encodedGroupId}/download-requests?scope=owned`,
    ),
    requestDocumentApi(
      `/api/study-groups/${encodedGroupId}/download-requests?scope=requested`,
    ),
  ])

  // Không nuốt lỗi 401 từ các request phụ — xóa phiên & yêu cầu đăng nhập lại ngay
  for (const settled of [ownedRes, requestedRes]) {
    if (
      settled.status === 'rejected' &&
      (settled.reason?.status === 401 || settled.reason?.requiresAuth)
    ) {
      clearAuthSession()
      throw settled.reason
    }
  }

  const rawOwned =
    ownedRes.status === 'fulfilled'
      ? Array.isArray(ownedRes.value?.data)
        ? ownedRes.value.data
        : ownedRes.value?.data?.items || []
      : []

  const rawRequested =
    requestedRes.status === 'fulfilled'
      ? Array.isArray(requestedRes.value?.data)
        ? requestedRes.value.data
        : requestedRes.value?.data?.items || []
      : []

  return {
    success: true,
    isMockMode: false,
    data: {
      files: rawFiles.map(normalizeFileDto),
      reviewableRequests: rawOwned.map(normalizeDownloadRequestDto),
      myRequests: rawRequested.map(normalizeDownloadRequestDto),
    },
  }
}

/**
 * POST /api/study-groups/{group_id}/files (multipart/form-data)
 */
export async function uploadRoomDocument(
  groupId,
  { file, title = '', description = '' },
  options = {},
) {
  const validation = validateDocumentFile(file)
  if (!validation.valid) {
    throw new ApiError(validation.message, {
      status: validation.errorCode === 'FILE_TOO_LARGE' ? 413 : 400,
      errorCode: validation.errorCode,
    })
  }

  if (USE_MOCK_API) {
    return mockUploadRoomDocument(
      groupId,
      { file, title, description, validation },
      options,
    )
  }

  const formData = new FormData()
  formData.append('file', file)
  if (title.trim()) formData.append('title', title.trim())
  if (description.trim()) formData.append('description', description.trim())

  const payload = await requestDocumentApi(
    `/api/study-groups/${encodeURIComponent(groupId)}/files`,
    {
      method: 'POST',
      body: formData,
      isFormData: true,
    },
  )

  return {
    success: true,
    isMockMode: false,
    message: payload?.message || 'Đăng tải tài liệu thành công.',
    data: normalizeFileDto(payload?.data || {}),
  }
}

/**
 * GET /api/study-groups/{group_id}/files/{file_id}/preview
 * [FR-FILE-03 / BR-14 / AC-08] Trả về luồng xem trước bảo mật (binary inline hoặc signed preview URL ngắn hạn).
 */
export async function fetchDocumentPreview(groupId, fileId, options = {}) {
  if (USE_MOCK_API) {
    return mockFetchDocumentPreview(groupId, fileId, options)
  }

  const token = requireAuthToken()
  const { fallbackFileName = '', fallbackMimeType = '' } = options

  let response
  try {
    response = await fetch(
      `${getBaseUrl()}/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}/preview`,
      {
        method: 'GET',
        headers: buildAuthHeaders({ json: false, token }),
      },
    )
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend để mở trình xem trước bảo mật.',
      { status: 0, errorCode: 'NETWORK_ERROR' },
    )
  }

  if (!response.ok) {
    await parseErrorResponse(
      response,
      'Không thể mở trình xem trước bảo mật.',
    )
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('application/json')) {
    const json = await response.json()
    if (json?.success === false) {
      throw new ApiError(
        json?.message || 'Không thể mở trình xem trước bảo mật.',
        {
          status: response.status,
          errorCode: json?.errorCode || 'HTTP_ERROR',
        },
      )
    }
    const data = json?.data || {}
    const rawPreviewUrl =
      data.previewUrl ||
      data.preview_url ||
      data.signedUrl ||
      data.signed_url ||
      data.signedPreviewUrl ||
      data.signed_preview_url ||
      data.url ||
      ''
    const safePreviewUrl = isSafePreviewUrl(rawPreviewUrl)
      ? rawPreviewUrl.trim()
      : null

    return {
      success: true,
      isMockMode: false,
      data: {
        kind: getDocumentKind(
          data.mimeType || data.mime_type || fallbackMimeType,
          data.fileName || data.file_name || fallbackFileName,
        ),
        blobUrl: null,
        previewUrl: safePreviewUrl,
        previewPages: data.previewPages || data.preview_pages || null,
        previewText: data.previewText || data.preview_text || '',
        expiresAt: data.expiresAt || data.expires_at || null,
        revoke: () => {},
      },
    }
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  return {
    success: true,
    isMockMode: false,
    data: {
      kind: getDocumentKind(
        blob.type || contentType || fallbackMimeType,
        fallbackFileName,
      ),
      blobUrl: objectUrl,
      previewUrl: null,
      previewPages: null,
      previewText: '',
      expiresAt: null,
      revoke: () => URL.revokeObjectURL(objectUrl),
    },
  }
}

/**
 * POST /api/study-groups/{group_id}/files/{file_id}/download-requests
 * [FR-FILE-04 / BR-14 / AC-08] Thành viên gửi yêu cầu xin tải tệp gốc tới chủ sở hữu.
 */
export async function createDownloadRequest(
  groupId,
  fileId,
  { reason = '' } = {},
  options = {},
) {
  if (USE_MOCK_API) {
    return mockCreateDownloadRequest(groupId, fileId, { reason }, options)
  }

  const trimmedReason = String(reason || '').trim()
  const payload = await requestDocumentApi(
    `/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}/download-requests`,
    {
      method: 'POST',
      body: trimmedReason ? { reason: trimmedReason } : {},
    },
  )

  return {
    success: true,
    isMockMode: false,
    message:
      payload?.message || 'Đã gửi yêu cầu tải tài liệu tới chủ sở hữu.',
    data: normalizeDownloadRequestDto(payload?.data || {}),
  }
}

/**
 * PATCH /api/study-groups/{group_id}/download-requests/{download_req_id}
 * [FR-FILE-05 / BR-14] Chủ sở hữu tệp duyệt, từ chối hoặc thu hồi quyền tải.
 */
export async function decideDownloadRequest(
  groupId,
  downloadReqId,
  { status },
  options = {},
) {
  const allowedStatuses = [
    DOWNLOAD_REQUEST_STATUS.APPROVED,
    DOWNLOAD_REQUEST_STATUS.REJECTED,
    DOWNLOAD_REQUEST_STATUS.REVOKED,
  ]

  if (!allowedStatuses.includes(status)) {
    throw new ApiError('Trạng thái phê duyệt không hợp lệ.', {
      status: 400,
      errorCode: 'INVALID_DOWNLOAD_STATUS',
    })
  }

  if (USE_MOCK_API) {
    return mockDecideDownloadRequest(groupId, downloadReqId, { status }, options)
  }

  const payload = await requestDocumentApi(
    `/api/study-groups/${encodeURIComponent(groupId)}/download-requests/${encodeURIComponent(downloadReqId)}`,
    {
      method: 'PATCH',
      body: { status },
    },
  )

  return {
    success: true,
    isMockMode: false,
    message: payload?.message || 'Đã cập nhật quyết định yêu cầu tải.',
    data: normalizeDownloadRequestDto(payload?.data || {}),
  }
}

/**
 * GET /api/study-groups/{group_id}/files/{file_id}/download
 * [FR-FILE-06..07 / AC-08 / OPEN-05] Tải tệp gốc có kiểm soát quyền.
 */
export async function downloadRoomDocument(groupId, fileId, options = {}) {
  if (USE_MOCK_API) {
    return mockDownloadRoomDocument(
      groupId,
      fileId,
      options,
      triggerBrowserBlobDownload,
    )
  }

  const token = requireAuthToken()
  const { fallbackFileName = 'tai-lieu' } = options

  let response
  try {
    response = await fetch(
      `${getBaseUrl()}/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}/download`,
      {
        method: 'GET',
        headers: buildAuthHeaders({ json: false, token }),
      },
    )
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend để tải tài liệu xuống.',
      { status: 0, errorCode: 'NETWORK_ERROR' },
    )
  }

  if (!response.ok) {
    await parseErrorResponse(
      response,
      'Bạn chưa được cấp quyền tải tệp này.',
    )
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('application/json')) {
    const payload = await response.json()
    if (payload?.success === false) {
      throw new ApiError(
        payload?.message || 'Bạn chưa được cấp quyền tải tệp này.',
        {
          status: response.status,
          errorCode: payload?.errorCode || 'HTTP_ERROR',
        },
      )
    }

    const rawDownloadUrl =
      payload?.data?.downloadUrl ||
      payload?.data?.download_url ||
      payload?.data?.url ||
      payload?.downloadUrl ||
      payload?.download_url ||
      ''
    const trimmedUrl = String(rawDownloadUrl || '').trim()

    if (!isSafeHttpUrl(trimmedUrl)) {
      throw new ApiError(
        'Liên kết tải tài liệu từ máy chủ không hợp lệ hoặc không an toàn.',
        { status: 502, errorCode: 'INVALID_DOWNLOAD_URL' },
      )
    }

    const resolvedName =
      payload?.data?.fileName || payload?.data?.file_name || fallbackFileName
    triggerBrowserUrlDownload(trimmedUrl, resolvedName)
    return {
      success: true,
      isMockMode: false,
      message: payload?.message || `Đang tải xuống "${resolvedName}".`,
    }
  }

  const dispositionName = extractFileNameFromDisposition(
    response.headers.get('content-disposition'),
  )
  const resolvedFileName = dispositionName || fallbackFileName

  const blob = await response.blob()
  triggerBrowserBlobDownload(blob, resolvedFileName)
  return {
    success: true,
    isMockMode: false,
    message: `Đang tải xuống "${resolvedFileName}".`,
  }
}

/**
 * DELETE /api/study-groups/{group_id}/files/{file_id}
 * [OPEN-01 / BR-11 / FR-FILE-02] Xóa mềm tài liệu có điều kiện (chủ sở hữu, ≤ 24h, chưa có lượt duyệt tải).
 */
export async function deleteRoomDocument(groupId, fileId, options = {}) {
  if (USE_MOCK_API) {
    return mockDeleteRoomDocument(
      groupId,
      fileId,
      options,
      evaluateDeleteEligibility,
    )
  }

  const payload = await requestDocumentApi(
    `/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}`,
    { method: 'DELETE' },
  )

  return {
    success: true,
    isMockMode: false,
    message: payload?.message || 'Đã xóa mềm tài liệu thành công.',
  }
}

/**
 * [OPEN-05 / FR-FILE-07] Thu hồi quyền tải trong bộ nhớ giả lập khi rời phòng.
 * CHỈ hoạt động khi VITE_USE_MOCK_API === 'true'; ở chế độ API thật Backend xử lý trong POST /leave.
 */
export function revokeMemberDocumentAccess(groupId, userId) {
  if (!USE_MOCK_API) return
  mockRevokeMemberDocumentAccess(groupId, userId)
}

/**
 * Đặt lại dữ liệu tài liệu mẫu về trạng thái ban đầu (CHỈ dùng khi VITE_USE_MOCK_API === 'true').
 */
export async function resetMockRoomDocuments(groupId, room, currentUser) {
  if (!USE_MOCK_API) {
    throw new ApiError(
      'Công cụ đặt lại dữ liệu mẫu chỉ khả dụng ở chế độ Mock (VITE_USE_MOCK_API=true).',
      { status: 400, errorCode: 'MOCK_ONLY' },
    )
  }
  return mockResetRoomDocuments(groupId, room, currentUser)
}
