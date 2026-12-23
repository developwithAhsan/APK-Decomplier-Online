from playwright.sync_api import sync_playwright
import re,base64,os,zipfile,io,hashlib,json,pathlib
base=os.getenv('BASE','http://127.0.0.1:8171')+'/'
def fixture(name):return base64.b64decode(pathlib.Path('tests/'+name+'.b64').read_bytes())
def archive(files,comp=0):
 b=io.BytesIO()
 with zipfile.ZipFile(b,'w',comp) as z:
  for k,v in files.items():z.writestr(k,v)
 return b.getvalue()
dex=fixture('classes.dex')
z=zipfile.ZipFile(io.BytesIO(fixture('full.apk')))
jar=archive({'Sum.class':fixture('Sum.class')})
original={n:z.read(n) for n in z.namelist()}
original.update({'classes.dex':dex,'classes2.dex':dex,'assets/猫.txt':'<script>alert(1)</script>'.encode(),'lib/arm64-v8a/demo.so':b'\x7fELF\2\1'+bytes(12)+b'\xb7\0'+bytes(44),'empty/':b''})
apk=archive(original,8)
fixtures=dict(apk=apk,dex=dex,jar=jar,aar=archive({'classes.jar':jar,'AndroidManifest.xml':b'<manifest/>'}),aab=archive({'base/manifest/AndroidManifest.xml':b'pb','BundleConfig.pb':b'pb','base/dex/classes.dex':dex}),xapk=archive({'base.apk':apk,'main.obb':b'obb'}),apkm=archive({'base.apk':apk,'info.json':b'{}'}),apks=archive({'base.apk':apk,'toc.pb':b'pb'}))
errors=[]
def visit(slug):
 r=p.goto(base+slug);assert r.status==200,(slug,r.status)
 assert p.locator('h1').count()==1
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),slug
def upload(tool,data,ext='apk',bad=False):
 visit(tool+'/')
 p.locator('#file').set_input_files(dict(name='file.'+ext,mimeType='application/octet-stream',buffer=data))
 p.locator('#status',has_text=re.compile('^(Ready •|Error|Review|Worker failed|Stopped)')).wait_for(timeout=45000)
 s=p.inner_text('#status')
 print(tool,ext,s,p.locator('#warnings').text_content()[:180],flush=True)
 if bad:assert s.startswith('Error');return
 assert s.startswith(('Review','Ready •')),s
 return json.loads(p.inner_text('pre'))
def download(sel):
 with p.expect_download(timeout=15000) as d:p.locator(sel).first.click()
 return d.value.path().read_bytes()
