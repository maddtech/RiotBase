import base64
import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, status

from app.config import settings as env_settings
from app.models import InstanceSettings

BACKUP_TYPE = "instance_settings"
SCHEMA_VERSION = 1
KDF_NAME = "pbkdf2_hmac_sha256"
DEFAULT_KDF_ITERATIONS = 390_000
MIN_KDF_ITERATIONS = 10_000
MAX_KDF_ITERATIONS = 2_000_000


def _clean_str(value: Any, max_len: int = 255) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Instance settings text fields must be strings or null.",
        )
    stripped = value.strip()
    if not stripped:
        return None
    return stripped[:max_len]


def _derive_fernet_key(passphrase: str, salt: bytes, iterations: int) -> bytes:
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        passphrase.encode("utf-8"),
        salt,
        iterations,
        dklen=32,
    )
    return base64.urlsafe_b64encode(dk)


def build_instance_settings_backup(
    inst: InstanceSettings,
    *,
    include_secrets: bool = True,
    passphrase: str | None = None,
) -> dict[str, Any]:
    """
    Build a portable JSON backup of InstanceSettings (public signup, Google Places BYOK, SMTP).
    Optionally encrypts the settings payload with PBKDF2-HMAC-SHA256 + Fernet when a passphrase
    is supplied.
    """
    clean_passphrase = (passphrase or "").strip()
    if clean_passphrase and len(clean_passphrase) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Encryption passphrase must be at least 6 characters.",
        )

    effective_google_key = inst.google_places_api_key or env_settings.GOOGLE_PLACES_API_KEY
    effective_smtp_pass = inst.smtp_pass or env_settings.SMTP_PASS

    settings_payload: dict[str, Any] = {
        "allow_public_signup": bool(
            inst.allow_public_signup or env_settings.ALLOW_PUBLIC_SIGNUP
        ),
        "google_places_api_key": effective_google_key if include_secrets else None,
        "smtp_host": inst.smtp_host or env_settings.SMTP_HOST,
        "smtp_port": (
            inst.smtp_port
            if inst.smtp_port is not None
            else env_settings.SMTP_PORT
        ),
        "smtp_user": inst.smtp_user or env_settings.SMTP_USER,
        "smtp_pass": effective_smtp_pass if include_secrets else None,
        "smtp_from": inst.smtp_from or env_settings.SMTP_FROM,
    }

    exported_at = datetime.now(timezone.utc).isoformat()
    actually_has_secrets = bool(
        include_secrets and (effective_google_key or effective_smtp_pass)
    )

    if clean_passphrase:
        salt = os.urandom(16)
        fernet_key = _derive_fernet_key(
            clean_passphrase, salt, DEFAULT_KDF_ITERATIONS
        )
        raw_bytes = json.dumps(settings_payload, separators=(",", ":")).encode("utf-8")
        ciphertext = Fernet(fernet_key).encrypt(raw_bytes).decode("ascii")
        return {
            "backup_type": BACKUP_TYPE,
            "schema_version": SCHEMA_VERSION,
            "exported_at_utc": exported_at,
            "encrypted": True,
            "includes_secrets": actually_has_secrets,
            "kdf": KDF_NAME,
            "iterations": DEFAULT_KDF_ITERATIONS,
            "salt_b64": base64.b64encode(salt).decode("ascii"),
            "ciphertext": ciphertext,
        }

    return {
        "backup_type": BACKUP_TYPE,
        "schema_version": SCHEMA_VERSION,
        "exported_at_utc": exported_at,
        "encrypted": False,
        "includes_secrets": actually_has_secrets,
        "settings": settings_payload,
    }


