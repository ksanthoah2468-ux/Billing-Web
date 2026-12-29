# Mart Billing

Billing and invoicing web app in plain HTML, CSS and JavaScript. No install or server needed.

## Features
- GST invoices (CGST/SGST or flat tax), discounts and round-off
- Dashboard, customers, products, purchases, payments, expenses and reports
- Print / Save as PDF, CSV export, JSON backup and restore

## Run
Open `index.html` in a modern browser.

## Data
Records are stored in your browser only (localStorage). Back them up regularly.
IGST is not supported yet.

## Tests
```
pip install playwright
playwright install chromium
python tests/test_app.py
```
