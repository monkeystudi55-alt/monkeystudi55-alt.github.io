# 오프라인용 파일 하나(offline.html)를 만든다. 스크립트마다 해시를 규칙에 적어, 다른 코드가 끼어들면 브라우저가 실행하지 않는다.
# 실행: python3 tools/build.py          확인만: python3 tools/build.py --check
import base64, hashlib, os, re, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); rd = lambda p: open(os.path.join(R, p), encoding='utf-8').read()
h, hashes = rd('index.html'), []
def script(m):
    s = '\n' + rd(m[1]).replace('</script', '<\\/script') + '\n'
    hashes.append("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'"); return '<script>' + s + '</script>'
h = re.sub(r'<script src="([^"]+)"></script>', script, h)
h = h.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + rd('style.css') + '</style>').replace("script-src 'self'", 'script-src ' + ' '.join(hashes)).replace("style-src 'self' 'unsafe-inline'", "style-src 'unsafe-inline'")
h = h.replace('<a href="/privacy/">', '<a href="https://tools.geoenghub.com/privacy/">')
p = os.path.join(R, 'offline.html')
if '--check' in sys.argv: sys.exit(0 if os.path.exists(p) and open(p, encoding='utf-8').read() == h else 'offline.html이 최신이 아닙니다. python3 tools/build.py를 실행하세요')
open(p, 'w', encoding='utf-8', newline='\n').write(h); print(len(h) // 1024, 'KB')
