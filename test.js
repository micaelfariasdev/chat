import WebSocket, { WebSocketServer } from 'ws'
import tmi from 'tmi.js'
import axios from 'axios'

const PORT = 8080
const KICK_PUSHER_URL = 'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0-rc2&flash=false'
const sessions = new Map()

function broadcastMessage(platform, username, content, color, session) {
  const msg = JSON.stringify({ platform, user: username, content, color: color || '#FFFFFF' })
  console.log(`[BROADCAST] Sessão: ${session.id} | Plataforma: ${platform} | Usuário: ${username}`)
  session.clients.forEach(ws => {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg)
  })
}

function parseKickMessage(message, session) {
  const msg = JSON.parse(message)
  if (msg.event === "App\\Events\\ChatMessageEvent") {
    const data = JSON.parse(msg.data.replace(/\\u00a0/g, " ").replace(/\\n/g, " ").replace(/\\\\/g, "\\"))
    broadcastMessage('kick', data.sender.username, data.content, data.sender.identity.color, session)
  }
}

async function cleanupKick(session) {
  if (session.kickPingInterval) clearInterval(session.kickPingInterval)
  session.kickPingInterval = null
  if (session.kickWSClient) {
    try {
      if (session.kickWSClient.readyState !== WebSocket.CLOSED) session.kickWSClient.close()
    } catch {}
  }
  session.kickWSClient = null
}

async function connectToTwitch(channelName, session) {
  if (session.twitchClient) {
    await session.twitchClient.disconnect().catch(() => {})
    session.twitchClient = null
    console.log(`[DEBUG - ${session.id}] Twitch anterior desconectado.`)
  }

  session.twitchChannel = channelName
  if (!channelName) return

  const client = new tmi.Client({ channels: [channelName] })

  client.on('message', (chan, tags, message, self) => {
    if (self) return

    const emotes = tags.emotes || {}
    if (Object.keys(emotes).length === 0) {
      broadcastMessage('twitch', tags['display-name'], message, tags.color, session)
      return
    }

    let parts = []
    let lastIndex = 0
    let emotePositions = []

    Object.entries(emotes).forEach(([id, positions]) => {
      positions.forEach(pos => {
        const [start, end] = pos.split('-').map(Number)
        emotePositions.push({ id, start, end })
      })
    })

    emotePositions.sort((a, b) => a.start - b.start)

    for (const { id, start, end } of emotePositions) {
      if (lastIndex < start) parts.push(message.slice(lastIndex, start))
      const emoteText = message.slice(start, end + 1)
      parts.push(`<img src="https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/1.0" alt="${emoteText}" style="height:28px;vertical-align:middle;">`)
      lastIndex = end + 1
    }

    if (lastIndex < message.length) parts.push(message.slice(lastIndex))
    const rendered = parts.join('')
    broadcastMessage('twitch', tags['display-name'], rendered, tags.color, session)
  })

  client.on('disconnected', reason => {
    if (session.twitchClient === client) console.log(`[DEBUG - ${session.id}] Twitch desconectado: ${reason}`)
  })

  await client.connect()
  session.twitchClient = client
  console.log(`[DEBUG - ${session.id}] Conectado ao Twitch: ${channelName}`)
}

async function connectToKickById(chatroomId, session) {
  await cleanupKick(session)
  console.log(`[DEBUG - ${session.id}] Tentando conectar ao Kick ID: ${chatroomId}`)
  if (!chatroomId) return

  const ws = new WebSocket(KICK_PUSHER_URL)
  let isClosedManually = false

  ws.on('open', () => {
    ws.send(JSON.stringify({ event: "pusher:subscribe", data: { channel: `chatrooms.${chatroomId}.v2` } }))
    console.log(`[DEBUG - ${session.id}] Subscrito no Kick ID: ${chatroomId}`)
  })

  ws.on('message', e => parseKickMessage(e.toString(), session))
  ws.on('error', () => {})

  ws.on('close', () => {
    if (!isClosedManually) setTimeout(() => connectToKickById(chatroomId, session), 5000)
  })

  session.kickWSClient = ws
  session.kickWSClient.originalClose = ws.close
  session.kickWSClient.close = function() {
    isClosedManually = true
    this.originalClose()
  }

  session.kickPingInterval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event: "pusher:ping", data: {} }))
  }, 30000)
}

const wss = new WebSocketServer({ port: PORT })

wss.on('connection', (ws, req) => {
  const urlParams = new URLSearchParams(req.url.slice(1))
  const sessionId = urlParams.get('session') || 'default'

  if (!sessions.has(sessionId)) sessions.set(sessionId, { 
    id: sessionId, 
    clients: new Set(), 
    twitchClient: null, 
    kickWSClient: null, 
    kickPingInterval: null,
    twitchChannel: '', 
    kickUsername: ''
  })

  const session = sessions.get(sessionId)
  session.clients.add(ws)
  console.log(`[DEBUG - ${sessionId}] Novo cliente conectado. Total clientes: ${session.clients.size}`)

  ws.send(JSON.stringify({
    type: 'CONFIG_UPDATE',
    twitchChannel: session.twitchChannel || '',
    kickUsername: session.kickUsername || ''
  }))

  ws.on('message', async msg => {
    const data = JSON.parse(msg)
    console.log(`[DEBUG - ${sessionId}] Mensagem Recebida do FRONTEND: Tipo=${data.type} | Valor=${data.chatroomId || data.channel}`)
    if (data.type === 'SET_KICK_ID') await connectToKickById(data.chatroomId, session)
    if (data.type === 'SET_CHANNEL') await connectToTwitch(data.channel, session)
  })

  ws.on('close', async () => {
    session.clients.delete(ws)
    console.log(`[DEBUG - ${sessionId}] Cliente desconectado. Clientes restantes: ${session.clients.size}`)
    if (session.clients.size === 0) {
      console.log(`[DEBUG - ${sessionId}] Encerrando recursos e removendo sessão.`)
      if (session.twitchClient) await session.twitchClient.disconnect().catch(() => {})
      await cleanupKick(session)
      sessions.delete(sessionId)
    }
  })
})

console.log(`Servidor WS rodando na porta ${PORT}...`)
