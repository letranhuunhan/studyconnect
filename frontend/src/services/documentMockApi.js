// Tầng dữ liệu mẫu và giả lập localStorage cho tài liệu phòng học (T-26).
// CHỈ được gọi từ documentApi.js khi cờ VITE_USE_MOCK_API === 'true'.
import { ApiError } from './authApi'

export const MOCK_VIEWER_ROLES = {
  ACTUAL: 'actual',
  LEADER_OWNER: 'leader_owner',
  VICE_LEADER: 'vice_leader',
  MEMBER: 'member',
  LEFT_MEMBER: 'left_member',
}

const DOCUMENTS_STORAGE_KEY = 'studyconnect_room_documents_v1'
const MAX_PERSISTED_DATA_URL_BYTES = 250 * 1024

const STATUS = {
  OWNER: 'Owner',
  NONE: 'None',
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
}

// Lưu trữ Blob tệp thật trong phiên trình duyệt cho các file mới upload ở chế độ mock
// để hỗ trợ xem trước / tải xuống mà không vượt hạn mức localStorage.
const sessionFileBlobs = new Map()

const mockDelay = (ms = 140) => new Promise((resolve) => setTimeout(resolve, ms))

function getMockFileExtension(fileName = '') {
  const cleanName = String(fileName || '').trim()
  const dotIndex = cleanName.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === cleanName.length - 1) return ''
  return cleanName.slice(dotIndex).toLowerCase()
}

