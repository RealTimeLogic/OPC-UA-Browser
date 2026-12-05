local ua = require("opcua.api")
local copy = require("opcua.tools").copy

return function(makoConfig)
   local config = copy(makoConfig.uaServer or {
      applicationName = "RealTimeLogic OPCUA Demo Server",
      applicationUri = "urn:RealTimeLogic:opcua:demo-server",
      endpoints = {{endpointUrl = "opc.tcp://localhost:4841"}},
      securePolicies = {
         {securityPolicyUri = ua.SecurityPolicy.None},
         {securityPolicyUri = ua.SecurityPolicy.Basic128Rsa15, securityMode = 3},
         {securityPolicyUri = ua.SecurityPolicy.Basic256Sha256, securityMode = 3},
         {securityPolicyUri = ua.SecurityPolicy.Aes128_Sha256_RsaOaep, securityMode = 3},
      },
      userIdentityTokens = {
         {policyId = "anonymous", tokenType = ua.UserTokenType.Anonymous},
         {policyId = "username", tokenType = ua.UserTokenType.UserName},
         {policyId = "x509", tokenType = ua.UserTokenType.Certificate},
      },
   })
   local url = assert(ua.parseUrl(config.endpoints[1].endpointUrl))
   config.io = config.io or _G.io
   appreq("certificate")(config, "server", url.host)
   if not config.authenticate then
      local users = makoConfig.users or {admin = "admin"}
      config.authenticate = function(kind, token, user)
         if kind == "anonymous" then return true end
         if kind == "username" then return users[user] ~= nil and users[user] == token end
         -- This is a demo server; production servers must validate user trust.
         if kind == "x509" then return ba.parsecert(token) ~= nil end
         return false
      end
   end
   local server = ua.newServer(config)
   server:initialize()
   local ok, err = pcall(function()
      appreq("add_variables")(server.model)
      server:run()
   end)
   if not ok then
      server:shutdown()
      error(err)
   end
   trace("OPC UA demo server ready: ", config.endpoints[1].endpointUrl)
   return server
end
