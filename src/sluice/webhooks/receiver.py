"""Loopback-only signed receiver with an atomic SQLite inbox. Use synthetic data."""

import sqlite3
from contextlib import closing
from getpass import getpass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID

from standardwebhooks.webhooks import Webhook, WebhookVerificationError


class Receiver(ThreadingHTTPServer):
    def __init__(self, port: int, inbox: Path, secret: str | bytes):
        self.webhook = Webhook(secret)
        self.inbox = inbox
        with closing(sqlite3.connect(inbox)) as db:
            db.execute("CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, body BLOB NOT NULL)")
        super().__init__(("127.0.0.1", port), Handler)


class Handler(BaseHTTPRequestHandler):
    server: Receiver

    def log_message(self, format: str, *args: object) -> None:
        pass

    def do_POST(self) -> None:
        self.connection.settimeout(5)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 524288 or "Transfer-Encoding" in self.headers:
                raise ValueError
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError
            names = ("webhook-id", "webhook-timestamp", "webhook-signature")
            if any(len(self.headers.get_all(k, [])) != 1 for k in names):
                raise ValueError
            headers = {name: self.headers[name] for name in names}
            payload = self.server.webhook.verify(body, headers)
            delivery = str(UUID(headers["webhook-id"]))
            if (
                not isinstance(payload, dict)
                or not isinstance(payload.get("type"), str)
                or not isinstance(payload.get("data"), dict)
            ):
                raise ValueError
            UUID(str(payload["id"]))
        except WebhookVerificationError, ValueError, KeyError, TypeError, TimeoutError:
            self.send_error(400)
            return
        with closing(sqlite3.connect(self.server.inbox)) as db, db:
            db.execute(
                "INSERT INTO inbox VALUES (?,?) ON CONFLICT(id) DO NOTHING", (delivery, body)
            )
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    with Receiver(9090, Path("receiver.sqlite3"), getpass("Signing secret: ")) as server:
        server.serve_forever()
