from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("path", type=Path, nargs="?", default=Path("dist/VersoVeil.html"))
parser.add_argument("--channel")
parser.add_argument("--screens", type=Path)
args = parser.parse_args()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=args.channel)
    page = browser.new_page(offline=True, viewport={"width": 1400, "height": 950})
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
    page.goto(args.path.resolve().as_uri())
    loc = page.locator
    page.wait_for_function('!working && !!result')
    for width in (1400, 1024, 820, 320, 390):
        page.set_viewport_size({"width":width, "height":844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        if args.screens and width in (1400,390):
            args.screens.mkdir(exist_ok=True, parents=True)
            img = "preview.png" if width == 1400 else "mobile.png"
            page.screenshot(path=args.screens / img, full_page=True)
    import base64
    initial, final = page.evaluate("""()=>{const orig=pixels(data.clean),out=pixels(result);let s=0,t=0;for(let i=0;i<orig.length;i++)if(i%4!==3){s+=Math.abs(orig[i]-data.raw[i]);t+=Math.abs(orig[i]-out[i])}return [s/(data.w*data.h*3),t/(data.w*data.h*3)]}""")
    print("Fixture mean absolute RGB error",initial,final)
    assert final < initial * .6
    assert page.evaluate("data.pose.confidence && Math.abs(data.pose.angle-1)<.2")
    loc("#help").click()
    loc("#close").click()
    for m in ("cast","heat","split"):
        loc('[data-mode="'+m+'"]').click()
        assert loc('[data-mode="'+m+'"]').get_attribute("aria-pressed")=="true"
    loc("#screen").click(position={"x":70,"y":70})
    assert int(loc("#split").input_value())<30
    loc("#gain").fill("0")
    assert page.evaluate("pixels(result).every((v,i)=>v===data.raw[i])")
    loc("#reset").click()
    loc("#brush").click()
    loc("#screen").scroll_into_view_if_needed()
    r=loc("#screen").bounding_box()
    page.mouse.move(r["x"]+r["width"]*.16,r["y"]+r["height"]*.28)
    page.mouse.down()
    page.mouse.move(r["x"]+r["width"]*.55,r["y"]+r["height"]*.31,steps=12)
    page.mouse.up()
    assert page.evaluate("""()=>{const a=pixels(result);let n=0
      for(let i=0;i<a.length;i+=4)if(data.protect[i+3]===255){
          if(a[i]!==data.raw[i])return false
          n++
      }
      return n>1000}""")
    loc("#undo").click()
    assert page.evaluate("data.protect===null")
    with page.expect_download() as info:
        loc("#download").click()
    raw=info.value.path().read_bytes()
    assert raw[:8] == bytes.fromhex('89504e470d0a1a0a')
    assert raw[16:24] == bytes.fromhex('000004d800000398')
    def fixture(key):
        url=page.evaluate("data."+key+".toDataURL()")
        return {"name":key+".png","mimeType":"image/png","buffer":base64.b64decode(url.split(",")[1])}
    front,back=fixture("front"),fixture("back")
    loc("#front").set_input_files(front)
    page.wait_for_function("!data.isDemo && !data.back")
    assert loc("#download").is_disabled()
    loc("#back").set_input_files(back)
    page.wait_for_function("!working && data.backName==='back.png' && !!result")
    assert page.evaluate("data.auto > 15")
    loc("summary").click()
    loc("#x").fill("12.5")
    loc("#manual").click()
    assert page.evaluate("data.pose.x===12.5")
    page.evaluate("gpu=null")
    loc("#align").click()
    page.wait_for_function("!working && data.pose.engine==='CPU'")
    assert page.evaluate("Math.abs(data.pose.x-12.5)<1")
    loc("#back").set_input_files({"name":"blank.png","mimeType":"image/png",
        "buffer":base64.b64decode(page.evaluate("canvas2d(1240,920).toDataURL()").split(",")[1])})
    page.wait_for_function("!working && data.backName==='blank.png'")
    assert page.evaluate("data.auto===0 && pixels(result).every((v,i)=>v===data.raw[i])")
    assert not errors, errors
    browser.close()
    print("PASS offline desktop, mobile, interactions and exports")
