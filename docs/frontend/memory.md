# Frontend 메모리

## 현재 상태
- 뼈대만 있음
  - `apps/web` (:5173), `apps/mobile-web` (:5174): Vite 템플릿 정리, 역할 상수 표시하는 임시 App
  - `apps/mobile`: Expo 셸 — WebView(EXPO_PUBLIC_WEB_URL), 브리지 핸들러(push/qr/location/secureStore/external), QR 스캔 모달, 푸시 탭 이벤트 전달
  - `apps/mobile-web/src/bridge/client.ts`: `callShell`, `isInShell`
- UI 라이브러리·라우터·상태관리·데이터 패칭 라이브러리 미선정 (디자이너 설계 후 결정 필요)

## 결정 사항 (승인됨)
- (없음)

## 미해결 질문
- 결제 앱 호출 시 Android `intent://` 처리 (결제 기능 때)

## 작업 로그
- 2026-11-30: (PM) 뼈대 구성
