import { SetMetadata } from '@nestjs/common';

export const ADMIN_ONLY_KEY = 'auth:admin-only';

/** 운영자 전용 경로 (01-auth 4.3). `AdminGuard`가 DB의 `user.system_role = ADMIN`인지 본다. 아니면 403 `FORBIDDEN` */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY_KEY, true);
