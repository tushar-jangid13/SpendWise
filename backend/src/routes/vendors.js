import { createAsyncRouter } from '../async-router.js';
import { postgresDB } from '../database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = createAsyncRouter();

router.use(requireAuth);

router.get('/', async (req, res) => {
  const [vendors, expenses] = await Promise.all([postgresDB.getUserTable('vendors', req.user.id), postgresDB.getUserTable('expenses', req.user.id)]);

  // Calculate GST breakdown
  const gstBreakdown = {
    '5%': 0,
    '12%': 0,
    '18%': 0,
    '28%': 0,
    totalGST: 0
  };

  expenses.forEach(e => {
    const rate = Number(e.gst_rate || 0);
    const amount = Number(e.amount || 0);
    if (rate > 0) {
      const gstAmount = Math.round((amount * rate) / (100 + rate));
      if (rate === 5) gstBreakdown['5%'] += gstAmount;
      else if (rate === 12) gstBreakdown['12%'] += gstAmount;
      else if (rate === 18) gstBreakdown['18%'] += gstAmount;
      else if (rate === 28) gstBreakdown['28%'] += gstAmount;
      gstBreakdown.totalGST += gstAmount;
    }
  });

  const totalDue = vendors
    .filter(v => v.status === 'due' || v.status === 'overdue')
    .reduce((sum, v) => sum + Number(v.amount || 0), 0);

  res.json({
    success: true,
    vendors,
    totalDue,
    gstBreakdown
  });
});

router.post('/', async (req, res) => {
  const { vendor_name, invoice_no, amount, due_date, status = 'due', gst_rate = 18, category = 'Office & Supplies', notes } = req.body;
  
  if (!vendor_name || !invoice_no || !amount) {
    return res.status(400).json({ success: false, message: 'Vendor name, invoice #, and amount are required' });
  }

  const newVendor = await postgresDB.insert('vendors', {
    user_id: req.user.id,
    vendor_name,
    invoice_no,
    amount: Number(amount),
    due_date: due_date || new Date().toISOString().split('T')[0],
    status,
    gst_rate: Number(gst_rate),
    category,
    notes: notes || ''
  });

  res.status(201).json({ success: true, vendor: newVendor });
});

router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const updated = await postgresDB.updateForUser('vendors', id, req.user.id, req.body);
  if (!updated) return res.status(404).json({ success: false, message: 'Vendor invoice not found' });
  res.json({ success: true, vendor: updated });
});

// Delete invoice requires Owner role
router.delete('/:id', requireRole(['owner']), async (req, res) => {
  const { id } = req.params;
  const deleted = await postgresDB.deleteForUser('vendors', id, req.user.id);
  if (!deleted) return res.status(404).json({ success: false, message: 'Vendor invoice not found' });
  res.json({ success: true, message: 'Invoice deleted successfully' });
});

export default router;
