import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const AuthCallbackPage = () => {
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get('token');
      console.log("AuthCallbackPage: Retrieved token from URL params:", token);
    if (token) {
      // 1. Save the token to the global state.
      login(token);
      console.log("AuthCallbackPage: Token saved to global state.");
      console.log("Login successful, token saved.");
      // 2. Every login goes straight to 3.0 (2.0 retired, 28 Dec 2026). /v3
      // sends floor roles on to their station.
      navigate('/v3', { replace: true });

    } else {
      // If no token is found, redirect back to the login page.
      navigate('/login', { replace: true });
    }
  }, [location, login, navigate]);

  return (
    <div className="flex justify-center items-center h-screen bg-gray-100">
      <p className="text-gray-600">Processing login, please wait...</p>
    </div>
  );
};

export default AuthCallbackPage;