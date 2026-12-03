"""Dhanvishta Billing - Windows launcher.
App ko ek window mein kholta hai. Firebase login ke liye app ko http://localhost se chalana padta hai,
isliye ye chhota local server apne aap chalata hai (internet par kuch nahi bhejta)."""
import json, os, secrets, sys, threading, functools, http.server, socketserver
import webview

APP_URL = ""          # Agar app Netlify par daal di hai to yahan link likho, jaise "https://abc.netlify.app"
                      # khali rakho to exe ke andar wala folder chalega.
TITLE = "Dhanvishta Billing"
PORT = 8765           # FIXED rakho: browser ka saved data (localStorage) port ke hisaab se hota hai
_ADMIN_SESSIONS = set()


def base_dir():
    return getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_json(self, status, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_admin_users(self, token):
        if not token or token not in _ADMIN_SESSIONS:
            self.send_json(401, {"detail": "Admin session expired"})
            return

        credential_path = os.environ.get("DHANVISHTA_FIREBASE_SERVICE_ACCOUNT")
        if not credential_path or not os.path.isfile(credential_path):
            self.send_json(503, {"detail": "Set DHANVISHTA_FIREBASE_SERVICE_ACCOUNT to your Firebase service-account JSON file."})
            return
        try:
            from firebase_admin import auth, credentials, firestore, get_app, initialize_app
            try:
                get_app()
            except ValueError:
                initialize_app(credentials.Certificate(credential_path))
            database = firestore.client()
            users = []
            for account in auth.list_users().iterate_all():
                profile = database.collection("users").document(account.uid).get()
                data = profile.to_dict() if profile.exists else {}
                data = data or {}
                created = data.get("createdAt")
                if not created and account.user_metadata.creation_timestamp:
                    from datetime import datetime, timezone
                    created = datetime.fromtimestamp(
                        account.user_metadata.creation_timestamp / 1000, timezone.utc
                    )
                users.append({
                    "uid": account.uid,
                    "name": data.get("name") or account.display_name or "",
                    "business": data.get("business", ""),
                    "email": data.get("email") or account.email or "",
                    "phone": data.get("phone") or account.phone_number or "",
                    "createdAt": created.isoformat() if hasattr(created, "isoformat") else "",
                })
            self.send_json(200, {"users": users})
        except ImportError:
            self.send_json(503, {"detail": "Firebase Admin SDK is missing. Install it with: python -m pip install firebase-admin"})
        except Exception:
            print("Firebase admin user list failed.", file=sys.stderr)
            self.send_json(502, {"detail": "Could not read Firebase users. Check the service-account key and Firestore access."})

    def do_POST(self):
        if self.path != "/api/admin/login":
            if self.path not in ("/api/admin/session", "/api/admin/users", "/api/admin/logout"):
                self.send_json(404, {"detail": "Not found"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length < 1 or length > 4096:
                    raise ValueError("Invalid request")
                data = json.loads(self.rfile.read(length).decode("utf-8"))
            except (ValueError, UnicodeDecodeError):
                self.send_json(400, {"detail": "Invalid request"})
                return
            token = data.get("token", "") if isinstance(data, dict) else ""
            if not isinstance(token, str):
                token = ""
            if self.path == "/api/admin/session":
                if token and token in _ADMIN_SESSIONS:
                    self.send_json(200, {"authenticated": True})
                else:
                    self.send_json(401, {"detail": "Admin session expired"})
            elif self.path == "/api/admin/logout":
                _ADMIN_SESSIONS.discard(token)
                self.send_json(200, {"signedOut": True})
            else:
                self.send_admin_users(token)
            return

        password = os.environ.get("DHANVISHTA_ADMIN_PASSWORD")
        if not password:
            self.send_json(503, {"detail": "Admin password is not configured in Windows."})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 4096:
                raise ValueError("Invalid request")
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self.send_json(400, {"detail": "Invalid login request"})
            return

        supplied = data.get("password", "") if isinstance(data, dict) else ""
        if not isinstance(supplied, str) or not secrets.compare_digest(supplied, password):
            self.send_json(401, {"detail": "Incorrect password"})
            return

        token = secrets.token_urlsafe(32)
        _ADMIN_SESSIONS.add(token)
        self.send_json(200, {"token": token})

    def do_GET(self):
        if self.path == "/api/admin/session":
            authorization = self.headers.get("Authorization", "")
            token = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
            if token and token in _ADMIN_SESSIONS:
                self.send_json(200, {"authenticated": True})
            else:
                self.send_json(401, {"detail": "Admin session expired"})
            return
        if self.path == "/api/admin/users":
            authorization = self.headers.get("Authorization", "")
            token = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
            self.send_admin_users(token)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def start_server():
    root = base_dir()
    if not os.path.isfile(os.path.join(root, "index.html")):
        root = os.path.join(root, "dhanvishta")
    if not os.path.isfile(os.path.join(root, "index.html")):
        raise SystemExit("index.html nahi mila")
    handler = functools.partial(Handler, directory=root)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    for port in (PORT, PORT + 1, PORT + 2):
        try:
            srv = socketserver.ThreadingTCPServer(("127.0.0.1", port), handler)
            break
        except OSError:
            continue
    else:
        raise SystemExit("Port busy hai. Dusra Dhanvishta window band karo.")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "http://localhost:%d/index.html" % port


def main():
    try:
        webview.settings["ALLOW_DOWNLOADS"] = True      # PDF / backup download ke liye
    except Exception:
        pass
    url = APP_URL or start_server()
    webview.create_window(TITLE, url, width=1280, height=800, min_size=(900, 600))
    data_dir = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "DhanvishtaBilling")
    os.makedirs(data_dir, exist_ok=True)
    # private_mode=False + storage_path: login aur data band karke kholne par bhi bana rahe
    webview.start(private_mode=False, storage_path=data_dir)


if __name__ == "__main__":
    main()
