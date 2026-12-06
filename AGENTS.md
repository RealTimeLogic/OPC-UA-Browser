# AGENTS.md

## Frontend Agent

Frontend code is located in the `src` directory.

Frontend language is TypeScript.
Framework is React.

## Backend Agent

Backend code is located in the `public` directory. 
Backend language is LUA. Uses RealtimeLogic platform.

### LUA Style Guide

* **Tabs instead of spaces**
* **3 spaces per tab**
* **3 spaces per indentation level**

## Common Rules

1. Always use TypeScript for frontend code.
2. Write unit tests
3. Write integration tests
4. Write UI tests
5. Write end-to-end tests

## Build and Package `opc.zip`

Run the following commands from this directory, which contains `package.json`
and `create-archive.js`. Use Node.js 22 or later and npm 8 or later; the bundled
`opcua-client` requires Node.js 22 even though the app's own `engines` field
allows older versions. The two local dependency `.tgz` files must
be present; `npm ci` installs the versions recorded in `package-lock.json`.

```sh
# Install locked dependencies and check the application before packaging.
npm ci
npm run type-check
npm run test:unit
npm run build-only

# Package the contents of dist at the ZIP root, one directory above this checkout.
npm run dist -- ../opc.zip
```

In Windows PowerShell, use `npm.cmd` if execution policy prevents `npm.ps1`
from running. These commands do not require Make, Bash, or a workspace outside
this checkout. `npm run build` also runs an auto-fixing lint command; use the
commands above when packaging must preserve existing source edits.

`npm run dist` only archives existing build output; always rebuild first.
Pass `../opc.zip` explicitly: the archive script otherwise defaults to
`opcua-browser.zip` inside this directory. The required delivery is
`<parent-of-checkout>/opc.zip`, not a ZIP inside the checkout or `dist`.
The archive script's fixed console messages may still mention its default
filename; verify the requested output file itself.

Check ZIP integrity and confirm that these entries are at the archive root:

- `index.html`, `assets/`, and `favicon.ico` from the production frontend build;
- `.preload` and `.config`, including the leading dots;
- `.lua/demo_server.lua`, `.lua/add_variables.lua`, and
  `.lua/dynamic_simulation.lua` from `public`.

There must be no enclosing `dist/` or repository directory. Do not package
source files, `node_modules`, tests, logs, local configuration, or credentials.
Keep generated archives and test evidence out of commits.

## Test the Packaged Application with Mako

Use the intended Mako executable from `PATH`; identify it with `where.exe mako`
on Windows or `command -v mako` on POSIX, then run `mako -h` to record its
version. Do not silently rebuild or substitute another Mako executable.
Mako must supply the compatible OPC UA Lua stack, including `opcua.api`,
`opcua.ws.dir`, `opcua.ws.opcua_gateway`, and `opcua.ws.websocket`, together
with native namespace support. Full OPC UA support is required to validate
subscriptions and events.

From this checkout, run the actual ZIP in the foreground:

```sh
# Use the checked-in test ports and load the package, not public or dist.
mako -c mako.conf -l::../opc.zip
```

The checked-in `mako.conf` uses HTTP port 9500 and HTTPS port 9543. Check that
these ports and the bundled demo server's port 4841 are free first; stop only
test processes you started. For isolated runs, launch from a temporary working
directory and pass absolute paths to the same configuration and ZIP. Logs and
other writable runtime files then stay outside the source tree.

Open `http://localhost:9500/`. The package starts its bundled demo server at
`opc.tcp://localhost:4841` by default; no sibling `opcua-server` checkout is
needed for this packaged test. The browser connects through the same Mako
origin's `/ws/` endpoint using binary UACP. The retired JSON WebSocket endpoint
and its smoke tests do not validate this delivery.

The demo explicitly advertises `Basic256Sha256` for username tokens on every
endpoint, including a channel with security policy `None`. Retain this token
policy so the client and server agree on password encryption.

Verify the following against the packaged production assets:

1. The page, JavaScript, and CSS load without browser exceptions or missing
   assets. Mako logs `OPC UA browser WebSocket gateway ready` and starts the
   demo server without a Lua traceback.
2. Connect to the demo endpoint, discover endpoints, select `None, None`, log
   in anonymously, expand Objects, and read a demo variable's value.
3. Test a supported encrypted endpoint such as `Basic256Sha256` when offered;
   verify the browser application-certificate workflow and successful login.
   Check username authentication separately when offered; encrypted anonymous
   login does not establish that username tokens work. Verify that an incorrect
   password displays `BadUserAccessDenied`, then retry the correct password in
   the same dialog and browse/read a value. The regression is in
   `tests/encrypted_username.spec.ts`.
4. On a full server, create a subscription, observe a changing monitored value,
   and delete the monitored item and subscription. Check the Events page and
   its start/stop behavior when the server supplies events.
5. Disconnect, reconnect, and check an invalid endpoint's error and subsequent
   recovery. Inspect browser errors and the Mako trace after these actions.
6. Stop the owned Mako process, restart the same ZIP, and verify it loads again.

`npm run test:e2e` uses the development-server harness, including Vite and
development-only browser globals; it is not a substitute for testing
`../opc.zip`. Production-package tests should use the visible UI instead of
assuming `window.createUaClient` exists. Do not publish a package based only
on an HTTP 200 response or a successful ZIP operation.

Report the package path, size and SHA-256, Mako version, checks completed,
and any runtime limitations. Do not copy the package into another release
directory, commit changes, or publish it unless requested.
