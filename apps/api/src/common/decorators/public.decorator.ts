import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:isPublic';

/**
 * Marks an endpoint as reachable without a session.
 *
 * Authentication is on by default via a global guard; this decorator is the
 * only way out, so unprotected endpoints are always visible in review.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
