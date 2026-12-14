# PRSKive

프로젝트 세카이 플레이를 개인적으로 기록하는 시범 웹페이지입니다.

## 실행

GitHub Pages에서 실행합니다. 사용자별 기록을 사용하려면 아래 Supabase 설정을 마쳐야 합니다.

## 기능

- 난이도와 레벨을 고른 뒤 실제 곡을 선택해 판정 개수와 한 줄 메모 기록
- AP 자동 입력 버튼으로 선택한 채보의 전체 노트를 PERFECT에 입력
- 기록 추가·수정·삭제와 곡 제목 검색, 난이도 필터
- 상위 기록, 난이도별 기록 수, 레이팅 반영 채보 수 표시
- Google 계정 로그인과 사용자별 Supabase 기록 저장
- 시스템 설정을 따르는 초기 테마와 저장되는 다크모드 전환
- 일본판 곡·채보 난이도표: 난이도와 레벨을 차례로 선택, 선택한 레벨의 곡 검색, 노트 수 확인, 기록 추가

난이도표는 [Sekai World의 일본판 마스터 데이터](https://github.com/Sekai-World/sekai-master-db-diff)에서 방문 시 곡과 채보 정보를 불러옵니다. 공개 시각이 지난 곡만 표시하며, 데이터 제공처의 업데이트 시점이나 접속 상태에 따라 실제 게임과 차이가 날 수 있습니다. 인터넷 연결이 필요합니다.

## 로그인 설정

1. Supabase 프로젝트를 만들고 SQL Editor에서 `supabase-schema.sql`을 실행합니다.
2. Authentication → Providers에서 Google을 켭니다. Google Cloud에서 웹 OAuth 클라이언트를 만들고, 승인된 리디렉션 URI에 Supabase 대시보드가 제공하는 callback URL을 등록합니다. 클라이언트 ID와 비밀키는 Supabase 대시보드에만 입력합니다.
3. Supabase Authentication → URL Configuration에서 Site URL을 `https://na30o.github.io/PRSKive/`로, Redirect URLs에도 같은 주소를 설정합니다.
4. Project URL과 **publishable key**를 `supabase-config.js`에 입력합니다. `service_role` 또는 secret 키를 이 파일에 넣지 마세요.
5. 페이지에서 Google 로그인을 확인합니다. 기존 브라우저 기록은 로그인 후 가져오기 버튼으로 명시적으로 옮길 수 있습니다.

## PRSKive 레이팅

판정 정확도는 `(PERFECT + GREAT × 0.7 + GOOD × 0.4 + BAD × 0.2) ÷ 전체 노트 수`입니다. MISS는 0으로 계산합니다. 곡별 레이팅은 `곡 레벨 × 판정 정확도²`이며, 모든 판정이 PERFECT인 올 퍼펙트 기록에는 `0.5`를 더합니다. 같은 곡·난이도의 최고 기록만 사용합니다. 이는 **비공식 자체 지표**입니다. 한 줄 메모는 계산에 포함되지 않습니다.

MASTER와 APPEND는 각각 해당 난이도의 최고 기록 상위 30개 채보 평균을 표시합니다. 통합 레이팅은 모든 난이도의 최고 기록 상위 30개 채보 평균입니다. 각 레이팅은 해당 범주의 서로 다른 채보가 30개 이상일 때만 숫자로 표시합니다. 그전에는 진행 수만 표시합니다.

기존 브라우저 기록은 가져오기 전까지 로컬에 유지됩니다. 곡 레벨과 판정 개수가 없는 이전 기록은 수정해서 정보를 추가하기 전까지 레이팅에서 제외됩니다.
