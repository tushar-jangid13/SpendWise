import { createAsyncRouter } from '../async-router.js';
import bcrypt from 'bcryptjs';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { postgresDB } from '../database.js';
import { authenticate, hashSessionToken } from '../auth-middleware.js';

const scrypt = promisify(scryptCallback);

async function verifyPassword(user, password) {
  if (user.password) return bcrypt.compare(password, user.password);
  if (!user.password_hash) return false;
  const [salt, storedHash] = user.password_hash.split(':');
  if (!salt || !storedHash || !/^[a-f\d]+$/i.test(storedHash)) return false;
  try {
    const candidate = await scrypt(password, salt, storedHash.length / 2);
    return candidate.length === storedHash.length / 2 && timingSafeEqual(candidate, Buffer.from(storedHash, 'hex'));
  } catch {
    return false;
  }
}

async function createSession(user) {
  const token = randomBytes(32).toString('base64url');
  await postgresDB.insert('sessions', {
    user_id: user.id,
    token_hash: hashSessionToken(token),
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  });
  return token;
}

const router = createAsyncRouter();
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 * 1000 };
const setSessionCookie = (res, token) => res.cookie('spendwise_session', token, cookieOptions);

// Login
router.post('/login', async (req, res) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const { password } = req.body;
    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ success: false, message: 'A valid email and password are required.' });
    }
    const user = await postgresDB.findUserByEmail(email);
    if (!user || !(await verifyPassword(user, password))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials. Please verify your password.' });
    }

    const token = await createSession(user);

    setSessionCookie(res, token);
    res.json({
      success: true,
      message: 'Logged in successfully.',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        account_type: user.account_type,
        role: user.role,
        business_name: user.business_name,
        currency: user.currency || 'INR'
      }
    });
  } catch (err) {
    console.error('Login request failed.');
    res.status(500).json({ success: false, message: 'Server error during login. Please try again.' });
  }
});

function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Register
router.post('/register', async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const { password } = req.body;
    const accountType = req.body.account_type || 'individual';
    const businessName = typeof req.body.business_name === 'string' ? req.body.business_name.trim() : '';

    if (!name || name.length > 100 || !isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'Enter a valid name and email address.' });
    }

    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ success: false, message: 'Password must be 8 to 72 bytes long.' });
    }
    if (!['individual', 'business'].includes(accountType)) {
      return res.status(400).json({ success: false, message: 'Choose a valid account type.' });
    }

    const existing = await postgresDB.findUserByEmail(email);

    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists. Please log in.'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    let newUser;
    try {
      newUser = await postgresDB.insert('users', {
        email,
        name,
        password: hashedPassword,
        account_type: accountType,
        role: 'owner',
        business_name: accountType === 'business' ? (businessName || `${name}'s Company`) : undefined,
        currency: 'INR'
      });
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({ success: false, message: 'An account with this email already exists. Please log in.' });
      }
      throw error;
    }

    const token = await createSession(newUser);

    setSessionCookie(res, token);
    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        account_type: newUser.account_type,
        role: newUser.role,
        business_name: newUser.business_name,
        currency: newUser.currency || 'INR'
      }
    });
  } catch (err) {
    console.error('Registration request failed:', {
      name: err.name,
      code: err.code,
      message: err.message
    });
    res.status(500).json({ success: false, message: 'Server error during registration. Please try again.' });
  }
});

// Verify token and get current user profile
router.get('/me', authenticate, (req, res) => {
  const user = req.authUser;
  res.json({ success: true, user: {
    id: user.id, name: user.name, email: user.email,
    account_type: user.account_type, role: user.role,
    business_name: user.business_name, currency: user.currency || 'INR'
  } });
});

router.post('/logout', authenticate, async (req, res, next) => {
  try {
  await postgresDB.delete('sessions', req.authSessionId);
  res.clearCookie('spendwise_session', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', path: '/' });
  res.json({ success: true, message: 'Signed out successfully.' });
  } catch (error) { next(error); }
});

export default router;
