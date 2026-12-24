import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from urllib.parse import quote, unquote, urlparse, urlunparse

from app.config.env import settings

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
_DEFAULT_LOCK_TIMEOUT_MS = 15000
_SCHEMA_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


@dataclass(frozen=True)
class BackupOptions:
    pg_bin_dir: str | None = None
    schema: str | None = None


@dataclass(frozen=True)
class RestoreOptions:
    confirm_overwrite: bool = False
    allow_production: bool = False
    allow_remote_db: bool = False
    pg_bin_dir: str | None = None
    schema: str | None = None


def _is_local_host(db_url: str) -> bool:
    try:
        host = (urlparse(db_url).hostname or "").strip().lower()
    except ValueError:
        return False
    return host in _LOCAL_HOSTS


def _validate_schema_name(schema: str | None) -> str | None:
    if schema is None:
        return None
    cleaned = schema.strip()
    if not cleaned:
        return None
    if not _SCHEMA_NAME_RE.fullmatch(cleaned):
        raise ValueError(f"Tên schema không hợp lệ: {schema!r}")
    return cleaned


def find_pg_binary(tool_name: str, pg_bin_dir: str | None = None) -> Path:
    """Tìm pg_dump / pg_restore trên PATH hoặc thư mục chuẩn C:\\Program Files\\PostgreSQL\\*\\bin."""
    exe_name = f"{tool_name}.exe" if os.name == "nt" else tool_name
    if pg_bin_dir:
        candidate = Path(pg_bin_dir) / exe_name
        if candidate.is_file():
            return candidate
        raise FileNotFoundError(f"Không tìm thấy {candidate}.")

    on_path = shutil.which(tool_name)
    if on_path:
        return Path(on_path)

    if os.name == "nt":
        pg_root = Path(r"C:\Program Files\PostgreSQL")
        if pg_root.is_dir():
            version_dirs = [p for p in pg_root.iterdir() if p.is_dir() and p.name.isdigit()]
            for ver_dir in sorted(version_dirs, key=lambda p: int(p.name), reverse=True):
                candidate = ver_dir / "bin" / exe_name
                if candidate.is_file():
                    return candidate
    raise FileNotFoundError(
        f"Không tìm thấy {tool_name}. Hãy thêm PostgreSQL bin vào PATH hoặc truyền --pg-bin-dir."
    )


def build_clean_libpq_dsn(db_url: str) -> tuple[str, str]:
    """Tách password đã URL-decode sang PGPASSWORD và giữ nguyên query params (vd ?sslmode=require)."""
    parsed = urlparse(db_url.strip())
    scheme = parsed.scheme.lower()
    if scheme.startswith("postgresql+") or scheme == "postgres":
        scheme = "postgresql"
    if scheme != "postgresql":
        raise ValueError(f"DATABASE_URL scheme không hỗ trợ: {parsed.scheme}")

    username = unquote(parsed.username) if parsed.username else ""
    password = unquote(parsed.password) if parsed.password else ""
    host = parsed.hostname or ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    port_part = f":{parsed.port}" if parsed.port else ""
    user_part = f"{quote(username, safe='')}@" if username else ""
    clean_dsn = urlunparse((scheme, f"{user_part}{host}{port_part}", parsed.path, "", parsed.query, ""))
    return clean_dsn, password


def _build_subprocess_env(password: str, *, with_lock_timeout: bool = False) -> dict[str, str]:
    env = os.environ.copy()
    if password:
        env["PGPASSWORD"] = password
    else:
        env.pop("PGPASSWORD", None)
    if with_lock_timeout:
        existing_opts = env.get("PGOPTIONS", "").strip()
        env["PGOPTIONS"] = f"{existing_opts} -c lock_timeout={_DEFAULT_LOCK_TIMEOUT_MS}".strip()
    return env


def compute_sha256(file_path: Path) -> str:
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _get_checksum_path(dump_path: Path) -> Path:
    return dump_path.with_name(f"{dump_path.name}.sha256")


def _build_default_backup_path() -> Path:
    # Mặc định xuất ra ngoài repo vì .gitignore chưa chặn *.dump / backups/
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return Path(tempfile.gettempdir()) / "studyconnect_backups" / f"studyconnect_{timestamp}.dump"


def backup_database(
    db_url: str,
    output_path: Path | None = None,
    options: BackupOptions | None = None,
) -> dict[str, str | int]:
    """[T-39] Sao lưu PostgreSQL custom format (-F c) nguyên tử kèm checksum SHA-256."""
    opts = options or BackupOptions()
    schema = _validate_schema_name(opts.schema)
    pg_dump = find_pg_binary("pg_dump", opts.pg_bin_dir or os.environ.get("PG_BIN_DIR"))
    clean_dsn, password = build_clean_libpq_dsn(db_url)
    target = (output_path or _build_default_backup_path()).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_target = target.with_name(f".{target.name}.{os.getpid()}.tmp")

    cmd = [str(pg_dump), "--format=custom", "--no-owner", "--no-privileges"]
    if schema:
        cmd.append(f"--schema={schema}")
    cmd.append(f"--dbname={clean_dsn}")

    try:
        # Ghi qua stdout binary handle do Python mở để tránh lỗi đường dẫn Unicode trên Windows
        with tmp_target.open("wb") as dump_handle:
            proc = subprocess.run(cmd, env=_build_subprocess_env(password), stdout=dump_handle, stderr=subprocess.PIPE, check=False)
        if proc.returncode != 0:
            stderr_text = proc.stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"pg_dump thất bại (exit={proc.returncode}): {stderr_text}")
        os.replace(tmp_target, target)
    except Exception:
        tmp_target.unlink(missing_ok=True)
        raise

    sha256_hex = compute_sha256(target)
    checksum_file = _get_checksum_path(target)
    checksum_file.write_text(f"{sha256_hex}  {target.name}\n", encoding="utf-8")
    return {"dumpFile": str(target), "checksumFile": str(checksum_file), "sha256": sha256_hex, "sizeBytes": int(target.stat().st_size)}


