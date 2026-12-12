// Gọi API backend FastAPI (backend/app/modules/auth). Prefix: /api/auth
// Nếu VITE_API_URL để trống -> chạy giả lập, OTP luôn là 123456.
const API_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || '';
const MOCK = !API_URL;

export const EMAIL_DOMAINS = (import.meta.env.VITE_EMAIL_DOMAINS || 'student.hcmus.edu.vn,hcmus.edu.vn')
  .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

export function isSchoolEmail(email) {
  const domain = email.trim().toLowerCase().split('@')[1];
  return !!domain && EMAIL_DOMAINS.includes(domain);
}

// Backend trả về { success, message, data } hoặc { success: false, errorCode, message }
async function request(path, body) {
  let res;
  try {
    res = await fetch(`${API_URL}/api/auth${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Không kết nối được tới server. Backend đã chạy chưa?');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    if (json.errorCode === 'ROUTE_NOT_FOUND') throw new Error('Backend chưa có API này.');
    throw new Error(json.message || 'Có lỗi xảy ra, vui lòng thử lại.');
  }
  return json.data;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// POST /api/auth/register  { email, full_name, password }
// (MSSV và khoa chưa có trong API — sẽ gửi kèm khi backend bổ sung)
export async function register({ hoTen, email, matKhau }) {
  if (!MOCK) return request('/register', { email, full_name: hoTen, password: matKhau });
  await wait(500);
  return { email };
}

// POST /api/auth/verify-otp  { email, otp }
export async function verifyOtp(email, otp) {
  if (!MOCK) return request('/verify-otp', { email, otp });
  await wait(500);
  if (otp !== '123456') throw new Error('Mã OTP không đúng hoặc đã hết hạn.');
  return { email };
}

// POST /api/auth/resend-otp  { email }
export async function resendOtp(email) {
  if (!MOCK) return request('/resend-otp', { email });
  await wait(300);
  return { email };
}

// POST /api/auth/login — backend CHƯA có, đang dự kiến { email, password }
export async function login(email, password) {
  if (!MOCK) {
    const data = await request('/login', { email, password });
    if (data?.token) localStorage.setItem('token', data.token);
    return data;
  }
  await wait(500);
  if (password.length < 8) throw new Error('Email hoặc mật khẩu không đúng.');
  localStorage.setItem('token', 'mock-token');
  return { user: { email } };
}

export function logout() {
  localStorage.removeItem('token');
}
