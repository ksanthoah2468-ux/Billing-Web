"""Browser tests. Run: pip install playwright && playwright install chromium && python tests/test_app.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = (Path(__file__).resolve().parent.parent / 'index.html').as_uri()
failures = []


def check(name, condition):
    print('PASS' if condition else 'F"""Browser tests. Run: pip install playwright && playwright install chromium && python tests/test_app.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = (Path(__file__).resolve().parent.parent / 'index.html').as_uri()
failures = []


def check(name, condition):
    print('PASS' if condition else 'FAIL', name)
    if not condition:
        failures.append(name)


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(accept_downloads=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.accept())

    def toast():
        return page.inner_text('#toast')

    def tab(name):
        button = page.locator(f'[data-tab="{name}"]')
        if not button.is_visible():
            page.click('text=More')
        button.click()

    def stored(key):
        return page.evaluate(f"JSON.parse(localStorage.getItem('mart.{key}')) || []")

    def add_record(name, values):
        tab(name)
        for field, value in values.items():
            page.fill(f'#{name} [name="{field}"]', value)
        page.click(f'#{name} form button')

    page.goto(APP)
    tab('editor')
    page.click('#save')
    check('empty bill is refused', not stored('invoices'))

    page.fill('[data-c="name"]', '<img src=x onerror=alert(1)>')
    page.fill('#rows textarea', 'Rice')
    page.fill('[data-key="qty"]', '-1')
    page.fill('[data-key="rate"]', '99.99')
    page.click('#save')
    check('negative quantity is refused', not stored('invoices'))

    page.fill('[data-key="qty"]', '3')
    page.fill('[data-key="discount"]', '10')
    totals = page.inner_text('#totals')
    check('discount, GST and round-off', all(x in totals for x in ['299.97', '30.00', '48.59', '319.00']))

    page.fill('[data-m="due"]', '2000-01-01')
    page.click('#save')
    check('early due date is refused', not stored('invoices'))
    page.fill('[data-m="due"]', '2099-01-01')
    page.click('#save')
    check('valid bill is saved', len(stored('invoices')) == 1)

    page.reload()
    tab('history')
    check('bill survives reload', len(stored('invoices')) == 1)
    check('customer text is not run as HTML', page.locator('#list img').count() == 0)
    page.fill('#search', 'nobody')
    check('search filters', 'No invoices' in page.inner_text('#list'))
    page.fill('#search', '')
    page.click('#list >> text=Duplicate')
    page.click('#save')
    numbers = sorted(i['number'][-3:] for i in stored('invoices'))
    check('numbers are sequential', numbers == ['001', '002'])
    page.fill('[data-m="number"]', stored('invoices')[1]['number'])
    page.click('#save')
    check('repeated number is refused', 'already used' in toast())

    page.reload()
    add_record('purchases', {'supplier': 'S', 'bill': 'P1', 'amount': '100', 'gst': '5', 'paid': '500'})
    check('overpaid purchase is refused', not stored('purchases'))
    page.fill('#purchases [name="paid"]', '5')
    page.click('#purchases form button')
    check('purchase is saved', len(stored('purchases')) == 1)
    add_record('expenses', {'category': 'Rent', 'amount': '300'})
    add_record('products', {'name': 'Oil', 'rate': '160', 'tax': '5'})
    tab('editor')
    page.fill('#rows textarea', 'oil')
    page.press('#rows textarea', 'Tab')
    check('saved product fills its rate', page.input_value('[data-key="rate"]') == '160')

    tab('payments')
    page.fill('#payments input >> nth=0', '100')
    page.click('#payments >> text=Receive >> nth=0')
    check('part payment marks Partial', any(i['status'] == 'Partial' for i in stored('invoices')))
    tab('report')
    check('report lists 12 months', page.locator('#report tbody tr').count() == 12)

    tab('history')
    with page.expect_download() as download:
        page.click('#backup')
    backup = json.loads(Path(download.value.path()).read_text(encoding='utf-8'))
    bad = dict(backup, invoices=[dict(backup['invoices'][0], customer={})])
    page.set_input_files('#restore', files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(bad).encode()}])
    page.wait_for_timeout(300)
    check('damaged backup is refused', 'not a valid' in toast())
    page.click('#list >> text=Delete >> nth=0')
    check('delete works', len(stored('invoices')) == 1)
    page.set_input_files('#restore', files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(backup).encode()}])
    page.wait_for_timeout(300)
    check('backup restores everything', len(stored('invoices')) == 2 and len(stored('purchases')) == 1)
    with page.expect_download() as download:
        page.click('#csv')
    check('CSV exports', download.value.suggested_filename == 'invoices.csv')

    page.set_viewport_size({'width': 375, 'height': 700})
    for name in ['dash', 'editor', 'history', 'purchases', 'report']:
        tab(name)
        page.wait_for_timeout(500)
        width = page.evaluate('document.documentElement.scrollWidth')
        check(f'no sideways scroll on phone: {name} ({width}px)', width <= 375)
    check('no script errors', not errors)
    browser.close()