function getMockDocumentKind(mimeType = '', fileName = '') {
  const normalizedMime = String(mimeType || '').toLowerCase()
  const ext = getMockFileExtension(fileName)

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

function formatMockFileSize(bytes = 0) {
  const safeBytes = Math.max(0, Number(bytes) || 0)
  if (safeBytes < 1024) return `${safeBytes} B`
  if (safeBytes < 1024 * 1024) return `${(safeBytes / 1024).toFixed(1)} KB`
  return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`
}

// [NFR-SEC-04] Không gắn hay hiển thị MSSV / email của thành viên khác trong dữ liệu mock.
function getRoomPersonas(roomId, room, currentUser) {
  const members = Array.isArray(room?.members) ? room.members : []
  const leaderMember =
    members.find(
      (m) => m.groupRole === 'Leader' || String(m.role || '').includes('Trưởng nhóm'),
    ) || members[0]
  const viceMember =
    members.find(
      (m) =>
        m.groupRole === 'ViceLeader' || String(m.role || '').includes('Phó nhóm'),
    ) || members[1]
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
    email: '',
    groupRole: 'Leader',
  }

  const viceLeader = {
    id: viceMember?.id || `${roomId}-member-1`,
    fullName: viceMember?.fullName || 'Nguyễn Minh Khôi',
    email: '',
    groupRole: 'ViceLeader',
  }

  const member = currentUser?.id
    ? {
        id: currentUser.id,
        fullName: currentUser.fullName || 'Thành viên phòng',
        email: currentUser.email || '',
        groupRole: 'Member',
      }
    : {
        id: `${roomId}-mock-member`,
        fullName: 'Thành viên mẫu (Mock)',
        email: '',
        groupRole: 'Member',
      }

  const peer = {
    id: otherMember?.id || `${roomId}-member-2`,
    fullName: otherMember?.fullName || 'Trần Thị Mai Anh',
    email: '',
    groupRole: 'Member',
  }

  return { leader, viceLeader, member, peer }
}

/**
 * Xác định danh tính giả lập cho bộ chuyển vai trò kiểm thử (CHỈ dùng khi VITE_USE_MOCK_API === 'true').
 */
export function resolveMockViewer({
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
      isAuthenticated: true,
      isMember: true,
      isSimulatedRole: true,
      roleLabel: 'Chủ tài liệu (Trưởng nhóm)',
    }
  }

  if (mockRole === MOCK_VIEWER_ROLES.VICE_LEADER) {
    return {
      ...personas.viceLeader,
      isAuthenticated: true,
      isMember: true,
      isSimulatedRole: true,
      roleLabel: 'Chủ tài liệu khác (Phó nhóm)',
    }
  }

  if (mockRole === MOCK_VIEWER_ROLES.MEMBER) {
    return {
      ...personas.member,
      isAuthenticated: true,
      isMember: true,
      isSimulatedRole: true,
      roleLabel: 'Thành viên thường',
    }
  }

  if (mockRole === MOCK_VIEWER_ROLES.LEFT_MEMBER) {
    return {
      ...personas.member,
      isAuthenticated: true,
      isMember: false,
      isSimulatedRole: true,
      roleLabel: 'Đã rời phòng (OPEN-05)',
    }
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

  const matchedMember = (room?.members || []).find((m) => m.id === currentUser.id)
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
          note: 'Sinh viên cần tải tệp gốc vui lòng gửi yêu cầu duyệt tải tới Chủ sở hữu tài liệu.',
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
          note: 'Chế độ chỉ xem trước — cần Chủ sở hữu tài liệu phê duyệt để tải tệp gốc.',
        },
      ],
    },
  ]

  // [NFR-SEC-04] Không lưu hay phát tán MSSV/email của người xin tải trong danh sách yêu cầu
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
      reason:
        'Mình xin tải slide về máy tính bảng để ghi chú thêm trước buổi thảo luận tối mai.',
      status: STATUS.PENDING,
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
      reason: 'Xin tải bản Word để chỉnh sửa bổ sung phần bài tập.',
      status: STATUS.REJECTED,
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
      reason: 'Xin tải ảnh sơ đồ để in ôn tập cùng nhóm nhỏ.',
      status: STATUS.APPROVED,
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
      reason: 'Mình cần in bộ đề mẫu để bấm giờ làm thử 90 phút.',
      status: STATUS.PENDING,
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

function sanitizeMockRequest(req) {
  return {
    downloadReqId: req.downloadReqId,
    groupId: req.groupId,
    fileId: req.fileId,
    fileName: req.fileName,
    fileTitle: req.fileTitle,
    ownerId: req.ownerId,
    requesterId: req.requesterId,
    requesterName: req.requesterName,
    reason: req.reason || '',
    status: req.status,
    decidedBy: req.decidedBy || null,
    decidedByName: req.decidedByName || null,
    createdAt: req.createdAt,
    updatedAt: req.updatedAt,
  }
}

function buildMockViewPayload(roomState, viewer, evaluateDeleteEligibility) {
  const activeFiles = (roomState.files || []).filter((item) => !item.isDeleted)
  const activeFileIds = new Set(activeFiles.map((item) => item.fileId))
  const requests = (roomState.downloadRequests || [])
    .filter((req) => activeFileIds.has(req.fileId))
    .map(sanitizeMockRequest)

  const decoratedFiles = activeFiles
    .map((file) => {
      const fileRequests = requests.filter((req) => req.fileId === file.fileId)
      const approvedDownloadCount = fileRequests.filter(
        (req) => req.status === STATUS.APPROVED,
      ).length
      const pendingRequestCount = fileRequests.filter(
        (req) => req.status === STATUS.PENDING,
      ).length

      const isOwner = file.ownerId === viewer.id
      let myDownloadStatus = STATUS.NONE

      if (isOwner) {
        myDownloadStatus = STATUS.OWNER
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

      // [AC-08] Không trả inlineDataUrl hay previewPages trong list DTO — chỉ trả nội dung qua endpoint /preview
      const baseDoc = {
        fileId: file.fileId,
        groupId: file.groupId,
        title: file.title || file.fileName,
        description: file.description || '',
        fileName: file.fileName,
        mimeType: file.mimeType,
        fileSizeBytes: file.fileSizeBytes,
        ownerId: file.ownerId,
        ownerName: file.ownerName,
        createdAt: file.createdAt,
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

  // [BR-14 / FR-FILE-05] Chỉ Chủ sở hữu tệp (ownerId) mới xem danh sách yêu cầu xin tải tệp của mình (scope=owned)
  const reviewableRequests = requests
    .filter((req) => req.ownerId === viewer.id)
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

export async function mockFetchRoomDocuments(
  groupId,
  { room, currentUser, isMember = false, mockRole },
  evaluateDeleteEligibility,
) {
  await mockDelay(140)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

  // [OPEN-05] Thành viên ngoài nhóm / đã rời nhóm không được truy cập tài liệu phòng
  if (!viewer.isMember) {
    return {
      success: true,
      isMockMode: true,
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
    data: buildMockViewPayload(roomState, viewer, evaluateDeleteEligibility),
  }
}

export async function mockUploadRoomDocument(
  groupId,
  { file, title = '', description = '', validation },
  { room, currentUser, isMember = false, mockRole },
) {
  await mockDelay(240)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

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
                `Tên tệp gốc: ${file.name} (${formatMockFileSize(file.size)})`,
                trimmedDescription ||
                  'Tài liệu Word (.docx) đã được kiểm tra định dạng hợp lệ và bảo vệ trong kho lưu trữ riêng tư.',
                'Ở môi trường Backend hoàn chỉnh, máy chủ sẽ chuyển đổi nội dung xem trước qua luồng bảo mật mà không lộ URL tĩnh.',
              ],
              note: 'Tài liệu mới tải lên — bạn có thể xóa mềm trong vòng 24 giờ nếu chưa duyệt cấp quyền tải cho ai (OPEN-01).',
            },
          ]
        : undefined,
  }

  saveRoomMockState(groupId, {
    ...roomState,
    files: [newFile, ...(roomState.files || [])],
  })

  return {
    success: true,
    isMockMode: true,
    message: `Đã tải lên tài liệu "${trimmedTitle}" thành công.`,
    data: {
      fileId: newFile.fileId,
      groupId: newFile.groupId,
      title: newFile.title,
      description: newFile.description,
      fileName: newFile.fileName,
      mimeType: newFile.mimeType,
      fileSizeBytes: newFile.fileSizeBytes,
      ownerId: newFile.ownerId,
      ownerName: newFile.ownerName,
      createdAt: newFile.createdAt,
      canDelete: true,
      myDownloadStatus: STATUS.OWNER,
    },
  }
}

export async function mockFetchDocumentPreview(
  groupId,
  fileId,
  { room, currentUser, isMember = false, mockRole },
) {
  await mockDelay(160)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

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

  const kind = getMockDocumentKind(targetDoc.mimeType, targetDoc.fileName)
  const cachedBlob = sessionFileBlobs.get(fileId)

  if (cachedBlob && (kind === 'image' || kind === 'pdf')) {
    const objectUrl = URL.createObjectURL(cachedBlob)
    return {
      success: true,
      isMockMode: true,
      data: {
        kind,
        blobUrl: objectUrl,
        previewUrl: null,
        previewPages: null,
        previewText: '',
        expiresAt: null,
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
        previewUrl: null,
        previewPages: null,
        previewText: '',
        expiresAt: null,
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
      previewUrl: null,
      previewPages: targetDoc.previewPages || [
        {
          pageNumber: 1,
          heading: targetDoc.title || targetDoc.fileName,
          bullets: [
            `Định dạng tệp: ${targetDoc.fileName} (${formatMockFileSize(targetDoc.fileSizeBytes)})`,
            targetDoc.description ||
              'Tài liệu học tập nội bộ được hiển thị qua trình xem trước bảo mật StudyConnect.',
          ],
          note: 'Bản xem trước được bảo vệ theo tiêu chuẩn AC-08 & BR-14.',
        },
      ],
      previewText: '',
      expiresAt: null,
      revoke: () => {},
    },
  }
}

export async function mockCreateDownloadRequest(
  groupId,
  fileId,
  { reason = '' },
  { room, currentUser, isMember = false, mockRole },
) {
  await mockDelay(180)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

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
    throw new ApiError(
      'Bạn là chủ sở hữu tài liệu này và có thể tải trực tiếp.',
      { status: 409, errorCode: 'ALREADY_FILE_OWNER' },
    )
  }

  const existingActive = (roomState.downloadRequests || []).find(
    (req) =>
      req.fileId === fileId &&
      req.requesterId === viewer.id &&
      (req.status === STATUS.PENDING || req.status === STATUS.APPROVED),
  )

  if (existingActive) {
    throw new ApiError(
      existingActive.status === STATUS.APPROVED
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
    reason: String(reason || '').trim(),
    status: STATUS.PENDING,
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
    message:
      'Đã gửi yêu cầu tải tài liệu. Vui lòng chờ Chủ sở hữu tài liệu phê duyệt.',
    data: newRequest,
  }
}

export async function mockDecideDownloadRequest(
  groupId,
  downloadReqId,
  { status },
  { room, currentUser, isMember = false, mockRole },
) {
  await mockDelay(160)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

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

  // [BR-14 / FR-FILE-05] Chỉ Chủ sở hữu tệp (ownerId) có quyền duyệt / từ chối / thu hồi
  if (targetRequest.ownerId !== viewer.id) {
    throw new ApiError(
      'Chỉ Chủ sở hữu tài liệu mới có quyền duyệt, từ chối hoặc thu hồi yêu cầu tải (BR-14 / FR-FILE-05).',
      { status: 403, errorCode: 'FORBIDDEN_DECIDE_DOWNLOAD' },
    )
  }

  const updatedRequest = sanitizeMockRequest({
    ...targetRequest,
    status,
    decidedBy: viewer.id,
    decidedByName: viewer.fullName,
    updatedAt: new Date().toISOString(),
  })

  const nextRequests = (roomState.downloadRequests || []).map((req) =>
    req.downloadReqId === downloadReqId ? updatedRequest : req,
  )

  saveRoomMockState(groupId, {
    ...roomState,
    downloadRequests: nextRequests,
  })

  const messageMap = {
    [STATUS.APPROVED]: `Đã duyệt quyền tải tài liệu cho ${targetRequest.requesterName}.`,
    [STATUS.REJECTED]: `Đã từ chối yêu cầu tải của ${targetRequest.requesterName}.`,
    [STATUS.REVOKED]: `Đã thu hồi quyền tải tài liệu của ${targetRequest.requesterName}.`,
  }

  return {
    success: true,
    isMockMode: true,
    message: messageMap[status],
    data: updatedRequest,
  }
}

export async function mockDownloadRoomDocument(
  groupId,
  fileId,
  { room, currentUser, isMember = false, mockRole },
  triggerBrowserBlobDownload,
) {
  await mockDelay(180)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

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
      req.status === STATUS.APPROVED,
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
      'StudyConnect — Tài liệu học tập (Bản tải xuống được cấp phép)',
      `Tiêu đề: ${targetDoc.title}`,
      `Tên tệp: ${targetDoc.fileName}`,
      `Chủ sở hữu: ${targetDoc.ownerName}`,
      `Người tải: ${viewer.fullName}`,
      `Thời điểm tải: ${new Date().toLocaleString('vi-VN')}`,
      '',
      pagesText ||
        targetDoc.description ||
        'Nội dung tài liệu mẫu phục vụ kiểm thử T-26.',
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

export async function mockDeleteRoomDocument(
  groupId,
  fileId,
  { room, currentUser, isMember = false, mockRole },
  evaluateDeleteEligibility,
) {
  await mockDelay(180)
  const viewer = resolveMockViewer({ mockRole, currentUser, room, isMember })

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
    (req) => req.fileId === fileId && req.status === STATUS.APPROVED,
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

export function mockRevokeMemberDocumentAccess(groupId, userId) {
  if (!groupId || !userId) return
  const store = readAllMockStore()
  const roomState = store[groupId]
  if (!roomState || !Array.isArray(roomState.downloadRequests)) return

  const nowIso = new Date().toISOString()
  let hasChanged = false

  const nextRequests = roomState.downloadRequests.map((req) => {
    if (
      req.requesterId === userId &&
      (req.status === STATUS.PENDING || req.status === STATUS.APPROVED)
    ) {
      hasChanged = true
      return {
        ...req,
        status: STATUS.REVOKED,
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

export async function mockResetRoomDocuments(groupId, room, currentUser) {
  await mockDelay(120)
  const store = readAllMockStore()
  const oldFiles = store[groupId]?.files || []
  oldFiles.forEach((item) => sessionFileBlobs.delete(item.fileId))

  const seeded = createSeedRoomDocumentsState(groupId, room, currentUser)
  store[groupId] = seeded
  writeAllMockStore(store)
  return {
    success: true,
    message:
      'Đã đặt lại danh sách tài liệu & yêu cầu tải mẫu về trạng thái ban đầu.',
  }
}
