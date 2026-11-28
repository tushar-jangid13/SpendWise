import { createHash } from 'node:crypto';
import { postgresDB } from './database.js';

const tokenHash = token => createHash('sha256').update(token).digest('hex');

export async function authenticate(req, res, next) {
  try {
    const cookieToken = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith('spendwise_session='))?.slice('spendwise_session='.length);
    const token = cookieToken;
    if (!token || !/^[A-Za-z0-9_-]{40,}$/.test(token)) return res.status(401).json({ success: false, message: 'Sign in to continue.' });

    const hash = tokenHash(token);
    const session = await postgresDB.findSessionByTokenHash(hash);
    if (!session || Date.parse(session.expires_at) <= Date.now()) {
      if (session) await postgresDB.delete('sessions', session.id);
      return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
    }

    const user = await postgresDB.findUserById(session.user_id);
    if (!user) {
      await postgresDB.delete('sessions', session.id);
      return res.status(401).json({ success: false, message: 'This account is no longer available.' });
    }

    req.authUserId = user.id;
    req.authSessionId = session.id;
    req.authTokenHash = hash;
    req.authUser = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function hashSessionToken(token) {
  return tokenHash(token);
}
