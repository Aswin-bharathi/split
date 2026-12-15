import { Router } from 'express';
import { randomUUID } from 'crypto';
import { Member } from '../models/Member.js';
import { Group } from '../models/Group.js';
import { Expense } from '../models/Expense.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Notification } from '../models/Notification.js';
import { Category } from '../models/Category.js';
import { SettlementRecord } from '../models/SettlementRecord.js';
import { requireAuth, requireAdmin, getSessionUserId } from '../middleware/auth.js';
import { hashPassword } from '../lib/auth.js';
import { nameToUsername } from '../lib/username.js';

export const apiRouter = Router();

const now = () => new Date().toISOString();

type GroupAccessShape = {
  members?: string[];
  adminIds?: string[];
};

async function isSuperAdminUser(userId: string): Promise<boolean> {
  const member = await Member.findOne({ id: userId }).lean();
  return member?.role === 'admin';
}

function isMemberOfGroup(userId: string, group: GroupAccessShape | null | undefined): boolean {
  if (!group) return false;
  return (group.members ?? []).includes(userId) || (group.adminIds ?? []).includes(userId);
}

async function canAccessGroup(userId: string, groupId: string): Promise<boolean> {
  if (await isSuperAdminUser(userId)) return true;
  const group = await Group.findOne({ id: groupId }).lean();
  return isMemberOfGroup(userId, group);
}

async function canAdminGroup(userId: string, groupId: string): Promise<boolean> {
  if (await isSuperAdminUser(userId)) return true;
  const group = await Group.findOne({ id: groupId }).lean();
  return Boolean(group && (group.adminIds ?? []).includes(userId));
}

async function canAdminTargetMember(actorUserId: string, targetMemberId: string): Promise<boolean> {
  if (await isSuperAdminUser(actorUserId)) return true;
  const managedGroup = await Group.findOne({
    adminIds: actorUserId,
    $or: [{ members: targetMemberId }, { adminIds: targetMemberId }]
  }).lean();
  return Boolean(managedGroup);
}

function isDateLocked(lockedPeriods: string[] | undefined, dateStr: string): boolean {
  if (!lockedPeriods || lockedPeriods.length === 0 || !dateStr) return false;
  return lockedPeriods.some((key) => {
    const [, start, end] = key.split(':');
    return Boolean(start && end && dateStr >= start && dateStr <= end);
  });
}

function isPeriodLocked(lockedPeriods: string[] | undefined, periodKey: string): boolean {
  if (!lockedPeriods || lockedPeriods.length === 0 || !periodKey) return false;
  if (lockedPeriods.includes(periodKey)) return true;
  const [, start, end] = periodKey.split(':');
  return Boolean((start && isDateLocked(lockedPeriods, start)) || (end && isDateLocked(lockedPeriods, end)));
}

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

