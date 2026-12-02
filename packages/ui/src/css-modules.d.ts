// CSS Modules 타입 (Vite가 처리). 빌드 결과(dist)에는 import 문이 그대로 남고 앱의 Vite가 읽는다.
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
