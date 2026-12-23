"""Upload the glove pictures to SSK's central file store and register them for the build.

    python3 scripts/host_artwork.py           # upload what is new or changed, then check every file
    python3 scripts/host_artwork.py --check   # only check what is online

GitHub stays the source. scripts/build-base44.py links each file in
base44/hosted-artwork.json to the store; a new file that is not listed is packaged
as before. The small packages and the starter pictures always stay in the package.

Uploading needs the password of the storage zone. Never put it in this repository:
set SSK_STORAGE_KEY, or let the environment add the AccessKey header by itself.
"""
import concurrent.futures
import hashlib
import importlib.util
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

SPEC = importlib.util.spec_from_file_location('package_base44', pathlib.Path(__file__).with_name('build-base44.py'))
build = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build)
SOURCE = build.ROOT / 'glove_builder/customiser'
STORAGE = 'https://storage.bunnycdn.com/ssk-assets/handschoen/'


def artwork(source):
    """Every picture of the four views that the page can ask for."""
    found = set()
    for view in ('glove', 'palm', 'thumb', 'pinky'):
        data = json.loads((source / f'assets/{view}-data.json').read_text())
        found |= {v for v in data['assets'].values() if not v.startswith('data:')} - build.unreachable_assets(source, data)
    return sorted(found)


def intact(row):
    request = urllib.request.Request(row['url'], headers={'Origin': 'https://sskeurope.com', 'User-Agent': 'ssk-artwork-check'})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return (hashlib.sha256(response.read()).hexdigest() == row['sha256']
                    and response.headers.get('Access-Control-Allow-Origin') == '*')
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return False
        raise


def upload(row):
    headers = {'Content-Type': 'application/octet-stream', 'Checksum': row['sha256'].upper()}
    if os.environ.get('SSK_STORAGE_KEY'):
        headers['AccessKey'] = os.environ['SSK_STORAGE_KEY']
    request = urllib.request.Request(STORAGE + row['url'][len(build.ARTWORK_PREFIX):],
                                     (SOURCE / row['path']).read_bytes(), headers, method='PUT')
    with urllib.request.urlopen(request, timeout=60) as response:
        if response.status != 201:
            raise OSError(f"{row['path']}: upload answered {response.status}")


def main():
    check_only = '--check' in sys.argv[1:]
    listed = {row['path']: row for row in json.loads(build.HOSTED_ARTWORK.read_text())}
    rows = []
    for path in artwork(SOURCE):
        payload = (SOURCE / path).read_bytes()
        sha = hashlib.sha256(payload).hexdigest()
        rows.append({'path': path, 'sha256': sha, 'url': build.artwork_url(path, sha), 'bytes': len(payload)})

    def settle(row):
        if row != listed.get(row['path']):
            if check_only:
                return False
            upload(row)
        return intact(row)

    with concurrent.futures.ThreadPoolExecutor(12) as pool:
        results = list(pool.map(settle, rows))
    bad = [row['path'] for row, ok in zip(rows, results) if not ok]
    if not check_only:
        build.HOSTED_ARTWORK.write_text(json.dumps([row for row, ok in zip(rows, results) if ok], indent=1) + '\n')
    print(f"{len(rows) - len(bad)} of {len(rows)} pictures are online and exact ({sum(r['bytes'] for r in rows) / 1e6:.1f} MB)")
    if bad:
        sys.exit('Not in the store or not exact:\n  ' + '\n  '.join(bad))


if __name__ == '__main__':
    main()
