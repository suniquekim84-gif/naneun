# 나은찡 대시보드

중1 나은찡의 학교생활을 한곳에 모은 개인용 PWA입니다. 찌니 대시보드와 같은 방식(모바일 우선, PIN 잠금, 홈 화면 설치, GitHub Pages)으로 따로 만들었고, 기록은 모두 그 기기의 브라우저(`localStorage`)에만 저장됩니다.

- 라이브: https://suniquekim84-gif.github.io/naneun/
- 기본 PIN: `1007` (설정 → 잠금에서 변경)
- 검색 노출 방지: `<meta name="robots" content="noindex, nofollow">`
- 자녀 실명·반 번호·전화번호·사진은 넣지 않습니다. 학교는 `방교중 1학년`까지만 표기합니다.

## 화면

> v1.3.0 — 하단 탭 `기말`을 `시험`으로 바꾸고, 시험 범위·공부 계획·오늘 분량을 앱 안에서 직접 고칠 수 있게 했습니다. 아이패드(768·1024·810~1180px)에서는 카드가 2열로 놓이고 탭 바 폭이 묶입니다.

| 탭 | 내용 |
| --- | --- |
| 오늘 | 시험 D-day, 다음 일정까지 남은 시간, 오늘 일정 타임라인(댄스 휴강 표시), 오늘 시간표, 오늘 준비물·과제 요약, 이번 주 |
| 스케줄 | 1학년 시간표(교시별 과목·특별실, 주간 표), 주간 학원 스케줄, 수행평가 관리, 준비물·과제 |
| 시험 | 오늘의 공부(남은 쪽수 자동 배분 + 직접 정하기), 공부 계획(기간·과목·오답 편집), 시험 시간표(12/15~17), 과목별 출제 범위 체크·진도율(범위 직접 수정), 오답 노트 |
| 성적 | 내 점수·과목평균 막대그래프와 평균 대비 ±, 등급·석차(선택), 평가계획 환산 점수, 2029 고입 반영 비율 |
| 설정 | PIN 변경, 데이터 내보내기/가져오기, 시험 진도 초기화, 전체 초기화 |

## 폴더

```
index.html            화면 뼈대 (탭 5개 + 잠금 화면)
styles.css            디자인 (모바일 390px 우선, 768px 이상 2열)
manifest.json         PWA 설정
sw.js                 오프라인 캐시 (버전: naneun-v8)
js/store.js           기본값·저장·스케줄 계산 (데이터는 이 파일 한 곳에서 관리)
js/lock.js            4자리 PIN 잠금 (SHA-256 해시, 기기에만 저장)
js/sync.js            실시간 동기화 (Supabase jjini_sync id = 2)
js/app.js             화면 그리기와 이벤트
icons/                앱 아이콘 (icons/_source.html에서 다시 만들 수 있음)
assets/fonts/         나눔스퀘어라운드·G마켓산스 (오프라인용)
```

## 로컬에서 열기

```bash
cd naneun-dashboard
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080
```

## 데이터

`js/store.js`의 `defaults()`가 첫 화면의 기본값입니다.

> 성적은 공개 코드에 두지 않습니다. 실제 점수는 Supabase `jjini_sync` 의 `id = 2` 행(payload)에만 있고, 앱이 처음 열릴 때 동기화로 받아 옵니다.

- `week`: 요일별 하교·학원·댄스 일정
- `breaks`: 휴강 기간 (댄스: 2026-12-08 ~ 2026-12-17)
- `examPrep`: 시험일·과목·출제 범위(쪽수 구간) — 앱의 `수정`으로 과목명·범위를 직접 바꾸면 20쪽 안팎으로 체크 구간(parts)을 다시 만듭니다
- `examChecks`: 범위 체크 상태
- `studyPlan` / `studyDone`: 공부 계획(기간+과목+오답)과 날짜별 완료 기록. 앱에서 오늘 분량을 직접 정하면 `studyPlan[n].custom['날짜'] = { subjects: [{subject, from, to}] }` 에 남고, 그날은 custom 이 자동 배분보다 먼저 쓰입니다('자동 배분으로'를 누르면 지워집니다).
- `exams`: 시험별 내 점수·과목평균·등급·석차
- `evalPlan` / `evalInputs`: 과목별 평가 반영 비율과 기말·수행 입력값
- `performance`: 수행평가 항목
- `mistakes`: 오답 노트
- `todos`: 날짜별 준비물·과제
- `school`: 1학년 시간표 (교시 시각 + 요일별 과목·특별실)

나중에 기기 간 동기화를 붙일 때는 `store.js`의 `read()`/`save()`만 서버 저장으로 바꾸면 됩니다.

## 배포 (GitHub Pages)

1. 이 폴더의 파일을 `suniquekim84-gif/naneun` 저장소 `main` 브랜치에 올립니다.
2. 저장소 **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`** 로 저장합니다.
3. `https://suniquekim84-gif.github.io/naneun/` 이 열리면 완료입니다. (처음 반영되기까지 몇 분 걸릴 수 있습니다.)

## 수정할 때

- 파일을 고치면 `sw.js`의 `CACHE = 'naneun-v8'` 버전을 올려 주세요. 그래야 홈 화면에 추가한 기기에서도 새 화면이 보입니다.
- 앱 아이콘은 `icons/_source.html`을 브라우저로 열어 캡처하거나, 같은 이름의 PNG를 바꿔 넣으면 됩니다.
