import {
  LayoutDashboard,
  Ticket,
  History,
  Bell,
  UserRound,
  ListOrdered,
  MonitorCog,
  QrCode,
  UsersRound,
  BriefcaseBusiness,
  Layers3,
  PanelTop,
  ChartNoAxesCombined,
  FileDown,
  Settings2,
  MessageSquareText,
  MonitorPlay,
} from 'lucide-react';

export const roleHome = {
  CUSTOMER: '/app/customer/dashboard',
  STAFF: '/app/staff/dashboard',
  ADMIN: '/app/admin/dashboard',
};

export const navigation = {
  CUSTOMER: [
    {
      items: [
        { label: 'Overview', to: '/app/customer/dashboard', icon: LayoutDashboard },
        { label: 'Services', to: '/app/customer/services', icon: Ticket },
        { label: 'Token history', to: '/app/customer/history', icon: History },
        { label: 'Notifications', to: '/app/customer/notifications', icon: Bell },
        { label: 'Profile', to: '/app/customer/profile', icon: UserRound },
      ],
    },
  ],
  STAFF: [
    {
      items: [
        { label: 'Queue workspace', to: '/app/staff/dashboard', icon: ListOrdered },
        { label: 'Scan QR', to: '/app/staff/scan', icon: QrCode },
        { label: 'My counters', to: '/app/staff/counters', icon: MonitorCog },
        { label: 'Profile', to: '/app/staff/profile', icon: UserRound },
      ],
    },
  ],
  ADMIN: [
    {
      label: 'Workspace',
      items: [
        { label: 'Dashboard', to: '/app/admin/dashboard', icon: LayoutDashboard },
        { label: 'Live queues', to: '/app/admin/queues', icon: ListOrdered },
        { label: 'Tokens', to: '/app/admin/tokens', icon: Ticket },
      ],
    },
    {
      label: 'Management',
      items: [
        { label: 'Customers', to: '/app/admin/customers', icon: UsersRound },
        { label: 'Staff', to: '/app/admin/staff', icon: BriefcaseBusiness },
        { label: 'Services', to: '/app/admin/services', icon: Layers3 },
        { label: 'Counters', to: '/app/admin/counters', icon: PanelTop },
      ],
    },
    {
      label: 'Insights',
      items: [
        { label: 'Analytics', to: '/app/admin/analytics', icon: ChartNoAxesCombined },
        { label: 'Feedback', to: '/app/admin/feedback', icon: MessageSquareText },
        { label: 'Reports', to: '/app/admin/reports', icon: FileDown },
        { label: 'Display board', to: '/queue-display', icon: MonitorPlay },
        { label: 'Settings', to: '/app/admin/settings', icon: Settings2 },
      ],
    },
  ],
};

export const pageTitles = {
  '/app/customer/dashboard': ['Overview', 'Your service, without the waiting room.'],
  '/app/customer/services': ['Services', 'Choose a service and generate your digital token.'],
  '/app/customer/history': ['Token history', 'Every token you have generated, in one place.'],
  '/app/customer/notifications': ['Notifications', 'Live updates about your tokens and queues.'],
  '/app/customer/profile': ['Profile', 'Manage your personal details and password.'],
  '/app/staff/dashboard': ['Queue workspace', 'Serve the queue from your assigned counter.'],
  '/app/staff/scan': ['Scan QR', 'Verify customer QR tokens at your assigned counter.'],
  '/app/staff/counters': ['My counters', 'Open, close and inspect your assigned counters.'],
  '/app/staff/profile': ['Profile', 'Manage your account details and password.'],
  '/app/admin/dashboard': ['Dashboard', 'A live view of today’s operations.'],
  '/app/admin/customers': ['Customers', 'Manage customer accounts and their activity.'],
  '/app/admin/staff': ['Staff', 'Manage staff accounts and counter assignments.'],
  '/app/admin/services': ['Services', 'Configure the services available to customers.'],
  '/app/admin/counters': ['Counters', 'Manage service points and staff assignments.'],
  '/app/admin/queues': ['Live queues', 'Monitor and control today’s service queues.'],
  '/app/admin/tokens': ['Tokens', 'Search, inspect and manage token activity.'],
  '/app/admin/analytics': ['Analytics', 'Understand demand, service times and outcomes.'],
  '/app/admin/feedback': ['Feedback', 'Review customer ratings and comments after service.'],
  '/app/admin/reports': ['Reports', 'Export reliable operational data as CSV.'],
  '/app/admin/settings': ['Settings', 'Configure QueueEase behaviour and branding.'],
};
