// Run with Node 22+ against a running Mako and the bundled demo server.
// node tests/mako-smoke.mjs [ws-url] [opc-url] [user-cert.pem user-key.pem]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const [wsUrl = 'ws://localhost:9357/opcua_client.lsp',
  endpointUrl = 'opc.tcp://localhost:4841', certPath, keyPath] = process.argv.slice(2);

async function connect() {
  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, {once: true});
    socket.addEventListener('error', reject, {once: true});
  });
  let id = 0;
  return {
    socket,
    request(data, expectError = false) {
      return new Promise((resolve, reject) => {
        const requestId = ++id;
        const timer = setTimeout(() => {
          socket.removeEventListener('message', receive);
          reject(new Error('Request timed out'));
        }, 10000);
        function receive(event) {
          try {
            const response = JSON.parse(event.data);
            assert.equal(response.id, requestId);
            clearTimeout(timer);
            socket.removeEventListener('message', receive);
            if (expectError) assert.ok(response.Error, 'Expected service error');
            else assert.ok(!response.Error, String(response.Error));
            resolve(response.Data);
          } catch (error) { reject(error); }
        }
        socket.addEventListener('message', receive);
        socket.send(JSON.stringify({id: requestId, ...data}));
      });
    },
  };
}

const discovery = await connect();
let endpoints;
try {
  await discovery.request({Browse: {NodeId: 'i=84'}}, true);
  await discovery.request({ConnectEndpoint: {EndpointUrl: 'invalid://endpoint'}}, true);
  await discovery.request({ConnectEndpoint: {EndpointUrl: endpointUrl}});
  await discovery.request({OpenSecureChannel: {}});
  const result = await discovery.request({GetEndpoints: {}});
  endpoints = result.Endpoints;
  assert.equal(endpoints.length, 4);
  assert.deepEqual(new Set(endpoints.map(e => e.SecurityPolicyUri.split('#')[1])),
    new Set(['None', 'Basic128Rsa15', 'Basic256Sha256', 'Aes128_Sha256_RsaOaep']));
  await discovery.request({CloseSecureChannel: {}});
} finally { discovery.socket.close(); }
console.log('PASS discovery, invalid requests and recovery');

let sessions = 0;
async function browseSession(endpoint, tokenType, rejectPassword = false) {
  const client = await connect();
  try {
    await client.request({ConnectEndpoint: {EndpointUrl: endpointUrl}});
    await client.request({OpenSecureChannel: endpoint});
    await client.request({CreateSession: {SessionName: 'browser-smoke', SessionTimeout: 60000}});
    const policy = endpoint.UserIdentityTokens.find(t => t.TokenType === tokenType);
    assert.ok(policy);
    const params = {PolicyId: policy.PolicyId};
    if (tokenType === 1) Object.assign(params, {Identity: 'admin', Secret: 'admin'});
    if (tokenType === 2) Object.assign(params, {
      Identity: readFileSync(certPath, 'utf8'), Secret: readFileSync(keyPath, 'utf8'),
    });
    if (rejectPassword) {
      await client.request({ActivateSession: {...params, Secret: 'wrong-password'}}, true);
    }
    await client.request({ActivateSession: params});
    const root = await client.request({Browse: {NodeId: 'i=84'}});
    assert.ok(root.Results[0].References.some(r => r.NodeId === 'i=85'));
    const objects = await client.request({Browse: {NodeId: 'i=85'}});
    assert.ok(objects.Results[0].References.some(r => r.BrowseName.Name === 'Variables'));
    const values = {
      Double: 1000000.000001, String: 'Hello', Boolean: true,
      ByteString: 'AQIDBA==', DoubleArray: [10000.00001, 200000.000002, 300000.000003],
    };
    for (const [name, value] of Object.entries(values)) {
      const result = await client.request({Read: {NodeId: 'ns=1;s=' + name}});
      assert.equal(result.Results[12].StatusCode, 0);
      assert.deepEqual(result.Results[12].Value, value);
    }
    const missing = await client.request({Read: {NodeId: 'ns=1;s=does-not-exist'}});
    assert.notEqual(missing.Results[12].StatusCode, 0);
    await client.request({CloseSession: {}});
    await client.request({CloseSecureChannel: {}});
    sessions++;
    console.log(`PASS ${endpoint.SecurityPolicyUri.split('#')[1]} token=${tokenType}`);
  } finally { client.socket.close(); }
}

for (const endpoint of endpoints) {
  await browseSession(endpoint, 0);
  await browseSession(endpoint, 1, true);
  if (certPath && keyPath) await browseSession(endpoint, 2);
}
await Promise.all([browseSession(endpoints[0], 0), browseSession(endpoints[2], 0)]);
console.log(`PASS concurrent browsers; ${sessions} sessions completed`);
