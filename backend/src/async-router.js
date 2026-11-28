import express from 'express';

export function createAsyncRouter() {
  const router = express.Router();
  for (const method of ['get', 'post', 'put', 'delete', 'patch']) {
    const original = router[method].bind(router);
    router[method] = (path, ...handlers) => original(path, ...handlers.map(handler => {
      if (typeof handler !== 'function' || handler.constructor.name !== 'AsyncFunction') return handler;
      return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
    }));
  }
  return router;
}
