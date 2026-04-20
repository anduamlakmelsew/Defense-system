import { createContext, useContext, useState, useEffect } from 'react'
import axios from 'axios'

const BACKEND = import.meta.env.VITE_BACKEND_URL || ''
const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser]   = useState(null)   // { username, role, token }
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem('blueteam_token')
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        axios.defaults.headers.common['Authorization'] = `Bearer ${parsed.token}`
        setUser(parsed)
      } catch { localStorage.removeItem('blueteam_token') }
    }
    setReady(true)
  }, [])

  async function login(username, password) {
    try {
      console.log('🔐 Attempting login for:', username);
      console.log('🔐 Backend URL:', `${BACKEND}/api/auth/login`);
      
      const { data } = await axios.post(`${BACKEND}/api/auth/login`, { username, password });
      console.log('✅ Login response:', data);
      
      const u = { username: data.username, role: data.role, token: data.token };
      localStorage.setItem('blueteam_token', JSON.stringify(u));
      axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
      setUser(u);
      return u;
    } catch (error) {
      console.error('❌ Login error:', error);
      console.error('❌ Error response:', error.response?.data);
      console.error('❌ Error status:', error.response?.status);
      throw error;
    }
  }

  function logout() {
    localStorage.removeItem('blueteam_token')
    delete axios.defaults.headers.common['Authorization']
    setUser(null)
  }

  return (
    <AuthCtx.Provider value={{ user, login, logout, ready, isAdmin: user?.role === 'admin' }}>
      {children}
    </AuthCtx.Provider>
  )
}

export function useAuth() { return useContext(AuthCtx) }
