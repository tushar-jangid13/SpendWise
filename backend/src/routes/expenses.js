import { createAsyncRouter } from '../async-router.js';
import { postgresDB } from '../database.js';
import { requireAuth } from '../middleware/auth.js';

const router = createAsyncRouter();

// Helper to auto-categorize from title
export function detectCategory(title = '') {
  const lower = title.toLowerCase();
  if (/zomato|swiggy|restaurant|dinner|lunch|breakfast|food|coffee|cafe|starbucks|dominos|pizza|burger|mcdonald|subway|barbeque|bites|tea|chai/i.test(lower)) {
    return 'Food';
  }
  if (/uber|ola|rapido|metro|petrol|fuel|hp|indian oil|bharat petroleum|diesel|cab|taxi|flight|airline|train|irctc|bus|toll|fastag/i.test(lower)) {
    return 'Travel';
  }
  if (/rent|landlord|flat|apartment|brokerage|pg|maintenance/i.test(lower)) {
    return 'Rent';
  }
  if (/bescom|electricity|power|water|wifi|broadband|airtel|jio|vi|recharge|cylinder|gas|bill/i.test(lower)) {
    return 'Bills';
  }
  if (/d-mart|dmart|grocery|supermarket|vegetable|fruit|milk|ration|zepto|blinkit|instamart|nature basket/i.test(lower)) {
    return 'Groceries';
  }
  if (/amazon|flipkart|myntra|zara|h&m|decathlon|jacket|clothes|shirt|shoes|shopping/i.test(lower)) {
    return 'Shopping';
  }
  if (/gym|fitness|cult|protein|workout|creatine/i.test(lower)) {
    return 'Gym (custom)';
  }
  if (/aws|hosting|domain|google cloud|azure|github|software|notion|slack|saas|figma|zoom/i.test(lower)) {
    return 'Software & SaaS';
  }
  if (/stationery|printer|brochure|paper|office|supplies|hardware|traders/i.test(lower)) {
    return 'Office & Supplies';
  }
  return 'General';
}

// Auto-categorize preview (can be called while typing)
router.post('/auto-categorize', requireAuth, (req, res) => {
  const { title } = req.body;
  const suggestedCategory = detectCategory(title);
  res.json({ success: true, suggestedCategory });
});

// GET all expenses with query filters (PROTECTED)
router.get('/', requireAuth, async (req, res) => {
  const { search, category, account_type, payment_method, minAmount, maxAmount } = req.query;
  const userId = req.user.id;
  
  let expenses = await postgresDB.getUserTable('expenses', userId);

  if (search) {
    const s = search.toLowerCase();
    expenses = expenses.filter(e => 
      e.title.toLowerCase().includes(s) || 
      (e.vendor && e.vendor.toLowerCase().includes(s)) ||
      (e.note && e.note.toLowerCase().includes(s))
    );
  }

  if (category && category !== 'All') {
    expenses = expenses.filter(e => e.category === category);
  }

  if (account_type && account_type !== 'all') {
    expenses = expenses.filter(e => e.account_type === account_type);
  }

  if (payment_method && payment_method !== 'All') {
    expenses = expenses.filter(e => e.payment_method === payment_method);
  }

  if (minAmount) {
    expenses = expenses.filter(e => Number(e.amount) >= Number(minAmount));
  }

  if (maxAmount) {
    expenses = expenses.filter(e => Number(e.amount) <= Number(maxAmount));
  }

  // Sort latest first
  expenses.sort((a, b) => new Date(b.date || b.created_at) - new Date(a.date || a.created_at));

  res.json({ success: true, count: expenses.length, expenses });
});

