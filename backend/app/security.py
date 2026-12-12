"""Password hashing helpers using Python's standard library."""

import base64
import hashlib
import secrets


def hash_password(password: str) -> str:
    """Hash a plaintext password with a random salt using scrypt."""
    salt = secrets.token_bytes(16)
    n, r, p = 16384, 8, 1
    derived_key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        dklen=32,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    key_b64 = base64.b64encode(derived_key).decode("ascii")
    return f"scrypt${n}${r}${p}${salt_b64}${key_b64}"
