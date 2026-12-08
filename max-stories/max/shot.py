import sys,subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen([sys.executable,'-m','http.server','8765'],cwd=__import__('os').path.dirname(__import__('os').path.abspath(__file__)),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=b.new_page(viewport={'width':1600,'height':1000})
    pg.on('console',lambda m:print('CONSOLE',m.text))
    pg.on('pageerror',lambda e:print('ERR',e))
    for m in sys.argv[1:]:
      pg.goto(f'http://localhost:8765/sheet.html?m={m}'); pg.wait_for_function('window.DONE===true',timeout=60000)
      pg.screenshot(path=f'{m}.png')
    b.close()
finally: srv.terminate()
