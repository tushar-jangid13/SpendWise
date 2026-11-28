// Session authentication runs before route handlers in server.js.

// Authentication Middleware: blocks anyone without valid signed token
export function requireAuth(req, res, next) {
  if (req.authUser) {
    req.user = {
      id: req.authUser.id,
      email: req.authUser.email,
      name: req.authUser.name,
      account_type: req.authUser.account_type,
      role: req.authUser.role,
      business_name: req.authUser.business_name
    };
    return next();
  }
  return res.status(401).json({
    success: false,
    message: 'Access denied. You must create an account or sign in to access this page.'
  });
}

// Authorization Middleware: checks role (e.g., owner vs staff)
export function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Permission denied. Role '${req.user.role}' cannot perform this action. Requires: ${allowedRoles.join(', ')}`
      });
    }
    next();
  };
}

