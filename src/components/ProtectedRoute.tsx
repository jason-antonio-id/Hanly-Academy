import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingScreen, SupabaseConfigErrorScreen } from './SystemScreens';
import { GoogleOnboardingSheet } from './auth/GoogleOnboardingSheet';

interface ProtectedRouteProps {
  requiredRole?: 'siswa' | 'guru';
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ requiredRole }) => {
  const { user, authLoading, isConfigured } = useAuth();
  const location = useLocation();

  if (!isConfigured) {
    return <SupabaseConfigErrorScreen />;
  }

  if (authLoading) {
    return <LoadingScreen message="Memeriksa sesi akun Anda..." />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRole && user.role !== requiredRole) {
    return <Navigate to={user.role === 'guru' ? '/guru' : '/siswa'} replace />;
  }

  return (
    <>
      <Outlet />
      <GoogleOnboardingSheet />
    </>
  );
};
