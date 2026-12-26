

export interface AdminHeaderAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}

export interface AdminHeaderRefresh {
  onRefresh: () => void;
  loading?: boolean;
  note?: string;
  label?: string;
  action?: AdminHeaderAction;
}

export interface AdminSection {
  href: string;
  menu: string;
  title?: string;
  description?: string;
}

export interface AdminNotifications {
  waitingRegistrations: number;
  waitingPlanRequests: number;
  trialsEndingSoon: number;
  refusedToday: number;
}
