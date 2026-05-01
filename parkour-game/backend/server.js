const WebSocket = require('ws')

const FRONTEND_PORT = 8080
const PYTHON_PORT = 8081

// 前端连接的服务器
const frontendWss = new WebSocket.Server({ port: FRONTEND_PORT })

// Python 连接的服务器
const pythonWss = new WebSocket.Server({ port: PYTHON_PORT })

const gameClients = new Set()
let pythonClient = null

function broadcastToGameClients(data) {
  const message = JSON.stringify(data)
  gameClients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message)
    }
  })
}

function sendToPython(data) {
  if (pythonClient && pythonClient.readyState === WebSocket.OPEN) {
    pythonClient.send(JSON.stringify(data))
  }
}

// 处理前端连接
frontendWss.on('connection', (ws) => {
  console.log('Game client connected')
  gameClients.add(ws)

  // 发送连接状态
  ws.send(JSON.stringify({
    type: 'status',
    connected: !!pythonClient && pythonClient.readyState === WebSocket.OPEN
  }))

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString())
      if (message.type === 'debounce_adjust') {
        sendToPython(message)
      }
    } catch (e) {
      console.error('Invalid message from game client:', e.message)
    }
  })

  ws.on('close', () => {
    console.log('Game client disconnected')
    gameClients.delete(ws)
  })

  ws.on('error', (err) => {
    console.error('Game client error:', err.message)
    gameClients.delete(ws)
  })
})

// 处理 Python 服务连接
pythonWss.on('connection', (ws) => {
  console.log('Python speech service connected')
  pythonClient = ws

  broadcastToGameClients({ type: 'status', connected: true })

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString())
      broadcastToGameClients(message)
    } catch {
      broadcastToGameClients({ type: 'command', text: data.toString() })
    }
  })

  ws.on('close', () => {
    console.log('Python speech service disconnected')
    pythonClient = null
    broadcastToGameClients({ type: 'status', connected: false })
  })

  ws.on('error', (err) => {
    console.error('Python service error:', err.message)
    pythonClient = null
  })
})

console.log(`WebSocket server ready`)
console.log(`- Frontend port: ${FRONTEND_PORT}`)
console.log(`- Python service port: ${PYTHON_PORT}`)
