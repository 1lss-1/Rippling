"""Exercise a disposable Worker, local D1, real cookie sessions and an in-memory HTTP media store."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import io
import json
import os
import secrets
import shutil
import signal
import socket
import subprocess
import time

from PIL import Image
from playwright.sync_api import sync_playwright

objects = {}


class Bucket(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_PUT(self):
        objects[self.path] = self.rfile.read(int(self.headers['Content-Length']))
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        if self.path not in objects:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'image/jpeg')
        self.end_headers()
        self.wfile.write(objects[self.path])


def exercise(origin):
    with sync_playwright() as pw:
        def account():
            return pw.request.new_context(base_url=origin, extra_http_headers={'Origin': origin})

        def api(client, path, data=None, expected=200):
            response = client.fetch('/api/'+path, method='GET' if data is None else 'POST', data=data)
            assert response.status == expected, (path, response.status, response.text()[:120])
            return response.json().get('data')

        admin, student, other = account(), account(), account()
        password = secrets.token_urlsafe(32)
        api(admin, 'setup/initialize', dict(siteName='涟漪测试', studentIdPattern='^[0-9]{8}$',
            studentIdHint='测试编号', adminStudentId='90000001', adminPassword=password))
        api(admin,'auth/sign-in/email',dict(email='90000001@rippling.local',password=password))
        assert api(admin,'campus/me')['maintenance']
        for i, client in enumerate((student,other),2):
            identity=dict(email=f'9000000{i}@rippling.local',password=secrets.token_urlsafe(32))
            api(client,'auth/sign-up/email',dict(**identity,name=f'测试同学{i}'))
            api(client,'auth/sign-in/email',identity)
            assert not api(client,'campus/me')['review']
            api(client,'campus/maintenance',expected=403)
        print('PASS setup, sign-up, sign-in, limited accounts',flush=True)
        api(admin,'campus/clubs',dict(action='register',description='摄影社'))
        club=api(student,'campus/clubs')['directory'][0]['id']
        for step in ('verify','create'):
            api(student,'campus/clubs',dict(action=step,id=club,description='本地练习'))
            row=api(admin,'campus/clubs')['pending'][0]
            assert not api(other,'campus/clubs')['pending']
            api(admin,'campus/clubs',dict(action='approve',id=row['id'],expires='2099-09-01'))
        assert api(student,'campus/me')['clubs'][0]['name']=='摄影社'
        print('PASS D1 approval triggers and role entry',flush=True)
        receiver=api(other,'bootstrap')['session']['user']['id']
        sender=api(student,'bootstrap')['session']['user']['id']
        message=dict(receiverId=receiver,content='测试消息')
        api(student,'private-message',message)
        api(other,'campus/privacy',dict(peer=sender,blocked=True))
        api(student,'private-message',message,400)
        thread=api(other,'private-message/conversation?peerId='+sender)
        assert len(thread['messages'])==1 and thread['messages'][0]['isRead']
        report=dict(type='report',title='私信举报',content='仅测试',targetType='private_message',targetId=thread['messages'][0]['id'])
        api(admin,'ticket',report,404)
        assert api(other,'ticket',report)['id']
        print('PASS messages, blocking, read receipt and reporter scope',flush=True)

        def photo(size):
            stream=io.BytesIO()
            Image.new('RGB',(size,size),'blue').save(stream,'JPEG')
            return dict(name='photo.jpg',mimeType='image/jpeg',buffer=stream.getvalue())
        full,thumb=photo(640),photo(160)
        upload=student.post('/api/upload/image?scope=post',multipart=dict(file=full,thumbnail=thumb))
        assert upload.status==200,(upload.status,upload.text()[:140])
        url=upload.json()['data']['url']
        assert len(objects)==2 and other.get(url).status==404
        posted=api(student,'post',dict(content='![图]('+url+')',visibility='selected',visibleUserIds=[receiver]))
        for suffix,source in [('',full),('&size=small',thumb)]:
            response=other.get(url+suffix)
            assert response.body()==source['buffer'] and 'no-store' in response.headers['cache-control']
        assert api(admin,'campus/maintenance')['stats']['bytes']==sum(map(len,objects.values()))
        deleted=student.delete('/api/post?id='+posted['id'])
        assert deleted.status==200,deleted.status
        for suffix in ('','&size=small'):
            assert other.get(url+suffix).status==404
        print('PASS synthetic media upload, attachment, thumbnail, usage and withdrawn links')


if __name__=='__main__':
    cli=str(Path('node_modules/.bin/wrangler').absolute())
    with TemporaryDirectory() as name, ThreadingHTTPServer(('127.0.0.1',0),Bucket) as server:
        folder=Path(name)
        Thread(target=server.serve_forever,daemon=True).start()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        origin=f'http://127.0.0.1:{port}'
        config=json.loads(Path('wrangler.local.jsonc').read_text())
        config['main']='worker.js'
        config['vars']=dict(TRUSTED_ORIGINS=origin,BETTER_AUTH_URL=origin,BETTER_AUTH_SECRET=secrets.token_urlsafe(40),
            B2_ENDPOINT=f'http://127.0.0.1:{server.server_port}',B2_BUCKET_NAME='fixture',
            B2_ACCESS_KEY_ID='local-test',B2_SECRET_ACCESS_KEY=secrets.token_urlsafe(24))
        (folder/'wrangler.json').write_text(json.dumps(config))
        (folder/'public').mkdir()
        shutil.copy('dist/worker.js',folder/'worker.js')
        shutil.copytree('migrations',folder/'migrations')
        env=dict(os.environ,WRANGLER_SEND_METRICS='false',XDG_CONFIG_HOME=name)
        subprocess.run([cli,'d1','migrations','apply','lianyi-local','--local'],cwd=name,env=env,check=True,stdout=subprocess.DEVNULL)
        worker=subprocess.Popen([cli,'dev','--local','--ip','127.0.0.1','--port',str(port)],cwd=name,
            env=env,start_new_session=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(150):
                try:
                    with socket.create_connection(('127.0.0.1',port),timeout=.2):
                        break
                except OSError:
                    time.sleep(.2)
            else:
                raise RuntimeError('Local Worker failed to start')
            exercise(origin)
        finally:
            if worker.poll() is None:
                os.killpg(worker.pid,signal.SIGTERM)
            worker.wait(timeout=10)
            server.shutdown()
