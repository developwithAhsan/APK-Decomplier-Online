from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import os
os.chdir('dist')
class Server(SimpleHTTPRequestHandler):
 def end_headers(self):
  for line in open('_headers').read().split('/runtime/')[0].splitlines()[1:]:
   if line.strip():self.send_header(*line.strip().split(': ',1))
  super().end_headers()
ThreadingHTTPServer(('127.0.0.1',8171),Server).serve_forever()
