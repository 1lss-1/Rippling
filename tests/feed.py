"""Run against Vite with VITE_LIANYI_PILOT=1. All backend calls are intercepted."""
import base64
import io
from urllib.parse import urlsplit
from PIL import Image
from playwright.sync_api import sync_playwright

origin = 'http://127.0.0.1:5175'
photo = io.BytesIO()
exif = Image.Exif()
exif[34853] = {1: 'N', 2: (1, 2, 3), 3: 'E', 4: (4, 5, 6)}
Image.linear_gradient('L').resize((2400, 1200)).save(photo, 'JPEG', exif=exif)
assert Image.open(photo).getexif().get_ifd(34853)
calls = []
errors = []


def intercept(route):
    url = urlsplit(route.request.url)
    if url.netloc != '127.0.0.1:5175':
        return route.abort()
    if not url.path.startswith('/api/'):
        return route.continue_()
    data = []
    if url.path == '/api/bootstrap':
        data = dict(initialized=True, config=dict(siteName='涟漪', loginWall='none'),
                    session=None, permissions='0')
    elif url.path == '/api/image':
        return route.fulfill(body=photo.getvalue(), content_type='image/jpeg')
    elif url.path == '/api/post':
        data = dict(id='35', title='校园随笔 35', content='测试详情', author=None,
                    authorVisible=False, likeCount=35, commentCount=0, createdAt='2026-01-01T12:00:00Z')
    elif url.path == '/api/recommend':
        calls.append(url.query)
        if len(calls) == 1:
            return route.abort()
        start = 24 if 'lastId' in url.query else 0
        items = []
        for i in range(start, start + 24):
            body = '欢迎来分享校园见闻。' if i % 3 else '![图](/api/image?key=sample)'
            post = dict(id=str(i), title=f'校园随笔 {i}', content=body, author=None,
                        authorVisible=False, likeCount=i, commentCount=0,
                        createdAt='2026-01-01T12:00:00Z')
            items.append(dict(id=str(i), type='post', data=post, score=100-i))
        data = dict(items=items, pinned=[], nextCursor=None if start else dict(lastScore=77,lastId='23'))
    route.fulfill(json=dict(success=True, data=data))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(viewport=dict(width=320, height=700), reduced_motion='reduce')
    page.set_default_timeout(20000)
    page.route('**/*', intercept)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(origin)
    page.get_by_text('重试', exact=True).first.click()
    feed = page.locator('[data-tour="home-feed"]')
    feed.wait_for()
    switch = page.locator('[aria-label="瀑布流"]')
    assert feed.locator('article').count() == 24
    assert page.locator('header img[alt="人大附中深圳学校"]').evaluate('e => e.naturalWidth > 0')
    fab = page.locator('[data-tour="home-fab"]')
    assert fab.bounding_box() == dict(x=249, y=564, width=54, height=54)
    assert not feed.locator('.verified-mark').count()
    feed.get_by_role('button', name='帖子选项', exact=True).first.click()
    menu = page.get_by_role('menu')
    menu.wait_for()
    assert menu.bounding_box()['y'] > 350
    page.keyboard.press('Escape')
    menu.wait_for(state='hidden')
    switch.press('Enter')
    cards = feed.locator('a')
    assert sorted(cards.locator('h2').all_inner_texts()) == sorted(f'校园随笔 {i}' for i in range(24))
    for width, cols in [(320, 2), (390, 2), (1366, 4)]:
        page.set_viewport_size(dict(width=width, height=700))
        page.wait_for_function("n => document.querySelector('.ly-discovery')?.children.length === n", arg=cols)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert fab.is_visible() == (width < 768)
    assert len(calls) == 2
    page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
    cards.nth(47).wait_for()
    assert len(calls) == 3
    switch.click()
    assert feed.locator('article').count() == 48
    assert not page.evaluate("localStorage.getItem('rippling.feed.v1')")
    target = feed.locator('article').nth(35)
    target.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    top = page.evaluate('scrollY')
    assert top > 1000
    target.click()
    page.wait_for_url('**/post/35')
    page.get_by_text('测试详情',exact=True).first.wait_for()
    page.locator('header button[aria-label="返回"]').first.click()
    feed.locator('article').nth(35).wait_for()
    page.wait_for_function('top => Math.abs(scrollY-top) < 150', arg=top)
    result = page.evaluate("""async src => {
      const {preparePostPhoto} = await import('/src/utils/compressImage.ts');
      const bytes = Uint8Array.from(atob(src), c => c.charCodeAt(0));
      const file = new File([bytes], 'private.jpg', {type:'image/jpeg'});
      const outputs = [];
      for (const thumb of [false,true]) {
        const output = await preparePostPhoto(file, 2097152, thumb);
        outputs.push(await new Promise(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(output);
        }));
      }
      for (const bad of [new File(['invalid'],'bad.jpg',{type:'image/jpeg'}),
                         new File([bytes],'bad.gif',{type:'image/gif'}),
                         new File([new Uint8Array(12582913)],'big.jpg',{type:'image/jpeg'})]) {
        try { await preparePostPhoto(bad,2097152); } catch { continue; }
        throw Error('invalid input accepted');
      }
      return outputs;
    }""", base64.b64encode(photo.getvalue()).decode())
    for encoded, width in zip(result, (2400, 960)):
        raw = base64.b64decode(encoded)
        output = Image.open(io.BytesIO(raw))
        assert output.width == width and not output.getexif() and len(raw) <= 2097152
        print(output.size, len(raw))
    assert not errors, errors
    print('PASS', calls)
    browser.close()
