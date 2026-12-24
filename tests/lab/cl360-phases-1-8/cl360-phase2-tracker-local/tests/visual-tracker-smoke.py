from pathlib import Path
import os
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent
with sync_playwright() as p:
    executable=os.environ.get("CL360_CHROMIUM_PATH")
    browser=p.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox'])
    for width,height,label in [(1280,900,'desktop'),(390,844,'mobile')]:
        page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1)
        page.goto((base/'fixtures/tracker-preview.html').as_uri())
        items=page.locator('.tracker-step')
        assert items.count()==7
        assert page.locator('.tracker-state').all_text_contents()==['Verificado','Verificado','Verificado','Pendiente','Requiere revisión','Requiere revisión','Pendiente']
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert items.evaluate_all('els => els.every(el=>el.scrollWidth <= el.clientWidth+1)')
        if label=='mobile':
            assert page.locator('.tracker-steps').evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length===1")
        else:
            assert page.locator('.tracker-steps').evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length>1")
        page.screenshot(path=str(base/f'{label}-preview.png'),full_page=True)
        print(label,'PASS: 7 stages, labeled states, no horizontal overflow')
        page.close()
    browser.close()
