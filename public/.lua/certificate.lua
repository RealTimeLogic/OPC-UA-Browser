local appCert = require("opcua.app_cert")

local function read(io, name)
   local file = io:open(name)
   if not file then return end
   local data = file:read("a")
   file:close()
   return data
end

local function write(io, name, data)
   local file = assert(io:open(name, "w"))
   local ok, err = file:write(data)
   file:close()
   assert(ok, err)
end

return function(config, kind, hostname)
   if config.certificate or config.key then return end
   local home = ba.openio("home")
   local folder = "cert/opcua-browser"
   if not home:stat("cert") then assert(home:mkdir("cert")) end
   if not home:stat(folder) then assert(home:mkdir(folder)) end
   local certIo = ba.mkio(home, folder)
   local certName, keyName = kind..".pem", kind..".key"
   local cert, key = read(certIo, certName), read(certIo, keyName)
   if not cert or not key then
      if kind == "client" then
         cert, key = appCert.genClientCertificate(config.applicationName, config.applicationUri)
      else
         cert, key = appCert.genServerCertificate(hostname, config.applicationName, config.applicationUri)
      end
      write(certIo, keyName, key)
      write(certIo, certName, cert)
   end
   config.certificate, config.key = cert, key
end
