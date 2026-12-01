/** e2e setupFiles: 각 테스트 파일에서 AppModule(DbModule)이 academy_test에 접속하도록 DATABASE_URL을 바꾼다 */
import { inject } from 'vitest';

process.env.DATABASE_URL = inject('testDatabaseUrl');
