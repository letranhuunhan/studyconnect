import { API_BASE_URL, ApiError, USE_MOCK_API, getAuthSession } from './authApi'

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

export const MOCK_VIEWER_ROLES = {
  ACTUAL: 'actual',
  LEADER_OWNER: 'leader_owner',
  VICE_LEADER: 'vice_leader',
  MEMBER: 'member',
  LEFT_MEMBER: 'left_member',
}

const DOCUMENTS_STORAGE_KEY = 'studyconnect_room_documents_v1'
const MAX_PERSISTED_DATA_URL_BYTES = 250 * 1024
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Lưu trữ Blob tệp thật trong phiên trình duyệt cho các file mới upload ở chế độ mock
// để hỗ trợ xem trước / tải xuống mà không vượt hạn mức localStorage.
const sessionFileBlobs = new Map()

const mockDelay = (ms = 140) => new Promise((resolve) => setTimeout(resolve, ms))

function isUuid(value) {
  return UUID_REGEX.test(String(value || '').trim())
}

function getBaseUrl() {
  return (API_BASE_URL || 'http://localhost:8000').trim().replace(/\/+$/, '')
}

function getAuthToken() {
  const session = getAuthSession?.()
  return session?.accessToken || session?.token || ''
}

function buildAuthHeaders({ json = true } = {}) {
  const headers = { Accept: 'application/json' }
  if (json) {
    headers['Content-Type'] = 'application/json'
  }
  const token = getAuthToken()
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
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
  const ageMs = createdMs > 0 ? Math.max(0, nowMs - createdMs) : FILE_DELETE_WINDOW_MS + 1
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

function getRoomPersonas(roomId, room, currentUser) {
  const members = Array.isArray(room?.members) ? room.members : []
  const leaderMember =
    members.find((m) => String(m.role || '').includes('Trưởng nhóm')) ||
    members[0]
  const viceMember =
    members.find((m) => String(m.role || '').includes('Phó nhóm')) ||
    members[1]
  const otherMember =
    members.find(
      (m) =>
        m.id !== leaderMember?.id &&
        m.id !== viceMember?.id &&
        m.id !== currentUser?.id,
    ) || null

  const leader = {
    id: leaderMember?.id || `${roomId}-leader`,
    fullName: leaderMember?.fullName || room?.leaderName || 'Nguyễn Minh Khoa',
    studentId: leaderMember?.studentId || '21120011',
    email: `${leaderMember?.studentId || '21120011'}@student.hcmus.edu.vn`,
    groupRole: 'Leader',
  }

  const viceLeader = {
    id: viceMember?.id || `${roomId}-member-1`,
    fullName: viceMember?.fullName || 'Nguyễn Minh Khôi',
    studentId: viceMember?.studentId || '22120042',
    email: `${viceMember?.studentId || '22120042'}@student.hcmus.edu.vn`,
    groupRole: 'ViceLeader',
  }

  const member = {
    id: currentUser?.id || 'student-current',
    fullName: currentUser?.fullName || 'Sinh viên HCMUS',
    studentId: currentUser?.studentId || '22120108',
    email: currentUser?.email || '22120108@student.hcmus.edu.vn',
    groupRole: 'Member',
  }

  const peer = {
    id: otherMember?.id || `${roomId}-member-2`,
    fullName: otherMember?.fullName || 'Trần Thị Mai Anh',
    studentId: otherMember?.studentId || '22120088',
    email: `${otherMember?.studentId || '22120088'}@student.hcmus.edu.vn`,
    groupRole: 'Member',
  }

  return { leader, viceLeader, member, peer }
}

/**
 * Xác định danh tính & vai trò đang hiệu lực (hỗ trợ bộ giả lập vai trò cho Reviewer TV-08
 * khi chạy chế độ mock/fallback).
 */
export function resolveEffectiveViewer({
  mockRole = MOCK_VIEWER_ROLES.ACTUAL,
  currentUser,
  room,
  isMember = false,
}) {
  const roomId = room?.id || 'room-001'
  const personas = getRoomPersonas(roomId, room, currentUser)

  if (mockRole === MOCK_VIEWER_ROLES.LEADER_OWNER) {
    return {
      ...personas.leader,
      isMember: true,
      isLeaderOrVice: true,
      isSimulatedRole: true,
      roleLabel: 'Trưởng nhóm / Chủ tài liệu',
    }
  }

  if (mockRole === MOCK_VIEWER_ROLES.VICE_LEADER) {
    return {
      ...personas.viceLeader,
      isMember: true,
      isLeaderOrVice: true,
      isSimulatedRole: true,
      roleLabel: 'Phó nhóm',
    }
  }

  if (mockRole === MOCK_VIEWER_ROLES.MEMBER) {
    return {
      ...personas.member,
      isMember: true,
      isLeaderOrVice: false,
      isSimulatedRole: true,
      roleLabel: 'Thành viên thường',
    }
  }

  if (mockRole === MOCK_VIEWER_ROLES.LEFT_MEMBER) {
    return {
      ...personas.member,
      isMember: false,
      isLeaderOrVice: false,
      isSimulatedRole: true,
      roleLabel: 'Đã rời phòng (OPEN-05)',
    }
  }

  const matchedMember = (room?.members || []).find(
    (m) => m.id === personas.member.id,
  )
  const rawRole = String(matchedMember?.role || '')
  let groupRole = 'Member'
  let roleLabel = isMember ? 'Thành viên' : 'Chưa tham gia phòng'
  if (rawRole.includes('Trưởng nhóm')) {
    groupRole = 'Leader'
    roleLabel = 'Trưởng nhóm'
  } else if (rawRole.includes('Phó nhóm')) {
    groupRole = 'ViceLeader'
    roleLabel = 'Phó nhóm'
  }

  return {
    ...personas.member,
    groupRole,
    isMember: Boolean(isMember),
    isLeaderOrVice:
      Boolean(isMember) &&
      (groupRole === 'Leader' || groupRole === 'ViceLeader'),
    isSimulatedRole: false,
    roleLabel,
  }
}

function buildMockDiagramDataUrl(subjectTitle) {
  const safeSubject = String(subjectTitle || 'Học phần nhóm')
    .replace(/[<>&"]/g, '')
    .slice(0, 42)

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#F5F7FB"/>
        <stop offset="100%" stop-color="#EAF0FF"/>
      </linearGradient>
    </defs>
    <rect width="960" height="600" fill="url(#bg)"/>
    <rect x="40" y="36" width="880" height="528" rx="18" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="2"/>
    <rect x="40" y="36" width="880" height="66" rx="18" fill="#11359A"/>
    <rect x="40" y="84" width="880" height="18" fill="#11359A"/>
    <text x="72" y="76" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="700" fill="#FFFFFF">Sơ đồ hệ thống kiến thức — ${safeSubject}</text>
    <rect x="370" y="138" width="220" height="58" rx="12" fill="#EAF0FF" stroke="#11359A" stroke-width="2"/>
    <text x="480" y="173" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" fill="#11359A">Chủ đề trọng tâm</text>
    <line x1="480" y1="196" x2="210" y2="270" stroke="#4D5D76" stroke-width="2.5"/>
    <line x1="480" y1="196" x2="480" y2="270" stroke="#4D5D76" stroke-width="2.5"/>
    <line x1="480" y1="196" x2="750" y2="270" stroke="#4D5D76" stroke-width="2.5"/>
    <rect x="96" y="270" width="228" height="92" rx="12" fill="#E7F6EF" stroke="#166148" stroke-width="1.8"/>
    <text x="210" y="304" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="700" fill="#166148">1. Lý thuyết nền tảng</text>
    <text x="210" y="330" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111D35">Định nghĩa · Tính chất · Độ phức tạp</text>
    <rect x="366" y="270" width="228" height="92" rx="12" fill="#FFF2D9" stroke="#754800" stroke-width="1.8"/>
    <text x="480" y="304" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="700" fill="#754800">2. Thuật toán &amp; Mô hình</text>
    <text x="480" y="330" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111D35">Phân tích từng bước · Case biên</text>
    <rect x="636" y="270" width="228" height="92" rx="12" fill="#EAF0FF" stroke="#11359A" stroke-width="1.8"/>
    <text x="750" y="304" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="700" fill="#11359A">3. Đề thi &amp; Bài tập</text>
    <text x="750" y="330" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" fill="#111D35">Tổng hợp 3 năm · Chấm chéo nhóm</text>
    <rect x="96" y="408" width="768" height="114" rx="12" fill="#F5F7FB" stroke="#DCE3EE" stroke-width="1.5"/>
    <text x="122" y="440" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="700" fill="#111D35">Ghi chú ôn tập nội bộ phòng học StudyConnect:</text>
    <text x="122" y="468" font-family="Inter, Arial, sans-serif" font-size="13" fill="#4D5D76">• Buổi 1: Ôn tập cấu trúc trọng tâm và phân tích độ phức tạp thời gian / không gian.</text>
    <text x="122" y="494" font-family="Inter, Arial, sans-serif" font-size="13" fill="#4D5D76">• Buổi 2: Giải trực tiếp 5 câu tự luận nâng cao và rà soát lỗi thường gặp trong bài thi.</text>
  </svg>`

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function createSeedRoomDocumentsState(roomId, room, currentUser) {
  const now = Date.now()
  const hourMs = 60 * 60 * 1000
  const subjectName = room?.subject || 'Học phần chuyên ngành'
  const { leader, viceLeader, member, peer } = getRoomPersonas(
    roomId,
    room,
    currentUser,
  )

  const files = [
    {
      fileId: `${roomId}-doc-1`,
      groupId: roomId,
      title: `Slide tổng hợp trọng tâm — ${subjectName}`,
      description:
        'Bản trình bày tóm tắt công thức, ví dụ minh họa và bài tập mẫu cho buổi ôn tập tuần này.',
      fileName: 'Slide_Trong_Tam_Chuong_04.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 1458200,
      ownerId: leader.id,
      ownerName: leader.fullName,
      isDeleted: false,
      deletedAt: null,
      createdAt: new Date(now - 2.5 * hourMs).toISOString(),
      previewPages: [
        {
          pageNumber: 1,
          heading: `Chương 4: Tổng quan & Phương pháp giải — ${subjectName}`,
          bullets: [
            'Mục tiêu buổi học: nắm vững cấu trúc bài toán, nhận diện trạng thái con và tối ưu độ phức tạp.',
            'Phân loại 3 dạng câu hỏi thường gặp trong đề thi cuối kỳ 3 năm gần nhất.',
            'Quy ước thảo luận nhóm: ghi chú thắc mắc trực tiếp trong khung chat trước buổi học 30 phút.',
          ],
          note: 'Tài liệu lưu hành nội bộ nhóm học — không phát tán URL bên ngoài.',
        },
        {
          pageNumber: 2,
          heading: 'Phần 2: Bài tập phân tích mẫu & Lời giải từng bước',
          bullets: [
            'Ví dụ 1: Xây dựng mô hình bài toán tối ưu trên tập dữ liệu N ≤ 10^5.',
            'Ví dụ 2: So sánh phương pháp tiếp cận trực tiếp O(N²) và tối ưu O(N log N).',
            'Checklist kiểm tra điều kiện biên trước khi nộp bài thực hành.',
          ],
          note: 'Sinh viên cần tải tệp gốc vui lòng gửi yêu cầu duyệt tải tới Chủ tài liệu.',
        },
      ],
    },
    {
      fileId: `${roomId}-doc-2`,
      groupId: roomId,
      title: `Đề cương ôn tập giữa kỳ — ${subjectName}`,
      description:
        'Danh mục câu hỏi lý thuyết, thang điểm tự đánh giá và tài liệu tham khảo chính thức (đã đăng quá 24 giờ).',
      fileName: 'De_cuong_on_tap_Giua_ky.docx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileSizeBytes: 642800,
      ownerId: leader.id,
      ownerName: leader.fullName,
      isDeleted: false,
      deletedAt: null,
      createdAt: new Date(now - 32 * hourMs).toISOString(),
      previewPages: [
        {
          pageNumber: 1,
          heading: `ĐỀ CƯƠNG ÔN TẬP GIỮA KỲ — ${subjectName.toUpperCase()}`,
          bullets: [
            'Phần A (40%): Câu hỏi trắc nghiệm khái niệm cốt lõi và đánh giá đúng/sai có giải thích.',
            'Phần B (40%): Bài tập tự luận vận dụng quy trình phân tích & chứng minh tính đúng đắn.',
            'Phần C (20%): Câu hỏi mở liên hệ thực tế và tối ưu hiệu năng hệ thống.',
          ],
          note: 'Tài liệu Word (.docx) được kết xuất sang khung xem trước bảo mật (AC-08).',
        },
        {
          pageNumber: 2,
          heading: 'Lịch trình phân công giải đề trong nhóm',
          bullets: [
            'Nhóm nhỏ 1: Phụ trách chương 1–2 và tổng hợp bảng tóm tắt định lý.',
            'Nhóm nhỏ 2: Phụ trách chương 3–4 và biên soạn đáp án chi tiết đề năm 2024–2025.',
            'Hạn hoàn thành bản nháp: 20:00 Chủ nhật tuần này.',
          ],
          note: 'Đã quá mốc 24 giờ kể từ lúc đăng tải — khóa xóa mềm theo quy định OPEN-01 / BR-11.',
        },
      ],
    },
    {
      fileId: `${roomId}-doc-3`,
      groupId: roomId,
      title: `Sơ đồ tư duy hệ thống kiến thức — ${subjectName}`,
      description:
        'Ảnh sơ đồ tổng quan các mảng kiến thức trọng tâm để in khổ A4 hoặc ôn nhanh trước giờ thi.',
      fileName: 'So_do_tu_duy_he_thong.png',
      mimeType: 'image/png',
      fileSizeBytes: 894300,
      ownerId: viceLeader.id,
      ownerName: viceLeader.fullName,
      isDeleted: false,
      deletedAt: null,
      createdAt: new Date(now - 10 * hourMs).toISOString(),
      inlineDataUrl: buildMockDiagramDataUrl(subjectName),
    },
    {
      fileId: `${roomId}-doc-4`,
      groupId: roomId,
      title: `Bộ đề thi tham khảo & Hướng dẫn chấm — ${subjectName}`,
      description:
        'Tuyển tập 4 đề thi các học kỳ gần đây kèm ghi chú các bẫy đề phổ biến.',
      fileName: 'Bo_de_thi_tham_khao_2025.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 2145600,
      ownerId: leader.id,
      ownerName: leader.fullName,
      isDeleted: false,
      deletedAt: null,
      createdAt: new Date(now - 5 * hourMs).toISOString(),
      previewPages: [
        {
          pageNumber: 1,
          heading: `Bộ đề thi tham khảo (HK1 2024–2025) — ${subjectName}`,
          bullets: [
            'Thời gian làm bài chuẩn: 90 phút — Không sử dụng tài liệu giấy.',
            'Câu 1 (2.5đ): Trình bày nguyên lý cốt lõi và minh họa bằng ví dụ cụ thể.',
            'Câu 2 (3.5đ): Thiết kế lời giải tối ưu và đánh giá độ phức tạp.',
            'Câu 3 (4.0đ): Phân tích tình huống thực tế và đề xuất phương án cải tiến.',
          ],
          note: 'Chế độ chỉ xem trước — cần Chủ tài liệu hoặc Trưởng/Phó nhóm duyệt để tải tệp gốc.',
        },
      ],
    },
  ]

  const downloadRequests = [
    {
      downloadReqId: `${roomId}-dlreq-1`,
      groupId: roomId,
      fileId: `${roomId}-doc-1`,
      fileName: files[0].fileName,
      fileTitle: files[0].title,
      ownerId: leader.id,
      requesterId: peer.id,
      requesterName: peer.fullName,
      requesterStudentId: peer.studentId,
      requesterEmail: peer.email,
      reason: 'Mình xin tải slide về máy tính bảng để ghi chú thêm trước buổi thảo luận tối mai.',
      status: DOWNLOAD_REQUEST_STATUS.PENDING,
      decidedBy: null,
      decidedByName: null,
      createdAt: new Date(now - 1.2 * hourMs).toISOString(),
      updatedAt: new Date(now - 1.2 * hourMs).toISOString(),
    },
    {
      downloadReqId: `${roomId}-dlreq-2`,
      groupId: roomId,
      fileId: `${roomId}-doc-2`,
      fileName: files[1].fileName,
      fileTitle: files[1].title,
      ownerId: leader.id,
      requesterId: member.id,
      requesterName: member.fullName,
      requesterStudentId: member.studentId,
      requesterEmail: member.email,
      reason: 'Xin tải bản Word để chỉnh sửa bổ sung phần bài tập.',
      status: DOWNLOAD_REQUEST_STATUS.REJECTED,
      decidedBy: leader.id,
      decidedByName: leader.fullName,
      createdAt: new Date(now - 14 * hourMs).toISOString(),
      updatedAt: new Date(now - 12 * hourMs).toISOString(),
    },
    {
      downloadReqId: `${roomId}-dlreq-3`,
      groupId: roomId,
      fileId: `${roomId}-doc-3`,
      fileName: files[2].fileName,
      fileTitle: files[2].title,
      ownerId: viceLeader.id,
      requesterId: member.id,
      requesterName: member.fullName,
      requesterStudentId: member.studentId,
      requesterEmail: member.email,
      reason: 'Xin tải ảnh sơ đồ để in ôn tập cùng nhóm nhỏ.',
      status: DOWNLOAD_REQUEST_STATUS.APPROVED,
      decidedBy: viceLeader.id,
      decidedByName: viceLeader.fullName,
      createdAt: new Date(now - 6 * hourMs).toISOString(),
      updatedAt: new Date(now - 5.5 * hourMs).toISOString(),
    },
    {
      downloadReqId: `${roomId}-dlreq-4`,
      groupId: roomId,
      fileId: `${roomId}-doc-4`,
      fileName: files[3].fileName,
      fileTitle: files[3].title,
      ownerId: leader.id,
      requesterId: member.id,
      requesterName: member.fullName,
      requesterStudentId: member.studentId,
      requesterEmail: member.email,
      reason: 'Mình cần in bộ đề mẫu để bấm giờ làm thử 90 phút.',
      status: DOWNLOAD_REQUEST_STATUS.PENDING,
      decidedBy: null,
      decidedByName: null,
      createdAt: new Date(now - 0.8 * hourMs).toISOString(),
      updatedAt: new Date(now - 0.8 * hourMs).toISOString(),
    },
  ]

  return { files, downloadRequests }
}

function readAllMockStore() {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(DOCUMENTS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeAllMockStore(store) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(DOCUMENTS_STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Nếu vượt hạn mức localStorage (vd. có inlineDataUrl lớn), lọc bớt dataUrl và lưu lại metadata
    const compactStore = {}
    Object.entries(store).forEach(([key, roomState]) => {
      compactStore[key] = {
        ...roomState,
        files: (roomState?.files || []).map((item) => ({
          ...item,
          inlineDataUrl:
            item.inlineDataUrl && item.inlineDataUrl.length < 30000
              ? item.inlineDataUrl
              : undefined,
        })),
      }
    })
    try {
      window.localStorage.setItem(
        DOCUMENTS_STORAGE_KEY,
        JSON.stringify(compactStore),
      )
    } catch {
      // Bỏ qua khi trình duyệt chặn storage trong chế độ ẩn danh nghiêm ngặt
    }
  }
}

function getOrCreateRoomMockState(roomId, room, currentUser) {
  const store = readAllMockStore()
  if (
    store[roomId] &&
    Array.isArray(store[roomId].files) &&
    Array.isArray(store[roomId].downloadRequests)
  ) {
    return store[roomId]
  }
  const seeded = createSeedRoomDocumentsState(roomId, room, currentUser)
  store[roomId] = seeded
  writeAllMockStore(store)
  return seeded
}

function saveRoomMockState(roomId, nextRoomState) {
  const store = readAllMockStore()
  store[roomId] = nextRoomState
  writeAllMockStore(store)
}

function shouldFallbackToMock(error) {
  if (!error) return false
  if (error.status === 0 || error.errorCode === 'NETWORK_ERROR') return true
  if (error.status === 405 || error.status === 501) return true
  // FastAPI trả 404 {"detail": "Not Found"} không kèm errorCode nghiệp vụ khi route T-25 chưa được mount
  if (error.status === 404 && error.errorCode === 'ROUTE_NOT_FOUND') return true
  return false
}

async function requestDocumentApi(path, { method = 'GET', body, isFormData = false } = {}) {
  let response
  try {
    response = await fetch(`${getBaseUrl()}${path}`, {
      method,
      headers: buildAuthHeaders({ json: !isFormData && body !== undefined }),
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(
      'Không thể kết nối tới máy chủ Backend (cổng 8000).',
      { status: 0, errorCode: 'NETWORK_ERROR' },
    )
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok || payload?.success === false) {
    const isUnmountedFastApiRoute =
      response.status === 404 &&
      !payload?.errorCode &&
      payload?.detail === 'Not Found'

    throw new ApiError(
      payload?.message ||
        (typeof payload?.detail === 'string' ? payload.detail : '') ||
        'Yêu cầu tài liệu thất bại. Vui lòng thử lại.',
      {
        status: response.status,
        errorCode: isUnmountedFastApiRoute
          ? 'ROUTE_NOT_FOUND'
          : payload?.errorCode || 'HTTP_ERROR',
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
        : undefined,
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
  }
}

function normalizeDownloadRequestDto(raw = {}) {
  return {
    downloadReqId:
      raw.downloadReqId || raw.download_req_id || raw.id || `req-${Date.now()}`,
    groupId: raw.groupId || raw.group_id || '',
    fileId: raw.fileId || raw.file_id || '',
    fileName: raw.fileName || raw.file_name || 'Tài liệu',
    fileTitle: raw.fileTitle || raw.file_title || raw.fileName || raw.file_name || 'Tài liệu',
    ownerId: raw.ownerId || raw.owner_id || '',
    requesterId: raw.requesterId || raw.requester_id || '',
    requesterName:
      raw.requesterName || raw.requester_name || 'Thành viên nhóm',
    requesterStudentId:
      raw.requesterStudentId || raw.requester_student_id || '',
    requesterEmail: raw.requesterEmail || raw.requester_email || '',
    reason: raw.reason || '',
    status: raw.status || DOWNLOAD_REQUEST_STATUS.PENDING,
    decidedBy: raw.decidedBy || raw.decided_by || null,
    decidedByName: raw.decidedByName || raw.decided_by_name || null,
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.updated_at || raw.createdAt || new Date().toISOString(),
  }
}

function buildMockViewPayload(roomState, viewer) {
  const activeFiles = (roomState.files || []).filter((item) => !item.isDeleted)
  const activeFileIds = new Set(activeFiles.map((item) => item.fileId))
  const requests = (roomState.downloadRequests || []).filter((req) =>
    activeFileIds.has(req.fileId),
  )

  const decoratedFiles = activeFiles
    .map((file) => {
      const fileRequests = requests.filter((req) => req.fileId === file.fileId)
      const approvedDownloadCount = fileRequests.filter(
        (req) => req.status === DOWNLOAD_REQUEST_STATUS.APPROVED,
      ).length
      const pendingRequestCount = fileRequests.filter(
        (req) => req.status === DOWNLOAD_REQUEST_STATUS.PENDING,
      ).length

      const isOwner = file.ownerId === viewer.id
      let myDownloadStatus = DOWNLOAD_REQUEST_STATUS.NONE

      if (isOwner) {
        myDownloadStatus = DOWNLOAD_REQUEST_STATUS.OWNER
      } else {
        const viewerRequests = fileRequests
          .filter((req) => req.requesterId === viewer.id)
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt).getTime() -
              new Date(a.updatedAt || a.createdAt).getTime(),
          )
        if (viewerRequests.length > 0) {
          myDownloadStatus = viewerRequests[0].status
        }
      }

      const baseDoc = {
        ...file,
        approvedDownloadCount,
        pendingRequestCount,
        myDownloadStatus,
      }
      const deleteCheck = evaluateDeleteEligibility(baseDoc, viewer.id)

      return {
        ...baseDoc,
        canDelete: deleteCheck.canDelete,
      }
    })
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )

  // Chủ tài liệu thấy yêu cầu cho tệp của mình; Trưởng nhóm / Phó nhóm thấy yêu cầu tải trong phòng
  const reviewableRequests = requests
    .filter(
      (req) =>
        req.ownerId === viewer.id ||
        (viewer.isLeaderOrVice && req.requesterId !== viewer.id),
    )
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )

  const myRequests = requests
    .filter((req) => req.requesterId === viewer.id)
    .sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime(),
    )

  return {
    files: decoratedFiles,
    reviewableRequests,
    myRequests,
  }
}

function shouldRunMockFirst(groupId, forceMock = false) {
  return Boolean(USE_MOCK_API || forceMock || !isUuid(groupId))
}

/**
 * GET /api/study-groups/{group_id}/files
 * & GET /api/study-groups/{group_id}/download-requests?scope=owned|requested
 */
export async function fetchRoomDocuments(groupId, options = {}) {
  const { room, currentUser, isMember = false, mockRole, forceMock = false } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
      const filesRes = await requestDocumentApi(
        `/api/study-groups/${encodeURIComponent(groupId)}/files`,
      )
      const rawFiles = Array.isArray(filesRes?.data)
        ? filesRes.data
        : Array.isArray(filesRes?.data?.items)
          ? filesRes.data.items
          : []

      const [ownedRes, requestedRes] = await Promise.allSettled([
        requestDocumentApi(
          `/api/study-groups/${encodeURIComponent(groupId)}/download-requests?scope=owned`,
        ),
        requestDocumentApi(
          `/api/study-groups/${encodeURIComponent(groupId)}/download-requests?scope=requested`,
        ),
      ])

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
        fallbackReason: '',
        data: {
          files: rawFiles.map(normalizeFileDto),
          reviewableRequests: rawOwned.map(normalizeDownloadRequestDto),
          myRequests: rawRequested.map(normalizeDownloadRequestDto),
        },
      }
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(140)

  // [OPEN-05] Thành viên ngoài nhóm / đã rời nhóm không được truy cập tài liệu phòng
  if (!viewer.isMember) {
    return {
      success: true,
      isMockMode: true,
      fallbackReason:
        USE_MOCK_API
          ? 'Đang chạy chế độ giả lập (VITE_USE_MOCK_API=true).'
          : 'API T-25 chưa khả dụng trên Backend — đang dùng chế độ dữ liệu giả lập (localStorage).',
      data: {
        files: [],
        reviewableRequests: [],
        myRequests: [],
      },
    }
  }

  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)
  return {
    success: true,
    isMockMode: true,
    fallbackReason: USE_MOCK_API
      ? 'Đang chạy chế độ giả lập (VITE_USE_MOCK_API=true).'
      : 'API T-25 chưa khả dụng trên Backend — đang tự động dùng dữ liệu giả lập (localStorage).',
    data: buildMockViewPayload(roomState, viewer),
  }
}

function readSmallImageAsDataUrl(file) {
  return new Promise((resolve) => {
    if (
      !file ||
      !String(file.type || '').startsWith('image/') ||
      file.size > MAX_PERSISTED_DATA_URL_BYTES
    ) {
      resolve(null)
      return
    }
    const reader = new FileReader()
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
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

  const { room, currentUser, isMember = false, mockRole, forceMock = false } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })

  if (!viewer.isMember && shouldRunMockFirst(groupId, forceMock)) {
    throw new ApiError(
      'Bạn không còn là thành viên hoạt động của phòng nên không thể tải tài liệu lên (OPEN-05).',
      { status: 403, errorCode: 'NOT_GROUP_MEMBER' },
    )
  }

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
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
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(240)

  if (!viewer.isMember) {
    throw new ApiError(
      'Chỉ thành viên đang hoạt động trong phòng mới được tải tài liệu lên (OPEN-05).',
      { status: 403, errorCode: 'NOT_GROUP_MEMBER' },
    )
  }

  const fileId = `${groupId}-doc-${Date.now()}`
  const inlineDataUrl = await readSmallImageAsDataUrl(file)
  sessionFileBlobs.set(fileId, file)

  const trimmedTitle = title.trim() || file.name
  const trimmedDescription = description.trim()
  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)

  const newFile = {
    fileId,
    groupId,
    title: trimmedTitle,
    description: trimmedDescription,
    fileName: file.name,
    mimeType: validation.mimeType,
    fileSizeBytes: file.size,
    ownerId: viewer.id,
    ownerName: viewer.fullName,
    isDeleted: false,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    inlineDataUrl: inlineDataUrl || undefined,
    previewPages:
      validation.kind === 'docx'
        ? [
            {
              pageNumber: 1,
              heading: trimmedTitle,
              bullets: [
                `Tên tệp gốc: ${file.name} (${formatFileSize(file.size)})`,
                trimmedDescription ||
                  'Tài liệu Word (.docx) đã được kiểm tra định dạng hợp lệ và bảo vệ trong kho lưu trữ riêng tư.',
                'Ở môi trường Backend hoàn chỉnh, máy chủ sẽ chuyển đổi nội dung xem trước qua luồng bảo mật mà không lộ URL tĩnh.',
              ],
              note: 'Tài liệu mới tải lên — bạn có thể xóa mềm trong vòng 24 giờ nếu chưa duyệt cấp quyền tải cho ai (OPEN-01).',
            },
          ]
        : undefined,
  }

  const nextState = {
    ...roomState,
    files: [newFile, ...(roomState.files || [])],
  }
  saveRoomMockState(groupId, nextState)

  return {
    success: true,
    isMockMode: true,
    message: `Đã tải lên tài liệu "${trimmedTitle}" thành công.`,
    data: newFile,
  }
}

/**
 * GET /api/study-groups/{group_id}/files/{file_id}/preview
 * [FR-FILE-03 / BR-14 / AC-08] Trả về luồng xem trước bảo mật (không lộ URL tĩnh công khai).
 */
export async function fetchDocumentPreview(groupId, fileId, options = {}) {
  const { room, currentUser, isMember = false, mockRole, forceMock = false } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
      const response = await fetch(
        `${getBaseUrl()}/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}/preview`,
        {
          method: 'GET',
          headers: buildAuthHeaders({ json: false }),
        },
      )

      if (!response.ok) {
        let errorPayload
        try {
          errorPayload = await response.json()
        } catch {
          errorPayload = null
        }

        const isUnmounted =
          response.status === 404 &&
          !errorPayload?.errorCode &&
          errorPayload?.detail === 'Not Found'

        throw new ApiError(
          errorPayload?.message || 'Không thể mở trình xem trước bảo mật.',
          {
            status: response.status,
            errorCode: isUnmounted
              ? 'ROUTE_NOT_FOUND'
              : errorPayload?.errorCode || 'HTTP_ERROR',
          },
        )
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase()
      if (contentType.includes('application/json')) {
        const json = await response.json()
        const data = json?.data || {}
        return {
          success: true,
          isMockMode: false,
          data: {
            kind: getDocumentKind(data.mimeType, data.fileName),
            blobUrl: null,
            previewPages: data.previewPages || null,
            previewText: data.previewText || '',
            expiresAt: data.expiresAt || null,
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
          kind: getDocumentKind(blob.type || contentType, ''),
          blobUrl: objectUrl,
          previewPages: null,
          revoke: () => URL.revokeObjectURL(objectUrl),
        },
      }
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(160)

  if (!viewer.isMember) {
    throw new ApiError(
      'Quyền xem trước đã bị thu hồi vì bạn không còn là thành viên hoạt động của phòng (OPEN-05).',
      { status: 403, errorCode: 'NOT_GROUP_MEMBER' },
    )
  }

  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)
  const targetDoc = (roomState.files || []).find(
    (item) => item.fileId === fileId && !item.isDeleted,
  )

  if (!targetDoc) {
    throw new ApiError('Tài liệu không tồn tại hoặc đã bị xóa mềm.', {
      status: 404,
      errorCode: 'FILE_NOT_FOUND',
    })
  }

  const kind = getDocumentKind(targetDoc.mimeType, targetDoc.fileName)
  const cachedBlob = sessionFileBlobs.get(fileId)

  if (cachedBlob && (kind === 'image' || kind === 'pdf')) {
    const objectUrl = URL.createObjectURL(cachedBlob)
    return {
      success: true,
      isMockMode: true,
      data: {
        kind,
        blobUrl: objectUrl,
        previewPages: null,
        revoke: () => URL.revokeObjectURL(objectUrl),
      },
    }
  }

  if (targetDoc.inlineDataUrl && kind === 'image') {
    return {
      success: true,
      isMockMode: true,
      data: {
        kind: 'image',
        blobUrl: targetDoc.inlineDataUrl,
        previewPages: null,
        revoke: () => {},
      },
    }
  }

  return {
    success: true,
    isMockMode: true,
    data: {
      kind,
      blobUrl: null,
      previewPages: targetDoc.previewPages || [
        {
          pageNumber: 1,
          heading: targetDoc.title || targetDoc.fileName,
          bullets: [
            `Định dạng tệp: ${targetDoc.fileName} (${formatFileSize(targetDoc.fileSizeBytes)})`,
            targetDoc.description ||
              'Tài liệu học tập nội bộ được hiển thị qua trình xem trước bảo mật StudyConnect.',
          ],
          note: 'Bản xem trước được bảo vệ theo tiêu chuẩn AC-08 & BR-14.',
        },
      ],
      revoke: () => {},
    },
  }
}

/**
 * POST /api/study-groups/{group_id}/files/{file_id}/download-requests
 * [FR-FILE-04 / BR-14] Thành viên gửi yêu cầu xin tải tệp gốc.
 */
export async function createDownloadRequest(
  groupId,
  fileId,
  { reason = '' } = {},
  options = {},
) {
  const { room, currentUser, isMember = false, mockRole, forceMock = false } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })
  const trimmedReason = String(reason || '').trim()

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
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
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(180)

  if (!viewer.isMember) {
    throw new ApiError(
      'Chỉ thành viên đang hoạt động trong phòng mới được gửi yêu cầu tải (OPEN-05).',
      { status: 403, errorCode: 'NOT_GROUP_MEMBER' },
    )
  }

  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)
  const targetDoc = (roomState.files || []).find(
    (item) => item.fileId === fileId && !item.isDeleted,
  )

  if (!targetDoc) {
    throw new ApiError('Không tìm thấy tài liệu yêu cầu.', {
      status: 404,
      errorCode: 'FILE_NOT_FOUND',
    })
  }

  if (targetDoc.ownerId === viewer.id) {
    throw new ApiError('Bạn là chủ sở hữu tài liệu này và có thể tải trực tiếp.', {
      status: 409,
      errorCode: 'ALREADY_FILE_OWNER',
    })
  }

  const existingActive = (roomState.downloadRequests || []).find(
    (req) =>
      req.fileId === fileId &&
      req.requesterId === viewer.id &&
      (req.status === DOWNLOAD_REQUEST_STATUS.PENDING ||
        req.status === DOWNLOAD_REQUEST_STATUS.APPROVED),
  )

  if (existingActive) {
    throw new ApiError(
      existingActive.status === DOWNLOAD_REQUEST_STATUS.APPROVED
        ? 'Bạn đã được duyệt quyền tải tài liệu này.'
        : 'Bạn đã gửi yêu cầu tải và đang chờ phê duyệt.',
      { status: 409, errorCode: 'DOWNLOAD_REQUEST_ALREADY_EXISTS' },
    )
  }

  const nowIso = new Date().toISOString()
  const newRequest = {
    downloadReqId: `${groupId}-dlreq-${Date.now()}`,
    groupId,
    fileId,
    fileName: targetDoc.fileName,
    fileTitle: targetDoc.title || targetDoc.fileName,
    ownerId: targetDoc.ownerId,
    requesterId: viewer.id,
    requesterName: viewer.fullName,
    requesterStudentId: viewer.studentId,
    requesterEmail: viewer.email,
    reason: trimmedReason,
    status: DOWNLOAD_REQUEST_STATUS.PENDING,
    decidedBy: null,
    decidedByName: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  saveRoomMockState(groupId, {
    ...roomState,
    downloadRequests: [newRequest, ...(roomState.downloadRequests || [])],
  })

  return {
    success: true,
    isMockMode: true,
    message: 'Đã gửi yêu cầu tải tài liệu. Vui lòng chờ Chủ tài liệu / Trưởng nhóm duyệt.',
    data: newRequest,
  }
}

/**
 * PATCH /api/study-groups/{group_id}/download-requests/{download_req_id}
 * [FR-FILE-05 / BR-14] Chủ tài liệu hoặc Trưởng/Phó nhóm duyệt, từ chối hoặc thu hồi quyền tải.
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

  const { room, currentUser, isMember = false, mockRole, forceMock = false } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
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
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(160)

  if (!viewer.isMember) {
    throw new ApiError('Bạn không còn là thành viên hoạt động của phòng.', {
      status: 403,
      errorCode: 'NOT_GROUP_MEMBER',
    })
  }

  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)
  const targetRequest = (roomState.downloadRequests || []).find(
    (req) => req.downloadReqId === downloadReqId,
  )

  if (!targetRequest) {
    throw new ApiError('Không tìm thấy yêu cầu tải cần xử lý.', {
      status: 404,
      errorCode: 'DOWNLOAD_REQUEST_NOT_FOUND',
    })
  }

  const canDecide =
    targetRequest.ownerId === viewer.id || viewer.isLeaderOrVice
  if (!canDecide) {
    throw new ApiError(
      'Chỉ Chủ tài liệu, Trưởng nhóm hoặc Phó nhóm mới có quyền duyệt yêu cầu tải.',
      { status: 403, errorCode: 'FORBIDDEN_DECIDE_DOWNLOAD' },
    )
  }

  const updatedRequest = {
    ...targetRequest,
    status,
    decidedBy: viewer.id,
    decidedByName: viewer.fullName,
    updatedAt: new Date().toISOString(),
  }

  const nextRequests = (roomState.downloadRequests || []).map((req) =>
    req.downloadReqId === downloadReqId ? updatedRequest : req,
  )

  saveRoomMockState(groupId, {
    ...roomState,
    downloadRequests: nextRequests,
  })

  const messageMap = {
    [DOWNLOAD_REQUEST_STATUS.APPROVED]: `Đã duyệt quyền tải tài liệu cho ${targetRequest.requesterName}.`,
    [DOWNLOAD_REQUEST_STATUS.REJECTED]: `Đã từ chối yêu cầu tải của ${targetRequest.requesterName}.`,
    [DOWNLOAD_REQUEST_STATUS.REVOKED]: `Đã thu hồi quyền tải tài liệu của ${targetRequest.requesterName}.`,
  }

  return {
    success: true,
    isMockMode: true,
    message: messageMap[status],
    data: updatedRequest,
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

/**
 * GET /api/study-groups/{group_id}/files/{file_id}/download
 * [FR-FILE-06..07 / AC-08 / OPEN-05] Tải tệp gốc có kiểm soát quyền.
 */
export async function downloadRoomDocument(groupId, fileId, options = {}) {
  const {
    room,
    currentUser,
    isMember = false,
    mockRole,
    forceMock = false,
    fallbackFileName = 'tai-lieu',
  } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
      const response = await fetch(
        `${getBaseUrl()}/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}/download`,
        {
          method: 'GET',
          headers: buildAuthHeaders({ json: false }),
        },
      )

      if (!response.ok) {
        let errorPayload
        try {
          errorPayload = await response.json()
        } catch {
          errorPayload = null
        }

        const isUnmounted =
          response.status === 404 &&
          !errorPayload?.errorCode &&
          errorPayload?.detail === 'Not Found'

        throw new ApiError(
          errorPayload?.message || 'Bạn chưa được cấp quyền tải tệp này.',
          {
            status: response.status,
            errorCode: isUnmounted
              ? 'ROUTE_NOT_FOUND'
              : errorPayload?.errorCode || 'HTTP_ERROR',
          },
        )
      }

      const blob = await response.blob()
      triggerBrowserBlobDownload(blob, fallbackFileName)
      return {
        success: true,
        isMockMode: false,
        message: `Đang tải xuống "${fallbackFileName}".`,
      }
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(180)

  if (!viewer.isMember) {
    throw new ApiError(
      'Quyền tải tài liệu đã bị thu hồi vì bạn không còn là thành viên phòng (OPEN-05).',
      { status: 403, errorCode: 'NOT_GROUP_MEMBER' },
    )
  }

  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)
  const targetDoc = (roomState.files || []).find(
    (item) => item.fileId === fileId && !item.isDeleted,
  )

  if (!targetDoc) {
    throw new ApiError('Không tìm thấy tài liệu để tải xuống.', {
      status: 404,
      errorCode: 'FILE_NOT_FOUND',
    })
  }

  const isOwner = targetDoc.ownerId === viewer.id
  const hasApprovedRequest = (roomState.downloadRequests || []).some(
    (req) =>
      req.fileId === fileId &&
      req.requesterId === viewer.id &&
      req.status === DOWNLOAD_REQUEST_STATUS.APPROVED,
  )

  if (!isOwner && !hasApprovedRequest) {
    throw new ApiError(
      'Bạn chưa được chủ sở hữu duyệt quyền tải tệp gốc (AC-08 / BR-14).',
      { status: 403, errorCode: 'DOWNLOAD_NOT_APPROVED' },
    )
  }

  const cachedBlob = sessionFileBlobs.get(fileId)
  if (cachedBlob) {
    triggerBrowserBlobDownload(cachedBlob, targetDoc.fileName)
  } else {
    const pagesText = (targetDoc.previewPages || [])
      .map(
        (page) =>
          `--- Trang ${page.pageNumber}: ${page.heading} ---\n${(page.bullets || []).map((b) => `- ${b}`).join('\n')}\n${page.note || ''}`,
      )
      .join('\n\n')

    const mockContent = [
      `StudyConnect — Tài liệu học tập (Bản tải xuống được cấp phép)`,
      `Tiêu đề: ${targetDoc.title}`,
      `Tên tệp: ${targetDoc.fileName}`,
      `Chủ sở hữu: ${targetDoc.ownerName}`,
      `Người tải: ${viewer.fullName} (${viewer.email})`,
      `Thời điểm tải: ${new Date().toLocaleString('vi-VN')}`,
      '',
      pagesText || targetDoc.description || 'Nội dung tài liệu mẫu phục vụ kiểm thử T-26.',
    ].join('\n')

    const sampleBlob = new Blob([mockContent], {
      type: 'text/plain;charset=utf-8',
    })
    triggerBrowserBlobDownload(sampleBlob, `${targetDoc.fileName}.txt`)
  }

  return {
    success: true,
    isMockMode: true,
    message: `Đã cấp phép và bắt đầu tải xuống "${targetDoc.fileName}".`,
  }
}

/**
 * DELETE /api/study-groups/{group_id}/files/{file_id}
 * [OPEN-01 / BR-11 / FR-FILE-02] Xóa mềm tài liệu có điều kiện (chủ sở hữu, ≤ 24h, chưa có lượt duyệt tải).
 */
export async function deleteRoomDocument(groupId, fileId, options = {}) {
  const { room, currentUser, isMember = false, mockRole, forceMock = false } = options
  const viewer = resolveEffectiveViewer({ mockRole, currentUser, room, isMember })

  if (!shouldRunMockFirst(groupId, forceMock)) {
    try {
      const payload = await requestDocumentApi(
        `/api/study-groups/${encodeURIComponent(groupId)}/files/${encodeURIComponent(fileId)}`,
        { method: 'DELETE' },
      )
      return {
        success: true,
        isMockMode: false,
        message: payload?.message || 'Đã xóa mềm tài liệu thành công.',
      }
    } catch (error) {
      if (!shouldFallbackToMock(error)) {
        throw error
      }
    }
  }

  await mockDelay(180)

  if (!viewer.isMember) {
    throw new ApiError('Bạn không còn là thành viên hoạt động của phòng.', {
      status: 403,
      errorCode: 'NOT_GROUP_MEMBER',
    })
  }

  const roomState = getOrCreateRoomMockState(groupId, room, currentUser)
  const targetDoc = (roomState.files || []).find(
    (item) => item.fileId === fileId && !item.isDeleted,
  )

  if (!targetDoc) {
    throw new ApiError('Tài liệu không tồn tại hoặc đã được xóa trước đó.', {
      status: 404,
      errorCode: 'FILE_NOT_FOUND',
    })
  }

  const approvedDownloadCount = (roomState.downloadRequests || []).filter(
    (req) =>
      req.fileId === fileId && req.status === DOWNLOAD_REQUEST_STATUS.APPROVED,
  ).length

  const eligibility = evaluateDeleteEligibility(
    { ...targetDoc, approvedDownloadCount },
    viewer.id,
  )

  if (!eligibility.isOwner) {
    throw new ApiError(eligibility.reason, {
      status: 403,
      errorCode: 'NOT_FILE_OWNER',
    })
  }

  if (!eligibility.within24h) {
    throw new ApiError(eligibility.reason, {
      status: 403,
      errorCode: 'FILE_DELETE_WINDOW_EXPIRED',
    })
  }

  if (eligibility.approvedCount > 0) {
    throw new ApiError(eligibility.reason, {
      status: 409,
      errorCode: 'FILE_ALREADY_APPROVED_FOR_DOWNLOAD',
    })
  }

  // [BR-11] Thực hiện xóa mềm (isDeleted = true), vẫn giữ bản ghi metadata phục vụ kiểm duyệt & AuditLog
  const nowIso = new Date().toISOString()
  const nextFiles = (roomState.files || []).map((item) =>
    item.fileId === fileId
      ? { ...item, isDeleted: true, deletedAt: nowIso }
      : item,
  )

  saveRoomMockState(groupId, {
    ...roomState,
    files: nextFiles,
  })
  sessionFileBlobs.delete(fileId)

  return {
    success: true,
    isMockMode: true,
    message: `Đã xóa mềm tài liệu "${targetDoc.title || targetDoc.fileName}" khỏi danh sách phòng.`,
  }
}

/**
 * [OPEN-05 / FR-FILE-07] Thu hồi ngay lập tức mọi yêu cầu/quyền tải (Pending/Approved -> Revoked)
 * trong chế độ mock khi một thành viên rời khỏi phòng học.
 */
export function revokeMemberDocumentAccess(groupId, userId) {
  if (!groupId || !userId) return
  const store = readAllMockStore()
  const roomState = store[groupId]
  if (!roomState || !Array.isArray(roomState.downloadRequests)) return

  const nowIso = new Date().toISOString()
  let hasChanged = false

  const nextRequests = roomState.downloadRequests.map((req) => {
    if (
      req.requesterId === userId &&
      (req.status === DOWNLOAD_REQUEST_STATUS.PENDING ||
        req.status === DOWNLOAD_REQUEST_STATUS.APPROVED)
    ) {
      hasChanged = true
      return {
        ...req,
        status: DOWNLOAD_REQUEST_STATUS.REVOKED,
        updatedAt: nowIso,
      }
    }
    return req
  })

  if (hasChanged) {
    store[groupId] = {
      ...roomState,
      downloadRequests: nextRequests,
    }
    writeAllMockStore(store)
  }
}

/**
 * Đặt lại dữ liệu tài liệu mẫu của một phòng về trạng thái kiểm thử ban đầu (chỉ dùng ở chế độ Mock).
 */
export async function resetMockRoomDocuments(groupId, room, currentUser) {
  await mockDelay(120)
  const store = readAllMockStore()
  const oldFiles = store[groupId]?.files || []
  oldFiles.forEach((item) => sessionFileBlobs.delete(item.fileId))

  const seeded = createSeedRoomDocumentsState(groupId, room, currentUser)
  store[groupId] = seeded
  writeAllMockStore(store)
  return {
    success: true,
    message: 'Đã đặt lại danh sách tài liệu & yêu cầu tải mẫu về trạng thái ban đầu.',
  }
}
