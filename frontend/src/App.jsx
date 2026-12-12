import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Register from './pages/Register.jsx';
import VerifyOtp from './pages/VerifyOtp.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/dang-nhap" replace />} />
        <Route path="/dang-ky" element={<Register />} />
        <Route path="/xac-thuc-otp" element={<VerifyOtp />} />
        <Route path="/dang-nhap" element={<Login />} />
        <Route path="/trang-chu" element={<Home />} />
        <Route path="*" element={<Navigate to="/dang-nhap" replace />} />
      </Route>
    </Routes>
  );
}
