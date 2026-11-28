import { createAsyncRouter } from '../async-router.js';
import { postgresDB } from '../database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = createAsyncRouter();

router.use(requireAuth);

router.get('/', async (req, res) => {
  const categories = await postgresDB.getUserTable('categories', req.user.id);
  res.json({ success: true, categories });
});

router.post('/', requireRole(['owner']), async (req, res) => {
  const { name, color, icon, budget } = req.body;
  if (!name) return res.status(400).json({ success: false, message: 'Category name is required' });

  const categories = await postgresDB.getUserTable('categories', req.user.id);
  const existing = categories.find(c => c.name.toLowerCase() === name.trim().toLowerCase());
  if (existing) {
    return res.status(400).json({ success: false, message: 'Category already exists' });
  }

  const newCat = await postgresDB.insert('categories', {
    user_id: req.user.id,
    name: name.trim(),
    color: color || '#1F9D6B',
    icon: icon || 'Tag',
    is_default: false,
    budget: Number(budget || 5000)
  });

  res.status(201).json({ success: true, category: newCat });
});

export default router;
