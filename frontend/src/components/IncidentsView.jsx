import { useState, useEffect } from 'react'
import axios from 'axios'

const BACKEND = import.meta.env.VITE_BACKEND_URL || ''

export default function IncidentsView() {
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [filters, setFilters] = useState({
    status: '',
    severity: '',
    assigned_to: ''
  })
  const [selectedIncident, setSelectedIncident] = useState(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newIncident, setNewIncident] = useState({
    title: '',
    description: '',
    severity: 'medium',
    assigned_to: ''
  })

  useEffect(() => {
    fetchIncidents()
  }, [filters])

  async function fetchIncidents() {
    try {
      setLoading(true)
      const params = new URLSearchParams()
      
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.append(key, value)
      })

      const { data } = await axios.get(`${BACKEND}/api/incidents?${params}`)
      setIncidents(data.data || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function createIncident() {
    try {
      const { data } = await axios.post(`${BACKEND}/api/incidents`, newIncident)
      setIncidents(prev => [data, ...prev])
      setShowCreateModal(false)
      setNewIncident({ title: '', description: '', severity: 'medium', assigned_to: '' })
    } catch (err) {
      alert(`Error creating incident: ${err.response?.data?.error || err.message}`)
    }
  }

  async function updateIncident(id, updates) {
    try {
      const { data } = await axios.patch(`${BACKEND}/api/incidents/${id}`, updates)
      setIncidents(prev => prev.map(inc => inc.id === id ? data : inc))
      if (selectedIncident?.id === id) {
        setSelectedIncident(data)
      }
    } catch (err) {
      alert(`Error updating incident: ${err.response?.data?.error || err.message}`)
    }
  }

  async function deleteIncident(id) {
    if (!confirm('Are you sure you want to delete this incident?')) return
    
    try {
      await axios.delete(`${BACKEND}/api/incidents/${id}`)
      setIncidents(prev => prev.filter(inc => inc.id !== id))
      if (selectedIncident?.id === id) {
        setSelectedIncident(null)
      }
    } catch (err) {
      alert(`Error deleting incident: ${err.response?.data?.error || err.message}`)
    }
  }

  function getSeverityColor(severity) {
    const colors = {
      critical: 'bg-red-100 text-red-800',
      high: 'bg-orange-100 text-orange-800',
      medium: 'bg-yellow-100 text-yellow-800',
      low: 'bg-green-100 text-green-800'
    }
    return colors[severity] || 'bg-gray-100 text-gray-800'
  }

  function getStatusColor(status) {
    const colors = {
      open: 'bg-red-100 text-red-800',
      investigating: 'bg-blue-100 text-blue-800',
      resolved: 'bg-green-100 text-green-800',
      closed: 'bg-gray-100 text-gray-800'
    }
    return colors[status] || 'bg-gray-100 text-gray-800'
  }

  if (loading) return <div className="p-4">Loading incidents...</div>
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold">Incident Management</h2>
        <button
          onClick={() => setShowCreateModal(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
        >
          Create Incident
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-lg shadow mb-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Status</label>
            <select
              value={filters.status}
              onChange={(e) => setFilters(prev => ({ ...prev, status: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            >
              <option value="">All Statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Severity</label>
            <select
              value={filters.severity}
              onChange={(e) => setFilters(prev => ({ ...prev, severity: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            >
              <option value="">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Assigned To</label>
            <input
              type="text"
              value={filters.assigned_to}
              onChange={(e) => setFilters(prev => ({ ...prev, assigned_to: e.target.value }))}
              placeholder="Username"
              className="w-full border rounded px-3 py-2"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Incidents List */}
        <div className="bg-white rounded-lg shadow">
          <div className="p-4 border-b">
            <h3 className="text-lg font-semibold">Incidents ({incidents.length})</h3>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {incidents.length === 0 ? (
              <div className="p-4 text-gray-500 text-center">No incidents found</div>
            ) : (
              incidents.map(incident => (
                <div
                  key={incident.id}
                  className={`p-4 border-b cursor-pointer hover:bg-gray-50 ${
                    selectedIncident?.id === incident.id ? 'bg-blue-50' : ''
                  }`}
                  onClick={() => setSelectedIncident(incident)}
                >
                  <div className="flex justify-between items-start mb-2">
                    <h4 className="font-medium text-sm">{incident.title}</h4>
                    <div className="flex gap-2">
                      <span className={`px-2 py-1 rounded text-xs ${getSeverityColor(incident.severity)}`}>
                        {incident.severity}
                      </span>
                      <span className={`px-2 py-1 rounded text-xs ${getStatusColor(incident.status)}`}>
                        {incident.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-gray-600">
                    <div>ID: {incident.id}</div>
                    <div>Created: {new Date(incident.created_at).toLocaleString()}</div>
                    {incident.assigned_to && <div>Assigned: {incident.assigned_to}</div>}
                    {incident.campaign_id && <div>Campaign: {incident.campaign_id}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Incident Details */}
        <div className="bg-white rounded-lg shadow">
          <div className="p-4 border-b">
            <h3 className="text-lg font-semibold">
              {selectedIncident ? `Incident #${selectedIncident.id}` : 'Select an Incident'}
            </h3>
          </div>
          <div className="p-4">
            {selectedIncident ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Title</label>
                  <input
                    type="text"
                    value={selectedIncident.title}
                    onChange={(e) => setSelectedIncident(prev => ({ ...prev, title: e.target.value }))}
                    className="w-full border rounded px-3 py-2"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Status</label>
                    <select
                      value={selectedIncident.status}
                      onChange={(e) => updateIncident(selectedIncident.id, { status: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="open">Open</option>
                      <option value="investigating">Investigating</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Severity</label>
                    <select
                      value={selectedIncident.severity}
                      onChange={(e) => updateIncident(selectedIncident.id, { severity: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Assigned To</label>
                  <input
                    type="text"
                    value={selectedIncident.assigned_to || ''}
                    onChange={(e) => setSelectedIncident(prev => ({ ...prev, assigned_to: e.target.value }))}
                    onBlur={(e) => updateIncident(selectedIncident.id, { assigned_to: e.target.value })}
                    placeholder="Username"
                    className="w-full border rounded px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Description</label>
                  <textarea
                    value={selectedIncident.description || ''}
                    onChange={(e) => setSelectedIncident(prev => ({ ...prev, description: e.target.value }))}
                    onBlur={(e) => updateIncident(selectedIncident.id, { description: e.target.value })}
                    rows={4}
                    className="w-full border rounded px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Notes</label>
                  <textarea
                    value={selectedIncident.notes || ''}
                    onChange={(e) => setSelectedIncident(prev => ({ ...prev, notes: e.target.value }))}
                    onBlur={(e) => updateIncident(selectedIncident.id, { notes: e.target.value })}
                    rows={3}
                    placeholder="Investigation notes..."
                    className="w-full border rounded px-3 py-2"
                  />
                </div>

                <div className="flex justify-between pt-4">
                  <button
                    onClick={() => updateIncident(selectedIncident.id, { 
                      title: selectedIncident.title,
                      description: selectedIncident.description,
                      notes: selectedIncident.notes
                    })}
                    className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
                  >
                    Save Changes
                  </button>
                  <button
                    onClick={() => deleteIncident(selectedIncident.id)}
                    className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700"
                  >
                    Delete
                  </button>
                </div>

                {/* Campaign Info */}
                {selectedIncident.campaign_id && (
                  <div className="border-t pt-4">
                    <h4 className="font-medium mb-2">Related Campaign</h4>
                    <div className="text-sm text-gray-600">
                      <div>Campaign ID: {selectedIncident.campaign_id}</div>
                      {selectedIncident.total_alerts && (
                        <div>Total Alerts: {selectedIncident.total_alerts}</div>
                      )}
                      {selectedIncident.ips && (
                        <div>IPs: {selectedIncident.ips.join(', ')}</div>
                      )}
                      {selectedIncident.agents && (
                        <div>Agents: {selectedIncident.agents.join(', ')}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-gray-500 text-center py-8">
                Select an incident from the list to view details
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create Incident Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-4">Create New Incident</h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Title *</label>
                <input
                  type="text"
                  value={newIncident.title}
                  onChange={(e) => setNewIncident(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full border rounded px-3 py-2"
                  placeholder="Incident title"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Severity</label>
                <select
                  value={newIncident.severity}
                  onChange={(e) => setNewIncident(prev => ({ ...prev, severity: e.target.value }))}
                  className="w-full border rounded px-3 py-2"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Assigned To</label>
                <input
                  type="text"
                  value={newIncident.assigned_to}
                  onChange={(e) => setNewIncident(prev => ({ ...prev, assigned_to: e.target.value }))}
                  className="w-full border rounded px-3 py-2"
                  placeholder="Username"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Description</label>
                <textarea
                  value={newIncident.description}
                  onChange={(e) => setNewIncident(prev => ({ ...prev, description: e.target.value }))}
                  rows={3}
                  className="w-full border rounded px-3 py-2"
                  placeholder="Incident description"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-gray-600 hover:text-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={createIncident}
                disabled={!newIncident.title.trim()}
                className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}