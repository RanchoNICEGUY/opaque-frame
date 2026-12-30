"""只向回环地址提供发布清单内的静态文件，不开放目录列表。"""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
WHITELIST = {
    'index.html':'text/html; charset=utf-8',
    'src/styles.css':'text/css; charset=utf-8',
    'src/ui.js':'text/javascript; charset=utf-8',
    'src/art.js':'text/javascript; charset=utf-8',
    'src/input.js':'text/javascript; charset=utf-8',
    'src/raster.js':'text/javascript; charset=utf-8',
    'src/ticket.js':'text/javascript; charset=utf-8',
    'src/workspace.js':'text/javascript; charset=utf-8',
    'src/geometry.js':'text/javascript; charset=utf-8',
    'src/mark.svg':'image/svg+xml',
}
NEST = '/tools/opaque-frame/'

@contextmanager
def server(folder=ROOT):
    """供浏览器回归测试使用。只支持 GET 和单段 Range。"""
    class Static(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def do_GET(self):
            path=urlsplit(self.path).path
            if not path.startswith(NEST):
                self.send_error(404)
                return
            name=path[len(NEST):] or 'index.html'
            if name not in WHITELIST:
                self.send_error(404)
                return
            source=(folder/name).resolve()
            if not source.is_file() or not source.is_relative_to(folder.resolve()):
                self.send_error(404)
                return
            size=source.stat().st_size
            start,end=0,size-1
            header=self.headers.get('Range')
            if header:
                try:
                    unit,part=header.split('=')
                    left,right=part.split('-')
                    start=int(left) if left else max(0,size-int(right))
                    if left and right:
                        end=min(size-1,int(right))
                    if unit!='bytes' or not 0<=start<=end<size:raise ValueError
                except ValueError:
                    self.send_error(416)
                    return
            self.send_response(206 if header else 200)
            if header:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
            self.send_header('Content-Type',WHITELIST[name])
            self.send_header('Content-Length',str(end-start+1))
            self.send_header('Cache-Control','no-store')
            self.send_header('Accept-Ranges','bytes')
            self.end_headers()
            with source.open('rb') as stream:
                stream.seek(start)
                try:self.wfile.write(stream.read(end-start+1))
                except (BrokenPipeError,ConnectionResetError):pass
    instance=ThreadingHTTPServer(('127.0.0.1',0),Static)
    thread=Thread(target=instance.serve_forever,daemon=True)
    thread.start()
    try:
        yield 'http://127.0.0.1:'+str(instance.server_port)+NEST
    finally:
        instance.shutdown()
        instance.server_close()
        thread.join()
