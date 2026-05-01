import { ref, onUnmounted } from 'vue'

export function useWebSocket(url: string) {
  const isConnected = ref(false)
  const lastMessage = ref<string>('')
  const error = ref<string>('')
  let socket: WebSocket | null = null
  let reconnectTimer: number | null = null
  const listeners: Set<(message: string) => void> = new Set()

  const connect = () => {
    try {
      socket = new WebSocket(url)

      socket.onopen = () => {
        isConnected.value = true
        error.value = ''
      }

      socket.onmessage = (event) => {
        const data = event.data as string
        lastMessage.value = data
        listeners.forEach(listener => listener(data))
      }

      socket.onclose = () => {
        isConnected.value = false
        socket = null
        scheduleReconnect()
      }

      socket.onerror = () => {
        error.value = '连接失败'
        isConnected.value = false
      }
    } catch (e) {
      error.value = '连接错误'
    }
  }

  const scheduleReconnect = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
    }
    reconnectTimer = window.setTimeout(() => {
      connect()
    }, 3000)
  }

  const disconnect = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (socket) {
      socket.close()
      socket = null
    }
    isConnected.value = false
  }

  const send = (message: string) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(message)
    }
  }

  const onMessage = (callback: (message: string) => void) => {
    listeners.add(callback)
    return () => listeners.delete(callback)
  }

  onUnmounted(() => {
    disconnect()
  })

  return {
    isConnected,
    lastMessage,
    error,
    connect,
    disconnect,
    send,
    onMessage
  }
}
