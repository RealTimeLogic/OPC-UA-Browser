# OPC UA Browser

The OPC UA Browser is a React application hosted by Mako Server. The Mako
backend exposes `/ws/`, identifies UACP from the initial binary `HELF` message,
reads its target `opc.tcp://` URL, connects to that server, and forwards UACP
chunks without modifying them.

In production, the browser resolves the gateway under the page's deployment
path. For example, `https://example.com/opcua/browser/` uses
`wss://example.com/opcua/browser/ws/`. A reverse proxy must forward this path
to the backend's `/ws/` endpoint.

The old JSON command protocol and the server-side `opcua_client.lsp` client are
not used.

## Current protocol support

- WebSocket subprotocol: `opcua+uacp`
- Target transport: `opc.tcp`
- OPC UA security policy: `SecurityPolicy#None`
- Message security mode: `None`
- User authentication: Anonymous and Username when exposed by the selected
  endpoint

The connection sequence is performed in the browser:

1. Open WebSocket `/ws/` with the `opcua+uacp` subprotocol.
2. Send UACP `HEL` containing the target OPC UA endpoint URL.
3. Exchange `ACK`, `OPN`, and OPC UA service messages as binary WebSocket
   frames.
4. Create and activate the OPC UA session.

## Run for development

Install workspace dependencies from the repository root, then start the app:

```bash
npm install
npm run dev --workspace opcua-browser
```

The development server starts Mako once on port `9500` and Vite on port `5173`
(or the next available port). Set `OPCUA_BROWSER_PORT` to require a specific
Vite port. The development client connects directly to the Mako gateway.
Configure the Mako executable with `MAKO_BINARY` if it is not available as
`mako` or `../../bin/mako`.

## Build

From the repository root:

```bash
make opcua_browser
```

Or from this directory:

```bash
npm run build
npm run dist
```

The archive requires the repository's Lua OPC UA stack to be available to Mako,
including `opcua.ws.opcua_gateway` and `opcua.ws.websocket`.
