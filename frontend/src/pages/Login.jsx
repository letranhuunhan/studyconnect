import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { login, isSchoolEmail } from '../api/auth.js';

export default function Login() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(state?.email || '');
  const [matKhau, setMatKhau] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!isSchoolEmail(email)) { setError('Vui lòng dùng email trường.'); return; }
    if (!matKhau) { setError('Vui lòng nhập mật khẩu.'); return; }
    setLoading(true);
    try {
      await login(email, matKhau);
      navigate('/trang-chu');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="card" onSubmit={onSubmit} noValidate>
        <div className="card-head">
          <h1 className="heading-l">Đăng nhập</h1>
          <p className="muted">Chào mừng bạn quay lại.</p>
        </div>

        {state?.verified && (
          <div className="alert alert-success"><b>Đã xác thực email</b>Bạn có thể đăng nhập ngay.</div>
        )}
        {error && <div className="alert alert-danger"><b>Không thể đăng nhập</b>{error}</div>}

        <div className="field">
          <label className="label-l" htmlFor="email">Email trường</label>
          <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label className="label-l" htmlFor="matKhau">Mật khẩu</label>
          <input id="matKhau" type="password" className="input" value={matKhau} onChange={(e) => setMatKhau(e.target.value)} />
        </div>

        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>

        <p className="foot">Chưa có tài khoản? <Link to="/dang-ky">Đăng ký</Link></p>
      </form>
    </div>
  );
}
