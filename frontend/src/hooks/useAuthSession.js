import { useEffect, useState } from 'react'
import { getAuthSession, subscribeAuthSession } from '../services/authApi'

/**
 * [NFR-SEC-02] Hook theo dõi phiên đăng nhập theo thời gian thực.
 * Tự động cập nhật ngay khi syncAuthSessionFromServer() ghi đè lại role thật từ GET /api/auth/me
 * hoặc khi người dùng chỉnh sửa localStorage / đăng xuất ở tab khác, đồng thời giữ ổn định tham chiếu
 * khi dữ liệu phiên không thay đổi để tránh gọi lại API dư thừa.
 */
export default function useAuthSession() {
  const [session, setSession] = useState(() => getAuthSession())

  useEffect(() => {
    const sync = () => {
      const next = getAuthSession()
      setSession((prev) => {
        if (prev === next) return prev
        if (!prev || !next) return next
        if (
          prev.accessToken === next.accessToken &&
          JSON.stringify(prev.user) === JSON.stringify(next.user)
        ) {
          return prev
        }
        return next
      })
    }
    return subscribeAuthSession(sync)
  }, [])

  return session
}
