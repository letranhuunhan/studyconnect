import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { verifyOtp, resendOtp } from '../api/auth.js';

const LEN = 6;
const COOLDOWN = 60;

export default function VerifyOtp() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const email = state?.email;
  const [digits, setDigits] = useState(Array(LEN).fill(''));
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(COOLDOWN);
  const refs = useRef([]);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  if (!email) return <Navigate to="/dang-ky" replace />;

  function change(i, v) {
    const val = v.replace(/\D/g, '');
    if (!val) { const d = [...digits]; d[i] = ''; setDigits(d); return; }
    const d = [...digits];
    val.slice(0, LEN - i).split('').forEach((c, k) => { d[i + k] = c; });
    setDigits(d);
    refs.current[Math.min(i + val.length, LEN - 1)]?.focus();
  }

  function keyDown(i, e) {
    if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus();
  }

  async function onSubmit(e) {
    e.preventDefault();
    const code = digits.join('');
    if (code.length < LEN) { setError('Vui lòng nhập đủ 6 số.'); return; }
    setError(''); setLoading(true);
    try {
      await verifyOtp(email, code);
      navigate('/dang-nhap', { state: { verified: true, email } });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setError(''); setInfo('');
    try {
      await resendOtp(email);
      setInfo('Đã gửi lại mã OTP.');
      setSeconds(COOLDOWN);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="card" onSubmit={onSubmit}>
        <div className="card-head">
          <h1 className="heading-l">Xác thực email</h1>
          <p className="muted">Nhập mã 6 số đã gửi tới <b>{email}</b></p>
        </div>

        {error && <div className="alert alert-danger"><b>Xác thực thất bại</b>{error}</div>}
        {info && <div className="alert alert-success">{info}</div>}

        <div className="otp">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => (refs.current[i] = el)}
              value={d}
              inputMode="numeric"
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              aria-label={`Số thứ ${i + 1}`}
              onChange={(e) => change(i, e.target.value)}
              onKeyDown={(e) => keyDown(i, e)}
              autoFocus={i === 0}
            />
          ))}
        </div>

        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? 'Đang kiểm tra…' : 'Xác nhận'}
        </button>

        <p className="foot">
          {seconds > 0
            ? <>Gửi lại mã sau {seconds}s</>
            : <button type="button" className="btn btn-ghost" onClick={resend}>Gửi lại mã</button>}
        </p>
        <p className="foot" style={{ marginTop: 8 }}><Link to="/dang-ky">Đổi email</Link></p>
      </form>
    </div>
  );
}
