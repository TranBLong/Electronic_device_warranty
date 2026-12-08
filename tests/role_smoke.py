#!/usr/bin/env python3
"""Real HTTP regression on a disposable seeded Development database; standard library only."""
import argparse
import base64
import datetime as dt
import json
import sys
import uuid
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ACCOUNTS = {
    'Admin': ('admin@warranty.local', 'Admin@123'),
    'Manager': ('manager@warranty.local', 'Manager@123'),
    'Receptionist': ('reception@warranty.local', 'Receptionist@123'),
    'Technician': ('tech01@warranty.local', 'Technician@123'),
    'Customer': ('customer01@warranty.local', 'Customer@123'),
}
# A small valid PNG fixture; not a photograph or personal data.
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aR4cAAAAASUVORK5CYII=')

class Suite:
    def __init__(self, base):
        self.base = base.rstrip('/')
        self.tokens = {}
        self.passed = 0

    def req(self, role, method, path, payload=None, expected=200, multipart=None, binary=False):
        headers = {'Accept': '*/*'}
        if role:
            headers['Authorization'] = 'Bearer ' + self.tokens[role]
        data = None
        if multipart:
            name, filename, mime, content = multipart
            boundary = 'smoke-' + uuid.uuid4().hex
            headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
            data = (f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode() + content + f'\r\n--{boundary}--\r\n'.encode())
        elif payload is not None:
            headers['Content-Type'] = 'application/json'
            data = json.dumps(payload).encode()
        try:
            with urlopen(Request(self.base + path, data=data, method=method, headers=headers), timeout=20) as res:
                status, raw = res.status, res.read()
        except HTTPError as exc:
            status, raw = exc.code, exc.read()
        except URLError as exc:
            raise RuntimeError(f'API unavailable: {exc.reason}') from exc
        allowed = (expected,) if isinstance(expected, int) else expected
        if status not in allowed:
            # Never print login/refresh responses or tokens.
            raise AssertionError(f'{role or "Anonymous"} {method} {path}: expected {allowed}, got {status}')
        self.passed += 1
        print(f'PASS {role or "Anonymous":12s} {method:6s} {path} ({status})', flush=True)
        if binary:
            return raw
        return json.loads(raw) if raw and status < 400 else None

    def login(self, role, email, password):
        result = self.req(None, 'POST', '/api/auth/login', {'email': email, 'password': password})
        self.tokens[role] = result['accessToken']
        return self.req(role, 'GET', '/api/users/me')

    @staticmethod
    def items(result):
        return result if isinstance(result, list) else result['items']

    def run(self):
        self.req(None, 'GET', '/api/users/me', expected=401)
        me = {}
        for role, account in ACCOUNTS.items():
            me[role] = self.login(role, *account)
            assert me[role]['role'] == role, role
        matrix = {
            '/api/users': {'Admin', 'Manager'},
            '/api/reports/summary': {'Admin', 'Manager'},
            '/api/audit-logs': {'Admin'},
            '/api/parts': {'Admin', 'Manager', 'Receptionist', 'Technician'},
            '/api/invoices': {'Admin', 'Manager', 'Receptionist'},
            '/api/invoices/my': {'Customer'},
            '/api/feedbacks': {'Admin', 'Manager', 'Technician', 'Customer'},
            '/api/users/technicians/performance': {'Admin', 'Manager', 'Receptionist'},
            '/api/products': set(ACCOUNTS),
            '/api/service-centers': set(ACCOUNTS),
            '/api/repair-requests': set(ACCOUNTS),
            '/api/warranty-cards': set(ACCOUNTS),
            '/api/notifications': set(ACCOUNTS),
        }
        for path, roles in matrix.items():
            for role in ACCOUNTS:
                self.req(role, 'GET', path, expected=200 if role in roles else 403)
        tag = uuid.uuid4().hex[:10]
        for role in ACCOUNTS:
            self.req(role, 'POST', '/api/users/me/avatar', multipart=('file', f'{tag}.png', 'image/png', PNG))
            assert self.req(role, 'GET', '/api/users/me')['avatarUrl']
            self.req(role, 'POST', '/api/users/me/avatar', expected=400, multipart=('file', 'fake.png', 'image/png', b'not an image'))
        center = me['Technician']['serviceCenterId']
        assert center, 'Demo technician must have a service center'
        technician = me['Technician']['id']
        customer = me['Customer']['id']
        # A different customer proves ownership restrictions.
        other_email = f'smoke-{tag}@example.com'
        self.req(None, 'POST', '/api/auth/register', {'email':other_email, 'password':'Smoke@1234', 'fullName':'Smoke Other Customer'}, expected=201)
        self.login('Other', other_email, 'Smoke@1234')
        product = self.req('Manager', 'POST', '/api/products', {'name':f'Smoke phone {tag}', 'brand':'Demo', 'model':'TEST', 'serialNumber':f'SMOKE-{tag}', 'warrantyMonths':24}, expected=201)
        self.req('Customer', 'POST', '/api/products', {'name':'Unauthorized'}, expected=403)
        card = self.req('Receptionist','POST','/api/warranty-cards', {'productId':product['id'], 'customerId':customer,'startDate':dt.datetime.now(dt.timezone.utc).date().isoformat()}, expected=201)
        common = {'description':f'Smoke repair {tag}', 'serviceCenterId':center}
        self.req('Other','POST','/api/repair-requests', {**common,'warrantyCardId':card['id']}, expected=403)
        warranty = self.req('Customer','POST','/api/repair-requests', {**common,'warrantyCardId':card['id']}, expected=201)
        assert not warranty['isRepairOnly'] and not warranty['isChargeable']
        self.req('Customer','POST','/api/repair-requests', {**common,'warrantyCardId':card['id']}, expected=409)
        self.req('Customer','POST','/api/repair-requests', {**common,'productName':'Ambiguous','catalogProductId':product['id']}, expected=400)
        self.req('Customer','POST','/api/repair-requests', {**common,'productName':'Missing center','serviceCenterId':None}, expected=400)
        manual = self.req('Customer','POST','/api/repair-requests', {**common,'productName':f'Manual laptop {tag}'}, expected=201)
        assert manual['isRepairOnly'] and manual['isChargeable'] and manual['productName'] == f'Manual laptop {tag}'
        catalog = self.req('Customer','POST','/api/repair-requests', {**common,'catalogProductId':product['id']}, expected=201)
        assert catalog['isRepairOnly'] and catalog['isChargeable'] and catalog['productName'] == product['name']
        self.req('Customer', 'GET', f"/api/warranty-cards/{manual['warrantyCardId']}", expected=404)
        rid = manual['id']; path = f'/api/repair-requests/{rid}'
        self.req('Other','GET',path,expected=403)
        self.req('Technician','GET',path,expected=403)
        self.req('Customer','PUT',path+'/technician', {'technicianId':technician}, expected=403)
        self.req('Customer','POST','/api/feedbacks', {'repairRequestId':rid,'rating':5}, expected=400)
        uploaded = self.req('Customer','POST',path+'/attachments',multipart=('files','device.png','image/png',PNG))
        aid = uploaded[0]['id']
        assert uploaded[0]['isAvailable']
        self.req('Customer','GET',path+'/attachments')
        assert self.req('Receptionist','GET',f'{path}/attachments/{aid}/download',binary=True) == PNG
        self.req('Other','GET',f'{path}/attachments/{aid}/download',expected=403)
        self.req('Customer','POST',path+'/attachments',expected=400,multipart=('files','copy.png','image/png',PNG))
        self.req('Customer','POST',path+'/attachments',expected=400,multipart=('files','fake.png','image/png',b'bad signature'))
        candidates = self.req('Receptionist','GET',path+'/technician-candidates')
        assert candidates and all(c['serviceCenterId'] == center for c in candidates)
        assert [c['score'] for c in candidates] == sorted([c['score'] for c in candidates], reverse=True)
        assert technician in [c['id'] for c in candidates]
        performance = self.req('Manager','GET','/api/users/technicians/performance')
        wrong = next((c for c in performance if c['serviceCenterId'] != center), None)
        assert wrong, 'Seeded demo must contain technicians across branches'
        self.req('Manager','PUT',path+'/technician',{'technicianId':wrong['id']},expected=400)
        self.req('Receptionist','PUT',path+'/technician',{'technicianId':technician})
        self.req('Technician','GET',path)
        assert self.req('Technician','GET',f'{path}/attachments/{aid}/download',binary=True) == PNG
        self.req('Receptionist','PUT',path+'/status',{'status':'InProgress'},expected=403)
        self.req('Technician','PUT',path+'/status',{'status':'InProgress'})
        part = self.req('Admin','POST','/api/parts', {'code':f'SMOKE-{tag}','name':'Smoke part','unitPrice':120000,'stockQuantity':10}, expected=201)
        self.req('Customer','POST',path+'/parts',{'partId':part['id'],'quantity':1},expected=403)
        line = self.req('Technician','POST',path+'/parts',{'partId':part['id'],'quantity':2})
        assert self.req('Admin','GET',f"/api/parts/{part['id']}")['stockQuantity'] == 8
        self.req('Technician','DELETE',f"{path}/parts/{line['id']}",expected=204)
        assert self.req('Admin','GET',f"/api/parts/{part['id']}")['stockQuantity'] == 10
        self.req('Technician','POST',path+'/parts',{'partId':part['id'],'quantity':1})
        self.req('Customer','GET',path+'/parts')
        self.req('Receptionist','PUT',path+'/billing',{'isChargeable':True,'laborCost':80000})
        self.req('Technician','PUT',path+'/status',{'status':'Completed'})
        self.req('Technician','PUT',path+'/status',{'status':'Returned'},expected=403)
        invoice = self.req('Receptionist','POST','/api/invoices',{'repairRequestId':rid},expected=201)
        assert invoice['totalAmount'] == 200000
        self.req('Receptionist','POST','/api/invoices',{'repairRequestId':rid},expected=409)
        self.req('Other','GET',f"/api/invoices/{invoice['id']}",expected=403)
        assert invoice['id'] in [x['id'] for x in self.req('Customer','GET','/api/invoices/my')]
        self.req('Receptionist','POST','/api/payments',{'invoiceId':invoice['id'],'amount':200001,'method':'Cash'},expected=400)
        self.req('Receptionist','POST','/api/payments',{'invoiceId':invoice['id'],'amount':200000,'method':'Cash'},expected=201)
        assert self.req('Customer','GET',f"/api/invoices/{invoice['id']}")['status'] == 'Paid'
        self.req('Receptionist','PUT',path+'/status',{'status':'Returned'})
        self.req('Other','POST','/api/feedbacks',{'repairRequestId':rid,'rating':5},expected=403)
        self.req('Customer','POST','/api/feedbacks',{'repairRequestId':rid,'rating':5,'comment':'Smoke feedback'},expected=201)
        self.req('Customer','POST','/api/feedbacks',{'repairRequestId':rid,'rating':5},expected=409)
        assert self.req('Technician','GET',f'/api/feedbacks/by-repair/{rid}')['technicianId'] == technician
        self.req('Other','GET',f'/api/feedbacks/by-repair/{rid}',expected=403)
        self.req('Manager','GET','/api/users/technicians/performance')
        print(f'PASS: {self.passed} HTTP checks plus data assertions across all five roles.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url', default='http://localhost:5000')
    parser.add_argument('--confirm-test-database', action='store_true', help='Required: writes sample users, avatars, products, repairs, parts, invoices, payments, and feedback; never run against production.')
    args = parser.parse_args()
    if not args.confirm_test_database:
        parser.error('Use a disposable seeded Development database; add --confirm-test-database to proceed.')
    suite = Suite(args.base_url)
    try:
        suite.run()
    except (RuntimeError, AssertionError, KeyError, TypeError) as exc:
        print(f'FAIL / BLOCKED after {suite.passed} HTTP checks: {exc}', file=sys.stderr)
        return 1
    return 0

if __name__ == '__main__':
    sys.exit(main())
