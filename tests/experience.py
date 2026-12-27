"""Run against the local synthetic lab build. Does not submit content."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import os

origin=os.environ.get("LAB_ORIGIN","http://127.0.0.1:5175")
assert urlsplit(origin).hostname in ("localhost","127.0.0.1")
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
 p=b.new_page(viewport=dict(width=390,height=844))
 p.set_default_timeout(10000)
 p.add_init_script("[0,1,2,8].forEach(i=>localStorage.setItem('rippling.onboarding.v2.s'+i,'done'))")
 def go(path,expect):
  p.goto(origin+path,wait_until="domcontentloaded")
  txt(expect).wait_for()
 def txt(t):return p.get_by_text(t,exact=True).first
 go('/post/p0?role=student','周末摄影接力')
 p.get_by_label('查看第 1 张图片',exact=True).first.click()
 def ready(n):
  p.wait_for_function('n=>document.querySelector(\'img[alt="图片 \'+n+\'"]\')?.naturalWidth>0',arg=n)
  p.wait_for_timeout(220)
 def swipe(a,b,c,d):
  p.mouse.move(a,b)
  p.mouse.down()
  p.mouse.move(c,d,steps=8)
  p.mouse.up()
 ready(1)
 p.mouse.dblclick(170,319)
 txt('适应屏幕').wait_for()
 swipe(172,335,170,540)
 txt('适应屏幕').wait_for()
 txt('适应屏幕').click()
 swipe(290,330,85,330)
 ready(2)
 swipe(190,260,195,450)
 p.locator('[role=dialog]').wait_for(state='detached')
 go('/','为你推荐')
 p.wait_for_selector('[data-tour-post]')
 p.evaluate("window.scrollTo(0,960)")
 p.wait_for_timeout(480)
 row=p.locator('[data-tour-post]').evaluate_all("els=>els.find(el=>el.getBoundingClientRect().top>100).dataset.tourPost")
 target=p.locator('[data-tour-post="'+row+'"]').first
 y=target.bounding_box()['y']
 target.evaluate("el=>el.click()")
 p.wait_for_url('**/post/*')
 p.wait_for_timeout(520)
 p.go_back()
 target.wait_for()
 p.wait_for_timeout(850)
 print('Restored',y,target.bounding_box()['y'])
 assert abs(y-target.bounding_box()['y'])<25
 p.evaluate("""()=>{window.before=window.fetch;window.fetch=(url,...a)=>String(url).includes('/api/recommend')?Promise.reject(new Error('offline')):window.before(url,...a)}""")
 p.locator('.stream-tabs button').first.click()
 p.get_by_text('刷新失败，已保留当前内容',exact=False).wait_for()
 target.wait_for()
 p.evaluate('window.fetch=window.before;window.dispatchEvent(new Event("online"))')
 p.get_by_text('刷新失败，已保留当前内容',exact=False).wait_for(state='detached')
 go('/admin?role=admin','当前待办')
 p.locator('.stat').filter(has_text="其中涉隐私").click()
 p.wait_for_function("document.querySelector('[data-tour=case-filter]')?.value==='privacy'")
 p.locator('.stat').last.click()
 p.wait_for_url('**/admin?tab=tickets')
 p.set_viewport_size(dict(width=1366,height=840))
 go('/admin?role=super','当前待办')
 b.close()
 print("PASS gallery gestures, return position, offline refresh, workbench")
