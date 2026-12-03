
import React from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";

import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";

import Home from "./pages/Home";
import Register from "./pages/Register";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import OrganizationDetails from "./pages/OrganizationDetails";
import JoinQueue from "./pages/JoinQueue";
import QueueSuccess from "./pages/QueueSuccess";
import StaffDashboard from "./pages/StaffDashboard";
import AdminDashboard from "./pages/AdminDashboard";

import ProtectedRoute from "./components/ProtectedRoute";
import MainLayout from "./components/MainLayout";

// Allow only staff and admin users.
const StaffRoute = () => {
  const { user } = useAuth();

  if (user?.role !== "staff" && user?.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};

// Allow only admin users.
const AdminRoute = () => {
  const { user } = useAuth();

  if (user?.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};

const App = () => {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <Routes>

          {/* Authentication pages - without sidebar */}
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />

          {/* Main application layout */}
          <Route element={<MainLayout />}>

            {/* Public pages */}
            <Route path="/" element={<Home />} />

            <Route
              path="/organizations/:organizationId"
              element={<OrganizationDetails />}
            />

            <Route
              path="/join-queue/:serviceId"
              element={<JoinQueue />}
            />

            <Route
              path="/queue-success"
              element={<QueueSuccess />}
            />

            {/* Routes requiring login */}
            <Route element={<ProtectedRoute />}>
              <Route
                path="/dashboard"
                element={<Dashboard />}
              />

              {/* Staff and admin routes */}
              <Route element={<StaffRoute />}>
                <Route
                  path="/staff"
                  element={<StaffDashboard />}
                />
              </Route>

              {/* Admin-only routes */}
              <Route element={<AdminRoute />}>
                <Route
                  path="/admin"
                  element={<AdminDashboard />}
                />
              </Route>
            </Route>

          </Route>

          {/* Unknown URLs return to Home */}
          <Route path="*" element={<Navigate to="/" replace />} />

        </Routes>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
};

export default App;
