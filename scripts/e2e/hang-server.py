#!/usr/bin/env python3
"""
받기만 하고 답하지 않는 서버 — 「연결은 됐는데 막힌 와이파이」를 흉내 낸다 (T30의 느린 연결 시험).

사용: python3 scripts/e2e/hang-server.py [포트=48731] [초=120]
지정한 시간이 지나면 스스로 끝난다. 127.0.0.1에만 묶는다.
"""
import socket
import sys
import threading
import time

port = int(sys.argv[1]) if len(sys.argv) > 1 else 48731
seconds = int(sys.argv[2]) if len(sys.argv) > 2 else 120

srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", port))
srv.listen(16)
srv.settimeout(1.0)
held = []


def hold(conn):
    held.append(conn)  # 닫지 않고 쥐고만 있는다


deadline = time.time() + seconds
print(f"hang-server 127.0.0.1:{port} ({seconds}초)", flush=True)
while time.time() < deadline:
    try:
        conn, _ = srv.accept()
    except socket.timeout:
        continue
    threading.Thread(target=hold, args=(conn,), daemon=True).start()
for c in held:
    c.close()
srv.close()
