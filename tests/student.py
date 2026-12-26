"""Playwright smoke tests against the development server with synthetic responses."""
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

origin = "http://127.0.0.1:5175"
errors = []
review = False
sent = []
feedback = []


def mock(route):
    url = urlsplit(route.request.url)
    if url.netloc != "127.0.0.1:5175":
        return route.abort()
    if not url.path.startswith("/api/"):
        return route.continue_()
    data = []
    if url.path == "/api/bootstrap":
        data = dict(initialized=True, config=dict(siteName="涟漪", loginWall="hard"),
                    session=dict(user=dict(id="demo", name="测试用户")), permissions="549755387903" if review else "0")
    elif url.path == "/api/admin/summary":
        data = dict(totalUsers=8,totalPosts=12,totalComments=72,totalConfessions=0,
                    totalTimelineEvents=0,totalTickets=1,openTickets=1,totalBlocks=1,recentTickets=[])
    elif url.path == "/api/ticket" and route.request.method == "POST":
        feedback.append(route.request.post_data_json)
        data = dict(id="feedback1")
    elif url.path == "/api/campus/post" and route.request.method == "POST":
        feedback.append(route.request.post_data_json)
        data = True
    elif url.path == "/api/user/posts":
        data = dict(posts=[],total=0)
    elif url.path == "/api/user/profile":
        other = "userId=peer" in url.query
        data = dict(userId="peer" if other else "demo", username="测试用户",
                    followingCount=0, followerCount=0, postCount=0,
                    createdAt="2025-09-01T12:00:00Z", isFollowedByMe=False)
    elif url.path == "/api/follow":
        data = dict(following=route.request.method == "POST")
    elif url.path == "/api/campus/me":
        data = dict(review=review, clubs=[], maintenance=False)
    elif url.path == "/api/campus/clubs":
        data=dict(admin=True, directory=[dict(id="c",name="摄影社",active=0)],records=[],pending=[])
    elif url.path == "/api/campus/maintenance":
        data=dict(stats=dict(photos=8,bytes=400000,leaders=1,requests=1,waiting=2,unattached=1,unknown=0),
                  weeks=[dict(week=f"2026-0{i}-01",photos=i,bytes=i*300000) for i in range(1,7)])
    elif url.path == "/api/campus/privacy":
        data=dict(blocked=route.request.method=="POST")
    elif url.path == "/api/private-message/conversations":
        data=dict(conversations=[],unreadCount=0)
    elif url.path == "/api/campus/cases":
        data = [dict(id="case", created="2026-10-01 00:00:00", state="open", title="练习帖子", detail="测试举报")]
    elif url.path == "/api/campus/weekly":
        data = [dict(week=f"2026-0{i}-01", metric="open", total=i) for i in range(1, 7)]
    elif url.path == "/api/post" and route.request.method == "POST":
        sent.append(route.request.post_data_json)
        return route.abort()
    elif url.path == "/api/recommend":
        data = dict(items=[], pinned=[], nextCursor=None)
    elif url.path.endswith("unread-count"):
        data = dict(count=0)
    route.fulfill(json=dict(success=True, data=data))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
    p = browser.new_page(viewport=dict(width=390, height=844),reduced_motion="reduce")
    p.set_default_timeout(20000)
    p.route("**/*",mock)
    p.add_init_script("localStorage.setItem('rippling.onboarding.v2.demo','done')")
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.goto(origin)
    tabs = p.locator('[data-tour="tabbar"] a')
    tabs.first.wait_for()
    assert tabs.all_inner_texts()==["主页","搜索","我的主页","社区","消息"]
    p.get_by_role("button",name="个人菜单").click()
    p.get_by_role("link",name="我的收藏").wait_for()
    p.keyboard.press("Escape")
    for i in [1,2,3,4,0]:
        tabs.nth(i).click()
        p.wait_for_url(origin+["/","/search","/profile","/blocks","/notifications"][i])
        if i==1:
            p.get_by_placeholder("搜索校园").wait_for()
            p.get_by_text("热门",exact=True).first.wait_for()
            continue
        p.get_by_role("button",name="个人菜单").wait_for()
        assert p.get_by_role("button",name="个人菜单").bounding_box()["x"]==12
    p.get_by_role("button",name="正在关注").click()
    p.get_by_text("关注的人还没有发布新动态").wait_for()
    p.goto(origin+"/apps")
    p.locator('[data-tour="apps-list"] a[href="/tickets"]').click()
    p.get_by_role("link",name="写反馈").click()
    p.get_by_text("添加截图",exact=True).wait_for()
    p.locator("#ticket-content").fill("改进建议")
    p.get_by_role("button",name="提交反馈").click()
    p.wait_for_url("**/tickets")
    assert feedback[-1]["type"]=="feedback"
    p.goto(origin+"/ticket/create?type=report&targetType=comment&targetId=test")
    p.get_by_role("checkbox").check()
    p.locator("#ticket-content").fill("隐私举报")
    p.get_by_role("button",name="提交举报").click()
    p.wait_for_url("**/cases")
    assert feedback[-1]==dict(id="test",action="report",detail="隐私举报",privacy=True)
    p.goto(origin+"/ticket/create?type=timeline_submit")
    p.wait_for_url("**/timeline")
    assert not p.locator('[href*="timeline_submit"]').count()
    tabs.nth(2).click()
    p.get_by_role("tab",name="更多").click()
    p.get_by_text("我的收藏",exact=True).wait_for()
    assert not p.locator('[data-tour="review-entry"]').count()
    assert not p.locator('[data-tour="admin-entry"]').count()
    p.get_by_text("反馈中心", exact=True).wait_for()
    p.evaluate("Object.defineProperty(navigator,'share',{value: async ({url}) => window.sharedUrl=url})")
    p.get_by_role("button",name="分享主页").click()
    assert p.evaluate("window.sharedUrl") == origin + "/user/demo"
    p.goto(origin + "/user/peer")
    p.locator(".profile-card time").wait_for()
    assert not p.locator('[data-tour="profile-menu"]').count()
    assert p.locator(".profile-actions a").get_attribute("href") == "/messages/peer"
    p.get_by_role("button", name="关注", exact=True).click()
    p.get_by_role("button", name="已关注", exact=True).wait_for()
    assert p.locator('a[href="/user/peer/followers"] strong').inner_text() == "1"
    for width in (320,390,1366):
        p.set_viewport_size(dict(width=width, height=844))
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.set_viewport_size(dict(width=390,height=844))
    p.goto(origin + "/profile")
    review=True
    p.reload()
    p.locator('[data-tour="admin-entry"]').click()
    p.get_by_text("待处理举报与申诉",exact=True).wait_for()
    for restricted in ("数据库", "归档查看", "账号与全站权限", "站点配置"):
        assert not p.get_by_text(restricted, exact=True).count()
    p.locator('[data-tour="review-entry"]').click()
    p.get_by_text("练习帖子").wait_for()
    p.get_by_role("button",name="按推荐接单").click()
    p.get_by_role("button",name="返回自选列表").click()
    p.get_by_role("tab",name="统计").click()
    p.get_by_text("内容分布",exact=True).wait_for()
    p.locator("summary").first.click()
    assert p.locator('details button').count()==6
    p.get_by_role("button",name="返回",exact=True).first.click()
    p.wait_for_url("**/profile")
    for width in (320,390,1366):
        p.set_viewport_size(dict(width=width,height=800))
        p.goto(origin+"/maintenance")
        p.get_by_text("图片上传周报").wait_for()
        p.get_by_label("用量指标").select_option("photos")
        p.get_by_text("5 张",exact=False).first.wait_for()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        p.goto(origin+"/clubs")
        p.get_by_label("选择社团").select_option("c")
        p.get_by_text("提交任职认证").wait_for()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.set_viewport_size(dict(width=390,height=844))
    p.goto(origin+"/messages")
    p.get_by_role("button",name="拒收新私信").click()
    p.get_by_role("button",name="恢复接收私信").wait_for()
    p.goto(origin+"/post/create")
    p.locator("#post-content").fill("这是一条测试草稿 #摄影")
    assert p.get_by_text("指定用户", exact=True).count()==0
    p.get_by_role("button",name="投票",exact=True).click()
    p.get_by_role("button",name="发布投票").wait_for()
    assert p.url.endswith("/post/create")
    p.get_by_role("button",name="帖子",exact=True).click()
    p.get_by_text("仅自己", exact=True).click()
    p.reload()
    p.locator("#post-content").wait_for()
    assert "测试草稿" in p.locator("#post-content").input_value()
    # Draft images stay out of the text field and serialize only when submitted.
    p.evaluate("""() => {
      const key = 'ly.draft.demo.';
      const draft = JSON.parse(sessionStorage.getItem(key));
      draft.images = ['/api/image?key=first', '/api/image?key=second'];
      sessionStorage.setItem(key, JSON.stringify(draft));
    }""")
    p.reload()
    p.get_by_alt_text("预览图片 2").click()
    p.get_by_role("button",name="上一张",exact=True).click()
    p.keyboard.press("Escape")
    p.get_by_role("button",name="移除图片 1",exact=True).click()
    p.reload()
    p.get_by_alt_text("预览图片 1").wait_for()
    assert "/api/image" not in p.locator("#post-content").input_value()
    for _ in range(2):
        p.get_by_role("button",name="发布帖子",exact=True).last.click()
        p.get_by_text("暂时无法确认发布结果",exact=False).wait_for()
    assert sent[0]["content"].endswith("![图片](/api/image?key=second)") and "key=first" not in sent[0]["content"]
    assert len(sent)==2 and sent[0]==sent[1] and sent[0]["visibility"]=="private"
    p.goto(origin+"/post/create?blockId=photography")
    p.get_by_role("radio",name="全校广场").click()
    p.locator("#post-content").fill("不选吧的广场帖")
    p.get_by_role("button",name="发布帖子",exact=True).last.click()
    p.get_by_text("暂时无法确认发布结果",exact=False).wait_for()
    assert sent[-1]["visibility"]=="public" and "blockId" not in sent[-1]
    p.evaluate("localStorage.setItem('ly.composer','modal')")
    p.reload()
    p.locator('[role=dialog] #post-content').wait_for()
    assert not errors,errors
    print("PASS five tabs, role entry, review, weekly, draft visibility, retry, modal")
    browser.close()
