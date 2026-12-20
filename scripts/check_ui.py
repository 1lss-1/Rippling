"""Start the local dev server only for the duration of the browser tests."""
import os
import signal
import socket
import subprocess
import sys
import time

address = ('127.0.0.1',5175)
with socket.socket() as sock:
    sock.bind(address)
process = subprocess.Popen(
    ['npm','--prefix','src/frontend','run','dev','--','--host',address[0],'--port',str(address[1]),'--strictPort'],
    start_new_session=True)
try:
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError('Vite failed to start')
        try:
            with socket.create_connection(address, timeout=.2):
                break
        except OSError:
            time.sleep(.2)
    else:
        raise RuntimeError('Vite startup timed out')
    for suite in ['tests/feed.py','tests/student.py']:
        subprocess.run([sys.executable,suite],check=True)
finally:
    if process.poll() is None:
        os.killpg(process.pid,signal.SIGTERM)
    process.wait(timeout=10)
