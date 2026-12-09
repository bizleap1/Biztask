import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getRoleHome, normalizeRole } from '../utils/roles';

interface AuthGuardProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  allow?: (user: { role: string; designation?: string | null }) => boolean;
}

export const AuthGuard: React.FC<AuthGuardProps> = ({ children, allowedRoles, allow }) => {
  const userStr = sessionStorage.getItem('user');
  const location = useLocation();

  if (!userStr) {
    return <Navigate to="/login" replace />;
  }

  let user: any;
  try {
    user = JSON.parse(userStr);
  } catch {
    sessionStorage.removeItem('user');
    return <Navigate to="/login" replace />;
  }

  // If user must change password, only allow them on the change-password page
  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  // If they are on change-password but don't need to change it, redirect to dashboard
  if (!user.mustChangePassword && location.pathname === '/change-password') {
    return <Navigate to={getRoleHome(user.role)} replace />;
  }

  // Check role-based access (supports both canonical and legacy employee roles)
  if (allowedRoles) {
    const normalized = normalizeRole(user.role);
    if (!allowedRoles.includes(user.role) && !allowedRoles.includes(normalized)) {
      return <Navigate to={getRoleHome(user.role)} replace />;
    }
  }

  if (allow && !allow(user)) {
    return <Navigate to={getRoleHome(user.role)} replace />;
  }

  return <>{children}</>;
};
