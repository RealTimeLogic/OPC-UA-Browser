import { randomBytes } from 'node:crypto'
import { connect } from 'node:net'

const gatewayHost = 'localhost'
const gatewayPort = 9500
const gatewayPath = '/ws/'
const browserPort = Number(process.env.OPCUA_BROWSER_PORT ?? 5173)
const timeoutMs = 15000

function delay (timeout: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeout))
}

function probeGateway (): Promise<string | null> {
  return new Promise(resolve => {
    const socket = connect({ host: gatewayHost, port: gatewayPort })
    let response = ''
    let completed = false

    const finish = (error: string | null): void => {
      if (completed) return
      completed = true
      socket.destroy()
      resolve(error)
    }

    socket.setTimeout(1000, () => finish('WebSocket handshake timed out'))
    socket.on('error', error => finish(error.message))
    socket.on('connect', () => {
      const key = randomBytes(16).toString('base64')
      socket.write([
        `GET ${gatewayPath} HTTP/1.1`,
        `Host: ${gatewayHost}:${gatewayPort}`,
        'Connection: Upgrade',
        'Upgrade: websocket',
        'Sec-WebSocket-Version: 13',
        'Sec-WebSocket-Protocol: opcua+uacp',
        `Sec-WebSocket-Key: ${key}`,
        `Origin: http://localhost:${browserPort}`,
        '',
        '',
      ].join('\r\n'))
    })
    socket.on('data', data => {
      response += data.toString('latin1')
      const headerEnd = response.indexOf('\r\n\r\n')
      if (headerEnd === -1) return

      const headers = response.slice(0, headerEnd)
      const status = headers.split('\r\n', 1)[0]
      if (!/^HTTP\/1\.[01] 101\b/.test(status)) {
        finish(`WebSocket upgrade returned ${status}`)
        return
      }
      if (!/(?:^|\r\n)sec-websocket-protocol:[ \t]*opcua\+uacp[ \t]*(?:\r\n|$)/i.test(headers)) {
        finish('WebSocket upgrade did not select the opcua+uacp subprotocol')
        return
      }
      finish(null)
    })
  })
}

export default async function globalSetup (): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no response'

  while (Date.now() < deadline) {
    const error = await probeGateway()
    if (error === null) return
    lastError = error
    await delay(100)
  }

  throw new Error(
    `OPC UA WebSocket gateway is not ready at ws://${gatewayHost}:${gatewayPort}${gatewayPath}: ${lastError}`
  )
}