def unzip(sel):return zipfile.ZipFile(io.BytesIO(download(sel)))
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox'])
 p=b.new_page(ignore_https_errors=bool(os.getenv('TEST_PROXY')))
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m: print('console',m.text[:150]) if m.type in ['error','warning'] else None)
 visit('')
 for mode in ['extractor','decompiler']:
  for ext,f in fixtures.items():
   slug=ext+'-'+mode
   report=upload(slug,f,ext)
   result=unzip('#all')
   if mode=='decompiler':
    path=next((x for x in result.namelist() if x.endswith('Sum.java')),None)
    assert path and b'42' in result.read(path),result.namelist()[:20]
   elif ext!='dex':
    inp=zipfile.ZipFile(io.BytesIO(f))
    assert set(inp.namelist())==set(result.namelist())
    for n in inp.namelist():assert hashlib.sha256(inp.read(n)).digest()==hashlib.sha256(result.read(n)).digest()
   else: assert b'answer' in result.read('Analysis/methods.json')
   if slug=='apk-extractor':
    assert p.locator('.folder-icon').count() > 0
    p.click('#expand')
    assert p.locator('.file-icon').count() > 0
    p.click('#collapse')
    p.locator('.filename').filter(has_text='assets').first.click()
    assert not p.locator('#crumb button[aria-label="Back"]').is_disabled()
    assert p.locator('#crumb button[aria-label="Forward"]').is_disabled()
    p.locator('#crumb button[aria-label="Back"]').click()
    assert p.locator('#crumb button[aria-label="Forward"]').is_enabled()
    p.locator('#crumb button[aria-label="Forward"]').click()
    p.locator('#crumb button[aria-label="Back"]').click()
    assert download('#original')==apk
    p.fill('#query','猫')
    p.locator('.filename').last.click()
    p.wait_for_selector('#preview pre:has-text("alert")')
    assert download('.row:last-child button:last-child')==original['assets/猫.txt']
    p.locator('input[aria-label="Select assets/猫.txt"]').check()
    assert unzip('#selected').namelist()==['assets/猫.txt']
    assert unzip('.row:first-child button:last-child').namelist()==['assets/猫.txt']
    p.fill('#query','icon.png');p.locator('.filename').last.click();p.wait_for_selector('#preview img')
  upload(mode,apk);assert unzip('#all').namelist()
 for t in ['manifest-viewer','information-viewer','icon-extractor','permission-analyzer','resources-extractor','assets-extractor','native-library-extractor','size-analyzer','hash-generator','signer']:
  r=upload('apk-'+t,apk);m=r['details'][0]
  assert json.loads(download('#report'))==r
  if t=='hash-generator':assert list(m['hashes'].values())==[hashlib.new(h,apk).hexdigest() for h in ['sha256','sha384','sha512','sha1','md5']]
  elif t=='size-analyzer':assert m['files'][0]['compressed']>0
  elif t=='permission-analyzer':assert m['permissions'][0]['level']=='dangerous'
  elif t=='information-viewer':assert m['labels']==['World']
  else:
   out=unzip('#all')
   assert out.namelist()
   if t=='signer':
    signed=out.read('Analysis/signed.apk');pathlib.Path('/tmp/test.apk').write_bytes(signed)
   if t=='manifest-viewer':assert b'CAMERA' in out.read('Analysis/xml/AndroidManifest.xml')
   if t=='native-library-extractor':assert m['libraries'][0]['machine']==183
   if t=='icon-extractor':assert out.read('res/drawable/icon.png')==original['res/drawable/icon.png']
 upload('apk-certificate-viewer',signed)
 def verify(f):return upload('apk-signature-verifier',f)['details'][0]['signing']['verification']
 assert 'match' in verify(signed)
 assert verify(signed[:55]+bytes([signed[55]^1])+signed[56:]).startswith('FAILED')
 encrypted=bytearray(apk);encrypted[6]|=1;encrypted[encrypted.index(b'PK\x01\x02')+8]|=1
 dup=archive({'AndroidManifest.xml':b'x','aaa':b'x','bbb':b'y'}).replace(b'bbb',b'aaa')
 for data in [jar,apk[:-8],archive({}),archive({'AndroidManifest.xml':b'x','../x':b'y'}),archive({'AndroidManifest.xml':bytes(3000000)},8),bytes(encrypted),dup]:
  upload('apk-extractor',data,bad=True)
 upload('dex-extractor',b'dex\n035\0','dex',True)
 assert upload('jar-decompiler',archive({'Sum.class':b'\xca\xfe\xba\xbe\0\0\0\xff'}),'jar')['warnings']
 p.set_viewport_size({'width':360,'height':760})
 visit('');p.click('#theme');p.click('#menu')
 for link in sorted(set(p.locator('a').evaluate_all("els=>els.map(e=>e.getAttribute('href').slice(1)).filter(h=>!h.includes('#'))"))):visit(link)
 visit('blog/compare-apk-builds/')
 upload('apk-extractor',archive({'AndroidManifest.xml':b'x',**{str(i):b'x' for i in range(5000)}}))
 assert p.locator('.row').count()==150
 p.click('#cancel');assert p.is_hidden('#results')
 p.locator('#file').set_input_files(dict(name='restart.apk',mimeType='application/octet-stream',buffer=apk));p.wait_for_selector('#results')
 assert not errors,errors
 print('PASS')
