"""Synthetic shared tally staging launcher. Never use real participant information."""
import argparse, pathlib, ssl, subprocess, sys, time, socket, ipaddress, json
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--ip',help='MacBook LAN IPv4 address for HTTPS; omit for loopback HTTP automated tests')
p.add_argument('--port',type=int,help='Optional fresh local frontend port (default 8766; LAN HTTPS default 8767)')
p.add_argument('--cert-dir',default=str(pathlib.Path.home()/'.lifecare-test-certs'))
a=p.parse_args();sys.argv=[sys.argv[0]]
if a.ip:
    ip=ipaddress.IPv4Address(a.ip)
    if not ip.is_private or ip.is_loopback:raise SystemExit('Use a private LAN IPv4 address for synthetic HTTPS testing.')
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from audit import local_staging as staging
staging.args.enable_tally=True;staging.args.enable_ai=True
host=a.ip or '127.0.0.1';port=a.port if a.port is not None else (8767 if a.ip else 8766)
if not 1024<=port<=65535 or port==8768:raise SystemExit('Choose a frontend port from 1024 to 65535, excluding reserved backend port 8768.')
staging.HOST=f'{host}:{port}'
server=staging.ThreadingHTTPServer((host,port),staging.Handler)
if a.ip:
    certs=pathlib.Path(a.cert_dir).expanduser();context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certs/'cert.pem',certs/'key.pem');server.socket=context.wrap_socket(server.socket,server_side=True)
# Do not accidentally connect to a different pre-existing backend.
with socket.socket() as probe:
    if probe.connect_ex(('127.0.0.1',8768))==0:server.server_close();raise SystemExit('Port 8768 is already in use. Stop the old synthetic tally server first.')
child=subprocess.Popen(['node','audit/tally_staging.mjs'],cwd=staging.ROOT)
try:
    for _ in range(40):
        if child.poll() is not None:raise SystemExit('Synthetic backend exited unexpectedly')
        with socket.socket() as probe:
            if probe.connect_ex(('127.0.0.1',8768))==0:break
        time.sleep(.1)
    else:raise SystemExit('Synthetic backend did not start')
    base=('https' if a.ip else 'http')+'://'+staging.HOST
    release=json.loads((staging.PUBLIC/'release.json').read_text())['version']
    print(f'LifeCare V{release} synthetic staging ready:',base,flush=True)
    print('Excel Studio:',base+'/studio/index.html?tool=excel',flush=True)
    print('TEST DATA ONLY. Admin synthetic-admin-2026 · create PIC/staff credentials in Setup. Restart clears server records.',flush=True)
    server.serve_forever()
except KeyboardInterrupt:pass
finally:
    server.server_close();child.terminate()
    try:child.wait(timeout=5)
    except subprocess.TimeoutExpired:child.kill();child.wait()