def extract_instance_settings_payload(
    data: dict[str, Any],
    passphrase: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """
    Validate and (when encrypted) decrypt an InstanceSettings backup document.
    Returns (metadata_dict, normalized_settings_dict).
    """
    if not isinstance(data, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Backup payload must be a JSON object.",
        )

    backup_type = data.get("backup_type")
    if backup_type != BACKUP_TYPE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This file is not a RiotBase Instance Admin Settings backup.",
        )

    is_encrypted = bool(data.get("encrypted", False))
    if is_encrypted:
        clean_passphrase = (passphrase or "").strip()
        if not clean_passphrase:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Passphrase is required to decrypt this encrypted settings backup.",
            )
        if data.get("kdf") != KDF_NAME:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported backup encryption format.",
            )
        iterations = data.get("iterations")
        if (
            not isinstance(iterations, int)
            or isinstance(iterations, bool)
            or iterations < MIN_KDF_ITERATIONS
            or iterations > MAX_KDF_ITERATIONS
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid KDF iteration count in encrypted backup.",
            )
        raw_salt = data.get("salt_b64")
        raw_ct = data.get("ciphertext")
        if not isinstance(raw_salt, str) or not isinstance(raw_ct, str):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Encrypted backup is missing salt or ciphertext.",
            )
        try:
            salt = base64.b64decode(raw_salt.encode("ascii"), validate=True)
            fernet_key = _derive_fernet_key(clean_passphrase, salt, iterations)
            plaintext = Fernet(fernet_key).decrypt(raw_ct.encode("ascii"))
            raw_settings = json.loads(plaintext.decode("utf-8"))
        except InvalidToken:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Incorrect passphrase or corrupted encrypted backup.",
            )
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to decode encrypted settings backup.",
            )
    else:
        raw_settings = data.get("settings")

    if not isinstance(raw_settings, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Backup is missing a valid 'settings' object.",
        )

    normalized: dict[str, Any] = {}

    if "allow_public_signup" in raw_settings and raw_settings["allow_public_signup"] is not None:
        raw_signup = raw_settings["allow_public_signup"]
        if not isinstance(raw_signup, bool):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="'allow_public_signup' must be a boolean.",
            )
        normalized["allow_public_signup"] = raw_signup

    if "google_places_api_key" in raw_settings:
        normalized["google_places_api_key"] = _clean_str(
            raw_settings.get("google_places_api_key"), 255
        )

    if "smtp_host" in raw_settings:
        normalized["smtp_host"] = _clean_str(raw_settings.get("smtp_host"), 255)

    if "smtp_port" in raw_settings:
        raw_port = raw_settings.get("smtp_port")
        if raw_port is None or raw_port == "":
            normalized["smtp_port"] = None
        elif (
            isinstance(raw_port, int)
            and not isinstance(raw_port, bool)
            and 1 <= raw_port <= 65535
        ):
            normalized["smtp_port"] = raw_port
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="'smtp_port' must be an integer between 1 and 65535.",
            )

    if "smtp_user" in raw_settings:
        normalized["smtp_user"] = _clean_str(raw_settings.get("smtp_user"), 255)

    if "smtp_pass" in raw_settings:
        normalized["smtp_pass"] = _clean_str(raw_settings.get("smtp_pass"), 255)

    if "smtp_from" in raw_settings:
        normalized["smtp_from"] = _clean_str(raw_settings.get("smtp_from"), 255)

    meta = {
        "exported_at_utc": (
            data.get("exported_at_utc")
            if isinstance(data.get("exported_at_utc"), str)
            else None
        ),
        "encrypted": is_encrypted,
        "includes_secrets": bool(
            normalized.get("google_places_api_key") or normalized.get("smtp_pass")
        ),
    }
    return meta, normalized


def apply_instance_settings_restore(
    inst: InstanceSettings,
    normalized: dict[str, Any],
    *,
    preserve_existing_secrets: bool = True,
) -> tuple[list[str], list[str]]:
    """
    Apply validated backup settings onto the singleton InstanceSettings row.
    Returns (restored_fields, preserved_secrets).
    """
    restored_fields: list[str] = []
    preserved_secrets: list[str] = []

    if "allow_public_signup" in normalized:
        inst.allow_public_signup = normalized["allow_public_signup"]
        restored_fields.append("allow_public_signup")

    for field in ("smtp_host", "smtp_port", "smtp_user", "smtp_from"):
        if field in normalized:
            setattr(inst, field, normalized[field])
            restored_fields.append(field)

    for secret_field in ("google_places_api_key", "smtp_pass"):
        incoming_val = normalized.get(secret_field)
        if incoming_val:
            setattr(inst, secret_field, incoming_val)
            restored_fields.append(secret_field)
        elif not preserve_existing_secrets:
            setattr(inst, secret_field, None)
            restored_fields.append(secret_field)
        elif getattr(inst, secret_field):
            preserved_secrets.append(secret_field)

    return restored_fields, preserved_secrets
