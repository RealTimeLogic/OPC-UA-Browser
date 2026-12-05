local ua = require("opcua.api")

local function variables(model)
  local editor = model:edit()
  local objects = editor:objectsFolder()
  local variablesFolder = objects:addFolder("Variables", "ns=1;s=VarablesFolder")

  variablesFolder:addVariable("Boolean", {Type = ua.VariantType.Boolean, Value=true}, nil, "ns=1;s=Boolean")
  variablesFolder:addVariable("BooleanArray", {Type = ua.VariantType.Boolean, IsArray=true, Value={true, false, true}}, nil, "ns=1;s=BooleanArray")

  variablesFolder:addVariable("Byte", {Type = ua.VariantType.Byte, Value=1}, nil, "ns=1;s=Byte")
  variablesFolder:addVariable("ByteArray", {Type = ua.VariantType.Byte, IsArray=true, Value={1,2,3}}, nil, "ns=1;s=ByteArray")

  variablesFolder:addVariable("SByte", {Type = ua.VariantType.SByte, Value=-1}, nil, "ns=1;s=SByte")
  variablesFolder:addVariable("SByteArray", {Type = ua.VariantType.SByte, IsArray=true, Value={-1,2,-3}}, nil, "ns=1;s=SByteArray")

  variablesFolder:addVariable("Int16", {Type = ua.VariantType.Int16, Value=-1024}, nil, "ns=1;s=Int16")
  variablesFolder:addVariable("Int16Array", {Type = ua.VariantType.Int16, IsArray=true, Value={-1024,2048,-3072}}, nil, "ns=1;s=Int16Array")

  variablesFolder:addVariable("UInt16", {Type = ua.VariantType.UInt16, Value=1024}, nil, "ns=1;s=UInt16")
  variablesFolder:addVariable("UInt16Array", {Type = ua.VariantType.UInt16, IsArray=true, Value={1024,2048,3072}}, nil, "ns=1;s=UInt16Array")

  variablesFolder:addVariable("Int32", {Type = ua.VariantType.Int32, Value=-131072}, nil, "ns=1;s=Int32")
  variablesFolder:addVariable("Int32Array", {Type = ua.VariantType.Int32, IsArray=true, Value={-131072,262144,-524288}}, nil, "ns=1;s=Int32Array")

  variablesFolder:addVariable("UInt32", {Type = ua.VariantType.UInt32, Value=131072}, nil, "ns=1;s=UInt32")
  variablesFolder:addVariable("UInt32Array", {Type = ua.VariantType.UInt32, IsArray=true, Value={131072,262144,524288}}, nil, "ns=1;s=UInt32Array")

  variablesFolder:addVariable("Int64", {Type = ua.VariantType.Int64, Value=-131072}, nil, "ns=1;s=Int64")
  variablesFolder:addVariable("Int64Array", {Type = ua.VariantType.Int64, IsArray=true, Value={131072,262144,524288}}, nil, "ns=1;s=Int64Array")

  variablesFolder:addVariable("UInt64", {Type = ua.VariantType.UInt64, Value=131072}, nil, "ns=1;s=UInt64")
  variablesFolder:addVariable("UInt64Array", {Type = ua.VariantType.UInt64, IsArray=true, Value={131072,262144,524288}}, nil, "ns=1;s=UInt64Array")

  variablesFolder:addVariable("Float", {Type = ua.VariantType.Float, Value=1.1}, nil, "ns=1;s=Float")
  variablesFolder:addVariable("FloatArray", {Type = ua.VariantType.Float, IsArray=true, Value={1.1,2.2,3.3}}, nil, "ns=1;s=FloatArray")

  variablesFolder:addVariable("Double", {Type = ua.VariantType.Double, Value=1000000.000001}, nil, "ns=1;s=Double")
  variablesFolder:addVariable("DoubleArray", {Type = ua.VariantType.Double, IsArray=true, Value={10000.00001,200000.000002,300000.000003}}, nil, "ns=1;s=DoubleArray")

  variablesFolder:addVariable("String", {Type = ua.VariantType.String, Value="Hello"}, nil, "ns=1;s=String")
  variablesFolder:addVariable("StringArray", {Type = ua.VariantType.String, IsArray=true, Value={"Hello", ",", "World", "!!!"}}, nil, "ns=1;s=StringArray")

  variablesFolder:addVariable("Guid", {
    Type = ua.VariantType.Guid,
    Value=ua.createGuid()
  },
  nil,
  "ns=1;s=Guid"
  )
  variablesFolder:addVariable("GuidArray", {
    Type = ua.VariantType.Guid,
    IsArray = true,
    Value = {
      ua.createGuid(),
      ua.createGuid(),
      ua.createGuid()
    }
  }, nil, "ns=1;s=GuidArray")

  variablesFolder:addVariable("ByteString", {Type = ua.VariantType.ByteString, Value="\1\2\3\4"}, nil, "ns=1;s=ByteString")
  variablesFolder:addVariable("ByteStringArray", {Type = ua.VariantType.ByteString, IsArray=true, Value={"\1\2\3\4\5", "\6", "\7\8\9", "\a\2\3"}}, nil, "ns=1;s=ByteStringArray")

  variablesFolder:addVariable("XmlElement", {
    Type = ua.VariantType.XmlElement,
    Value = '<opcua></opcua>'
  }, nil, "ns=1;s=XmlElement")
  variablesFolder:addVariable("XmlElementArray", {
    Type = ua.VariantType.XmlElement,
    IsArray = true,
    Value = {
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
      '<opcua></opcua>',
    }
  }, nil, "ns=1;s=XmlElementArray")

  variablesFolder:addVariable("NodeId", {Type = ua.VariantType.NodeId, Value="ns=100;i=65536"}, nil, "ns=1;s=NodeId")
  variablesFolder:addVariable("NodeIdArray", {Type = ua.VariantType.NodeId, IsArray=true, Value={"ns=10;i=100", "ns=11;i=1001", "ns=12;s=hello"}}, nil, "ns=1;s=NodeIdArray")

  variablesFolder:addVariable("ExpandedNodeId", {Type = ua.VariantType.ExpandedNodeId, Value="ns=11;i=100"}, nil, "ns=1;s=ExpandedNodeId")
  variablesFolder:addVariable("ExpandedNodeIdArray", {Type = ua.VariantType.ExpandedNodeId, IsArray=true, Value={"ns=13;i=100", "ns=14;i=1001", "ns=15;s=hello"}}, nil, "ns=1;s=ExpandedNodeIdArray")

  variablesFolder:addVariable("StatusCode", {Type = ua.VariantType.StatusCode, Value=ua.StatusCode.BadAttributeIdInvalid}, nil, "ns=1;s=StatusCode")
  variablesFolder:addVariable("StatusCodeArray", {Type = ua.VariantType.StatusCode, IsArray=true, Value={ua.StatusCode.BadAttributeIdInvalid, ua.StatusCode.Good}}, nil, "ns=1;s=StatusCodeArray")

  variablesFolder:addVariable("QualifiedName", {
    Type = ua.VariantType.QualifiedName,
    Value = {Name="QualifiedNameValue", ns=10}
  }, nil, "ns=1;s=QualifiedName")

  variablesFolder:addVariable("QualifiedNameArray", {
    Type = ua.VariantType.QualifiedName,
    IsArray = true,
    Value = {
      {Name="QualifiedName1",ns=1},
      {Name="QualifiedName2",ns=2},
      {Name="QualifiedName3",ns=3},
      {Name="QualifiedName6",ns=6},
      {Name="QualifiedName7",ns=7},
      {Name="QualifiedName8",ns=8},
      {Name="QualifiedName9",ns=9},
      {Name="QualifiedName10",ns=10},
    }
  }, nil, "ns=1;s=QualifiedNameArray")

  variablesFolder:addVariable("LocalizedText", {
    Type = ua.VariantType.LocalizedText,
    Value = {Text="LocalizedTextValue", Locale="en-US"}
  }, nil, "ns=1;s=LocalizedText")
  variablesFolder:addVariable("LocalizedTextArray", {
    Type = ua.VariantType.LocalizedText,
    IsArray = true,
    Value = {
      {Text="LocalizedTextValue0", Locale="en-US"},
      {Text="LocalizedTextValue1", Locale="en-US"},
      {Text="LocalizedTextValue2", Locale="en-US"},
      {Text="LocalizedTextValue3", Locale="en-US"},
      {Text="LocalizedTextValue4", Locale="en-US"},
      {Text="LocalizedTextValue5", Locale="en-US"},
      {Text="LocalizedTextValue6", Locale="en-US"},
      {Text="LocalizedTextValue7", Locale="en-US"},
      {Text="LocalizedTextValue8", Locale="en-US"},
      {Text="LocalizedTextValue9", Locale="en-US"},
    }
  }, nil, "ns=1;s=LocalizedTextArray")

  variablesFolder:addVariable("ExtensionObject", {
    Type = ua.VariantType.ExtensionObject,
    Value = {
      TypeId="i=10000",
      Body="\1\2\3\4\5\6"
    }
  }, nil, "ns=1;s=ExtensionObject")

  variablesFolder:addVariable("ExtensionObjectArray", {
    Type = ua.VariantType.ExtensionObject,
    IsArray = true,
    Value = {
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
      {TypeId="i=10000",Body="\1\2\3\4\5\6"},
    }
  }, nil, "ns=1;s=ExtensionObjectArray")


  local dataValue = {
    Type = ua.VariantType.DataValue,
    Value = {
      Type = ua.VariantType.Byte,
      Value=1,
      StatusCode = ua.StatusCode.Good,
      SourceTimestamp = os.time() - 1,
      ServerTimestamp = os.time(),
      SourcePicoseconds = 100,
      ServerPicoseconds = 200
    }
  }

  variablesFolder:addVariable("DataValue", {-- DataValue
    Type = ua.VariantType.DataValue,
    Value = dataValue,
  }, nil, "ns=1;s=DataValue")

  variablesFolder:addVariable("DataValueArray", {
    Type = ua.VariantType.DataValue,
    IsArray = true,
    Value = { -- Array of DataValue
      {--#1
        Type = ua.VariantType.Byte,
        Value=1,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time() - 1,
        ServerTimestamp = os.time(),
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#2
        Type = ua.VariantType.SByte,
        Value=1,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time() - 1,
        ServerTimestamp = os.time(),
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#3
        Type = ua.VariantType.Int16,
        Value=1,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time() - 1,
        ServerTimestamp = os.time(),
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#4
        Type = ua.VariantType.UInt16,
        Value=1,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time() - 1,
        ServerTimestamp = os.time(),
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#5
        Type = ua.VariantType.Double,
        Value=1.1,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time(),
        ServerTimestamp = os.time() + 1,
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#6
        Type = ua.VariantType.Float,
        Value=1.1,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time(),
        ServerTimestamp = os.time() + 1,
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#7
        Type = ua.VariantType.UInt64,
        Value=122234567789,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time(),
        ServerTimestamp = os.time() + 1,
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#8
        Type = ua.VariantType.String,
        Value="StringElement",
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time(),
        ServerTimestamp = os.time() + 1,
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#9
        Type = ua.VariantType.StatusCode,
        Value=ua.StatusCode.BadInternalError,
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time(),
        ServerTimestamp = os.time() + 1,
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      },
      {--#10
        Type = ua.VariantType.DateTime,
        Value=os.time(),
        StatusCode = ua.StatusCode.Good,
        SourceTimestamp = os.time(),
        ServerTimestamp = os.time() + 1,
        SourcePicoseconds = 100,
        ServerPicoseconds = 200
      }
    }
  }, nil, "ns=1;s=DataValueArray")


  local diagnosticInfo = {
    SymbolicId = -1,
    NsUri = -1,
    Locale = -1,
    LocalizedText = -1,
    AdditionalInfo = "AdditionalInfo",
    InnerStatusCode = ua.StatusCode.BadNodeAttributesInvalid,
    InnerDiagnosticInfo = {
      SymbolicId = -1,
      NsUri = -1,
      Locale = -1,
      LocalizedText = -1,
      AdditionalInfo = "InnerAdditionalInfo",
      InnerStatusCode = ua.StatusCode.BadNodeAttributesInvalid,
    }
  }

  variablesFolder:addVariable("DiagnosticInfo", { --DiagnosticInfoArray
    Type = ua.VariantType.DiagnosticInfo,
    Value = diagnosticInfo,
  }, nil, "ns=1;s=DiagnosticInfo")

  variablesFolder:addVariable("DiagnosticInfoArray", { --DiagnosticInfoArray
    Type = ua.VariantType.DiagnosticInfo,
    IsArray = true,
    Value = {
      diagnosticInfo,
      diagnosticInfo,
      diagnosticInfo,
      diagnosticInfo,
      diagnosticInfo,
      diagnosticInfo,
      diagnosticInfo,
      diagnosticInfo,
    }
  }, nil, "ns=1;s=DiagnosticInfoArray")

  editor:save()

end

return variables
