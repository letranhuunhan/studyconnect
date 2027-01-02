import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AuthLayout from './components/AuthLayout'
import ErrorBoundary from './components/ErrorBoundary'
import Layout from './components/Layout'
import { ThemeProvider } from './context/ThemeContext'
import ContributionPage from './pages/ContributionPage'
import CreateRoomPage from './pages/CreateRoomPage'
import JoinedRoomsPage from './pages/JoinedRoomsPage'
import LoginPage from './pages/LoginPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import RegisterPage from './pages/RegisterPage'
import RoomDetailPage from './pages/RoomDetailPage'
import RoomsPage from './pages/RoomsPage'
import VerifyOtpPage from './pages/VerifyOtpPage'
import RoomApprovalPage from './pages/admin/RoomApprovalPage'
import AdminRoomLifecyclePage from './pages/admin/AdminRoomLifecyclePage'
import AccountManagementPage from './pages/admin/AccountManagementPage'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import AuditLogPage from './pages/admin/AuditLogPage'
import ModerationQueuePage from './pages/moderation/ModerationQueuePage'
import MyReportsPage from './pages/reports/MyReportsPage'
import GroupSchedulePage from './pages/GroupSchedulePage'
import VideoCallPage from './pages/VideoCallPage'
import MyProfilePage from './pages/MyProfilePage'
import MemberProfilePage from './pages/MemberProfilePage'

function AppRoutes() {
  const location = useLocation()
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<AuthLayout />}>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-otp" element={<VerifyOtpPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/rooms" replace />} />
          <Route path="/rooms" element={<RoomsPage />} />
          <Route path="/rooms/joined" element={<JoinedRoomsPage />} />
          <Route path="/rooms/create" element={<CreateRoomPage />} />
          <Route path="/rooms/:roomId" element={<RoomDetailPage />} />
          <Route path="/rooms/:roomId/contributions" element={<ContributionPage />} />
          <Route path="/contributions" element={<ContributionPage />} />
          <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
          <Route path="/admin/audit-logs" element={<AuditLogPage />} />
          <Route path="/admin/rooms/approval" element={<RoomApprovalPage />} />
          <Route path="/admin/rooms/lifecycle" element={<AdminRoomLifecyclePage />} />
          <Route path="/admin/accounts" element={<AccountManagementPage />} />
          <Route path="/moderation/reports" element={<ModerationQueuePage />} />
          <Route path="/reports/me" element={<MyReportsPage />} />
          <Route path="/rooms/:roomId/schedule" element={<GroupSchedulePage />} />
          <Route path="/rooms/:roomId/call" element={<VideoCallPage />} />
          <Route path="/profile" element={<MyProfilePage />} />
          <Route path="/members/:userId" element={<MemberProfilePage />} />
          <Route path="*" element={<Navigate to="/rooms" replace />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ThemeProvider>
  )
}