apiRouter.get('/bootstrap', requireAuth, async (req, res) => {
  try {
    const currentUserId = getSessionUserId(req)!;
    const [members, groups, expenses, activityLogs, notifications, categories, settlementRecords] = await Promise.all([
      Member.find().lean(),
      Group.find().lean(),
      Expense.find().sort({ date: -1 }).lean(),
      ActivityLog.find().sort({ timestamp: -1 }).limit(100).lean(),
      Notification.find().sort({ createdAt: -1 }).limit(100).lean(),
      Category.find().lean(),
      SettlementRecord.find().lean()
    ]);

    const currentMember = members.find((m) => m.id === currentUserId);
    const superAdmin = currentMember?.role === 'admin';

    const visibleGroups = superAdmin
      ? groups
      : groups.filter((group) => isMemberOfGroup(currentUserId, group));
    const visibleGroupIds = new Set(visibleGroups.map((group) => group.id));
    const visibleMemberIds = new Set<string>([currentUserId]);
    for (const group of visibleGroups) {
      for (const id of group.members ?? []) visibleMemberIds.add(id);
      for (const id of group.adminIds ?? []) visibleMemberIds.add(id);
    }

    const visibleMembers = superAdmin
      ? members
      : members.filter((member) => visibleMemberIds.has(member.id));
    const visibleExpenses = superAdmin
      ? expenses
      : expenses.filter((expense) => visibleGroupIds.has(expense.groupId));
    const visibleActivityLogs = superAdmin
      ? activityLogs
      : activityLogs.filter((log) => !log.groupId || visibleGroupIds.has(log.groupId));
    const visibleNotifications = superAdmin
      ? notifications
      : notifications.filter((notification) => !notification.groupId || visibleGroupIds.has(notification.groupId));
    const visibleSettlementRecords = superAdmin
      ? settlementRecords
      : settlementRecords.filter((record) => visibleGroupIds.has(record.groupId));

    const settledSettlementKeys = visibleSettlementRecords
      .filter((record) => record.status === 'settled' && record.periodKey)
      .map((record) => `${record.periodKey}:${record.from}-${record.to}`);

    const partialSettlements = visibleSettlementRecords
      .filter((record) => record.status === 'partial' && record.periodKey)
      .map((record) => ({ from: record.from, to: record.to, amount: record.amount, periodKey: record.periodKey! }));
    const scopedSettlementRecords = visibleSettlementRecords
      .filter((record) => record.periodKey)
      .map((record) => ({
        id: record.id,
        from: record.from,
        to: record.to,
        amount: record.amount,
        groupId: record.groupId,
        periodKey: record.periodKey!,
        status: record.status,
        createdAt: record.createdAt
      }));

    const expenseCategories = categories.filter((c) => c.type === 'expense').map((c) => c.name);
    const incomeCategories = categories.filter((c) => c.type === 'income').map((c) => c.name);

    const safeMembers = visibleMembers.map(({ passwordHash: _, ...member }) => member);

    res.json({
      currentUserId,
      activeGroupId: visibleGroups[0]?.id ?? '',
      members: safeMembers,
      groups: visibleGroups,
      expenses: visibleExpenses,
      settledSettlementKeys,
      partialSettlements,
      settlementRecords: scopedSettlementRecords,
      activityLogs: visibleActivityLogs,
      notifications: visibleNotifications,
      expenseCategories,
      incomeCategories
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to load data' });
  }
});

apiRouter.post('/members', requireAuth, async (req, res) => {
  try {
    const { name, email, groupId, password, upiId } = req.body as {
      name: string;
      email?: string;
      groupId: string;
      password: string;
      upiId?: string;
    };
    const currentUserId = getSessionUserId(req)!;
    if (!groupId || !(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Admin access for this group is required.' });
      return;
    }
    if (!password || password.length < 4) {
      res.status(400).json({ error: 'Password is required (min 4 characters).' });
      return;
    }
    const username = nameToUsername(name);
    if (!username) {
      res.status(400).json({ error: 'Invalid member name.' });
      return;
    }
    const existing = await Member.findOne({ username }).lean();
    if (existing) {
      res.status(400).json({ error: 'A member with this name already exists.' });
      return;
    }
    const passwordHash = await hashPassword(password);
    const member = {
      id: username,
      username,
      name,
      email: email || `${username}@splitnest.app`,
      avatar: name.charAt(0).toUpperCase(),
      joinedAt: now(),
      role: 'member' as const,
      upiId: (upiId ?? '').trim(),
      passwordHash
    };
    await Member.create(member);
    await Group.updateOne({ id: groupId }, { $addToSet: { members: member.id } });
    const { passwordHash: _, ...safeMember } = member;
    const log = {
      id: randomUUID(),
      groupId,
      userId: getSessionUserId(req)!,
      action: `added member ${member.name}`,
      entity: 'member',
      timestamp: now()
    };
    await ActivityLog.create(log);
    res.status(201).json({ member: safeMember, log });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to add member' });
  }
});

apiRouter.patch('/members/:memberId/upi', requireAuth, async (req, res) => {
  try {
    const memberId = String(req.params.memberId);
    const currentUserId = getSessionUserId(req)!;
    if (!(await canAdminTargetMember(currentUserId, memberId))) {
      res.status(403).json({ error: 'Admin access for this member is required.' });
      return;
    }
    const upiId = String((req.body as { upiId?: string }).upiId ?? '').trim();
    const updated = await Member.findOneAndUpdate(
      { id: memberId },
      { $set: { upiId } },
      { new: true }
    ).lean();
    if (!updated) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    const { passwordHash: _, ...safeMember } = updated;
    res.json({ member: safeMember });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update UPI ID' });
  }
});

apiRouter.patch('/members/:memberId/password', requireAuth, async (req, res) => {
  try {
    const memberId = String(req.params.memberId);
    const currentUserId = getSessionUserId(req)!;
    if (currentUserId !== memberId && !(await canAdminTargetMember(currentUserId, memberId))) {
      res.status(403).json({ error: 'Only admin or the member can update this password.' });
      return;
    }
    const password = String((req.body as { password?: string }).password ?? '').trim();
    if (!password || password.length < 4) {
      res.status(400).json({ error: 'Password must be at least 4 characters.' });
      return;
    }
    const passwordHash = await hashPassword(password);
    const updated = await Member.findOneAndUpdate(
      { id: memberId },
      { $set: { passwordHash } },
      { new: true }
    ).lean();
    if (!updated) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update password' });
  }
});

apiRouter.delete('/members/:memberId', requireAuth, async (req, res) => {
  try {
    const memberId = String(req.params.memberId);
    const { groupId } = req.body as { groupId: string };
    const currentUserId = getSessionUserId(req)!;
    if (!groupId || !(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Admin access for this group is required.' });
      return;
    }

    const member = await Member.findOne({ id: memberId }).lean();
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    if (member.role === 'admin') {
      res.status(400).json({ error: 'Cannot remove the super admin account.' });
      return;
    }

    await Group.updateOne({ id: groupId }, { $pull: { members: memberId, adminIds: memberId } });
    const remainingGroups = await Group.countDocuments({
      $or: [{ members: memberId }, { adminIds: memberId }]
    });
    if (remainingGroups === 0) {
      await Member.deleteOne({ id: memberId });
    }

    const log = {
      id: randomUUID(),
      groupId,
      userId: getSessionUserId(req)!,
      action: `removed member ${member.name}`,
      entity: 'member',
      timestamp: now()
    };
    await ActivityLog.create(log);
    res.json({ ok: true, log });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to remove member' });
  }
});

apiRouter.post('/expenses', requireAuth, async (req, res) => {
  try {
    const draft = req.body;
    const currentUserId = getSessionUserId(req)!;
    if (!draft.groupId || !(await canAccessGroup(currentUserId, draft.groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: draft.groupId }).lean();
    if (isDateLocked(group?.lockedPeriods, draft.date)) {
      res.status(403).json({ error: 'This period is locked by Admin. Unlock it first to add expenses.' });
      return;
    }
    const expense = {
      id: randomUUID(),
      groupId: draft.groupId,
      title: draft.title,
      description: draft.description,
      amount: draft.amount,
      date: draft.date,
      category: draft.category,
      paidBy: draft.paidBy,
      paidByShares: Array.isArray(draft.paidByShares) && draft.paidByShares.length > 0 ? draft.paidByShares : undefined,
      createdBy: currentUserId,
      splitMethod: draft.splitMethod,
      notes: draft.notes,
      items: Array.isArray(draft.items) ? draft.items : undefined,
      participants: draft.participants,
      createdAt: now(),
      updatedAt: now()
    };
    await Expense.create(expense);
    const log = {
      id: randomUUID(),
      groupId: draft.groupId,
      userId: currentUserId,
      action: `added ${expense.title} ₹${expense.amount}`,
      entity: 'expense',
      timestamp: now()
    };
    const notification = {
      id: randomUUID(),
      groupId: draft.groupId,
      title: 'New expense added',
      body: `${expense.title} was added for ₹${expense.amount}.`,
      createdAt: now(),
      read: false
    };
    await ActivityLog.create(log);
    await Notification.create(notification);
    res.status(201).json({ expense, log, notification });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create expense' });
  }
});

apiRouter.put('/expenses/:expenseId', requireAuth, async (req, res) => {
  try {
    const expenseId = String(req.params.expenseId);
    const draft = req.body;
    const currentUserId = getSessionUserId(req)!;
    const existing = await Expense.findOne({ id: expenseId }).lean();
    if (!existing) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    if (!(await canAccessGroup(currentUserId, existing.groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: existing.groupId }).lean();
    if (isDateLocked(group?.lockedPeriods, existing.date) || isDateLocked(group?.lockedPeriods, draft.date)) {
      res.status(403).json({ error: 'This period is locked by Admin. Unlock it first to edit expenses.' });
      return;
    }
    const updated = await Expense.findOneAndUpdate(
      { id: expenseId },
      {
        title: draft.title,
        description: draft.description,
        amount: draft.amount,
        date: draft.date,
        category: draft.category,
        paidBy: draft.paidBy,
        paidByShares: Array.isArray(draft.paidByShares) && draft.paidByShares.length > 0 ? draft.paidByShares : undefined,
        splitMethod: draft.splitMethod,
        notes: draft.notes,
        items: Array.isArray(draft.items) ? draft.items : undefined,
        participants: draft.participants,
        updatedAt: now()
      },
      { new: true }
    ).lean();
    const log = {
      id: randomUUID(),
      groupId: draft.groupId,
      userId: currentUserId,
      action: `edited ${draft.title} ₹${draft.amount}`,
      entity: 'expense',
      timestamp: now()
    };
    const notification = {
      id: randomUUID(),
      groupId: draft.groupId,
      title: 'Expense updated',
      body: `${draft.title} was updated.`,
      createdAt: now(),
      read: false
    };
    await ActivityLog.create(log);
    await Notification.create(notification);
    res.json({ expense: updated, log, notification });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update expense' });
  }
});

apiRouter.post('/expenses/:expenseId/duplicate', requireAuth, async (req, res) => {
  try {
    const currentUserId = getSessionUserId(req)!;
    const source = await Expense.findOne({ id: String(req.params.expenseId) }).lean();
    if (!source) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    if (!(await canAccessGroup(currentUserId, source.groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: source.groupId }).lean();
    if (isDateLocked(group?.lockedPeriods, source.date)) {
      res.status(403).json({ error: 'This period is locked by Admin.' });
      return;
    }
    const duplicate = {
      ...source,
      _id: undefined,
      id: randomUUID(),
      title: `${source.title} copy`,
      createdBy: currentUserId,
      createdAt: now(),
      updatedAt: now()
    };
    await Expense.create(duplicate);
    res.status(201).json({ expense: duplicate });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to duplicate expense' });
  }
});

apiRouter.delete('/expenses/:expenseId', requireAuth, async (req, res) => {
  try {
    const currentUserId = getSessionUserId(req)!;
    const existing = await Expense.findOne({ id: String(req.params.expenseId) }).lean();
    if (!existing) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    if (!(await canAccessGroup(currentUserId, existing.groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: existing.groupId }).lean();
    if (isDateLocked(group?.lockedPeriods, existing.date)) {
      res.status(403).json({ error: 'This period is locked by Admin. Unlock it first to delete expenses.' });
      return;
    }
    await Expense.deleteOne({ id: String(req.params.expenseId) });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
});

apiRouter.post('/expenses/restore', requireAuth, async (req, res) => {
  try {
    const expense = req.body;
    const currentUserId = getSessionUserId(req)!;
    if (!expense?.groupId || !(await canAccessGroup(currentUserId, expense.groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: expense.groupId }).lean();
    if (isDateLocked(group?.lockedPeriods, expense.date)) {
      res.status(403).json({ error: 'This period is locked by Admin.' });
      return;
    }
    const restored = {
      ...expense,
      _id: undefined,
      id: expense.id || randomUUID(),
      updatedAt: now()
    };
    await Expense.create(restored);
    res.status(201).json({ expense: restored });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to restore expense' });
  }
});

apiRouter.post('/settlements/settle', requireAuth, async (req, res) => {
  try {
    const { groupId, from, to, amount, periodKey } = req.body;
    if (!periodKey) {
      res.status(400).json({ error: 'Settlement period is required.' });
      return;
    }
    if (!amount || amount <= 0) {
      res.status(400).json({ error: 'Settlement amount is required.' });
      return;
    }
    const currentUserId = getSessionUserId(req)!;
    if (!groupId || !(await canAccessGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: groupId }).lean();
    if (isPeriodLocked(group?.lockedPeriods, periodKey)) {
      res.status(403).json({ error: 'This period is locked by Admin.' });
      return;
    }
    if (currentUserId !== from && !(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Only the payer or Admin can record this settlement.' });
      return;
    }
    const record = {
      id: randomUUID(),
      groupId,
      from,
      to,
      amount,
      status: 'settled' as const,
      periodKey,
      createdAt: now()
    };
    await SettlementRecord.create(record);
    const log = {
      id: randomUUID(),
      groupId,
      userId: currentUserId,
      action: `settled ₹${amount} from ${from} to ${to} for ${periodKey}`,
      entity: 'settlement',
      timestamp: now()
    };
    const notification = {
      id: randomUUID(),
      groupId,
      title: 'Settlement completed',
      body: 'The balance has been marked settled.',
      createdAt: now(),
      read: false
    };
    await ActivityLog.create(log);
    await Notification.create(notification);
    res.json({
      settledKey: `${periodKey}:${from}-${to}`,
      record: { id: record.id, groupId, from, to, amount, periodKey, status: 'settled' as const, createdAt: record.createdAt },
      log,
      notification
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to settle' });
  }
});

apiRouter.post('/settlements/partial', requireAuth, async (req, res) => {
  try {
    const { groupId, from, to, amount, periodKey } = req.body;
    if (!periodKey) {
      res.status(400).json({ error: 'Settlement period is required.' });
      return;
    }
    const currentUserId = getSessionUserId(req)!;
    if (!groupId || !(await canAccessGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Access denied for this group.' });
      return;
    }
    const group = await Group.findOne({ id: groupId }).lean();
    if (isPeriodLocked(group?.lockedPeriods, periodKey)) {
      res.status(403).json({ error: 'This period is locked by Admin.' });
      return;
    }
    if (currentUserId !== from && !(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Only the payer or Admin can record this settlement.' });
      return;
    }
    const record = {
      id: randomUUID(),
      groupId,
      from,
      to,
      amount,
      status: 'partial' as const,
      periodKey,
      createdAt: now()
    };
    await SettlementRecord.create(record);
    const log = {
      id: randomUUID(),
      groupId,
      userId: currentUserId,
      action: `recorded partial settlement ₹${amount} from ${from} to ${to} for ${periodKey}`,
      entity: 'settlement',
      timestamp: now()
    };
    const notification = {
      id: randomUUID(),
      groupId,
      title: 'Partial settlement',
      body: `A partial settlement of ₹${amount} was recorded.`,
      createdAt: now(),
      read: false
    };
    await ActivityLog.create(log);
    await Notification.create(notification);
    res.json({
      partial: { id: record.id, groupId, from, to, amount, periodKey, status: 'partial' as const, createdAt: record.createdAt },
      log,
      notification
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to record partial settlement' });
  }
});

apiRouter.delete('/settlements/:recordId', requireAuth, async (req, res) => {
  try {
    const recordId = String(req.params.recordId);
    const currentUserId = getSessionUserId(req)!;
    const existing = await SettlementRecord.findOne({ id: recordId }).lean();
    if (!existing) {
      res.status(404).json({ error: 'Settlement record not found' });
      return;
    }
    if (!(await canAdminGroup(currentUserId, existing.groupId))) {
      res.status(403).json({ error: 'Admin access for this group is required.' });
      return;
    }
    const group = await Group.findOne({ id: existing.groupId }).lean();
    if (isPeriodLocked(group?.lockedPeriods, existing.periodKey ?? '')) {
      res.status(403).json({ error: 'This period is locked by Admin. Unlock it first to undo settlements.' });
      return;
    }
    await SettlementRecord.deleteOne({ id: recordId });
    const log = {
      id: randomUUID(),
      groupId: existing.groupId,
      userId: currentUserId,
      action: `undid ${existing.status} settlement ₹${existing.amount} from ${existing.from} to ${existing.to} for ${existing.periodKey}`,
      entity: 'settlement',
      timestamp: now()
    };
    const notification = {
      id: randomUUID(),
      groupId: existing.groupId,
      title: 'Settlement undone',
      body: `A ${existing.status} settlement of ₹${existing.amount} was undone.`,
      createdAt: now(),
      read: false
    };
    await ActivityLog.create(log);
    await Notification.create(notification);
    res.json({ ok: true, deletedId: recordId, log, notification });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to undo settlement' });
  }
});

apiRouter.post('/categories', requireAuth, async (req, res) => {
  try {
    const { name, type = 'expense' } = req.body as { name: string; type?: 'expense' | 'income' };
    const existing = await Category.findOne({ name }).lean();
    if (existing) {
      res.json({ category: existing });
      return;
    }
    const category = { id: randomUUID(), name, type };
    await Category.create(category);
    res.status(201).json({ category });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to add category' });
  }
});

apiRouter.patch('/categories/:name', requireAuth, async (req, res) => {
  try {
    const oldName = decodeURIComponent(String(req.params.name)).trim();
    const newName = String((req.body as { name?: string }).name ?? '').trim();
    if (!oldName || !newName) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    if (oldName !== newName) {
      const duplicate = await Category.findOne({ name: newName }).lean();
      if (duplicate) {
        res.status(400).json({ error: 'A category with this name already exists.' });
        return;
      }
    }
    const updated = await Category.findOneAndUpdate(
      { name: oldName, type: 'expense' },
      { $set: { name: newName } },
      { new: true }
    ).lean();
    if (!updated) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    await Expense.updateMany({ category: oldName }, { $set: { category: newName } });
    res.json({ category: updated, oldName, newName });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update category' });
  }
});

apiRouter.delete('/categories/:name', requireAuth, async (req, res) => {
  try {
    const name = decodeURIComponent(String(req.params.name)).trim();
    const deleted = await Category.deleteOne({ name, type: 'expense' });
    if (deleted.deletedCount === 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ ok: true, name });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete category' });
  }
});

apiRouter.post('/groups', requireAdmin, async (req, res) => {
  try {
    const { name, description = '', budgetLimit = 5000 } = req.body as {
      name?: string;
      description?: string;
      budgetLimit?: number;
    };
    const trimmedName = String(name ?? '').trim();
    if (!trimmedName) {
      res.status(400).json({ error: 'Room name is required.' });
      return;
    }
    const group = {
      id: randomUUID(),
      name: trimmedName,
      description: String(description ?? '').trim(),
      members: [] as string[],
      adminIds: [] as string[],
      budgetLimit: Number(budgetLimit) > 0 ? Number(budgetLimit) : 5000
    };
    await Group.create(group);
    const log = {
      id: randomUUID(),
      groupId: group.id,
      userId: getSessionUserId(req)!,
      action: `created room ${group.name}`,
      entity: 'group',
      timestamp: now()
    };
    await ActivityLog.create(log);
    res.status(201).json({ group, log });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create room' });
  }
});

apiRouter.patch('/groups/:groupId/admins', requireAdmin, async (req, res) => {
  try {
    const groupId = String(req.params.groupId);
    const { memberId, isRoomAdmin } = req.body as { memberId?: string; isRoomAdmin?: boolean };
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }
    const group = await Group.findOne({ id: groupId }).lean();
    if (!group) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (isRoomAdmin && !(group.members ?? []).includes(memberId)) {
      res.status(400).json({ error: 'Member must belong to this room first.' });
      return;
    }
    const update = isRoomAdmin
      ? { $addToSet: { adminIds: memberId } }
      : { $pull: { adminIds: memberId } };
    const updatedGroup = await Group.findOneAndUpdate({ id: groupId }, update, { new: true }).lean();
    const member = await Member.findOne({ id: memberId }).lean();
    const log = {
      id: randomUUID(),
      groupId,
      userId: getSessionUserId(req)!,
      action: `${isRoomAdmin ? 'assigned' : 'removed'} ${member?.name ?? memberId} as room admin`,
      entity: 'group',
      timestamp: now()
    };
    await ActivityLog.create(log);
    res.json({ group: updatedGroup, log });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update room admin' });
  }
});

apiRouter.patch('/groups/:groupId/lock', requireAuth, async (req, res) => {
  try {
    const groupId = String(req.params.groupId);
    const currentUserId = getSessionUserId(req)!;
    if (!(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Admin access for this group is required.' });
      return;
    }
    const { periodKey, locked } = req.body as { periodKey?: string; locked?: boolean };
    if (!periodKey) {
      res.status(400).json({ error: 'Period key is required.' });
      return;
    }
    const update = locked
      ? { $addToSet: { lockedPeriods: periodKey } }
      : { $pull: { lockedPeriods: periodKey } };
    const group = await Group.findOneAndUpdate({ id: groupId }, update, { new: true }).lean();
    const log = {
      id: randomUUID(),
      groupId,
      userId: currentUserId,
      action: `${locked ? 'locked' : 'unlocked'} period ${periodKey}`,
      entity: 'group',
      timestamp: now()
    };
    await ActivityLog.create(log);
    res.json({ group, log });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update period lock' });
  }
});

apiRouter.patch('/groups/:groupId/away', requireAuth, async (req, res) => {
  try {
    const groupId = String(req.params.groupId);
    const currentUserId = getSessionUserId(req)!;
    if (!(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Admin access for this group is required.' });
      return;
    }
    const { memberId, away } = req.body as { memberId?: string; away?: boolean };
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }
    const update = away
      ? { $addToSet: { awayMemberIds: memberId } }
      : { $pull: { awayMemberIds: memberId } };
    const group = await Group.findOneAndUpdate({ id: groupId }, update, { new: true }).lean();
    const member = await Member.findOne({ id: memberId }).lean();
    const log = {
      id: randomUUID(),
      groupId,
      userId: currentUserId,
      action: `marked ${member?.name ?? memberId} as ${away ? 'away' : 'active'}`,
      entity: 'member',
      timestamp: now()
    };
    await ActivityLog.create(log);
    res.json({ group, log });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update away status' });
  }
});

apiRouter.patch('/groups/:groupId/budget', requireAuth, async (req, res) => {
  try {
    const groupId = String(req.params.groupId);
    const currentUserId = getSessionUserId(req)!;
    if (!(await canAdminGroup(currentUserId, groupId))) {
      res.status(403).json({ error: 'Admin access for this group is required.' });
      return;
    }
    const { budgetLimit } = req.body as { budgetLimit: number };
    const group = await Group.findOneAndUpdate({ id: groupId }, { budgetLimit }, { new: true }).lean();
    res.json({ group });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update budget' });
  }
});

apiRouter.patch('/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    await Notification.updateOne({ id: req.params.id }, { read: true });
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to mark notification read' });
  }
});

const stripMongoMeta = <T extends Record<string, unknown>>(docs: T[]) =>
  docs.map(({ _id, __v, ...rest }) => rest);

apiRouter.get('/backup', requireAdmin, async (_req, res) => {
  try {
    const [groups, members, expenses, settlementRecords, categories, activityLogs, notifications] =
      await Promise.all([
        Group.find().lean(),
        Member.find().lean(),
        Expense.find().lean(),
        SettlementRecord.find().lean(),
        Category.find().lean(),
        ActivityLog.find().lean(),
        Notification.find().lean()
      ]);

    res.json({
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        groups: stripMongoMeta(groups as Record<string, unknown>[]),
        members: stripMongoMeta(members as Record<string, unknown>[]),
        expenses: stripMongoMeta(expenses as Record<string, unknown>[]),
        settlementRecords: stripMongoMeta(settlementRecords as Record<string, unknown>[]),
        categories: stripMongoMeta(categories as Record<string, unknown>[]),
        activityLogs: stripMongoMeta(activityLogs as Record<string, unknown>[]),
        notifications: stripMongoMeta(notifications as Record<string, unknown>[])
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to export backup' });
  }
});

apiRouter.post('/restore', requireAdmin, async (req, res) => {
  try {
    const payload = req.body as {
      version?: number;
      data?: {
        groups?: unknown[];
        members?: unknown[];
        expenses?: unknown[];
        settlementRecords?: unknown[];
        categories?: unknown[];
        activityLogs?: unknown[];
        notifications?: unknown[];
      };
    };

    const data = payload?.data;
    if (
      !data ||
      !Array.isArray(data.groups) ||
      !Array.isArray(data.members) ||
      !Array.isArray(data.expenses) ||
      !Array.isArray(data.settlementRecords) ||
      !Array.isArray(data.categories) ||
      data.groups.length === 0 ||
      data.members.length === 0
    ) {
      res.status(400).json({
        error: 'Invalid backup file. Must contain non-empty groups and members arrays.'
      });
      return;
    }

    await Promise.all([
      Group.deleteMany({}),
      Member.deleteMany({}),
      Expense.deleteMany({}),
      SettlementRecord.deleteMany({}),
      Category.deleteMany({}),
      ActivityLog.deleteMany({}),
      Notification.deleteMany({})
    ]);

    await Promise.all([
      Group.insertMany(data.groups),
      Member.insertMany(data.members),
      data.expenses.length > 0 ? Expense.insertMany(data.expenses) : Promise.resolve(),
      data.settlementRecords.length > 0 ? SettlementRecord.insertMany(data.settlementRecords) : Promise.resolve(),
      data.categories.length > 0 ? Category.insertMany(data.categories) : Promise.resolve(),
      Array.isArray(data.activityLogs) && data.activityLogs.length > 0
        ? ActivityLog.insertMany(data.activityLogs)
        : Promise.resolve(),
      Array.isArray(data.notifications) && data.notifications.length > 0
        ? Notification.insertMany(data.notifications)
        : Promise.resolve()
    ]);

    res.json({
      ok: true,
      counts: {
        groups: data.groups.length,
        members: data.members.length,
        expenses: data.expenses.length,
        settlementRecords: data.settlementRecords.length,
        categories: data.categories.length
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to restore backup' });
  }
});
