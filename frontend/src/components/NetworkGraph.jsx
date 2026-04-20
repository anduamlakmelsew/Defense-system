import { useEffect, useRef, useState } from 'react'
import axios from 'axios'

const BACKEND = import.meta.env.VITE_BACKEND_URL || ''

export default function NetworkGraph() {
  const canvasRef = useRef(null)
  const [networkData, setNetworkData] = useState({ nodes: [], edges: [] })
  const [loading, setLoading] = useState(true)
  const [selectedNode, setSelectedNode] = useState(null)
  const [viewMode, setViewMode] = useState('live') // 'live' or 'historical'

  useEffect(() => {
    fetchNetworkData()
    const interval = setInterval(fetchNetworkData, 30000) // Update every 30 seconds
    return () => clearInterval(interval)
  }, [viewMode])

  useEffect(() => {
    if (networkData.nodes.length > 0) {
      drawNetwork()
    }
  }, [networkData])

  async function fetchNetworkData() {
    try {
      setLoading(true)
      
      // Fetch recent alerts for network topology
      const timeRange = viewMode === 'live' ? '1 hour' : '24 hours'
      const { data: alerts } = await axios.get(`${BACKEND}/api/alerts?limit=500`)
      
      // Build network graph from alerts
      const nodes = new Map()
      const edges = new Map()
      
      alerts.data?.forEach(alert => {
        // Add agent node
        if (!nodes.has(alert.agent_id)) {
          nodes.set(alert.agent_id, {
            id: alert.agent_id,
            type: 'agent',
            label: alert.agent_id,
            x: Math.random() * 800,
            y: Math.random() * 600,
            alerts: 0,
            severity: 'low',
            country: null
          })
        }
        
        // Add IP node if present
        if (alert.ip_address) {
          if (!nodes.has(alert.ip_address)) {
            nodes.set(alert.ip_address, {
              id: alert.ip_address,
              type: 'ip',
              label: alert.ip_address,
              x: Math.random() * 800,
              y: Math.random() * 600,
              alerts: 0,
              severity: 'low',
              country: alert.country || 'Unknown'
            })
          }
          
          // Create edge between IP and agent
          const edgeId = `${alert.ip_address}-${alert.agent_id}`
          if (!edges.has(edgeId)) {
            edges.set(edgeId, {
              id: edgeId,
              source: alert.ip_address,
              target: alert.agent_id,
              attacks: [],
              severity: 'low',
              weight: 0
            })
          }
          
          // Update edge data
          const edge = edges.get(edgeId)
          edge.attacks.push(alert.attack_type)
          edge.weight += 1
          
          // Update severity (take highest)
          const severityLevels = { low: 1, medium: 2, high: 3, critical: 4 }
          if (severityLevels[alert.severity] > severityLevels[edge.severity]) {
            edge.severity = alert.severity
          }
        }
        
        // Update node data
        const agentNode = nodes.get(alert.agent_id)
        agentNode.alerts += 1
        
        const severityLevels = { low: 1, medium: 2, high: 3, critical: 4 }
        if (severityLevels[alert.severity] > severityLevels[agentNode.severity]) {
          agentNode.severity = alert.severity
        }
        
        if (alert.ip_address) {
          const ipNode = nodes.get(alert.ip_address)
          ipNode.alerts += 1
          if (severityLevels[alert.severity] > severityLevels[ipNode.severity]) {
            ipNode.severity = alert.severity
          }
        }
      })
      
      setNetworkData({
        nodes: Array.from(nodes.values()),
        edges: Array.from(edges.values())
      })
      
    } catch (error) {
      console.error('Failed to fetch network data:', error)
    } finally {
      setLoading(false)
    }
  }

  function drawNetwork() {
    const canvas = canvasRef.current
    if (!canvas) return
    
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    
    // Set canvas size
    canvas.width = rect.width * window.devicePixelRatio
    canvas.height = rect.height * window.devicePixelRatio
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio)
    
    // Clear canvas
    ctx.clearRect(0, 0, rect.width, rect.height)
    
    // Draw edges first
    networkData.edges.forEach(edge => {
      const sourceNode = networkData.nodes.find(n => n.id === edge.source)
      const targetNode = networkData.nodes.find(n => n.id === edge.target)
      
      if (sourceNode && targetNode) {
        ctx.beginPath()
        ctx.moveTo(sourceNode.x, sourceNode.y)
        ctx.lineTo(targetNode.x, targetNode.y)
        
        // Color by severity
        const colors = {
          critical: '#ef4444',
          high: '#f97316',
          medium: '#eab308',
          low: '#22c55e'
        }
        ctx.strokeStyle = colors[edge.severity] || '#6b7280'
        ctx.lineWidth = Math.min(edge.weight / 2, 5) + 1
        ctx.stroke()
        
        // Draw attack type labels
        if (edge.attacks.length > 0) {
          const midX = (sourceNode.x + targetNode.x) / 2
          const midY = (sourceNode.y + targetNode.y) / 2
          
          ctx.fillStyle = '#374151'
          ctx.font = '10px sans-serif'
          ctx.textAlign = 'center'
          
          const uniqueAttacks = [...new Set(edge.attacks)]
          ctx.fillText(uniqueAttacks.slice(0, 2).join(', '), midX, midY - 5)
          if (uniqueAttacks.length > 2) {
            ctx.fillText(`+${uniqueAttacks.length - 2} more`, midX, midY + 8)
          }
        }
      }
    })
    
    // Draw nodes
    networkData.nodes.forEach(node => {
      const colors = {
        critical: '#ef4444',
        high: '#f97316',
        medium: '#eab308',
        low: '#22c55e'
      }
      
      // Node circle
      ctx.beginPath()
      ctx.arc(node.x, node.y, node.type === 'agent' ? 15 : 12, 0, 2 * Math.PI)
      ctx.fillStyle = colors[node.severity] || '#6b7280'
      ctx.fill()
      
      // Node border
      ctx.strokeStyle = selectedNode?.id === node.id ? '#1d4ed8' : '#374151'
      ctx.lineWidth = selectedNode?.id === node.id ? 3 : 1
      ctx.stroke()
      
      // Node icon
      ctx.fillStyle = '#ffffff'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(node.type === 'agent' ? '🖥️' : '🌐', node.x, node.y + 4)
      
      // Node label
      ctx.fillStyle = '#374151'
      ctx.font = '11px sans-serif'
      ctx.textAlign = 'center'
      
      const label = node.label.length > 15 ? node.label.substring(0, 12) + '...' : node.label
      ctx.fillText(label, node.x, node.y + 25)
      
      // Alert count
      if (node.alerts > 0) {
        ctx.fillStyle = '#dc2626'
        ctx.font = 'bold 10px sans-serif'
        ctx.fillText(node.alerts.toString(), node.x + 12, node.y - 8)
      }
      
      // Country flag for IP nodes
      if (node.type === 'ip' && node.country && node.country !== 'Unknown') {
        ctx.fillStyle = '#6b7280'
        ctx.font = '8px sans-serif'
        ctx.fillText(node.country, node.x, node.y + 35)
      }
    })
  }

  function handleCanvasClick(event) {
    const canvas = canvasRef.current
    if (!canvas) return
    
    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    
    // Find clicked node
    const clickedNode = networkData.nodes.find(node => {
      const distance = Math.sqrt((x - node.x) ** 2 + (y - node.y) ** 2)
      return distance <= (node.type === 'agent' ? 15 : 12)
    })
    
    setSelectedNode(clickedNode)
  }

  function handleCanvasMouseMove(event) {
    const canvas = canvasRef.current
    if (!canvas) return
    
    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    
    // Check if hovering over a node
    const hoveredNode = networkData.nodes.find(node => {
      const distance = Math.sqrt((x - node.x) ** 2 + (y - node.y) ** 2)
      return distance <= (node.type === 'agent' ? 15 : 12)
    })
    
    canvas.style.cursor = hoveredNode ? 'pointer' : 'default'
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-gray-500">Loading network topology...</div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-lg shadow p-4">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">Network Attack Topology</h3>
        <div className="flex gap-2">
          <button
            onClick={() => setViewMode('live')}
            className={`px-3 py-1 rounded text-sm ${
              viewMode === 'live' 
                ? 'bg-blue-600 text-white' 
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            Live (1h)
          </button>
          <button
            onClick={() => setViewMode('historical')}
            className={`px-3 py-1 rounded text-sm ${
              viewMode === 'historical' 
                ? 'bg-blue-600 text-white' 
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            Historical (24h)
          </button>
        </div>
      </div>

      <div className="flex gap-4">
        {/* Network Canvas */}
        <div className="flex-1">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            onMouseMove={handleCanvasMouseMove}
            className="w-full h-96 border rounded"
            style={{ width: '100%', height: '400px' }}
          />
          
          {/* Legend */}
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-600">
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 bg-red-500 rounded-full"></div>
              <span>Critical</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 bg-orange-500 rounded-full"></div>
              <span>High</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
              <span>Medium</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 bg-green-500 rounded-full"></div>
              <span>Low</span>
            </div>
            <div className="flex items-center gap-1">
              <span>🖥️ Agents</span>
            </div>
            <div className="flex items-center gap-1">
              <span>🌐 Attackers</span>
            </div>
          </div>
        </div>

        {/* Node Details Panel */}
        <div className="w-64 bg-gray-50 rounded p-3">
          <h4 className="font-medium mb-2">Node Details</h4>
          {selectedNode ? (
            <div className="space-y-2 text-sm">
              <div>
                <span className="font-medium">Type:</span> {selectedNode.type === 'agent' ? 'Agent' : 'Attacker IP'}
              </div>
              <div>
                <span className="font-medium">ID:</span> {selectedNode.label}
              </div>
              <div>
                <span className="font-medium">Alerts:</span> {selectedNode.alerts}
              </div>
              <div>
                <span className="font-medium">Severity:</span> 
                <span className={`ml-1 px-2 py-1 rounded text-xs ${
                  selectedNode.severity === 'critical' ? 'bg-red-100 text-red-800' :
                  selectedNode.severity === 'high' ? 'bg-orange-100 text-orange-800' :
                  selectedNode.severity === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                  'bg-green-100 text-green-800'
                }`}>
                  {selectedNode.severity}
                </span>
              </div>
              {selectedNode.country && (
                <div>
                  <span className="font-medium">Country:</span> {selectedNode.country}
                </div>
              )}
              
              {/* Connected nodes */}
              <div className="mt-3">
                <span className="font-medium">Connections:</span>
                <div className="mt-1 space-y-1">
                  {networkData.edges
                    .filter(edge => edge.source === selectedNode.id || edge.target === selectedNode.id)
                    .map(edge => {
                      const connectedNodeId = edge.source === selectedNode.id ? edge.target : edge.source
                      const connectedNode = networkData.nodes.find(n => n.id === connectedNodeId)
                      return (
                        <div key={edge.id} className="text-xs bg-white p-1 rounded">
                          <div>{connectedNode?.label}</div>
                          <div className="text-gray-500">
                            {[...new Set(edge.attacks)].join(', ')}
                          </div>
                        </div>
                      )
                    })
                  }
                </div>
              </div>
            </div>
          ) : (
            <div className="text-gray-500 text-sm">
              Click on a node to view details
            </div>
          )}
        </div>
      </div>

      {/* Network Statistics */}
      <div className="mt-4 grid grid-cols-4 gap-4 text-center">
        <div className="bg-gray-50 p-2 rounded">
          <div className="text-lg font-bold">{networkData.nodes.filter(n => n.type === 'agent').length}</div>
          <div className="text-xs text-gray-600">Agents</div>
        </div>
        <div className="bg-gray-50 p-2 rounded">
          <div className="text-lg font-bold">{networkData.nodes.filter(n => n.type === 'ip').length}</div>
          <div className="text-xs text-gray-600">Attackers</div>
        </div>
        <div className="bg-gray-50 p-2 rounded">
          <div className="text-lg font-bold">{networkData.edges.length}</div>
          <div className="text-xs text-gray-600">Connections</div>
        </div>
        <div className="bg-gray-50 p-2 rounded">
          <div className="text-lg font-bold">
            {networkData.nodes.reduce((sum, node) => sum + node.alerts, 0)}
          </div>
          <div className="text-xs text-gray-600">Total Alerts</div>
        </div>
      </div>
    </div>
  )
}