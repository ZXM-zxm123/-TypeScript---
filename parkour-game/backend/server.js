const WebSocket = require('ws')

const PORT = 8080
const PYTHON_WS_URL = 'ws://localhost:8081'

const wss = new WebSocket.Server({ port: PORT })

let pythonWs = null
const gameClients = new Set()

function forwardToPython(data) {
  if (pythonWs && pythonWs.readyState === WebSocket.OPEN) {
    pythonWs.send(JSON.stringify(data))
  }
}

function broadcastToGameClients(data) {
  const message = JSON.stringify(data)
  gameClients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message)
    }
  })
}

function connectToPython() {
  pythonWs = new WebSocket(PYTHON_WS_URL)

  pythonWs.on('open', () => {
    console.log('Connected to Python speech service')
    broadcastToGameClients({ type: 'status', connected: true })
  })

  pythonWs.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString())
      broadcastToGameClients(message)
    } catch {
      broadcastToGameClients({ type: 'command', text: data.toString() })
    }
  })

  pythonWs.on('close', () => {
    console.log('Disconnected from Python speech service, reconnecting...')
    broadcastToGameClients({ type: 'status', connected: false })
    setTimeout(connectToPython, 3000)
  })

  pythonWs.on('error', (err) => {
    console.error('Python WS error:', err.message)
  })
}

wss.on('connection', (ws) => {
  console.log('Game client connected')
  gameClients.add(ws)

  ws.send(JSON.stringify({ type: 'status', connected: !!pythonWs && pythonWs.readyState === WebSocket.OPEN }))

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString())
      if (message.type === 'game_action') {
        forwardToPython({ type: 'game_action', action: message.action, timestamp: Date.now() })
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

console.log(`WebSocket server running on port ${PORT}`)
connectToPython()
