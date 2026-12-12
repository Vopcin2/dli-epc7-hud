import crypto from 'node:crypto';
import express from 'express';

const COOKIE_NAME = 'epc7_session';
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 12; // 12 hours

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function timingSafeCompareString(a, b) {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

function signToken(payload, secret) {
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string') return false;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return false;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  if (sig.length !== expectedSig.length) return false;
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  const parts = payload.split(':');
  if (parts.length !== 3 || parts[0] !== 'epc7') return false;
  const issuedAt = Number(parts[1]);
  if (!Number.isFinite(issuedAt)) return false;
  if (Date.now() - issuedAt > SESSION_MAX_AGE_MS) return false;
  return true;
}

export function createAuth({ pin, secret, store }) {
  const expectedPin = String(pin ?? '0451');
  const hmacSecret = String(secret || 'epc7-dev-session-secret');

  function isAuthenticated(req) {
    const token = req.cookies?.[COOKIE_NAME];
    return verifyToken(token, hmacSecret);
  }

  function requireAuth(req, res, next) {
    if (isAuthenticated(req)) {
      return next();
    }
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Console locked. Enter PIN to unlock.'
    });
  }

  const router = express.Router();

  router.get('/status', (req, res) => {
    res.json({ authenticated: isAuthenticated(req) });
  });

  router.post('/login', (req, res) => {
    const submitted = req.body?.pin;
    if (typeof submitted !== 'string' || submitted.length === 0) {
      return res.status(400).json({
        error: 'MISSING_PIN',
        message: 'PIN is required.'
      });
    }

    const valid = timingSafeCompareString(submitted, expectedPin);
    if (!valid) {
      store?.addEvent({
        category: 'auth',
        level: 'warn',
        message: 'Failed console unlock attempt'
      });
      return res.status(401).json({
        error: 'INVALID_PIN',
        message: 'Access denied: invalid PIN.'
      });
    }

    const payload = `epc7:${Date.now()}:${crypto.randomBytes(12).toString('hex')}`;
    const signed = signToken(payload, hmacSecret);

    res.cookie(COOKIE_NAME, signed, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_MS
    });

    store?.addEvent({
      category: 'auth',
      level: 'info',
      message: 'Console unlocked'
    });

    return res.json({ authenticated: true });
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    });
    store?.addEvent({
      category: 'auth',
      level: 'info',
      message: 'Console locked by operator'
    });
    return res.json({ authenticated: false });
  });

  return { router, requireAuth, isAuthenticated, COOKIE_NAME };
}
