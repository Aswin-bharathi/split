export type SplitMethod = 'equal' | 'quantity' | 'percentage' | 'exact' | 'weighted' | 'itemized';

export type Category =
  | 'Food'
  | 'Milk'
  | 'Eggs'
  | (string & {});

export type MemberRole = 'admin' | 'member';

export const ADMIN_USER_ID = 'admin';

export type Member = {
  id: string;
  name: string;
  email: string;
  avatar: string;
  joinedAt: string;
  role?: MemberRole;
  upiId?: string;
};

export type Group = {
  id: string;
  name: string;
  description: string;
  members: string[];
  adminIds?: string[];
  lockedPeriods?: string[];
  awayMemberIds?: string[];
  budgetLimit?: number;
};

export type ParticipantInput = {
  memberId: string;
  quantity?: number;
  percentage?: number;
  exactAmount?: number;
  weight?: number;
};

export type ExpenseItem = {
  title: string;
  amount: number;
  participants: ParticipantShare[];
};

export type PayerShare = {
  memberId: string;
  amount: number;
};

export type Expense = {
  id: string;
  groupId: string;
  title: string;
  description?: string;
  amount: number;
  date: string;
  category: Category;
  paidBy: string;
  paidByShares?: PayerShare[];
  createdBy?: string;
  splitMethod: SplitMethod;
  notes?: string;
  receiptUrl?: string;
  items?: ExpenseItem[];
  participants: ParticipantShare[];
  createdAt: string;
  updatedAt: string;
};

export type ParticipantShare = {
  memberId: string;
  share: number;
  input?: ParticipantInput;
};

export type Balance = {
  memberId: string;
  paid: number;
  consumed: number;
  balance: number;
};

export type Settlement = {
  from: string;
  to: string;
  amount: number;
  status?: 'pending' | 'settled' | 'partial';
  periodKey?: string;
};

export type SettlementRecord = {
  id?: string;
  groupId: string;
  from: string;
  to: string;
  amount: number;
  periodKey: string;
  status: 'partial' | 'settled';
  createdAt?: string;
};

export type ActivityLog = {
  id: string;
  groupId?: string;
  userId: string;
  action: string;
  entity: string;
  timestamp: string;
};

export type Notification = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};
