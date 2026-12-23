import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import PropertyDetail from './pages/PropertyDetail'
import Admin from './pages/Admin'
import Zugang from './pages/Zugang'
import ResetPassword from './pages/ResetPassword'
import ForgotPassword from './pages/ForgotPassword'

export default function App() {
  const [session, setSession] = useState(undefined)
  const [isAdmin, setIsAdmin] = useState(undefined)
  const nutzer = session?.user?.id
  const { pathname } = useLocation()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => subscription.unsubscribe()
  }, [])

  // Ob jemand Administrator ist, entscheidet die Datenbank, nicht der Browser
  useEffect(() => {
    if (session === undefined) return
    if (!nutzer) { setIsAdmin(false); return }
    setIsAdmin(undefined)
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true))
  }, [nutzer, session === undefined])

  // Vor der Ladeanzeige: das Einloesen des Links meldet an, die Seite darf dabei nicht neu aufgebaut werden
  if (pathname === '/zugang') return <Zugang />
  if (session === undefined || isAdmin === undefined) {
    return <div className="laden voll"><div className="spin" /></div>
  }
  const geschuetzt = el => (session ? el : <Navigate to="/login" replace />)
  const start = isAdmin ? '/admin' : '/dashboard/uebersicht'

  return (
    <Routes>
      <Route path="/login" element={session ? <Navigate to={start} replace /> : <Login />} />
      <Route path="/dashboard/:ansicht" element={geschuetzt(<Dashboard session={session} isAdmin={isAdmin} />)} />
      <Route path="/objekt/:id" element={geschuetzt(<PropertyDetail session={session} isAdmin={isAdmin} />)} />
      <Route path="/admin" element={geschuetzt(isAdmin ? <Admin /> : <Navigate to="/dashboard/uebersicht" replace />)} />
      <Route path="/passwort-vergessen" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="*" element={<Navigate to={session ? start : '/login'} replace />} />
    </Routes>
  )
}
