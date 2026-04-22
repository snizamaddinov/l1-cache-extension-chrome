import http.server
import json
import sqlite3
import os
import re
from datetime import datetime
from urllib.parse import urlparse, parse_qs

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "activity_logs.sqlite")
PORT = 9999


def init_db():
    conn = sqlite3.connect(DB_PATH)
    has_unique = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='logs' AND name LIKE 'sqlite_autoindex%'"
    ).fetchone()
    if has_unique:
        conn.executescript("""
            PRAGMA foreign_keys=off;
            CREATE TABLE logs_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                hour INTEGER NOT NULL,
                activity TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            INSERT INTO logs_new SELECT id, date, hour, activity, created_at FROM logs;
            DROP TABLE logs;
            ALTER TABLE logs_new RENAME TO logs;
            PRAGMA foreign_keys=on;
        """)
    else:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                hour INTEGER NOT NULL,
                activity TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        """)
    conn.commit()
    conn.close()


def json_response(handler, code, data):
    body = json.dumps(data).encode()
    handler.send_response(code)
    handler.send_header("Content-Type", "application/json")
    handler._cors()
    handler.end_headers()
    handler.wfile.write(body)


class Handler(http.server.BaseHTTPRequestHandler):

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(200)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)

        if parsed.path == "/health":
            json_response(self, 200, {"status": "ok"})
            return

        if parsed.path == "/logs":
            date = params.get("date", [datetime.now().strftime("%Y-%m-%d")])[0]
            conn = sqlite3.connect(DB_PATH)
            rows = conn.execute(
                "SELECT id, hour, activity, created_at FROM logs WHERE date = ? ORDER BY hour, id",
                (date,)
            ).fetchall()
            conn.close()
            logs = [{"id": r[0], "hour": r[1], "activity": r[2], "created_at": r[3]} for r in rows]
            json_response(self, 200, {"date": date, "logs": logs})
            return

        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        parsed = urlparse(self.path)

        if parsed.path == "/logs":
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length).decode())
            date = body.get("date", datetime.now().strftime("%Y-%m-%d"))
            hour = int(body.get("hour", datetime.now().hour))
            activity = body.get("activity", "").strip()
            created_at = datetime.now().isoformat()

            if not activity:
                json_response(self, 400, {"error": "activity is required"})
                return

            conn = sqlite3.connect(DB_PATH)
            cur = conn.execute(
                "INSERT INTO logs (date, hour, activity, created_at) VALUES (?, ?, ?, ?)",
                (date, hour, activity, created_at)
            )
            new_id = cur.lastrowid
            conn.commit()
            conn.close()
            json_response(self, 201, {"status": "saved", "id": new_id, "date": date, "hour": hour})
            return

        self.send_response(404)
        self.end_headers()

    def do_PATCH(self):
        parsed = urlparse(self.path)
        m = re.fullmatch(r"/logs/(\d+)", parsed.path)

        if m:
            entry_id = int(m.group(1))
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length).decode())
            activity = body.get("activity", "").strip()

            if not activity:
                json_response(self, 400, {"error": "activity is required"})
                return

            conn = sqlite3.connect(DB_PATH)
            cur = conn.execute(
                "UPDATE logs SET activity = ? WHERE id = ?",
                (activity, entry_id)
            )
            conn.commit()
            conn.close()

            if cur.rowcount == 0:
                json_response(self, 404, {"error": "entry not found"})
                return

            json_response(self, 200, {"status": "updated", "id": entry_id})
            return

        self.send_response(404)
        self.end_headers()

    def do_DELETE(self):
        parsed = urlparse(self.path)
        m = re.fullmatch(r"/logs/(\d+)", parsed.path)

        if m:
            entry_id = int(m.group(1))
            conn = sqlite3.connect(DB_PATH)
            cur = conn.execute("DELETE FROM logs WHERE id = ?", (entry_id,))
            conn.commit()
            conn.close()

            if cur.rowcount == 0:
                json_response(self, 404, {"error": "entry not found"})
                return

            json_response(self, 200, {"status": "deleted", "id": entry_id})
            return

        self.send_response(404)
        self.end_headers()

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    init_db()
    server = http.server.HTTPServer(("localhost", PORT), Handler)
    #print(f"[{datetime.now().strftime('%H:%M:%S')}] L1 Cache bridge listening on http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        ...
        #print(f"\n[{datetime.now().strftime('%H:%M:%S')}] Bridge stopped")
