import { Response } from 'express';
import jwt from 'jsonwebtoken';

const SESSION_DURATION_MS = 4 * 60 * 60 * 1000;
const REFRESH_AFTER_MS = 15 * 60 * 1000;

// Also used for logging out: a browser can ignore clearing a cookie when the options differ
export const ACCESS_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'strict'
} as const;

export interface SessionUser {
    id: string;
    username: string;
    organisationId: string;
}

export function setAccessCookie(res: Response, user: SessionUser) {
    const token = jwt.sign(
        { id: user.id, username: user.username, organisationId: user.organisationId },
        process.env.JWT_SECRET as string,
        { expiresIn: SESSION_DURATION_MS / 1000 }
    );
    res.cookie('accessToken', token, { ...ACCESS_COOKIE_OPTIONS, maxAge: SESSION_DURATION_MS });
}

export function shouldRefreshSession(issuedAt: number | undefined) {
    return !issuedAt || Date.now() - issuedAt * 1000 > REFRESH_AFTER_MS;
}
