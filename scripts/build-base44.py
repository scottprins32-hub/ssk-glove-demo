"""Build the dependency-complete static host package without altering image bytes.

Run from any directory: python3 scripts/build-base44.py
Output: _base44/ and _base44-manifest.json. Does not deploy or touch backend data.
"""
import hashlib
from urllib.parse import urlparse
import json
import pathlib
import re
import uuid
from urllib.parse import urljoin
import runpy
import shutil
import tarfile
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = ROOT / '_site'
OUTPUT = ROOT / '_base44'
MANIFEST = ROOT / '_base44-manifest.json'
ENTRY_FILES = ('index.html', 'app.js', 'glove-engine.js', 'fitted-web.js', 'glove-catalog.js', 'render-cache.js', 'starter-cache.js',
               'embed-context.js', 'shop-embed.js', 'refcode.js', 'share-snapshot.js', 'stage-background.js', 'stage-interact.js', 'c3-thumb.js', 'picked.js', 'photo-match.js', 'catalog.json', 'app.css', 'favicon.svg', 'ssk-logo.svg', '.nojekyll',
               'commerce-catalog.js','commerce-pricing.js','commerce-contract.js','commerce-config.js',
               'commerce-client.js','commerce-ui.js','commerce-display.js','commerce-summary.js','commerce.css',
               'order.html','order.js','production.html','production.js','merchant.html','merchant.js','merchant-auth.bundle.js','factory.html','factory.js','ssk-account.html','ssk-account.js',
               'gallery.html', 'gallery.js', 'gallery.css', 'gallery-store.js', 'design-compare.js', 'compare-entry.js',
               'ssk-loading.css', 'ssk-loading.js', '404.html',
               'performance.html', 'performance.js')
# Badge thumbnails are picked from the registered options in dependencies().
FOLDERS = ('ds', 'assets/ui', 'assets/form', 'assets/ref', 'assets/flags', 'assets/starters')
HOSTED_ARTWORK = ROOT / 'base44' / 'hosted-artwork.json'
# SSK's central file store; scripts/host_artwork.py uploads to it and writes the registry.
ARTWORK_PREFIX = 'https://ssk-assets.b-cdn.net/handschoen/'

def artwork_url(path, sha256):
    # The hash makes an address permanent; the path lets the page find the same file on GitHub Pages.
    return ARTWORK_PREFIX + sha256[:16] + '/' + path

def hosted_artwork():
    if not HOSTED_ARTWORK.is_file(): return []
    rows = json.loads(HOSTED_ARTWORK.read_text())
    for row in rows:
        if '..' in row['path'] or urlparse(row['url']).query or row['url'] != artwork_url(row['path'], row['sha256']):
            raise ValueError('Untrusted hosted artwork URL')
    return rows

def stage_hosted_artwork(source):
    rows = hosted_artwork()
    replacements = {}
    for row in rows:
        path = (source / row['path']).resolve()
        if not path.is_relative_to(source.resolve()) or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError('Hosted artwork differs from source: '+row['path']+' (run scripts/host_artwork.py)')
        replacements[row['path']] = row['url']
    # Only the generated package changes; original artwork/geometry stay local.
    for name in ['index.html'] + ['assets/'+v+'-data.json' for v in ['glove','palm','thumb','pinky']]:
        path = source / name
        text = path.read_text()
        for local, remote in replacements.items(): text = text.replace(json.dumps(local), json.dumps(remote))
        if name == 'index.html' and replacements:
            origin = '/'.join(ARTWORK_PREFIX.split('/')[:3])
            text = text.replace('<link rel="preload"', f'<link rel="preconnect" href="{origin}" crossorigin>\n<link rel="preload"', 1)
        path.write_text(text)

# This host answers every unknown address with index.html and status 200, at
# whatever depth was asked for, where none of the page's relative files resolve.
# GitHub Pages and Vercel serve 404.html themselves; here the page has to notice
# and go there. The package is always served from the root of its host. The
# benchmark pages are left alone: performance-cold.html writes this document
# under its own name, and performance.html runs it as an about:srcdoc frame.
# /404.html is never sent to itself, so a package without that file cannot loop.
UNKNOWN_ROUTE_GUARD = ("<script>if(/^https?:$/.test(location.protocol)"
                       "&&!/^\\/(index(\\.html)?|performance-cold\\.html|404\\.html)?$/.test(location.pathname))"
                       "location.replace('/404.html');</script>")

