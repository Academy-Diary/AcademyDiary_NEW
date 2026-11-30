/**
 * 웹뷰로 띄울 mobile-web 주소.
 * - iOS 시뮬레이터: http://localhost:5174
 * - Android 에뮬레이터: http://10.0.2.2:5174
 * - 실기기: http://<개발 PC의 LAN IP>:5174
 * `apps/mobile/.env`의 EXPO_PUBLIC_WEB_URL로 지정한다.
 */
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:5174';
