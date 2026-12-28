import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// 2.0 retired (owner, 28 Dec 2026): everyone works in 3.0. A signed-in user on
// any 2.0 address (an old bookmark on a floor tablet, /init, /choose-version) is
// sent to /v3, which takes floor roles on to their station. The factory admin
// keeps 2.0 for old records ("Open 2.0 (old records)" in the 3.0 header).
// Sign-in pages and the floor TV scorecard stay open as before.
const OPEN_PATHS = ['/', '/login', '/auth/callback', '/unauthorized'];
const OPEN_PREFIXES = ['/v3', '/kiosk/'];

export default function RetiredV2Guard({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user || user.role === 'factory_admin') return children;
  if (OPEN_PATHS.includes(pathname)) return children;
  if (OPEN_PREFIXES.some(p => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`))) return children;
  return <Navigate to="/v3" replace />;
}
