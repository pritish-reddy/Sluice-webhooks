"""Serve only the local Clerk development smoke page, with no request logging."""

import re
from getpass import getpass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from sluice.core.config import Settings


def main() -> None:
    settings = Settings(_env_file=".env")
    issuer = settings.clerk_issuer
    if (
        settings.environment != "development"
        or not issuer
        or not re.fullmatch(r"https://[a-z0-9-]+\.clerk\.accounts\.dev", issuer)
    ):
        raise SystemExit("Configure a Clerk development issuer in .env first.")
    key = getpass("Development publishable key (pk_test_…): ")
    if not re.fullmatch(r"pk_test_[A-Za-z0-9_-]+", key):
        raise SystemExit("Expected a development publishable key.")
    page = (
        Path(__file__)
        .with_suffix(".html")
        .read_text()
        .replace("__ISSUER__", issuer)
        .replace("__KEY__", key)
        .replace("__PREFIX__", settings.api_prefix)
        .encode()
    )

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:
            pass

        def do_GET(self) -> None:
            if self.headers.get("Host") != "127.0.0.1:3000" or urlsplit(self.path).path != "/":
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)

    with ThreadingHTTPServer(("127.0.0.1", 3000), Handler) as server:
        print("Open http://127.0.0.1:3000/ in a private window. Stop with Ctrl+C.")
        server.serve_forever()


if __name__ == "__main__":
    main()
