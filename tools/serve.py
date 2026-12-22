#!/usr/bin/env python3
"""serve.py — serve the repo root and print laptop + phone URLs.

Created by Michael Sieler. Last updated: 2026-12-20 (plan 75: --port, --root, threaded).

Usage:  python3 tools/serve.py [--port 8000] [--root DIR]
Input:  the folder to serve (default: this repository's root), so a worktree
        serves itself on its own port.
Output: a threaded http.server on 0.0.0.0:<port>; prints http://localhost:<port>
        and any LAN IPv4 as http://<ip>:<port> so a phone on the same Wi-Fi can connect.
        localhost on a phone is the phone itself, not this laptop.
        Every response carries Cache-Control: no-store, so a reload never mixes
        cached ES modules with fresh ones (an old scene file with a new config.js
        looked like a broken leaderboard once). GitHub Pages caches for ~10 min;
        there, Settings > Reload game refetches.
"""
import argparse
import http.server
import os
import socket
import socketserver
from pathlib import Path

DEFAULT_PORT = 8000
HOST = "0.0.0.0"
ROOT = Path(__file__).resolve().parent.parent


def lan_ips():
    ips = []
    try:
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        probe.connect(("8.8.8.8", 80))
        ip = probe.getsockname()[0]
        probe.close()
        if not ip.startswith("127."):
            ips.append(ip)
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in ips and not ip.startswith("127."):
                ips.append(ip)
    except OSError:
        pass
    return ips


class ReuseThreadingServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    """One thread per request (as http.server.ThreadingHTTPServer), so several Chromes loading
    the game at once, or one stalled connection, never queue the rest."""

    allow_reuse_address = True
    daemon_threads = True


class NoStoreHandler(http.server.SimpleHTTPRequestHandler):
    """SimpleHTTPRequestHandler that forbids caching: a dev reload must fetch every module afresh."""

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Expires", "0")
        super().end_headers()


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Serve a checkout with no caching.")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="port to listen on (default 8000)")
    parser.add_argument("--root", default=str(ROOT), help="folder to serve (default: this repository)")
    return parser.parse_args(argv)


def main():
    args = parse_args()
    PORT = args.port
    os.chdir(Path(args.root).expanduser().resolve())
    print(f"Laptop:  http://localhost:{PORT}")
    ips = lan_ips()
    if ips:
        for ip in ips:
            print(f"Phone:   http://{ip}:{PORT}  (same Wi-Fi; not localhost)")
    else:
        print("Phone:   could not detect a LAN IP; check System Settings > Wi-Fi")
    print("Ctrl-C to stop.", flush=True)
    with ReuseThreadingServer((HOST, PORT), NoStoreHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print()


if __name__ == "__main__":
    main()