print(f'{len(failures)} failure(s)')
raise SystemExit(1 if failures else 0)


    def tab(name):
        button = page.locator(f'[data-tab="{name}"]')
        if not button.is_visible():
            page.click('text=More')
        button.click()

    def stored(key):
        return page.evaluate(f"JSON.parse(localStorage.getItem('mart.{key}')) || []")

    def add_record(name, values):
        tab(name)
        for field, value in values.items():
            page.fill(f'#{name} [name="{field}"]', value)
        page.click(f'#{name} form button')

    page.goto(APP)
    tab('editor')
    page.click('#save')
    check('empty bill is refused', not stored('invoices'))

    page.fill('[data-c="name"]', '<img src=x onerror=alert(1)>')
    page.fill('#rows [data-key="name"]', 'Rice')
    page.fill('[data-key="qty"]', '-1')
    page.fill('[data-key="rate"]', '99.99')
    page.click('#save')
    check('negative quantity is refused', not stored('invoices'))

    page.fill('[data-key="qty"]', '3')
    page.fill('[data-key="discount"]', '10')
    totals = page.inner_text('#totals')
    check('discount, GST and round-off', all(x in totals for x in ['299.97', '30.00', '48.59', '319.00']))

    page.fill('[data-m="due"]', '2000-01-01')
    page.click('#save')
    check('early due date is refused', not stored('invoices'))
    page.fill('[data-m="due"]', '2099-01-01')
    page.click('#save')
    check('valid bill is saved', len(stored('invoices')) == 1)

    page.reload()
    tab('history')
    check('bill survives reload', len(stored('invoices')) == 1)
    check('customer text is not run as HTML', page.locator('#list img').count() == 0)
    page.fill('#search', 'nobody')
    check('search filters', 'No invoices' in page.inner_text('#list'))
    page.fill('#search', '')
    page.click('#list >> text=Duplicate')
    page.click('#save')
    numbers = sorted(i['number'][-3:] for i in stored('invoices'))
    check('numbers are sequential', numbers == ['001', '002'])
    page.fill('[data-m="number"]', stored('invoices')[1]['number'])
    page.click('#save')
    check('repeated number is refused', 'already used' in toast())

    page.reload()
    add_record('purchases', {'supplier': 'S', 'bill': 'P1', 'amount': '100', 'gst': '5', 'paid': '500'})
    check('overpaid purchase is refused', not stored('purchases'))
    page.fill('#purchases [name="paid"]', '5')
    page.click('#purchases form button')
    check('purchase is saved', len(stored('purchases')) == 1)
    add_record('expenses', {'category': 'Rent', 'amount': '300'})
    add_record('products', {'name': 'Oil', 'rate': '160', 'tax': '5'})
    tab('editor')
    page.fill('#rows [data-key="name"]', 'oil')
    page.press('#rows [data-key="name"]', 'Tab')
    check('saved product fills its rate', page.input_value('[data-key="rate"]') == '160')
    check('name fills product ID', page.input_value('[data-key="pid"]') == 'P001')
    page.fill('#rows [data-key="name"]', '')
    page.press('#rows [data-key="name"]', 'Tab')
    page.fill('[data-key="pid"]', 'p001')
    page.press('[data-key="pid"]', 'Tab')
    check('product ID fills name', page.input_value('#rows [data-key="name"]') == 'Oil')

    tab('payments')
    page.fill('#payments input >> nth=0', '100')
    page.click('#payments >> text=Receive >> nth=0')
    check('part payment marks Partial', any(i['status'] == 'Partial' for i in stored('invoices')))
    tab('report')
    check('report lists 12 months', page.locator('#report tbody tr').count() == 12)

    tab('history')
    with page.expect_download() as download:
        page.click('#backup')
    backup = json.loads(Path(download.value.path()).read_text(encoding='utf-8'))
    bad = dict(backup, invoices=[dict(backup['invoices'][0], customer={})])
    page.set_input_files('#restore', files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(bad).encode()}])
    page.wait_for_timeout(300)
    check('damaged backup is refused', 'not a valid' in toast())
    page.click('#list >> text=Delete >> nth=0')
    check('delete works', len(stored('invoices')) == 1)
    page.set_input_files('#restore', files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(backup).encode()}])
    page.wait_for_timeout(300)
    check('backup restores everything', len(stored('invoices')) == 2 and len(stored('purchases')) == 1)
    with page.expect_download() as download:
        page.click('#csv')
    check('CSV exports', download.value.suggested_filename == 'invoices.csv')

    page.set_viewport_size({'width': 375, 'height': 700})
    for name in ['dash', 'editor', 'history', 'purchases', 'report']:
        tab(name)
        page.wait_for_timeout(500)
        width = page.evaluate('document.documentElement.scrollWidth')
        check(f'no sideways scroll on phone: {name} ({width}px)', width <= 375)
    check('no script errors', not errors)
    browser.close()

print(f'{len(failures)} failure(s)')
raise SystemExit(1 if failures else 0)
