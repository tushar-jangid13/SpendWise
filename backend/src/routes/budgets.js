import { createAsyncRouter } from '../async-router.js';
import { postgresDB } from '../database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = createAsyncRouter();

router.use(requireAuth);

// GET budget overview with 80% and 100% threshold alerts
router.get('/', async (req, res) => {
  const [categories, expenses] = await Promise.all([postgresDB.getUserTable('categories', req.user.id), postgresDB.getUserTable('expenses', req.user.id)]);
  const currentMonth = new Date().toISOString().slice(0, 7);

  const spendByCategory = {};
  expenses.filter(e => (e.date || '').startsWith(currentMonth)).forEach(e => {
    spendByCategory[e.category] = (spendByCategory[e.category] || 0) + Number(e.amount || 0);
  });

  const alerts = [];
  const budgetList = categories.map(cat => {
    const limit = Number(cat.budget || 5000);
    const spent = spendByCategory[cat.name] || 0;
    const percentage = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    
    let status = 'normal';
    if (percentage >= 100) {
      status = 'exceeded';
      alerts.push({
        id: `alert_${cat.id}_100`,
        category: cat.name,
        type: 'danger',
        message: `${cat.name} crossed 100% of budget (₹${spent.toLocaleString()} / ₹${limit.toLocaleString()})`
      });
    } else if (percentage >= 80) {
      status = 'warning';
      alerts.push({
        id: `alert_${cat.id}_80`,
        category: cat.name,
        type: 'warning',
        message: `${cat.name} reached ${percentage}% of budget (₹${spent.toLocaleString()} / ₹${limit.toLocaleString()})`
      });
    }

    return {
      id: cat.id,
      category: cat.name,
      limit,
      spent,
      remaining: Math.max(0, limit - spent),
      percentage,
      status,
      color: cat.color
    };
  });

  res.json({
    success: true,
    budgets: budgetList,
    alerts
  });
});

// Update budget limit (Owner only authorization check)
router.put('/:id', requireRole(['owner']), async (req, res) => {
  const { id } = req.params;
  const { budget } = req.body;
  
  if (budget === undefined || Number(budget) < 0) {
    return res.status(400).json({ success: false, message: 'Valid non-negative budget limit is required' });
  }

  const updated = await postgresDB.updateForUser('categories', id, req.user.id, { budget: Number(budget) });
  if (!updated) {
    return res.status(404).json({ success: false, message: 'Category not found' });
  }

  res.json({ success: true, category: updated });
});

export default router;
