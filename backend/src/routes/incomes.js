import { createAsyncRouter } from '../async-router.js';
import { postgresDB } from '../database.js';
import { requireAuth } from '../middleware/auth.js';

const router = createAsyncRouter();

router.use(requireAuth);

router.get('/', async (req, res) => {
  const incomes = await postgresDB.getUserTable('incomes', req.user.id);
  incomes.sort((a, b) => new Date(b.date || b.created_at) - new Date(a.date || a.created_at));
  res.json({ success: true, incomes });
});

router.post('/', async (req, res) => {
  const { source, amount, date, account_type, note } = req.body;
  if (!source || !amount || Number(amount) <= 0) {
    return res.status(400).json({ success: false, message: 'Valid source and positive amount required' });
  }

  const newIncome = await postgresDB.insert('incomes', {
    user_id: req.user.id,
    source,
    amount: Number(amount),
    date: date || new Date().toISOString().split('T')[0],
    account_type: req.user.account_type === 'business' ? (account_type || 'business') : 'personal',
    note: note || ''
  });

  res.status(201).json({ success: true, income: newIncome });
});

router.put('/:id', async (req, res) => {
  const updates = { ...req.body };
  if (updates.amount !== undefined) {
    if (!Number.isFinite(Number(updates.amount)) || Number(updates.amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Income amount must be positive.' });
    }
    updates.amount = Number(updates.amount);
  }
  const updated = await postgresDB.updateForUser('incomes', req.params.id, req.user.id, updates);
  if (!updated) return res.status(404).json({ success: false, message: 'Income not found' });
  res.json({ success: true, income: updated });
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  const deleted = await postgresDB.deleteForUser('incomes', id, req.user.id);
  if (!deleted) return res.status(404).json({ success: false, message: 'Income not found' });
  res.json({ success: true, message: 'Income deleted' });
});

export default router;
