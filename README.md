# OPC UA Browser

This OPC UA browsing tool, designed for the [Mako server](https://makoserver.net/),  includes an HTML based OPC UA browser user interface and a server-side OPC UA client. The OPC UA browser user interface is implemented as an HTML, and JavaScript powered Single Page Application (SPA). The SPA runs in the browser and communicates with the server-side OPC UA client using WebSockets.

![OPC UA Web Client Block Diagram](web-client-opc-ua.png)

The HTML user interface offers a straightforward way to connect to any OPC UA server using an OPC UA client located on the server. As an added convenience, an OPC UA server automatically starts on the same machine as the OPC UA client, eliminating the need to run multiple Mako servers independently.
Once the server is operational, it can be accessed by typing the endpoint URL 'opc.tcp://localhost:4841' into your web browser. The term 'localhost' in the URL is used because the example server runs on the same machine as the OPC UA client webpage. This setup allows you to quickly test the OPC UA client without the need to launch a separate third-party OPC UA server.

The client's default OPC UA endpoint address is to the local OPC UA
server. You can use any OPC UA server address, such as the 
public OPC UA server: opc.tcp://opcuaserver.com:48010. You can also
connect external OPC UA clients to the embedded OPC UA server. See
the [OPC UA Client to Server Tutorial](https://realtimelogic.com/ba/opcua/thirdparty_clients.html)
in the OPC UA main documentation for how to connect various OPC UA
clients.

## Running the OPC UA browsing tool:

This version requires Mako with the **full OPC UA 0.16.1** stack enabled.
It has been tested with the native Windows Mako 4.3 build (BAS 7104).
The minimal OPC UA resource package is not the browser's release target.

To run this tool, you must use the Mako Server as the [OPC UA foundation](https://realtimelogic.com/ba/opcua/index.html). Begin by downloading and installing the Mako Server specific to your platform. You can find the download and installation instructions [here](https://makoserver.net/download/overview/)


Next, download the [latest OPC UA release](https://github.com/RealTimeLogic/OPC-UA-Browser/releases). Once downloaded, place the archive in the same folder as the Mako Server executable.

To run the application, follow these steps:

1. In the Command Prompt window, use the "cd" command followed by the directory path to change to the directory where the Mako Server executable is located.

   ```
      cd c:\mako
   ```

2. To start the OPC UA client application.

   Start the tool with default settings as follows:
   ```
      >mako -l::opcua-browser.zip

      Mako Server. Version 4.3
      BAS lib 7104. Build date: Dec  5 2026
      Copyright (c) Real Time Logic.

      Mounting /D/mako/mako.zip
      Server listening on IPv6 port 80
      Server listening on IPv4 port 80
      Loading certificate MakoServer
      SharkSSL server listening on IPv6 port 443
      SharkSSL server listening on IPv4 port 443
      1: Initializing OPCUA
      Loading opcua-browser.zip as "root application" : ok
   ```

3. To access the OPC UA Web Client, open a web browser and enter the following URL: http://localhost:portno

   Replace "portno" with the appropriate port number that the Mako
   Server is listening on. By default, the Mako Server listens on
   port 80 for HTTP connections or port 9357 if it cannot open port 80.

4. In the modal that appears, enter the URL of the OPC UA endpoint
   and provide the necessary authentication parameters. If you're
   conducting testing, you can use the default address for the
   OPC UA server, which is 'opc.tcp://localhost:4841'. As previosly mentioned, the OPC UA client also includes an OPC UA server bundled in the same archive. If you have your own OPC UA server, you will need to
enter its specific URL.

   Default user name for username authentication:
   - username: 'admin'
   - password: 'admin'

Set the credentials if you are connecting to your own OPC UA server. You may also authenticate using an X509 certificate if your OPC UA server requires certificate authentication.

5. Click on login button.

6. Once the connection is established, you will be presented with a root node. To explore its contents, click the plus (+) symbol in the browser to expand the root node. In the right panel, you will find the OPC UA attributes and their corresponding values, providing detailed information about the node.

Check out the following slideshow, which demonstrates the step-by-step process of connecting to an OPC UA server and browsing its nodes:

![OPC UA Web Client Slides](web-client-slides.gif)

## Configuration file

By default, the bundled demo listens on `opc.tcp://localhost:4841` and accepts
anonymous login, `admin` / `admin`, or a user certificate and its PEM private
key. It is a local demonstration server; its certificate login checks the
certificate format, not a production trust list. Set `uaServer=false` in
`mako.conf` to disable the demo when connecting to another server.

Client and demo-server certificates are generated with `opcua.app_cert` on
first startup and retained under `cert/opcua-browser` in Mako's home directory.
That directory must be writable. No private keys are included in the archive.
To supply your own identity, set both `certificate` and `key` in `uaClient`
or `uaServer`. Custom `uaServer` configuration must include its application
name, URI, endpoints, security policies, and user identity token policies.
If you change the generated identity's application URI or server hostname,
remove its cached certificate/key pair while Mako is stopped so it is regenerated.

The OPC UA client application utilizes a logging configuration and
retrieves user information from a Mako configuration file. The following example shows a configuration file:

```
tracelogger = {
    priority = 1 -- Filters out lower priority messages
}

users = {
    user = "password",
    admin = "12345"
}
```

By default, the Mako server reads the configuration file 'mako.conf'. If you want to use a specific configuration file, you can use the following command line:

```
>mako -c mako.conf -l::opcua-browser.zip
```

For more information on the configuration file, please refer to the [Mako server's configuration file](https://realtimelogic.com/ba/doc/?url=Mako.html#cfgfile)


## Building the OPC UA Browser from sources:

The OPC UA browser must be assembled using the following:
- [NodeJS](https://nodejs.org/) (version 18 or later; acceptance tests require 22 or later)
- [Vue.js](https://vuejs.org/)
- [Pinia](https://pinia.vuejs.org/)

Install Node.JS, the additional tools are installed using the first command below:

```
npm ci
npm run create-zip
```

The second command should produce `opcua-browser.zip`

The pinned `opcua-client-0.11.0.tgz` supplies the existing Vue UI's TypeScript
types and HTTP client. The Lua backend uses Mako's OPC UA 0.16.1 stack through
the application's JSON/WebSocket proxy; the package does not bundle an old
Lua OPC UA stack.

### Windows acceptance test

Build and package, then run the archive with the new Windows Mako executable:

```bat
npm run type-check
npm run create-zip
mako.exe -lopc::opcua-browser.zip
```

Open `http://localhost/opc/` (use the HTTP port printed by Mako), select
`opc.tcp://localhost:4841`, click **Get endpoints**, select a policy and token,
then **Login**. Expand RootFolder, Objects, Variables and select Double.
The Value attribute should show `1000000.000001`. ByteString should show
`AQIDBA==` (base64).

The existing `src/utils/__tests__` suites use a separate external OPC UA
server. For local release acceptance, also check username and certificate
login, a rejected password followed by a successful retry, concurrent browsers,
and application reload with an active connection.

# Additional commands you may find helpful.

- **build** build with lint check
- **build-only** run build only without any lint, all files copy to folder dist
- **dist** create mako application zip archive from `dist' directory.
- **create-zip** run build only without any lint and create mako application (zip archive) from `dist' directory.
- **dev**   run development server
- **test**  run all tests
