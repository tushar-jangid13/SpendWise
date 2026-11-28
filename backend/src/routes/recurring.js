import { createAsyncRouter } from '../async-router.js';
import { postgresDB } from '../database.js';
import { requireAuth } from '../middleware/auth.js';

const router = createAsyncRouter();

router.use(requireAuth);

router.get('/', async (req, res) => {
  const recurring = await postgresDB.getUserTable('recurring', req.user.id);
  
  const reminders = recurring.map(r => ({
    id: r.id,
    title: r.title,
    amount: r.amount,
    day_of_month: r.day_of_month,
    next_due_date: r.next_due_date,
    due_soon: true
  }));

  res.json({ success: true, recurring, reminders });
});

router.post('/', async (req, res) => {
  const { title, amount, category, frequency = 'monthly', day_of_month = 1, next_due_date } = req.body;
  if (!title || !amount) {
    return res.status(400).json({ success: false, message: 'Title and amount are required' });
  }

  const newRec = await postgresDB.insert('recurring', {
    user_id: req.user.id,
    title,
    amount: Number(amount),
    category: category || 'Bills',
    frequency,
    day_of_month: Number(day_of_month),
    next_due_date: next_due_date || new Date().toISOString().split('T')[0],
    is_active: true
  });

  res.status(201).json({ success: true, recurring: newRec });
});

// 1-Click: Log recurring item directly into expenses
router.post('/:id/log-expense', async (req, res) => {
  const { id } = req.params;
  const recurring = (await postgresDB.getUserTable('recurring', req.user.id)).find(r => r.id === id);
  if (!recurring) return res.status(404).json({ success: false, message: 'Recurring item not found' });

  const expense = await postgresDB.insert('expenses', {
    user_id: req.user.id,
    title: recurring.title,
    amount: recurring.amount,
    category: recurring.category,
    date: new Date().toISOString().split('T')[0],
    payment_method: 'UPI',
    account_type: req.user.account_type === 'business' ? 'business' : 'personal',
    note: `Automated recurring payment for ${recurring.title}`
  });

  res.status(201).json({ success: true, message: 'Recurring expense logged to current month', expense });
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  const deleted = await postgresDB.deleteForUser('recurring', id, req.user.id);
  if (!deleted) return res.status(404).json({ success: false, message: 'Recurring item not found' });
  res.json({ success: true, message: 'Recurring item deleted' });
});

export default router;
