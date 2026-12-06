const fs = require('fs');
const path = require('path');

const localMako = path.join(__dirname, '../../bin/mako');
const defaultMako = fs.existsSync(localMako) ? localMako : 'mako';

module.exports = {
  // Path to the mako binary - uses process.env.MAKO_BINARY, or falls back to systemwide 'mako'
  makoBinary: process.env.MAKO_BINARY || defaultMako,
  // The development server starts this local OPC UA server together with the gateway.
  opcuaServerUrl: process.env.OPCUA_ENDPOINT_URL || 'opc.tcp://localhost:4841'
};
