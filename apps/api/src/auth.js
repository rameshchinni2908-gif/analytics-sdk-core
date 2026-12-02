import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { credentials, RequestError } from './validation.js';

const tokenScope = { issuer: 'analytics-demo-config-api', audience: 'analytics-demo-dashboard' };

export function createAuth(database, config) {
  function issueToken(user) {
    return jwt.sign(user, config.jwtSecret, { ...tokenScope, algorithm: 'HS256', expiresIn: '8h' });
  }

  return {
    async login(body) {
      const { email, password } = credentials(body);
      const { rows: [user] } = await database.query(
        'SELECT id, name, email, password_hash FROM analytics_demo.users WHERE email = $1', [email],
      );
      if (!user || !(await bcrypt.compare(password, user.password_hash))) throw new RequestError(401, 'Invalid email or password');

      const profile = { id: user.id, name: user.name, email: user.email };
      return { user: profile, token: issueToken(profile) };
    },

    authenticateToken(request, _response, next) {
      const token = request.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
      if (!token) return next(new RequestError(401, 'Authentication required'));

      try {
        const payload = jwt.verify(token, config.jwtSecret, { ...tokenScope, algorithms: ['HS256'] });
        if (typeof payload === 'string' || typeof payload.id !== 'string') throw new Error('Invalid subject');
        request.user = { id: payload.id, name: payload.name, email: payload.email };
      } catch {
        return next(new RequestError(401, 'Session expired or invalid'));
      }
      next();
    },

    refreshToken: issueToken,
  };
}