def _verify_checksum_if_present(dump_path: Path) -> None:
    checksum_file = _get_checksum_path(dump_path)
    if not checksum_file.is_file():
        return
    tokens = checksum_file.read_text(encoding="utf-8").strip().split()
    if not tokens:
        raise ValueError(f"Tệp checksum SHA-256 bị rỗng cho {dump_path.name}.")
    if compute_sha256(dump_path).lower() != tokens[0].lower():
        raise ValueError(f"Kiểm tra toàn vẹn SHA-256 thất bại cho {dump_path.name}.")


def restore_database(
    db_url: str,
    dump_path: Path,
    options: RestoreOptions | None = None,
) -> dict[str, str]:
    """[T-39] Khôi phục PostgreSQL nguyên tử (--clean --if-exists --single-transaction)."""
    opts = options or RestoreOptions()
    if not opts.confirm_overwrite:
        raise ValueError("Cần truyền confirm_overwrite=True (--confirm-overwrite) trước khi restore đè DB.")
    if settings.app_env == "production" and not opts.allow_production:
        raise RuntimeError("Từ chối restore khi APP_ENV=production nếu thiếu --allow-production.")
    if not opts.allow_remote_db and not _is_local_host(db_url):
        raise RuntimeError("DATABASE_URL trỏ tới remote host. Truyền --allow-remote-db để xác nhận.")

    schema = _validate_schema_name(opts.schema)
    resolved_dump = dump_path.resolve()
    if not resolved_dump.is_file():
        raise FileNotFoundError(f"Không tìm thấy tệp backup: {resolved_dump}")
    _verify_checksum_if_present(resolved_dump)

    pg_restore = find_pg_binary("pg_restore", opts.pg_bin_dir or os.environ.get("PG_BIN_DIR"))
    clean_dsn, password = build_clean_libpq_dsn(db_url)
    cmd = [
        str(pg_restore), "--clean", "--if-exists", "--no-owner", "--no-privileges",
        "--no-comments", "--exit-on-error", "--single-transaction",
    ]
    if schema:
        cmd.append(f"--schema={schema}")
    cmd.append(f"--dbname={clean_dsn}")

    with resolved_dump.open("rb") as dump_handle:
        proc = subprocess.run(cmd, env=_build_subprocess_env(password, with_lock_timeout=True), stdin=dump_handle, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if proc.returncode != 0:
        stderr_text = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"pg_restore thất bại (exit={proc.returncode}): {stderr_text}")
    return {"restoredFrom": str(resolved_dump), "status": "ok"}


def main() -> None:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--pg-bin-dir", default=argparse.SUPPRESS)
    common.add_argument("--schema", default=argparse.SUPPRESS, help="Chỉ dump/restore 1 schema (khuyên dùng --schema public trên Supabase/managed DB).")

    parser = argparse.ArgumentParser(
        description="StudyConnect PostgreSQL backup & restore (T-39). Với Cloud/Supabase, dùng direct connection (port 5432, không dùng Transaction Pooler 6543) và truyền --schema public.",
        parents=[common],
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_bak = sub.add_parser("backup", parents=[common], help="Sao lưu DB ra định dạng custom (-F c) kèm SHA-256.")
    p_bak.add_argument("--output", type=Path, default=None)

    p_res = sub.add_parser("restore", parents=[common], help="Khôi phục DB từ tệp backup.")
    p_res.add_argument("dump_file", type=Path)
    p_res.add_argument("--confirm-overwrite", action="store_true")
    p_res.add_argument("--allow-remote-db", action="store_true")
    p_res.add_argument("--allow-production", action="store_true")

    args = parser.parse_args()
    pg_bin_dir = getattr(args, "pg_bin_dir", None) or os.environ.get("PG_BIN_DIR")
    schema = getattr(args, "schema", None)
    if args.command == "backup":
        info = backup_database(settings.database_url, args.output, BackupOptions(pg_bin_dir=pg_bin_dir, schema=schema))
        print(f"Backup OK: {info['dumpFile']} ({info['sizeBytes']} bytes) sha256={info['sha256']}")
    else:
        opts = RestoreOptions(
            confirm_overwrite=bool(args.confirm_overwrite),
            allow_production=bool(args.allow_production),
            allow_remote_db=bool(args.allow_remote_db),
            pg_bin_dir=pg_bin_dir,
            schema=schema,
        )
        info = restore_database(settings.database_url, args.dump_file, opts)
        print(f"Restore OK: {info['restoredFrom']}")


if __name__ == "__main__":
    main()
