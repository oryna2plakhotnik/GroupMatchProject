"""#159: нелатинські цифри в `Content-Length` не повинні ламати читання multipart-запиту.

`str.isdigit()` істинне для `²`, `³`, `¹`, а `int("²")` кидає ValueError. Uvicorn (h11 і httptools) такий заголовок
відхиляє ще до застосунку, а `TestClient` перекодовує значення заголовка в UTF-8, тож через нього значення не
доходить. Тому перевірка йде на рівні сирого ASGI-запиту (БД не потрібна).
"""
import asyncio

import pytest
from starlette.requests import Request
from test_review_fixes import BOUNDARY, _manifest_body

from app.api.files import _read_multipart

# Байти, які Starlette декодує як latin-1: `²`, `³`, `¹`, `1²`.
NON_ASCII_DIGITS = [b"\xb2", b"\xb3", b"\xb9", b"1\xb2"]
PDF = b"%PDF-1.4 test"


def _request(content_length: bytes | None) -> Request:
    body = _manifest_body([PDF])
    headers = [(b"content-type", f"multipart/form-data; boundary={BOUNDARY}".encode())]
    if content_length is not None:
        headers.append((b"content-length", content_length))

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    return Request({"type": "http", "method": "POST", "path": "/", "headers": headers}, receive)


@pytest.mark.parametrize("value", NON_ASCII_DIGITS)
def test_non_ascii_digit_content_length_is_ignored_not_a_crash(value):
    fields, files = asyncio.run(_read_multipart(_request(value)))
    assert "manifest" in fields
    assert len(files) == 1


def test_ascii_content_length_still_read():
    fields, files = asyncio.run(_read_multipart(_request(b"100")))
    assert "manifest" in fields
    assert len(files) == 1
