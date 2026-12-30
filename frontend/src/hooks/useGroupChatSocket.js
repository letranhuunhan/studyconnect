import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { API_BASE_URL } from '../services/authApi'
import { getAccessToken } from '../services/groupChatApi'

export default function useGroupChatSocket(groupId, handlers) {
  const [status, setStatus] = useState('connecting') // connecting | online | offline
  const socketRef = useRef(null)
  const handlersRef = useRef(handlers)

  useEffect(() => {
    handlersRef.current = handlers
  })

  useEffect(() => {
    if (!groupId) return undefined

    // Chỉ lấy origin: path trong URL (vd. /api) sẽ bị hiểu là namespace
    const url = new URL(API_BASE_URL || '/', window.location.origin).origin
    const socket = io(url, {
      auth: (cb) => cb({ token: getAccessToken() }),
    })
    socketRef.current = socket
    let retryTimer
    let revoked = false

    const isThisRoom = (data) =>
      !data?.roomId || String(data.roomId) === String(groupId)

    // Server chủ động ngắt/từ chối thì socket.io không tự kết nối lại
    const retryIfNeeded = () => {
      setStatus('offline')
      if (!revoked && !socket.active) {
        window.clearTimeout(retryTimer)
        retryTimer = window.setTimeout(() => socket.connect(), 5000)
      }
    }

    socket.on('connect', () => socket.emit('join_room', { roomId: groupId }))
    socket.on('joined_room', (data) => {
      if (!isThisRoom(data)) return
      setStatus('online')
      handlersRef.current?.onJoined?.(data?.history ?? [])
    })
    socket.on('disconnect', retryIfNeeded)
    socket.on('connect_error', retryIfNeeded)

    socket.on('receive_message', (data) => {
      if (isThisRoom(data)) handlersRef.current?.onMessage?.(data)
    })
    socket.on('message_deleted', (data) => {
      if (isThisRoom(data)) handlersRef.current?.onDeleted?.(data)
    })
    socket.on('typing', (data) => {
      if (isThisRoom(data)) handlersRef.current?.onTyping?.(data)
    })
    socket.on('room_access_revoked', (data) => {
      if (!isThisRoom(data)) return
      revoked = true
      handlersRef.current?.onRevoked?.()
      socket.disconnect()
    })
    socket.on('chat_error', (data) => handlersRef.current?.onError?.(data))

    return () => {
      revoked = true
      window.clearTimeout(retryTimer)
      if (socket.connected) socket.emit('leave_room', { roomId: groupId })
      socket.removeAllListeners()
      socket.disconnect()
      socketRef.current = null
    }
  }, [groupId])

  const emitTyping = useCallback(
    (isTyping = true) => {
      const socket = socketRef.current
      if (socket?.connected && groupId) {
        socket.emit('typing', { roomId: groupId, isTyping })
      }
    },
    [groupId],
  )

  return { status, emitTyping }
}
