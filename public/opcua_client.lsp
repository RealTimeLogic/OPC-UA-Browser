<?lsp
local ua = require("opcua.api")
local copy = require("opcua.tools").copy
local clientConfig = app.clientConfig
local connections = app.connections

local function supportedPolicy(uri)
   if not uri or uri == "" then return true end
   for _, policy in ipairs(clientConfig.securePolicies) do
      if policy.securityPolicyUri == uri then return true end
   end
   return false
end

-- ByteStrings must be base64, not arbitrary binary inside a JSON string.
local function jsonVariant(value)
   local function convert(item)
      if value.Type == ua.VariantType.ByteString then return ba.b64encode(item) end
      if value.Type == ua.VariantType.DataValue or value.Type == ua.VariantType.Variant then
         jsonVariant(item)
      end
      return item
   end
   if value.Value ~= nil then
      if value.IsArray then
         for i, item in ipairs(value.Value) do value.Value[i] = convert(item) end
      else
         value.Value = convert(value.Value)
      end
   end
end

local function encodeCertificate(endpoint)
   if endpoint.ServerCertificate then
      endpoint.ServerCertificate = ba.b64encode(endpoint.ServerCertificate)
   end
end

local function opcUaClient(wsSock)
   local client
   connections[wsSock] = true
   local cleanup <close> = setmetatable({}, {__close = function()
      connections[wsSock] = nil
      if client then pcall(client.disconnect, client) end
      wsSock:close()
   end})
   local js = require("JSONS").create({}, wsSock)
   while true do
      local request = js:get()
      if type(request) ~= "table" or not request.id then break end
      local resp = {id = request.id}
      local ok, err = pcall(function()
         if request.ConnectEndpoint then
            if client then client:disconnect() end
            local config = copy(clientConfig)
            config.cosocketMode = true
            client = ua.newClient(config)
            connections[wsSock] = client
            local params = request.ConnectEndpoint
            resp.Error = client:connect(params.EndpointUrl, params.TransportProfileUri)
         elseif not client then
            resp.Error = "OPC UA client not connected"
         elseif request.OpenSecureChannel then
            local params = request.OpenSecureChannel
            local cert = params.ServerCertificate
            if cert == ba.json.null then cert = nil end
            if cert then cert = ba.b64decode(cert) end
            resp.Data, resp.Error = client:openSecureChannel(
               params.TimeoutMs or 3600000, params.SecurityPolicyUri or ua.SecurityPolicy.None,
               params.SecurityMode or ua.MessageSecurityMode.None, cert)
         elseif request.CloseSecureChannel then
            resp.Error = client:closeSecureChannel()
         elseif request.CreateSession then
            local params = request.CreateSession
            resp.Data, resp.Error = client:createSession(params.SessionName, params.SessionTimeout)
            if resp.Data then
               encodeCertificate(resp.Data)
               for _, endpoint in ipairs(resp.Data.ServerEndpoints or {}) do encodeCertificate(endpoint) end
               local signature = resp.Data.ServerSignature
               if signature and signature.Signature then signature.Signature = ba.b64encode(signature.Signature) end
            end
         elseif request.ActivateSession then
            local params = request.ActivateSession
            resp.Data, resp.Error = client:activateSession(params.PolicyId, params.Identity, params.Secret)
         elseif request.CloseSession then
            resp.Data, resp.Error = client:closeSession()
         elseif request.GetEndpoints then
            resp.Data, resp.Error = client:getEndpoints(request.GetEndpoints)
            if resp.Data then
               local endpoints = {}
               for _, endpoint in ipairs(resp.Data.Endpoints) do
                  if supportedPolicy(endpoint.SecurityPolicyUri) then
                     encodeCertificate(endpoint)
                     local tokens = {}
                     for _, token in ipairs(endpoint.UserIdentityTokens) do
                        if token.TokenType == ua.UserTokenType.Anonymous or
                           ((token.TokenType == ua.UserTokenType.UserName or
                             token.TokenType == ua.UserTokenType.Certificate) and
                            supportedPolicy(token.SecurityPolicyUri)) then
                           tokens[#tokens + 1] = token
                        end
                     end
                     endpoint.UserIdentityTokens = tokens
                     endpoints[#endpoints + 1] = endpoint
                  end
               end
               resp.Data.Endpoints = endpoints
            end
         elseif request.FindServers then
            resp.Data, resp.Error = client:findServers(request.FindServers)
         elseif request.Browse then
            resp.Data, resp.Error = client:browse(request.Browse.NodeId)
         elseif request.Read then
            resp.Data, resp.Error = client:read(request.Read.NodeId)
            if resp.Data then
               for _, value in ipairs(resp.Data.Results) do jsonVariant(value) end
            end
         else
            resp.Error = "Unknown request type"
         end
         if resp.Data and resp.Data.ServerNonce then
            resp.Data.ServerNonce = ba.b64encode(resp.Data.ServerNonce)
         end
      end)
      if not ok then resp.Error = tostring(err) end
      if resp.Error then resp.Data = nil end
      if not wsSock:write(ba.json.encode(resp), true) then break end
   end
end

if request:header("Sec-WebSocket-Key") then
   local socket = ba.socket.req2sock(request)
   if socket then
      socket:event(opcUaClient, "s")
      return
   end
end
response:senderror(426, "Upgrade to WebSocket")
?>
