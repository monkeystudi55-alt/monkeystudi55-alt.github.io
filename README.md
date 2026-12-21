# monkeystudi55-alt.github.io → tools.geoenghub.com

엔지니어의 작업대 첫 페이지(https://tools.geoenghub.com/), robots.txt, sitemap.xml.

- `CNAME` 파일이 사용자 사이트를 tools.geoenghub.com 에 연결합니다. 같은 계정의 프로젝트 페이지(slope-rain 등)도 tools.geoenghub.com/저장소이름/ 으로 따라갑니다. 옛 github.io 주소는 GitHub이 새 주소로 자동 이동시킵니다.
- 네이버 서치어드바이저 인증 태그는 index.html의 `<head>`에 있습니다(옛 github.io 호스트용. 새 호스트 코드를 받으면 바꿉니다).
- 구글 서치콘솔 인증 자리는 index.html에 주석으로 남겨 두었습니다.
- 광고: 작업대 페이지에는 광고를 싣지 않습니다(2026-12-11 결정, 애드센스 스크립트 제거). 광고는 blog.geoenghub.com 에만 둡니다.
- 개인정보처리방침: `privacy/index.html`. 외부 서비스를 새로 붙이면 4번 표에 추가하고 각 페이지 하단에 링크를 두세요.
- 새 도구를 /도구이름/ 으로 배포하면 index.html에 카드 하나, sitemap.xml에 `<url>` 하나를 추가하세요.

## 좌표 정리 도구 (`coord/`)
- 지도·영상·서버 없음(국가공간정보 보안관리규정의 "인터넷에서 좌표 표시 불가" 조건을 피하려고 일부러 뺌). 입력 숫자만 브라우저에서 계산.
- `coord/js/coord.js`: 변환 엔진(Krüger 6차, Bessel 7변수). `coord/js/app.js`: 화면·착오 검사.
- 행정구역 자료는 `seismic-coef/data/sido.json`·`addr_emd.json`을 그대로 읽습니다. 그 파일을 옮기거나 바꾸면 이 페이지도 확인하세요.
- 검증표 `coord/data/verify.json` 다시 만들기: proj4를 설치한 곳에서 `NODE_PATH=<node_modules> node coord/tools/verify.js` (1 mm 넘으면 실패로 끝남).
