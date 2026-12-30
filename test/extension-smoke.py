"""MV3 smoke on Windows, isolated Chromium profile, no real network/model/key."""
from pathlib import Path
import tempfile, sys, zipfile
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
exe=next(p for p in (Path.home()/"AppData/Local/ms-playwright").glob("chromium-*/chrome-win64/chrome.exe") if p.exists())
with tempfile.TemporaryDirectory(prefix="zhenye-qa-") as profile,sync_playwright() as pw:
 if len(sys.argv)>1:
  unpacked=Path(profile)/"extension";unpacked.mkdir()
  with zipfile.ZipFile(sys.argv[1]) as archive:archive.extractall(unpacked)
  root=unpacked
  print("Loading actual ZIP",Path(sys.argv[1]).name)
 ctx=pw.chromium.launch_persistent_context(profile,executable_path=str(exe),headless=False,
   ignore_default_args=['--disable-extensions'],args=['--disable-extensions-except='+str(root),'--load-extension='+str(root),'--window-position=-2500,20','--disable-background-networking','--no-first-run','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>'])
 try:
  worker=(ctx.service_workers or [ctx.wait_for_event("serviceworker",timeout=15000)])[0];ident=worker.url.split('/')[2]
  url='chrome-extension://'+ident+'/'
  def router(route):
   if route.request.url.startswith(url): return route.continue_()
   if route.request.resource_type=='document' and route.request.url.startswith("https://www.bilibili.com/video/"):
    return route.fulfill(content_type='text/html; charset=utf-8',body='<title>帧页测试</title><h1 class=video-title>离线合成视频</h1><video></video>')
   return route.abort()
  ctx.route('**/*',router)
  pg=ctx.new_page();pg.goto('https://www.bilibili.com/video/BV1xx411c7mD')
  with ctx.expect_page(timeout=10000) as incoming:pg.get_by_role('button',name='帧页',exact=True).click()
  desk=incoming.value;desk.wait_for_selector('#zyMore');assert '?host=' in desk.url
  desk.get_by_role('button',name='更多 ▾').click();desk.locator('#tab-btn-settings').click()
  desk.locator('[data-pref="services"]').click();assert desk.locator('#apiKeyInput').is_visible()
  pg.bring_to_front();pg.get_by_role('button',name='帧页',exact=True).click()
  obs=worker.evaluate("async()=>{return (await chrome.tabs.query({})).filter(t=>t.url?.includes('sidepanel.html?host=')).length}")
  assert obs==1,'duplicate detached window: '+str(obs)
  prefs=ctx.new_page();prefs.goto(url+'options.html');prefs.wait_for_url('**/sidepanel.html#preferences');prefs.locator('[data-pref="reading"]').click()
  assert prefs.locator('#accordionTypography').is_visible() and not prefs.locator('#zyMore').is_visible()
  print('PASS: isolated Windows Chromium, unpacked MV3; real Bili content entry opens a detached desk bound to source tab, repeat focuses rather than duplicates, options entry uses identical preference screen.')
 finally:ctx.close()