def guard_unknown_routes(source):
    path = source / 'index.html'
    html = path.read_text()
    marker = '<meta charset="utf-8">'
    if marker not in html:
        raise ValueError('index.html has no charset marker for the unknown-route guard')
    if not (source / '404.html').is_file():
        raise FileNotFoundError('404.html')
    if UNKNOWN_ROUTE_GUARD not in html:
        path.write_text(html.replace(marker, marker + '\n' + UNKNOWN_ROUTE_GUARD, 1))

def stage_base44(source):
    stage_hosted_artwork(source)
    guard_unknown_routes(source)

MAX_ARCHIVE_BYTES = 50_000_000
MAX_EXTRACTED_BYTES = 50_000_000


def unreachable_assets(source, data):
    """Registered assets no code and no view data ever names.

    The engine loads an asset only by a key reached from the view data (outside
    its asset table) or named in a script; superseded revisions stay in the
    asset table for provenance but are never fetched. Leaving them out keeps
    the package under the host's limit without touching any data file."""
    code = ''.join(p.read_text() for p in source.glob('*.js'))
    rest = json.dumps({k: v for k, v in data.items() if k not in ('assets', 'bbox')})
    zones = {z['id'] for z in data.get('zones', [])}
    def named(key):
        base = key[:-3] if key.endswith('_hi') else key
        return (base in zones or re.search(r'["\']' + re.escape(base) + r'["\']', rest)
                or re.search(r'\b' + re.escape(base) + r'\b', code))
    used = {v for k, v in data['assets'].items() if named(k)}
    return {v for k, v in data['assets'].items() if v not in used}

def dependencies(source):
    """Keep every view asset the configurator can load, including non-default webs and badges."""
    keep = set(ENTRY_FILES)
    for name in FOLDERS:
        folder = source / name
        if not folder.is_dir():
            raise FileNotFoundError(name)
        keep.update(str(p.relative_to(source)) for p in folder.rglob('*') if p.is_file())
    for view in ('glove', 'palm', 'thumb', 'pinky'):
        filename = f'assets/{view}-data.json'
        keep.add(filename)
        data = json.loads((source / filename).read_text())
        approved = {r['url'] for r in hosted_artwork()}
        registered = {v for v in data['assets'].values() if not v.startswith('data:') and v not in approved}
        # every registered file must still exist and stay inside the site,
        # whether or not it ships
        for name in registered:
            path = source / name
            if not path.is_file() or not path.resolve().is_relative_to(source.resolve()):
                raise ValueError(f'Missing or external package dependency: {name}')
        keep.update(registered - unreachable_assets(source, data))
        keep.update(b['thumb'] for b in data.get('bullets', []) if b.get('thumb'))
    keep.update(str(p.relative_to(source)) for p in (source/'assets/runtime').rglob('*') if p.is_file())
    for name in keep:
        path = source / name
        if not path.is_file() or not path.resolve().is_relative_to(source.resolve()):
            raise ValueError(f'Missing or external package dependency: {name}')
    return sorted(keep)


