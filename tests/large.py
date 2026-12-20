from playwright.sync_api import sync_playwright
import os,zipfile,tempfile,pathlib
with tempfile.TemporaryDirectory() as d,sync_playwright() as w:
 f=pathlib.Path(d)/'large.apk'
 def make(n):
  # Sparse stored data tests indexing only, not the entry CRC.
  with zipfile.ZipFile(f,'w') as z:
   z.writestr('AndroidManifest.xml',b'x')
   with z.open('assets/large.bin','w') as out:
    z.fp.seek(n,1);out._file_size=out._compress_size=n
 make(10)
 make(2**30-f.stat().st_size+10)
 assert f.stat().st_size==2**30
 b=w.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page()
 p.add_init_script("Object.defineProperty(navigator,'deviceMemory',{value:2})")
 base=os.getenv('BASE','http://127.0.0.1:8171')
 p.goto(base+'/apk-extractor/')
 p.set_input_files('#file',f)
 p.wait_for_selector('#results')
 p.click('#all')
 p.locator('#status',has_text='disk').wait_for()
 print('1 GiB sparse archive indexed. In-memory ZIP refused.')
 p.goto(base+'/apk-hash-generator/')
 p.set_input_files('#file',f)
 p.locator('#status',has_text='Hashing').wait_for()
 p.click('#cancel')
 p.wait_for_timeout(300)
 assert p.is_hidden('#results')
 with f.open('ab') as out:out.write(b'!')
 p.set_input_files('#file',f)
 assert 'exceeds' in p.inner_text('#status')
 print('Cancel and 1 GiB + 1 rejection passed.')
