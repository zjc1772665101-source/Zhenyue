"""Native Windows Chrome + actual userscript; simulated GM storage/endpoints, synthetic video only."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,re,sys
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'qa';OUT.mkdir(exist_ok=True)
OLD=Path(sys.argv[1]) if len(sys.argv)>1 else None
FIXTURE="""<!doctype html><meta charset=utf-8><title>同一束光，为什么会折射？</title>
<style>*{box-sizing:border-box}body{background:#f2f3ef;color:#25343a;margin:0;font:16px system-ui}nav{height:60px;display:flex;align-items:center;gap:28px;padding:0 42px;background:white;border-bottom:1px solid #ddd;color:#66726c;font-size:14px}nav strong{font-size:21px;color:#1d8fac}main{padding:34px 34px 0;width:min(100%,1440px);margin:0 auto;min-height:1300px}.left-container{width:min(65%,900px);min-width:280px}figure{position:relative;margin:0;background:#253a41;padding:28px;color:#fff;border-radius:9px;text-align:center}svg{display:block;width:100%;height:auto}p{color:#617074}#playerWrap{position:relative;width:100%}#playerWrap video{position:absolute;inset:0;width:100%;height:100%;opacity:.01;pointer-events:none}#playerWrap .media-controls{padding:10px 14px;background:#fff;display:flex;align-items:center;gap:14px;border:1px solid #d8e0dc;border-top:0}#playerWrap .media-controls div{background:#dce8e5;height:4px;flex:1;position:relative}#playerWrap .media-controls div:before{content:"";position:absolute;left:0;width:33%;background:#479b8f;height:4px}.recommend{position:absolute;right:30px;top:146px;width:25%;padding:15px;border-radius:12px;background:#f9faf7;border:1px solid #e2e5df}.recommend p{font-size:13px}.recommend i{display:block;height:46px;background:#dde6e0;border-radius:5px;margin-top:14px}.theater .left-container{width:100%;max-width:none}.theater .recommend{display:none}@media(max-width:1020px){.left-container{width:100%;min-width:0}.recommend{display:none}main{padding-inline:12px}}@media(max-width:400px){nav{padding-inline:12px;gap:8px}main{padding-inline:6px}figure{padding:10px}}</style>
<nav><strong>视频</strong><span>首页</span><span>学习</span><span>历史</span><small>帧页验收 · 合成测试页</small></nav>
<main><div class=left-container><h1 class=video-title>同一束光，为什么会折射？</h1><div id=playerWrap><figure><svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg"><rect y="148" width="640" height="112" fill="#37555c"/><path d="M0 148H640 M314 12V247" fill="none" stroke="#a9c2ba" stroke-dasharray="3 6"/><path d="M141 16L314 148L390 242" stroke="#f0d290" stroke-width="3" fill="none"/><g fill="#d9e9e5" font-family="sans-serif" font-size="18"><text x="18" y="37">空气</text><text x="18" y="190">玻璃</text></g><circle cx="314" cy="148" r="7" fill="#efd598"/></svg></figure><video></video><div class="media-controls"><span>▶</span><div></div><small>01:16 / 03:00</small><button id=fsBtn title="全屏" onclick="document.getElementById('playerWrap').requestFullscreen()">⛶</button></div></div><p>受控测试页 · 不含真实账号或视频资料</p><h3>光学练习室</h3><p>从光在不同介质中的传播速度出发，理解折射原理。</p></div><aside class=recommend><strong>接下来观看</strong><i></i><p>光的反射</p><i></i><p>全反射与光纤</p><i></i><p>从棱镜到彩虹</p></aside></main>"""
ADAPTER="""
window.__INITIAL_STATE__={videoData:{bvid:"BV1xx411c7mD",aid:11,cid:121,title:"同一束光，为什么会折射？",owner:{mid:1,name:"光学练习室"},pages:[{cid:121,page:1,part:"光在介质中的路径"}]}};
window.__gmStore={};window.__gmCalls=[];window.__rootList=[];window.__menu=[];
const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=a.call(this,o);window.__rootList.push(r);return r};
Object.assign(window,{GM_getValue:(k,d)=>k in __gmStore?structuredClone(__gmStore[k]):d,GM_setValue:(k,v)=>__gmStore[k]=structuredClone(v),GM_listValues:()=>Object.keys(__gmStore),GM_deleteValue:k=>delete __gmStore[k],GM_addValueChangeListener:()=>1,GM_removeValueChangeListener:()=>{},GM_openInTab:()=>{},GM_setClipboard:()=>{},GM_registerMenuCommand:(s,f)=>__menu.push([s,f]),unsafeWindow:window,GM_xmlhttpRequest:opt=>{
const url=new URL(opt.url),path=url.pathname;__gmCalls.push(url.hostname+path);
let data={code:0,data:{}};
if(path.endsWith('/nav'))data.data={wbi_img:{img_url:'https://i.test/7cd084941338484aae1ad9425b84077c.png',sub_url:'https://i.test/4932caff0ff746eab6f01bf08b70ac45.png'}};
else if(path.endsWith('/view'))data.data=__INITIAL_STATE__.videoData;
else if(path.endsWith('/v2')) data.data={subtitle:{subtitles:[{id:2,lan:'zh-CN',lan_doc:'中文',subtitle_url:'https://aisubtitle.hdslb.com/synthetic.json'}]}};
else if(path.endsWith('synthetic.json'))data={body:Array.from({length:45},(_,i)=>({from:i*4,to:i*4+3,content:['光从空气进入玻璃，传播方向为什么会变？','先看两种介质中的光速，再画出界面的法线。','入射角和折射角，都相对于法线测量。'][i%3]}))};
else if(path.includes('/reply'))data.data={replies:[],cursor:{is_end:true,next:0,all_count:0,pagination_reply:{next_offset:""}}};
else {setTimeout(()=>opt.onerror?.({error:"Unmocked service"}),10);return{abort(){}}}
setTimeout(()=>opt.onload?.({status:200,statusText:'OK',response:JSON.stringify(data),responseText:JSON.stringify(data),responseHeaders:'Content-Type: application/json'}),5);return{abort(){}};}});
"""
def run(pw,file,old=False):
 browser=pw.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=False,args=['--no-first-run','--window-position=-2500,40','--disable-background-networking'])
 try:
  ctx=browser.new_context(viewport={"width":1440,"height":900})
  ctx.route("**/*",lambda route:route.fulfill(body=FIXTURE,content_type="text/html; charset=utf-8") if route.request.resource_type=="document" else route.abort())
  pg=ctx.new_page(); errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
  pg.goto("https://www.bilibili.com/video/BV1xx411c7mD");pg.evaluate(ADAPTER);pg.add_script_tag(path=str(file))
  def wait(js):pg.wait_for_function(js,timeout=12000)
  def node(css):
   js="sel=>window.__rootList.flatMap(r=>Array.from(r.querySelectorAll(sel))).find(e=>e.checkVisibility() && e.getBoundingClientRect().width>0)"
   return pg.evaluate_handle(js,css).as_element()
  def click(css):
   e=node(css)
   if e is None: raise AssertionError('visible control missing: '+css)
   e.click(timeout=3500)
  def fold_panel():
   click('#zyFoldButton, #zyZenFoldBtn')
  def val(css): return pg.evaluate("s=>window.__rootList.flatMap(r=>Array.from(r.querySelectorAll(s))).map(e=>e.textContent.trim()).join(' ')",css)
  def snap(name):
   frame=node('.bd-shell').bounding_box()
   pg.screenshot(path=str(OUT/name),clip={'x':max(0,frame['x']),'y':frame['y'],'width':min(pg.viewport_size['width'],frame['width']),'height':frame['height']})
  wait("()=>window.__rootList.some(r=>r.querySelector('#zyMiniOpen')?.checkVisibility())")
  assert node('button[id$="-button"]') is None
  assert pg.evaluate("()=>__gmCalls.length===0"),pg.evaluate("()=>__gmCalls")
  assert pg.evaluate("()=>__rootList.every(r=>r.querySelectorAll('.zy-mini button').length===2 && !r.querySelector('.zy-mini button[title*=\"返回\"]') && !r.querySelector('.zy-mini button[aria-label*=\"关闭\"]'))")
  click('#zyMiniOpen');wait("()=>window.__rootList.some(r=>r.querySelector('#videoTitle')?.textContent.includes('折射'))")
  assert node('#closeUserscriptPanelBtn') is None
  wait("()=>window.__rootList.some(r=>r.querySelector('#segments')?.textContent.includes('法线'))")
  snap('before-light.png' if old else 'after-reader.png')
  if old:
   pg.screenshot(path=str(OUT/'before-companion-full.png'))
   if node('#tab-btn-settings') is None:click('#zyMore')
   click('#tab-btn-settings');snap('before-settings.png');return
  safe="()=>{const p=document.querySelector('#playerWrap').getBoundingClientRect(),r=__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getBoundingClientRect();return r.right<=p.left||r.left>=p.right||r.bottom<=p.top||r.top>=p.bottom}"
  wait(safe)
  assert pg.evaluate("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.layout==='card')")
  assert node('button[id$="-button"]') is None
  wait("()=>__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getAnimations().every(a=>a.playState!=='running')")
  pg.screenshot(path=str(OUT/'companion-wide.png'))
  handle=node('.bd-app .zy-grip');g=handle.bounding_box();b0=node('.bd-shell').bounding_box()
  pg.mouse.move(g['x']+6,g['y']+10);pg.mouse.down();pg.mouse.move(g['x']-40,g['y']+105,steps=9);pg.mouse.up()
  wait(safe);b1=node('.bd-shell').bounding_box();assert abs(b1['y']-b0['y'])>50,(b0,b1)
  grip=node('.bd-resize').bounding_box();pg.mouse.move(grip['x']+10,grip['y']+10);pg.mouse.down();pg.mouse.move(grip['x']-55,grip['y']-70,steps=8);pg.mouse.up()
  wait(safe);b2=node('.bd-shell').bounding_box();assert b2['width']<b1['width']-20 and b2['height']<b1['height']-20,(b1,b2)
  # Keyboard movement and an interrupted real pointer gesture.
  handle=node('.bd-app .zy-grip');bkey=node('.bd-shell').bounding_box();handle.focus();pg.keyboard.press('ArrowUp');wait(safe);wait("()=>__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getAnimations().every(a=>a.playState!=='running')");bk2=node('.bd-shell').bounding_box();assert bk2['y']<bkey['y']-10
  handle.evaluate("e=>e.addEventListener('pointerdown',p=>window.__cancelId=p.pointerId,{once:true})")
  g=handle.bounding_box();before_cancel=node('.bd-shell').bounding_box()
  pg.mouse.move(g['x']+6,g['y']+8);pg.mouse.down();pg.mouse.move(g['x']+14,g['y']+74,steps=5)
  handle.dispatch_event('pointercancel',{"pointerId":pg.evaluate("()=>__cancelId")});pg.mouse.up();wait(safe)
  wait("()=>{const b=__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getBoundingClientRect();return Math.abs(b.y-"+str(before_cancel['y'])+")<3}")
  wait("()=>__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getAnimations().every(a=>a.playState!=='running')")
  pg.emulate_media(reduced_motion="reduce");wait("()=>matchMedia('(prefers-reduced-motion: reduce)').matches")
  fold_panel();wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.folded==='true')");assert pg.evaluate("()=>__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getAnimations().every(a=>a.playState!=='running'||a.effect.getTiming().duration<=.01)"),pg.evaluate("()=>({reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,animations:__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getAnimations().map(a=>({state:a.playState,duration:a.effect.getTiming().duration}))})");click('#zyMiniOpen')
  pg.emulate_media(reduced_motion="no-preference")
  fold_panel();wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.folded==='true')");wait(safe);wait("()=>__rootList.find(r=>r.querySelector('.bd-shell')).querySelector('.bd-shell').getAnimations().every(a=>a.playState!=='running')");pg.screenshot(path=str(OUT/'companion-mini.png'))
  click('#zyMiniOpen');wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.folded==='false')");wait(safe)
  # In native fullscreen, no reading overlay can cover the player.
  pg.locator('#fsBtn').click();wait("()=>!!document.fullscreenElement&&__rootList.some(r=>r.querySelector('.bd-shell')?.hidden)")
  pg.evaluate("()=>document.exitFullscreen()");wait("()=>!document.fullscreenElement&&__rootList.some(r=>!r.querySelector('.bd-shell')?.hidden)");wait(safe)
  # Theatre mode (CSS player width change) and a narrow page both choose below.
  pg.evaluate("()=>document.body.classList.add('theater')");wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.layout==='below')");wait(safe)
  pg.evaluate("()=>document.body.classList.remove('theater')");pg.set_viewport_size({"width":920,"height":900});wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.layout==='below')");wait(safe)
  pg.evaluate("()=>window.scrollTo(0,0)");pg.screenshot(path=str(OUT/'companion-below-full.png'))
  # Close while a genuine synthetic video stream is playing; player identity and time continue.
  pg.evaluate("async()=>{const c=document.createElement('canvas');c.width=64;c.height=32;const g=c.getContext('2d');g.fillRect(0,0,64,32);const v=document.querySelector('video');window.__mediaProbe=v;v.muted=true;v.srcObject=c.captureStream(15);window.__draw=setInterval(()=>{g.fillStyle=(Date.now()%2?'red':'blue');g.fillRect(0,0,8,8)},65);await v.play();return true}")
  wait("()=>!__mediaProbe.paused&&__mediaProbe.currentTime>0.1");v0=pg.evaluate("()=>__mediaProbe.currentTime")
  fold_panel();wait("()=>__rootList.some(r=>r.activeElement?.id==='zyMiniOpen')")
  wait("()=>document.querySelector('video')===__mediaProbe&&!__mediaProbe.paused&&__mediaProbe.currentTime>"+str(v0+0.05))
  pg.screenshot(path=str(OUT/'companion-closed.png'));click('#zyMiniOpen');wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.folded==='false')")
  pg.evaluate("()=>{clearInterval(__draw);__mediaProbe.pause();__mediaProbe.srcObject.getTracks().forEach(t=>t.stop());window.scrollTo(0,0)}")
  pg.set_viewport_size({"width":1440,"height":900});wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.layout==='card')");wait(safe)
  click('.zy-line-menu');assert node('[data-line-action="copy"]');pg.keyboard.press('Escape');assert node('[data-line-action="copy"]') is None
  assert node('#zyExtra') is None
  if node('#zyTools summary') is None: click('#zyMore')
  click('#zyTools summary');assert node('#exportBtn');click('#zyTools summary');assert node('#exportBtn') is None
  click('#searchToggleBtn');node('#transcriptSearchInput').fill('法线');assert node('#searchNextBtn');click('#searchCloseBtn')
  def tab(id):
   if node('#tab-btn-'+id) is None: click('#zyMore')
   click('#tab-btn-'+id)
  tab('notes');node('#noteText').fill('这条笔记应保留时间。');click('#saveNoteBtn')
  wait("()=>window.__rootList.some(r=>r.querySelector('#notesList').textContent.includes('应保留时间'))")
  # Default shows all 6 tabs including comments, yet makes zero /reply request until user opens comments.
  assert pg.evaluate("()=>__rootList.some(r=>r.querySelector('#tab-btn-comments')&&!r.querySelector('#tab-btn-comments').classList.contains('hidden'))")
  assert pg.evaluate("()=>!__gmCalls.some(u=>u.includes('/reply'))")
  tab('comments');wait("()=>__gmCalls.some(u=>u.includes('/reply'))")
  tab('settings');assert node('#zyPrefs') and node('#apiKeyInput') is None;wait("()=>__rootList.every(r=>!r.querySelector('#toast')?.classList.contains('show'))");snap('after-settings.png')
  click('[data-pref="services"]');assert node('#apiKeyInput');click('#zyPrefsBack');click('[data-pref="library"]');click('#accordionBackup summary')
  assert node('#exportAllDataBtn') and node('#importAllDataBtn') and node('#rollbackDataRestoreBtn')
  # Read back an old-format backup via the actual file-input/change flow, then undo.
  legacy={"format":"bili-digest-userscript-data","version":1,"data":{"notes:BV1xx411c7mD":[{"id":"legacy-probe","text":"来自旧版的合成笔记","timestamp":4,"page":1}]}}
  def import_json(data):
   pg.evaluate_handle("()=>__rootList.find(r=>r.querySelector('#allDataImportFile')).querySelector('#allDataImportFile')").as_element().set_input_files({"name":"fixture.json","mimeType":"application/json","buffer":json.dumps(data,ensure_ascii=False).encode("utf-8")})
  pg.once("dialog",lambda d:d.accept());import_json(legacy)
  wait("()=>__rootList.some(r=>r.querySelector('#allDataTransferStatus')?.textContent.includes('恢复完成'))")
  tab('notes');wait("()=>__rootList.some(r=>r.querySelector('#notesList').textContent.includes('来自旧版'))")
  assert '应保留时间' in val('#notesList')
  tab('settings');pg.once("dialog",lambda d:d.accept());click('#rollbackDataRestoreBtn')
  wait("()=>__rootList.some(r=>r.querySelector('#allDataTransferStatus')?.textContent.includes('已撤销'))")
  import_json({"format":"wrong","version":1,"data":{}})
  wait("()=>__rootList.some(r=>r.querySelector('#allDataTransferStatus')?.textContent.includes('恢复失败'))")
  tab('notes');wait("()=>__rootList.some(r=>r.querySelector('#notesList').textContent.includes('应保留时间')&&!r.querySelector('#notesList').textContent.includes('来自旧版'))")
  tab('settings')
  click('#zyPrefsBack');click('[data-pref="reading"]');click('#accordionTypography summary');assert node('#readingFontPresetSelect')
  click('#zyPrefsBack')
  if node('#themeToggleBtn') is not None: click('#themeToggleBtn')
  else: click('#zyMore');click('[data-ultra-global="theme"]')
  tab('transcript')
  wait("()=>window.__rootList.some(r=>r.querySelector('.bd-app')?.dataset.theme==='dark')")
  wait("()=>__rootList.every(r=>!r.querySelector('#toast')?.classList.contains('show'))");pg.screenshot(path=str(OUT/'companion-dark-full.png'));snap('after-dark.png')
  pg.set_viewport_size({"width":320,"height":780})
  wait("()=>window.__rootList.some(r=>r.querySelector('.bd-shell')?.getBoundingClientRect().width<=320&&r.querySelector('.bd-shell')?.dataset.layout==='below')")
  node('.bd-shell').scroll_into_view_if_needed();snap('after-320.png')
  assert pg.evaluate("()=>{const r=__rootList.find(r=>r.querySelector('.bd-app')),w=r.querySelector('.bd-shell').getBoundingClientRect();return [...r.querySelectorAll('.header button,.tabs button,#tab-transcript .panel-toolbar button,.zy-zen-corner button')].filter(b=>b.getClientRects().length).every(b=>{const g=b.getBoundingClientRect();return g.right<=w.right+1&&g.left>=w.left-1})}")
  if node('#zyMore') is not None:
   click('#zyMore');pg.keyboard.press('Escape');assert node('#zyExtra') is None;assert pg.evaluate("()=>__rootList.some(r=>r.activeElement?.id==='zyMore')")
  else:
   assert node('#zyZenFoldBtn') is not None and node('#zyZenMoveBtn') is not None
  pg.set_viewport_size({"width":1440,"height":900});wait("()=>window.__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.layout==='card')")
  tab('notes');assert '应保留时间' in val('#notesList')
  fold_panel();wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.folded==='true')")
  click('#zyMiniOpen');wait("()=>__rootList.some(r=>r.querySelector('.bd-shell')?.dataset.folded==='false')");tab('notes');assert '应保留时间' in val('#notesList')
  assert not errs,errs
  assert pg.evaluate("()=>__gmCalls.every(s=>s.startsWith('api.bilibili.com/')||s.startsWith('aisubtitle.hdslb.com/'))"),"Unexpected model or external call"
  print('PASS: actual built userscript; fixture subtitles, actions menu, search, actual drag/resize/fold, keyboard move, pointer cancel and reduced motion, fullscreen/theatre/narrow collision-free viewing, save/reopen note, no pause/rewind on workbench close and launcher focus restored, comments routing, settings discoverability, backup and rollback entries, theme, 320px, keyboard return; no external model calls.')
 except Exception:
  if 'pg' in locals():
   print('ERRORS',errs);print('STATE',pg.evaluate("()=>({titles:__rootList.map(r=>r.querySelector('#videoTitle')?.textContent),status:__rootList.map(r=>r.querySelector('#transcriptStatus')?.textContent),notes:__rootList.map(r=>r.querySelector('#notesStatus')?.textContent),calls:__gmCalls.slice(-12),panel:__rootList.map(r=>r.querySelector('.bd-app')?.innerText.slice(0,500))})"))
  raise
 finally: browser.close()
with sync_playwright() as pw:
 if OLD:run(pw,OLD,True)
 run(pw,ROOT/'dist/zhenye.user.js')
