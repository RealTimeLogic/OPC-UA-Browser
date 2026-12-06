import { useEffect, useState } from 'react'
import { AddressSpaceTree, PropertiesTable } from '@realtimelogic/opcua-ui'
import { ReferenceDescription } from 'opcua-client'
import { useUaStore } from '../stores/useUaStore'

type BrowserPageProps = {
  onSubscribeEvents?: (node: ReferenceDescription) => void | Promise<void>
}

export default function BrowserPage({ onSubscribeEvents }: BrowserPageProps) {
  const { client, connected } = useUaStore()
  const [selectedNode, setSelectedNode] = useState<ReferenceDescription | null>(
    null,
  )
  const [refreshToken, setRefreshToken] = useState(0)

  useEffect(() => {
    if (!connected) {
      setSelectedNode(null)
    }
  }, [connected])

  return (
    <div className="d-flex flex-grow-1 overflow-hidden">
      <div
        className="d-flex flex-column"
        style={{
          width: '300px',
          minWidth: '200px',
          borderRight: '1px solid var(--border-color)',
        }}
      >
        <AddressSpaceTree
          client={connected ? client : null}
          selectedNodeId={selectedNode?.NodeId.toString() ?? null}
          onSelect={setSelectedNode}
          onRefresh={() => setRefreshToken((current) => current + 1)}
          onSubscribeEvents={onSubscribeEvents}
        />
      </div>

      <div className="flex-grow-1 d-flex flex-column overflow-hidden">
        <PropertiesTable
          client={connected ? client : null}
          selectedNode={selectedNode}
          refreshToken={refreshToken}
        />
      </div>
    </div>
  )
}
