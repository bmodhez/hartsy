import base64
import os

from cryptography.fernet import Fernet


def get_cipher() -> Fernet:
    raw_key = os.getenv("CHAT_ENCRYPTION_KEY")
    if not raw_key:
        raw_key = base64.urlsafe_b64encode(b"01234567890123456789012345678901").decode("utf-8")
    return Fernet(raw_key.encode("utf-8"))


def encrypt_message(plain_text: str) -> str:
    return get_cipher().encrypt(plain_text.encode("utf-8")).decode("utf-8")


def decrypt_message(cipher_text: str) -> str:
    return get_cipher().decrypt(cipher_text.encode("utf-8")).decode("utf-8")
