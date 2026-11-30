# 알뜰개통.kr 방문 분석 설정

## 수집 범위
- 알뜰개통.kr의 첫 화면(`/`)에서만 방문, 유입 경로, 기기 유형, 클릭, 스크롤 깊이를 수집합니다.
- FAQ, 블로그, 외부 개통 사이트 등 다른 페이지나 외부 사이트로 이동한 뒤의 행동은 추적하지 않습니다.
- 고객 화면에 동의 팝업이나 배너를 띄우지 않습니다.
- 분석용 임의 방문자 ID는 브라우저 localStorage, 세션 ID는 sessionStorage에 보관합니다.
- 이벤트 저장 시 IP 주소, 이름, 전화번호, 전체 URL 쿼리 문자열은 저장하지 않습니다.

## 관리자 화면
- 주소: `/admin/analytics.html`
- Netlify 환경변수 `GATO_ANALYTICS_ADMIN_TOKEN`으로 로그인합니다.
- 최근 7일/30일/90일 통계, 유입경로, 클릭 항목, 행동 타임라인, CSV 내보내기를 제공합니다.

## Netlify 설정
1. Netlify의 알뜰개통.kr 프로젝트에서 **Project configuration → Environment variables**로 이동합니다.
2. `GATO_ANALYTICS_ADMIN_TOKEN` 변수가 설정되어 있는지 확인합니다. 충분히 길고 무작위인 비밀번호를 사용합니다.
3. Deploy Preview에서 테스트할 때는 Preview 컨텍스트에도 같은 변수가 제공되는지 확인합니다.
4. 운영 반영 전 개인정보 처리방침에 실제 수집 항목, 목적, 보유 기간, 이용자의 선택권 및 관련 법령상 필요한 고지·동의 절차를 반영합니다.

## 테스트와 운영 데이터 분리
- Deploy Preview는 `gato-landing-analytics-preview-v1` 저장소를 사용합니다.
- 운영 배포는 `gato-landing-analytics-v1` 저장소를 사용합니다.
- 따라서 미리보기 테스트 이벤트가 운영 통계에 섞이지 않습니다.
- Netlify Functions는 `netlify/functions` 디렉터리를 사용하고, Netlify Blobs는 `@netlify/blobs` 패키지로 저장합니다.

## 참고
- 외부 링크 클릭은 이동 직전에 알뜰개통.kr 페이지에서만 기록합니다. 외부 사이트 내부 활동은 수집하지 않습니다.
- 이 코드는 기술적 추적 범위를 설명하는 것이며, 개인정보 보호 관련 법적 적합성을 보장하지 않습니다.
