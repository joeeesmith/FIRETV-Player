"""Prints the Firebase web config (apiKey, projectId) for a project, registering a web app if there isn't one.
Run in Google Cloud Shell:  python3 web-config.py <project-id>"""
import json, subprocess, sys, time, urllib.request, urllib.error

project = sys.argv[1]
token = subprocess.check_output(['gcloud', 'auth', 'print-access-token']).decode().strip()
api = 'https://firebase.googleapis.com/v1beta1/'

def call(method, url, body=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, method=method, headers={
        'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Goog-User-Project': project})
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        print('HTTP', e.code, e.read().decode()[:500])
        raise

apps = call('GET', api + 'projects/%s/webApps' % project).get('apps', [])
if not apps:
    op = call('POST', api + 'projects/%s/webApps' % project, {'displayName': 'IPTV Player'})
    for _ in range(20):
        if op.get('done'):
            break
        time.sleep(2)
        op = call('GET', api + op['name'])
    apps = call('GET', api + 'projects/%s/webApps' % project).get('apps', [])
cfg = call('GET', api + apps[0]['name'] + '/config')
print('CONFIG projectId=%s apiKey=%s' % (cfg.get('projectId'), cfg.get('apiKey')))
