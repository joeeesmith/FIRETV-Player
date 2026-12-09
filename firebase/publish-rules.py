"""Publishes firestore.rules (next to this script, or from GitHub) as the active Firestore rules.
Run in Google Cloud Shell:  python3 publish-rules.py <project-id>"""
import json, subprocess, sys, urllib.request, urllib.error

project = sys.argv[1]
RULES_URL = 'https://raw.githubusercontent.com/joeeesmith/FIRETV-Player/main/firebase/firestore.rules'
src = urllib.request.urlopen(RULES_URL).read().decode()
token = subprocess.check_output(['gcloud', 'auth', 'print-access-token']).decode().strip()

def call(method, url, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method=method, headers={
        'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Goog-User-Project': project})
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        print('HTTP', e.code, e.read().decode()[:500])
        raise

api = 'https://firebaserules.googleapis.com/v1/'
ruleset = call('POST', api + 'projects/%s/rulesets' % project, {'source': {'files': [{'name': 'firestore.rules', 'content': src}]}})
release = 'projects/%s/releases/cloud.firestore' % project
try:
    out = call('PATCH', api + release, {'release': {'name': release, 'rulesetName': ruleset['name']}})
except urllib.error.HTTPError:
    out = call('POST', api + 'projects/%s/releases' % project, {'name': release, 'rulesetName': ruleset['name']})
print('RULES PUBLISHED OK:', out['name'], out.get('updateTime'))
