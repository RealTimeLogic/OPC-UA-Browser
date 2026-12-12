import { useState, useEffect } from 'react'
import { useUaStore } from '../stores/useUaStore'
import {
  getOrCreateClientIdentity,
  regenerateClientIdentity,
  type ClientIdentity
} from '../utils/client_identity'
import { createUaClient, isSupportedEndpoint } from '../utils/ua_client'
import { EndpointDescription, MessageSecurityMode, UaClient, SecurePolicyUri, UserTokenType, getPolicyName, getMessageModeName } from 'opcua-client'

interface Props {
  onClose: () => void
}

export const getDefaultServerUrl = (hostname = window.location.hostname) => `opc.tcp://${hostname}:4841`

export default function ConnectionDialog({ onClose }: Props) {
  const [serverUrl, setServerUrl] = useState(getDefaultServerUrl)
  const [selectedEndpointIndex, setSelectedEndpointIndex] = useState<number | null>(null)
  const [authMode, setAuthMode] = useState('Anonymous')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [identityStatus, setIdentityStatus] = useState<string | null>(null)
  const [identityLoading, setIdentityLoading] = useState(false)

  const [step, setStep] = useState<1 | 2>(1)
  const [loading, setLoading] = useState(false)

  const [client, setClient] = useState<UaClient | null>(null)
  const [endpoints, setEndpoints] = useState<EndpointDescription[]>([])
  const [error, setError] = useState<string | null>(null)
  const selectedEndpoint = selectedEndpointIndex === null
    ? undefined
    : endpoints[selectedEndpointIndex]
  const secureEndpoint = selectedEndpoint !== undefined && (
    selectedEndpoint.SecurityPolicyUri !== SecurePolicyUri.None ||
    selectedEndpoint.SecurityMode !== MessageSecurityMode.None
  )

  useEffect(() => {
    return () => {
      if (client && useUaStore.getState().client !== client) {
        client.close().catch((error: unknown) => {
          console.warn('Failed to close the temporary client:', error)
        })
      }
    }
  }, [client])

  const handleConnect = async () => {
    setLoading(true)
    setError(null)

    if (client) {
      try {
        await client.close()
      } catch (error) {
        console.warn('Failed to close the previous secure channel:', error)
      }
      setClient(null)
    }

    let tempClient: UaClient | null = null
    try {
      const newClient = await createUaClient(serverUrl)
      tempClient = newClient

      const endpointsData = await newClient.getEndpoints(serverUrl)
      const eps = (endpointsData.Endpoints || []).filter(isSupportedEndpoint)
      if (eps.length === 0) {
        throw new Error('The server does not expose an endpoint with a supported security policy.')
      }
      setEndpoints(eps)
      setClient(newClient)

      setSelectedEndpointIndex(null)
      setStep(2)
    } catch (err: unknown) {
      if (tempClient) {
        try {
          await tempClient.close()
        } catch (closeError) {
          console.warn('Failed to close the client:', closeError)
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleLogin = async () => {
    if (endpoints.length === 0) return
    setLoading(true)
    setError(null)
    let selectedClient: UaClient | null = null
    let sessionCreated = false
    try {
      const endpoint = selectedEndpoint
      if (!endpoint) throw new Error("Select an endpoint security policy.")

      const requiresClientIdentity = endpoint.SecurityPolicyUri !== SecurePolicyUri.None ||
        endpoint.SecurityMode !== MessageSecurityMode.None
      const identity = requiresClientIdentity ? await getOrCreateClientIdentity() : undefined

      if (client !== null) {
        try {
          await client.close()
        } catch (closeError) {
          console.warn('Failed to close the discovery client:', closeError)
        }
        setClient(null)
      }

      selectedClient = await createUaClient(serverUrl, {
        endpoint,
        clientSecurity: identity
      })

      await selectedClient.createSession("www" + Date.now(), 3600000)
      sessionCreated = true

      const targetTokenType = authMode === 'Anonymous' ? UserTokenType.Anonymous : UserTokenType.UserName
      let matchedPolicy = endpoint.UserIdentityTokens?.find(t => t.TokenType === targetTokenType)

      if (!matchedPolicy && targetTokenType === UserTokenType.Anonymous) {
        matchedPolicy = { PolicyId: 'anonymous', TokenType: UserTokenType.Anonymous, IssuedTokenType: '', IssuerEndpointUrl: '', SecurityPolicyUri: '' }
      } else if (!matchedPolicy && targetTokenType === UserTokenType.UserName) {
        matchedPolicy = { PolicyId: 'username', TokenType: UserTokenType.UserName, IssuedTokenType: '', IssuerEndpointUrl: '', SecurityPolicyUri: '' }
      }

      if (!matchedPolicy) throw new Error(`Auth mode ${authMode} not supported by this endpoint.`)

      await selectedClient.activateSession(matchedPolicy, username, password)
      sessionCreated = false

      useUaStore.getState().activateClient(selectedClient, endpoints, serverUrl)
      setClient(selectedClient)
      onClose()
    } catch (err: unknown) {
      if (sessionCreated && selectedClient !== null) {
        try {
          await selectedClient.closeSession()
        } catch (closeError) {
          console.warn('Failed to close the unactivated session:', closeError)
        }
      }
      if (selectedClient !== null) {
        try {
          await selectedClient.close()
        } catch (closeError) {
          console.warn('Failed to close the selected endpoint client:', closeError)
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  const identityDescription = (identity: ClientIdentity): string => {
    const expiration = new Date(identity.expiresAt).toLocaleDateString()
    return `RSA-${identity.keySize}, expires ${expiration}`
  }

  const handleDownloadCertificate = async () => {
    setIdentityLoading(true)
    setError(null)
    try {
      const identity = await getOrCreateClientIdentity()
      const url = URL.createObjectURL(new Blob(
        [Uint8Array.from(identity.certificate).buffer],
        { type: 'application/pkix-cert' }
      ))
      const link = document.createElement('a')
      link.href = url
      link.download = 'opcua-browser-client.der'
      link.click()
      URL.revokeObjectURL(url)
      setIdentityStatus(identityDescription(identity))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIdentityLoading(false)
    }
  }

  const handleRegenerateCertificate = async () => {
    if (!window.confirm('Regenerate the OPC UA client certificate? Servers that trusted the old certificate must trust the new one.')) return
    setIdentityLoading(true)
    setError(null)
    try {
      const identity = await regenerateClientIdentity()
      setIdentityStatus(`New certificate generated: ${identityDescription(identity)}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIdentityLoading(false)
    }
  }

  return (
    <div className="connection-backdrop modal d-block">
      <div className="modal-dialog modal-dialog-centered">
        <div className="connection-dialog modal-content">
          <div className="modal-header border-bottom-0">
            <h5 className="modal-title text-white">Connection parameters</h5>
            <button type="button" className="btn-close btn-close-white" onClick={onClose}></button>
          </div>
          <div className="modal-body text-white">
            {error && <div className="alert alert-danger">{error}</div>}

            <div className="mb-3">
              <label className="form-label text-light">Server URL</label>
              <input
                type="text"
                className="form-control bg-dark text-white border-secondary"
                value={serverUrl}
                onChange={e => setServerUrl(e.target.value)}
                disabled={step === 2 || loading}
              />
            </div>

            {step === 1 && (
              <button
                className="btn btn-primary w-100"
                onClick={handleConnect}
                disabled={loading}
              >
                {loading ? 'Connecting...' : 'Connect'}
              </button>
            )}

            {step === 2 && (
              <>
                <div className="mb-3">
                  <label className="form-label text-light">Endpoint / Security Policy</label>
                  <select
                    className="form-select bg-dark text-white border-secondary"
                    value={selectedEndpointIndex ?? ''}
                    onChange={e => setSelectedEndpointIndex(e.target.value === '' ? null : Number(e.target.value))}
                    disabled={loading}
                  >
                    <option value="" disabled>Select an endpoint security policy</option>
                    {endpoints.map((ep, i) => {
                      const policyName = getPolicyName(ep.SecurityPolicyUri || SecurePolicyUri.None)
                      const modeName = getMessageModeName(ep.SecurityMode || 1)
                      return (
                        <option key={i} value={i}>
                          {policyName}, {modeName}, {ep.EndpointUrl}
                        </option>
                      )
                    })}
                  </select>
                </div>

                {secureEndpoint && (
                  <div className="mb-3">
                    <label className="form-label text-light">Application Certificate</label>
                    <div className="small text-secondary mb-2">
                      A self-signed RSA-2048 certificate is stored only in this browser profile.
                      {identityStatus !== null && <div className="text-light mt-1">{identityStatus}</div>}
                    </div>
                    <div className="d-flex gap-2">
                      <button
                        type="button"
                        className="btn btn-outline-light btn-sm"
                        onClick={handleDownloadCertificate}
                        disabled={loading || identityLoading}
                      >
                        Download certificate
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-warning btn-sm"
                        onClick={handleRegenerateCertificate}
                        disabled={loading || identityLoading}
                      >
                        Regenerate
                      </button>
                    </div>
                  </div>
                )}

                <div className="mb-3">
                  <label className="form-label text-light">Authentication Mode</label>
                  <select
                    className="form-select bg-dark text-white border-secondary"
                    value={authMode}
                    onChange={e => setAuthMode(e.target.value)}
                    disabled={loading}
                  >
                    <option value="Anonymous">Anonymous</option>
                    <option value="Username">Username</option>
                  </select>
                </div>

                {authMode === 'Username' && (
                  <>
                    <div className="mb-3">
                      <label className="form-label text-light">Username</label>
                      <input
                        type="text"
                        className="form-control bg-dark text-white border-secondary"
                        value={username}
                        onChange={e => setUsername(e.target.value)}
                        disabled={loading}
                      />
                    </div>
                    <div className="mb-3">
                      <label className="form-label text-light">Password</label>
                      <input
                        type="password"
                        className="form-control bg-dark text-white border-secondary"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        disabled={loading}
                      />
                    </div>
                  </>
                )}

                <button
                  className="btn btn-primary w-100 mt-2"
                  onClick={handleLogin}
                  disabled={loading || selectedEndpoint === undefined}
                >
                  {loading ? 'Logging in...' : 'Login'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
