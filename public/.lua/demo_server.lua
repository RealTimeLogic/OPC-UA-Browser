local ua = require("opcua.api")

local s = ua.StatusCode
local uaBinaryServer = require("opcua.binary.server")
local uaModel = require("opcua.model.init")
local uaClientSock = require("opcua.socket_rtl").newClientSock
local uaServices = require("opcua.services")
local addVariables = require("add_variables")
local dynamicSimulation = require("dynamic_simulation")
local appCert = require("opcua.app_cert")

local fmt = string.format
local traceD = ua.trace.dbg
local traceI = ua.trace.inf
local traceE = ua.trace.err
local demoServer = {}

local function runServer(sock, config)
  local errOn = config.logging.services.errOn
  local dbgOn = config.logging.services.dbgOn

  local model = uaModel.getBaseModel(config)
  -- Minimal models cannot emit server-state events or audit events.
  if model.Nodes["i=2041"] == nil then -- BaseEventType
    config.events.enabled = false
    config.events.auditing = false
  end
  local services = uaServices.new(config, model)
  services:start()

  addVariables(model)
  local simulation = dynamicSimulation.new(model, services, {
    eventsEnabled = config.events.enabled,
  })
  simulation:start()

  local endpoint = config.endpoints[1]

  local binaryServer = uaBinaryServer.new(endpoint, config, services, model)
  local uaSock = uaClientSock(sock, config)
  local server = binaryServer:acceptConnection(uaSock)

  while true do
    if dbgOn then traceD(fmt("socket | %s processing next message", sock)) end
    local suc,err = pcall(server.processData, server)
    if not suc then
      if errOn and err ~= s.BadCommunicationError then traceE(fmt("socket | %s error '%s'", sock, err)) end
      break
    end
  end

  simulation:shutdown()
  services:shutdown()
end

local function createServerConfig(loadconf)
  local hostname = loadconf.host or "localhost"
  local endpointUrl = "opc.tcp://"..hostname..":4841"

  local serverConfig = {
    -- Application name
    applicationName="RealTimeLogic OPCUA Demo Server",

    -- Application URI should be equal to
    -- URI subject alternative name extention in the certificate
    applicationUri="urn:RealTimeLogic:opcua:demo-server",
    listenAddress = "*",
    listenPort = 4841,

    -- Size of buffer is allocated for one chunk.
    -- Minimum size 8192.
    bufSize = 65536,

    endpoints = {
      {
        endpointUrl=endpointUrl,
      }
    },

    securePolicies = {
      { -- #1
        securityPolicyUri = "http://opcfoundation.org/UA/SecurityPolicy#None",
      },
      { -- #2
        securityPolicyUri = "http://opcfoundation.org/UA/SecurityPolicy#Basic128Rsa15",
        securityMode = 3, -- SignAndEncrypt,
      },
      { -- #3
        securityPolicyUri = "http://opcfoundation.org/UA/SecurityPolicy#Basic256Sha256",
        securityMode = 3, -- SignAndEncrypt,
      },
    },

    userIdentityTokens = {
      {
        policyId = "anonymous",
        tokenType = 0, -- ua.UserTokenType.Anonymous
      },
      {
        policyId = "username",
        tokenType = 1, -- ua.UserTokenType.UserName
        -- Encrypt username tokens with the same explicit policy on every endpoint.
        securityPolicyUri = "http://opcfoundation.org/UA/SecurityPolicy#Basic256Sha256",
      },
      {
        policyId = "x509",
        tokenType = 2, -- ua.UserTokenType.Certificate
      }
    },

    logging = {
      socket = {
        dbgOn = false,
        infOn = false,
        errOn = false
      },
      binary = {
        dbgOn = false,
        infOn = false,
        errOn = false
      },
      services = {
        dbgOn = false,
        infOn = false,
        errOn = false
      }
    }
  }

  return serverConfig
end

function demoServer.start(srvSock)
  traceI("Start OPCUA server")

  local checkConfig = require("opcua.config")
  local loadconf = require("loadconf")
  local serverConfig = loadconf.uaServer

  local infOn

  if not serverConfig then
    serverConfig = createServerConfig(loadconf)
  end

  if not serverConfig.endpoints[1].endpointUrl then
    error("Secure policy endpoint URL is not set")
  end

  local url, err = ua.parseUrl(serverConfig.endpoints[1].endpointUrl)
  if err then
    error(err)
  end

  local cert, key = appCert.genServerCertificate(
    url.host, serverConfig.applicationName, serverConfig.applicationUri)
  serverConfig.certificate = cert
  serverConfig.key = key

  local users = {
    admin = "12345"
  }

  serverConfig.authenticate = function(tokenType, token, user)
    local accessPermitted = false
    if tokenType == "anonymous" then
      if infOn then traceI("Anonymous token") end
      accessPermitted = true
    elseif tokenType == "username" then
      if infOn then traceI(string.format("Checking user name '%s' and password.", user)) end
      local password = users[user]
      if password ~= nil and token == password then
        accessPermitted = true
      end
    elseif tokenType == "x509" then
      if infOn then traceI("Checking user certificate.") end
      local cert = ba.parsecert(token)
      if cert ~= nil then
        if infOn then traceI("x509 certificate commom name: ", cert.subject.commonname) end
        accessPermitted = true
      end
    end

    if accessPermitted then
      if infOn then traceI("Access permitted") end
    else
      if infOn then traceI("Access denied") end
    end

    return accessPermitted
  end

  -- Check server configuration and expand all options
  checkConfig.server(serverConfig)

  infOn = serverConfig.logging.services.infOn

  local endpoint = serverConfig.endpoints[1]
  if not srvSock then
    if infOn then traceI("Binding server on port "..endpoint.listenPort) end
    local bindErr
    srvSock, bindErr = ba.socket.bind(endpoint.listenPort)
    if not srvSock then
      error(fmt("Cannot bind OPC UA demo server on port %d: %s", endpoint.listenPort, tostring(bindErr)))
    end
  end
  traceI("Ready endpoint: "..endpoint.endpointUrl)

  local function accept(listener)
    while true do
      if infOn then traceI("Waiting for connection...") end
      local clientSock = listener:accept()
      if not clientSock then
        break
      end

      if infOn then traceI("New connection from "..clientSock:peername()) end
      clientSock:event(runServer, "s", serverConfig)
    end
  end
  srvSock:event(accept, "r")
end

return demoServer
