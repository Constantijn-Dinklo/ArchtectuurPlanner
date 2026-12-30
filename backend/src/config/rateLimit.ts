import rateLimit from 'express-rate-limit';

export const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many failed login attempts, try again in 15 minutes' }
});

// Behind a proxy TRUST_PROXY must be set, or all users share the address of the proxy and its login limit
export function getTrustProxy() {
    const hops = Number(process.env.TRUST_PROXY);
    return Number.isInteger(hops) && hops > 0 ? hops : false;
}