// GET dashboard metrics summary (PROTECTED)
router.get('/summary', requireAuth, async (req, res) => {
  const { account_type } = req.query;
  const userId = req.user.id;
  let [expenses, incomes] = await Promise.all([postgresDB.getUserTable('expenses', userId), postgresDB.getUserTable('incomes', userId)]);

  if (account_type && account_type !== 'all') {
    expenses = expenses.filter(e => e.account_type === account_type);
    incomes = incomes.filter(i => i.account_type === account_type);
  }

  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    return { key, month: date.toLocaleString('en-IN', { month: 'short' }) };
  });
  const currentMonth = months.at(-1).key;
  const currentExpenses = expenses.filter(e => (e.date || '').startsWith(currentMonth));
  const currentIncomes = incomes.filter(i => (i.date || '').startsWith(currentMonth));
  const totalSpent = currentExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalIncome = currentIncomes.reduce((sum, i) => sum + Number(i.amount || 0), 0);
  const leftToSpend = Math.max(0, totalIncome - totalSpent);
  const savingsRate = totalIncome > 0 ? Math.round((leftToSpend / totalIncome) * 100) : 0;
  const spentPercent = totalIncome > 0 ? Math.round((totalSpent / totalIncome) * 100) : 0;

  // Category breakdown
  const categoryMap = {};
  currentExpenses.forEach(e => {
    const cat = e.category || 'Other';
    categoryMap[cat] = (categoryMap[cat] || 0) + Number(e.amount || 0);
  });

  const categoryBreakdown = Object.entries(categoryMap).map(([name, amount]) => ({
    name,
    amount,
    percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0
  })).sort((a, b) => b.amount - a.amount);

  // Month comparison
  const monthlyComparison = months.map(month => ({
    ...month,
    spent: expenses.filter(e => (e.date || '').startsWith(month.key)).reduce((sum, e) => sum + Number(e.amount || 0), 0),
    income: incomes.filter(i => (i.date || '').startsWith(month.key)).reduce((sum, i) => sum + Number(i.amount || 0), 0)
  }));

  const budgetTarget = req.user.account_type === 'business' ? 90000 : 45000;
  const budgetUtilization = Math.min(100, Math.round((totalSpent / budgetTarget) * 100));

  res.json({
    success: true,
    totalSpent,
    totalIncome,
    leftToSpend,
    savingsRate,
    spentPercent,
    budgetTarget,
    budgetUtilization,
    categoryBreakdown,
    monthlyComparison,
    recentTransactions: [...expenses].sort((a, b) => new Date(b.date || b.created_at) - new Date(a.date || a.created_at)).slice(0, 5)
  });
});

// CREATE expense (PROTECTED)
router.post('/', requireAuth, async (req, res) => {
  const { title, amount, category, date, payment_method, account_type, note, vendor, gst_rate, invoice_no } = req.body;
  
  if (!title || !amount || Number(amount) <= 0) {
    return res.status(400).json({ success: false, message: 'Valid title and positive amount are required' });
  }

  const detectedCat = category || detectCategory(title);
  const userAccountType = req.user.account_type === 'business' ? (account_type || 'business') : 'personal';

  const newExpense = await postgresDB.insert('expenses', {
    user_id: req.user.id,
    title,
    amount: Number(amount),
    category: detectedCat,
    date: date || new Date().toISOString().split('T')[0],
    payment_method: payment_method || 'UPI',
    account_type: userAccountType,
    note: note || '',
    vendor: vendor || title.split(' ')[0],
    gst_rate: Number(gst_rate || 0),
    invoice_no: invoice_no || ''
  });

  res.status(201).json({ success: true, expense: newExpense });
});

// UPDATE expense (PROTECTED)
router.put('/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const updates = { ...req.body };
  if (updates.amount) updates.amount = Number(updates.amount);
  if (updates.gst_rate !== undefined) updates.gst_rate = Number(updates.gst_rate);

  const updated = await postgresDB.updateForUser('expenses', id, req.user.id, updates);
  if (!updated) {
    return res.status(404).json({ success: false, message: 'Expense not found' });
  }
  res.json({ success: true, expense: updated });
});

// DELETE expense (PROTECTED)
router.delete('/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const deleted = await postgresDB.deleteForUser('expenses', id, req.user.id);
  if (!deleted) {
    return res.status(404).json({ success: false, message: 'Expense not found' });
  }
  res.json({ success: true, message: 'Expense deleted successfully' });
});

export default router;
