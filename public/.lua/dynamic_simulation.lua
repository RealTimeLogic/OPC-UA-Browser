local ua = require("opcua.api")

local AttributeId = ua.AttributeId
local EventNotifierType = ua.EventNotifierType
local ReferenceType = ua.ReferenceType
local StatusCode = ua.StatusCode
local VariantType = ua.VariantType

local ServerObject = "i=2253"
local BaseEventType = "i=2041"
local HighThreshold = 0.8
local LowThreshold = -0.8
local UpdateInterval = 500
local PhaseStep = math.pi / 20

local Simulation = {}
Simulation.__index = Simulation

local function addNodes(model, eventsEnabled)
  local editor = model:edit()
  local objects = editor:objectsFolder()

  local eventType
  if eventsEnabled then
    eventType = editor:addEventType("SineThresholdEventType")
    eventType:addProperty("Value", {
      Type = VariantType.Double,
      Value = 0,
    })
    eventType:addProperty("Threshold", {
      Type = VariantType.Double,
      Value = 0,
    })
    eventType:addProperty("Region", {
      Type = VariantType.String,
      Value = "normal",
    })
  end

  local folder = objects:addFolder(
    "Simulation", "ns=1;s=Simulation")
  local random = folder:addVariable("Random", {
    Type = VariantType.Double,
    Value = 0,
  }, nil, "ns=1;s=Simulation.Random")
  local counter = folder:addVariable("Counter", {
    Type = VariantType.UInt32,
    Value = 0,
  }, nil, "ns=1;s=Simulation.Counter")
  local sine = folder:addVariable("Sine", {
    Type = VariantType.Double,
    Value = 0,
  }, nil, "ns=1;s=Simulation.Sine")

  if eventsEnabled then
    folder.Attrs.EventNotifier = EventNotifierType.SubscribeToEvents
    editor:getNode(ServerObject):addReference(
      folder, ReferenceType.HasNotifier)
  end
  editor:save()

  return {
    eventType = eventType and eventType.Attrs.NodeId,
    folder = folder.Attrs.NodeId,
    random = random.Attrs.NodeId,
    counter = counter.Attrs.NodeId,
    sine = sine.Attrs.NodeId,
  }
end

local function valueToWrite(nodeId, variantType, value)
  return {
    NodeId = nodeId,
    AttributeId = AttributeId.Value,
    Value = {Type = variantType, Value = value},
  }
end

local function region(value)
  if value > HighThreshold then
    return "high", HighThreshold
  elseif value < LowThreshold then
    return "low", LowThreshold
  end
  return "normal"
end

function Simulation:emitThresholdEvent(value, currentRegion, threshold)
  local relation = currentRegion == "high" and "greater than" or "less than"
  self.services:emitEvent({
    EventType = self.nodes.eventType,
    SourceNode = self.nodes.folder,
    SourceName = "Sine simulation",
    Message = {Text = string.format(
      "Sine value %.3f is %s %.1f", value, relation, threshold)},
    Severity = 500,
    Fields = {
      Value = {Type = VariantType.Double, Value = value},
      Threshold = {Type = VariantType.Double, Value = threshold},
      Region = {Type = VariantType.String, Value = currentRegion},
    },
  })
end

function Simulation:tick()
  self.counter = self.counter == 0xFFFFFFFF and 0 or self.counter + 1
  self.phase = (self.phase + self.phaseStep) % (2 * math.pi)

  local randomValue = self.random()
  local sineValue = math.sin(self.phase)
  local response = self.services:write({NodesToWrite = {
    valueToWrite(self.nodes.random, VariantType.Double, randomValue),
    valueToWrite(self.nodes.counter, VariantType.UInt32, self.counter),
    valueToWrite(self.nodes.sine, VariantType.Double, sineValue),
  }})

  for _, result in ipairs(response.Results) do
    if result ~= StatusCode.Good then
      error("Dynamic simulation write failed with StatusCode "..result)
    end
  end

  local currentRegion, threshold = region(sineValue)
  if currentRegion ~= self.region then
    self.region = currentRegion
    if threshold and self.nodes.eventType then
      self:emitThresholdEvent(sineValue, currentRegion, threshold)
    end
  end
end

function Simulation:start()
  if self.timer then return end

  local timerFactory = self.timerFactory
  if not timerFactory then
    if not ba or not ba.timer then
      error("Dynamic simulation requires ba.timer")
    end
    timerFactory = ba.timer
  end

  self.timer = timerFactory(function()
    local success, err = pcall(self.tick, self)
    if not success then
      ua.trace.err("Dynamic simulation update failed: "..tostring(err))
    end
    return true
  end)
  self.timer:set(self.interval)
end

function Simulation:shutdown()
  if self.timer then
    self.timer:cancel()
    self.timer = nil
  end
end

local function new(model, services, options)
  options = options or {}
  -- Minimal stacks may omit both event services and the event model nodes.
  local eventsEnabled = options.eventsEnabled ~= false
    and type(services.emitEvent) == "function"
    and model.Nodes[BaseEventType] ~= nil
    and model.Nodes[ReferenceType.HasNotifier] ~= nil
  return setmetatable({
    services = services,
    nodes = addNodes(model, eventsEnabled),
    interval = options.interval or UpdateInterval,
    phaseStep = options.phaseStep or PhaseStep,
    random = options.random or math.random,
    timerFactory = options.timerFactory,
    counter = 0,
    phase = 0,
    region = "normal",
  }, Simulation)
end

return {new = new}
