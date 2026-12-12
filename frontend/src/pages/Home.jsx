import { useNavigate } from 'react-router-dom';
import { logout } from '../api/auth.js';

export default function Home() {
  const navigate = useNavigate();
  return (
    <div className="auth-wrap">
      <div className="card">
        <span className="pill pill-info">Hoạt động</span>
        <h1 className="heading-l" style={{ marginTop: 12 }}>Đăng nhập thành công</h1>
        <p className="muted">Trang chủ tạm — các squad khác sẽ thay bằng màn hình thật.</p>
        <button className="btn btn-secondary" onClick={() => { logout(); navigate('/dang-nhap'); }}>Đăng xuất</button>
      </div>
    </div>
  );
}
