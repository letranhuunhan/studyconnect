import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register, isSchoolEmail, EMAIL_DOMAINS } from '../api/auth.js';

const KHOA = [
  'Công nghệ Thông tin', 'Toán - Tin học', 'Vật lý - Vật lý Kỹ thuật', 'Hóa học',
  'Sinh học - Công nghệ Sinh học', 'Điện tử - Viễn thông', 'Địa chất', 'Môi trường',
  'Khoa học và Công nghệ Vật liệu',
];

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ hoTen: '', email: '', mssv: '', khoa: '', matKhau: '', nhapLai: '' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function validate() {
    const e = {};
    if (!form.hoTen.trim()) e.hoTen = 'Vui lòng nhập họ tên.';
    if (!isSchoolEmail(form.email)) e.email = `Chỉ chấp nhận email trường (@${EMAIL_DOMAINS.join(', @')}).`;
    if (!/^\d{8}$/.test(form.mssv)) e.mssv = 'MSSV gồm 8 chữ số.';
    if (!form.khoa) e.khoa = 'Vui lòng chọn khoa.';
    if (form.matKhau.length < 8) e.matKhau = 'Mật khẩu tối thiểu 8 ký tự.';
    if (form.nhapLai !== form.matKhau) e.nhapLai = 'Mật khẩu nhập lại không khớp.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    setApiError('');
    if (!validate()) return;
    setLoading(true);
    try {
      await register({ hoTen: form.hoTen, email: form.email.trim().toLowerCase(), mssv: form.mssv, khoa: form.khoa, matKhau: form.matKhau });
      navigate('/xac-thuc-otp', { state: { email: form.email } });
    } catch (err) {
      setApiError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const cls = (k) => `input${errors[k] ? ' error' : ''}`;

  return (
    <div className="auth-wrap">
      <form className="card" onSubmit={onSubmit} noValidate>
        <div className="card-head">
          <h1 className="heading-l">Tạo tài khoản</h1>
          <p className="muted">Dùng email sinh viên để nhận mã OTP xác thực.</p>
        </div>

        {apiError && <div className="alert alert-danger"><b>Không thể đăng ký</b>{apiError}</div>}

        <div className="field">
          <label className="label-l" htmlFor="hoTen">Họ và tên</label>
          <input id="hoTen" className={cls('hoTen')} placeholder="Nguyễn Văn A" value={form.hoTen} onChange={set('hoTen')} />
          {errors.hoTen && <span className="field-error">{errors.hoTen}</span>}
        </div>

        <div className="field">
          <label className="label-l" htmlFor="email">Email trường</label>
          <input id="email" type="email" className={cls('email')} placeholder={`mssv@${EMAIL_DOMAINS[0]}`} value={form.email} onChange={set('email')} />
          {errors.email && <span className="field-error">{errors.email}</span>}
        </div>

        <div className="row">
          <div className="field">
            <label className="label-l" htmlFor="mssv">MSSV</label>
            <input id="mssv" inputMode="numeric" maxLength={8} className={cls('mssv')} placeholder="23120001" value={form.mssv} onChange={set('mssv')} />
            {errors.mssv && <span className="field-error">{errors.mssv}</span>}
          </div>
          <div className="field">
            <label className="label-l" htmlFor="khoa">Khoa</label>
            <select id="khoa" className={`select${errors.khoa ? ' input error' : ''}`} value={form.khoa} onChange={set('khoa')}>
              <option value="">Chọn khoa</option>
              {KHOA.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            {errors.khoa && <span className="field-error">{errors.khoa}</span>}
          </div>
        </div>

        <div className="field">
          <label className="label-l" htmlFor="matKhau">Mật khẩu</label>
          <input id="matKhau" type="password" className={cls('matKhau')} placeholder="Tối thiểu 8 ký tự" value={form.matKhau} onChange={set('matKhau')} />
          {errors.matKhau && <span className="field-error">{errors.matKhau}</span>}
        </div>

        <div className="field">
          <label className="label-l" htmlFor="nhapLai">Nhập lại mật khẩu</label>
          <input id="nhapLai" type="password" className={cls('nhapLai')} value={form.nhapLai} onChange={set('nhapLai')} />
          {errors.nhapLai && <span className="field-error">{errors.nhapLai}</span>}
        </div>

        <button className="btn btn-primary btn-block" disabled={loading}>
          {loading ? 'Đang gửi…' : 'Gửi mã OTP'}
        </button>

        <p className="foot">Đã có tài khoản? <Link to="/dang-nhap">Đăng nhập</Link></p>
      </form>
    </div>
  );
}
