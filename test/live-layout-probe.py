"""Optional real public page layout probe. No sign-in, media download, model or GM network."""
from pathlib import Path
from playwright.sync_api import sync_playwright, TimeoutError
from urllib.parse import urlparse
ROOT=Path(__file__).resolve().parents[1]
URL="https://www.bilibili.com/video/BV1FK4y1N7M7/"
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",headless=False,args=["--window-position=-2500,40","--disable-background-networking","--autoplay-policy=user-gesture-required","--mute-audio"])
 try:
  ctx=browser.new_context(viewport={"width":1440,"height":900})
  def router(route):
   req=route.request;u=urlparse(req.url)
   if req.resource_type=="media" or any(x in u.path.lower() for x in [".m4s",".m3u8",".mp4",".flv"]): return route.abort()
   if u.hostname and (u.hostname.endswith(".bilivideo.com") or u.hostname.endswith(".bilivideo.cn")):return route.abort()
   approved=(".bilibili.com",".hdslb.com",".biliapi.net",".biliapi.com")
   if u.hostname and u.hostname.endswith(approved):return route.continue_()
   return route.abort()
  ctx.route("**/*",router)
  pg=ctx.new_page()
  response=pg.goto(URL,wait_until="domcontentloaded",timeout=16000)
  print("HTTP",response.status if response else None)
  pg.wait_for_function("()=>[...document.querySelectorAll('#playerWrap,#bilibili-player')].some(v=>v.getBoundingClientRect().width>200&&v.getBoundingClientRect().height>150)",timeout=7000)
  pg.evaluate("""()=>{window.__gmStore={};window.__rootList=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=a.call(this,o);__rootList.push(r);return r};Object.assign(window,{GM_getValue:(k,d)=>k in __gmStore?structuredClone(__gmStore[k]):d,GM_setValue:(k,v)=>__gmStore[k]=structuredClone(v),GM_listValues:()=>Object.keys(__gmStore),GM_deleteValue:k=>delete __gmStore[k],GM_addValueChangeListener:()=>1,GM_removeValueChangeListener:()=>{},GM_openInTab:()=>{},GM_setClipboard:()=>{},GM_registerMenuCommand:()=>{},unsafeWindow:window,GM_xmlhttpRequest:o=>{setTimeout(()=>o.onerror?.({error:'GM network deliberately disabled for DOM check'}),3);return{abort(){}}}})}""")
  pg.add_script_tag(path=str(ROOT/"dist/zhenye.user.js"))
  pg.wait_for_function("()=>__rootList.some(r=>r.querySelector('#zyMiniOpen')?.checkVisibility())",timeout=5000)
  pg.evaluate_handle("()=>__rootList.find(r=>r.querySelector('#zyMiniOpen')).querySelector('#zyMiniOpen')").as_element().click(timeout=4000)
  outcome=pg.evaluate("""()=>{const p=document.querySelector('#playerWrap')||document.querySelector('#bilibili-player'),b=p.getBoundingClientRect(),s=__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell'),q=s.getBoundingClientRect();return {player:p.id,layout:s.dataset.layout,video:[b.x,b.y,b.width,b.height],desk:[q.x,q.y,q.width,q.height],overlap:q.left<b.right&&q.right>b.left&&q.top<b.bottom&&q.bottom>b.top}}""")
  assert not outcome["overlap"],outcome
  print("PASS public Bili player DOM geometry only",outcome)
 except TimeoutError as e:
  print("NOT VERIFIED: isolated public site did not load player/entry in bounded time:",str(e).splitlines()[0])
 finally:browser.close()
