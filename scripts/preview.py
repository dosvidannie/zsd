from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
class Handler(SimpleHTTPRequestHandler):
 def translate_path(self,path):
  if path.startswith('/zsd/'):
   path=path[len('/zsd'):]
  return super().translate_path(path)
ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()