def package(source=SOURCE, output=OUTPUT, manifest=MANIFEST):
    # Validate before replacing a previous generated package. Stage first so
    # missing assets or the host's archive limit cannot leave a partial build.
    keep = dependencies(source)
    with tempfile.TemporaryDirectory(prefix='.base44-build-', dir=output.parent) as temporary:
        staging = pathlib.Path(temporary) / 'site'
        staging.mkdir()
        entries = []
        for name in keep:
            target = staging / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source / name, target)
            payload = target.read_bytes()
            entries.append({'path': name, 'bytes': len(payload),
                            'sha256': hashlib.sha256(payload).hexdigest()})
        # Test harness needs every versioned module alias without fetching modules
        # before its stopwatch starts. Nothing changes the served image bytes.
        aliases = {}
        for name in keep:
            if not name.endswith('.js'): continue
            aliases[name] = name
            for spec in re.findall(r"(?:from\s*|import\s*(?:\(\s*)?)[\"'](\./[^\"']+\.js(?:\?[^\"']*)?)[\"']", (staging / name).read_text()):
                resolved = urljoin(name, spec)
                aliases[resolved] = resolved.split('?')[0]
        for spec in re.findall(r'(?:src|href)="([^"]+\.js(?:\?[^"]*)?)"', (staging / 'index.html').read_text()):
            aliases[spec] = spec.split('?')[0]
        def generated(name, payload):
            if isinstance(payload, str): payload=payload.encode()
            (staging / name).write_bytes(payload)
            keep.append(name)
            entries.append({'path':name, 'bytes':len(payload), 'sha256':hashlib.sha256(payload).hexdigest()})
        generated('performance-modules.json', json.dumps(aliases, sort_keys=True) + '\n')
        # Separate immutable cold keys let normal document navigations measure
        # real HTML→visible-ready latency without an iframe or privileged tools.
        js=(staging / 'performance.js').read_text()
        if 'function observer(config)' in js:
            observer=js[js.index('function observer(config)'):js.index('\nfunction output()')]
            html=(staging / 'index.html').read_text()
            css=(staging / 'ds/tokens/fonts.css').read_text()
            nonces=[]
            for i in range(1,10):
                nonce=uuid.uuid4().hex;nonces.append(nonce)
                def bust(path): return path+('&' if '?' in path else '?')+'bench='+nonce
                font=re.sub(r'url\(([\"\']?)([^)\"\' ]+)\1\)',
                    lambda m:'url("'+bust(urljoin('ds/tokens/fonts.css',m[2]))+'")',css)
                generated(f'performance-fonts-{i}.css',font)
            # One direct-navigation document replaces nine near-identical HTML
            # copies. document.write runs during parsing; its overhead remains
            # in the navigation clock. Runtime code/assets are unchanged.
            boot = """const nonces=NONCES, aliases=ALIASES;
const requested=Number(new URLSearchParams(location.search).get('probe')||1);
const i=Number.isInteger(requested)&&requested>=1&&requested<=9?requested:1;
const nonce=nonces[i-1];
const bust=p=>p+(p.includes('?')?'&':'?')+'bench='+nonce;
const doc=new DOMParser().parseFromString(SOURCE,'text/html');
const map=doc.createElement('script');map.type='importmap';
map.textContent=JSON.stringify({imports:Object.fromEntries(Object.entries(aliases).map(([alias,path])=>['./'+alias,'./'+bust(path)]))});
const setup=doc.createElement('script');setup.textContent='('+OBSERVER+')('+JSON.stringify({direct:true,nonce,id:nonce,protocol:location.protocol})+');';
const charset=doc.querySelector('meta[charset]');charset.after(map);map.after(setup);
for(const node of doc.querySelectorAll('link[href],script[src]')){
 const attr=node.tagName==='LINK'?'href':'src';let path=node.getAttribute(attr);
 if(path.startsWith('ds/tokens/fonts.css'))path='performance-fonts-'+i+'.css';
 if(path.split('?')[0].endsWith('.js'))path=path.split('?')[0];
 node.setAttribute(attr,bust(path));
}
document.write('<!doctype html>'+doc.documentElement.outerHTML);"""
            for marker, value in [('NONCES',nonces),('ALIASES',aliases),('SOURCE',html),('OBSERVER',observer)]:
                boot=boot.replace(marker,json.dumps(value).replace('<',chr(92)+'u003c'))
            generated('performance-cold.html','<!doctype html><html><head><meta charset="utf-8"><script>'+boot+'</script></head></html>')
        extracted_bytes=sum(e['bytes'] for e in entries)
        if extracted_bytes >= MAX_EXTRACTED_BYTES:
            raise ValueError(f'Extracted site is {extracted_bytes:,} bytes; Base44 limit is 50 MB')
        archive = pathlib.Path(temporary) / 'site.tar.gz'
        with tarfile.open(archive, 'w:gz') as tar:
            for name in keep:
                tar.add(staging / name, arcname=name, recursive=False)
        archive_bytes = archive.stat().st_size
        if archive_bytes >= MAX_ARCHIVE_BYTES:
            raise ValueError(f'Archive is {archive_bytes:,} bytes; Base44 limit is 50 MB')
        result = {'files': entries, 'fileCount': len(entries),
                  'bytes': sum(e['bytes'] for e in entries), 'archiveBytes': archive_bytes, 'hostedArtwork': hosted_artwork()}
        # These are disposable build outputs; source photos/traces stay in source.
        if output.exists():
            shutil.rmtree(output)
        staging.rename(output)
        manifest.write_text(json.dumps(result, indent=2) + '\n')
    return result


def build():
    runpy.run_path(str(ROOT / 'scripts/build-pages.py'))['build'](stage_assets=stage_base44)
    result = package()
    print(f"Base44 package ready: {result['fileCount']} files, "
          f"{result['bytes']:,} bytes; archive {result['archiveBytes']:,} bytes.")


if __name__ == '__main__':
    build()