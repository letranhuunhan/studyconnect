import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AuthLayout from './components/AuthLayout'
import Layout from './components/Layout'
import { ThemeProvider } from './context/ThemeContext'
import ContributionPage from './pages/ContributionPage'
import CreateRoomPage from './pages/CreateRoomPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import RoomDetailPage from './pages/RoomDetailPage'
import RoomsPage from './pages/RoomsPage'
import VerifyOtpPage from './pages/VerifyOtpPage'
import RoomApprovalPage from './pages/admin/RoomApprovalPage'
import AdminRoomLifecyclePage from './pages/admin/AdminRoomLifecyclePage'
import AccountManagementPage from './pages/admin/AccountManagementPage'
import ModerationQueuePage from './pages/moderation/ModerationQueuePage'
import MyReportsPage from './pages/reports/MyReportsPage'
import GroupSchedulePage from './pages/GroupSchedulePage'
import VideoCallPage from './pages/VideoCallPage'

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-otp" element={<VerifyOtpPage />} />
          </Route>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/rooms" replace />} />
            <Route path="/rooms" element={<RoomsPage />} />
            <Route path="/rooms/create" element={<CreateRoomPage />} />
            <Route path="/rooms/:roomId" element={<RoomDetailPage />} />
            <Route path="/rooms/:roomId/contributions" element={<ContributionPage />} />
            <Route path="/contributions" element={<ContributionPage />} />
            <Route path="/admin/rooms/approval" element={<RoomApprovalPage />} />
            <Route path="/admin/rooms/lifecycle" element={<AdminRoomLifecyclePage />} />
            <Route path="/admin/accounts" element={<AccountManagementPage />} />
            <Route path="/moderation/reports" element={<ModerationQueuePage />} />
            <Route path="/reports/me" element={<MyReportsPage />} />
            <Route path="/rooms/:roomId/schedule" element={<GroupSchedulePage />} />
            <Route path="/rooms/:roomId/call" element={<VideoCallPage />} />
            <Route path="*" element={<Navigate to="/rooms" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  )
}
