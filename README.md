# monkeystudi55-alt.github.io → tools.geoenghub.com

엔지니어의 작업대 첫 페이지(https://tools.geoenghub.com/), robots.txt, sitemap.xml.

- `CNAME` 파일이 사용자 사이트를 tools.geoenghub.com 에 연결합니다. 같은 계정의 프로젝트 페이지(slope-rain 등)도 tools.geoenghub.com/저장소이름/ 으로 따라갑니다. 옛 github.io 주소는 GitHub이 새 주소로 자동 이동시킵니다.
- 네이버 서치어드바이저 인증 태그는 index.html의 `<head>`에 있습니다(옛 github.io 호스트용. 새 호스트 코드를 받으면 바꿉니다).
- 구글 서치콘솔 인증 자리는 index.html에 주석으로 남겨 두었습니다.
- 애드센스: 모든 페이지 `<head>`에 게시자 스크립트. 자동 광고는 애드센스 화면에서 끈 상태로 둡니다. 도구 페이지 하단의 `<div class="adwrap" data-slot="">`에 디스플레이 광고 단위 슬롯 번호를 넣으면 그 자리에만 광고가 나옵니다(계산 결과·내보내기 버튼 근처에는 두지 않음).
- 새 도구를 /도구이름/ 으로 배포하면 index.html에 카드 하나, sitemap.xml에 `<url>` 하나를 추가하세요.
