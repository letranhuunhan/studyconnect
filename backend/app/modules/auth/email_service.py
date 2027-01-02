import smtplib
import ssl
from email.message import EmailMessage

from app.config.env import settings


class EmailDeliveryError(Exception):
    pass


def _deliver_email(email: str, subject: str, body: str) -> None:
    smtp_host = settings.smtp_host
    smtp_from = settings.smtp_from
    if not smtp_host or not smtp_from:
        raise RuntimeError("SMTP settings are incomplete")

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = smtp_from
    message["To"] = email
    message.set_content(body)
    tls_context = ssl.create_default_context()

    try:
        if settings.smtp_secure:
            with smtplib.SMTP_SSL(
                smtp_host,
                settings.smtp_port,
                context=tls_context,
                timeout=10,
            ) as server:
                _send_message(server, message)
        else:
            with smtplib.SMTP(smtp_host, settings.smtp_port, timeout=10) as server:
                server.starttls(context=tls_context)
                _send_message(server, message)
    except (OSError, smtplib.SMTPException) as error:
        raise EmailDeliveryError("Failed to deliver verification email") from error


def send_verification_otp(
    email: str,
    full_name: str,
    otp_code: str,
    expires_in_minutes: int,
) -> None:
    if settings.otp_delivery == "console":
        print(f"[OTP mock] to={email} name={full_name} code={otp_code}")
        return

    _deliver_email(
        email=email,
        subject="Mã xác thực StudyConnect",
        body=(
            f"Xin chào {full_name}, mã xác thực email StudyConnect của bạn là "
            f"{otp_code}. Mã có hiệu lực trong {expires_in_minutes} phút."
        ),
    )


def send_password_reset_otp(
    email: str,
    full_name: str,
    otp_code: str,
    expires_in_minutes: int,
) -> None:
    if settings.otp_delivery == "console":
        print(f"[OTP reset mock] to={email} name={full_name} code={otp_code}")
        return

    _deliver_email(
        email=email,
        subject="Khôi phục mật khẩu StudyConnect",
        body=(
            f"Xin chào {full_name}, mã OTP khôi phục mật khẩu StudyConnect của bạn là "
            f"{otp_code}. Mã có hiệu lực trong {expires_in_minutes} phút. "
            "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này."
        ),
    )


def _send_message(server: smtplib.SMTP, message: EmailMessage) -> None:
    if settings.smtp_user and settings.smtp_password:
        server.login(settings.smtp_user, settings.smtp_password)
    server.send_message(message)
