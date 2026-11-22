export const APP_NAME = 'Yper';

export const NAV = [
  { to: '/home', labelKey: 'nav.home', icon: 'home' },
  { labelKey: 'nav.modules.muscle', items: [
    { to: '/workouts', labelKey: 'nav.workouts', icon: 'fitness_center' },
    { to: '/exercises', labelKey: 'nav.exercises', icon: 'exercise' },
    { to: '/history', labelKey: 'nav.history', icon: 'history' },
    { to: '/measurements', labelKey: 'nav.measurements', icon: 'monitoring' },
    { to: '/profile', labelKey: 'nav.profile', icon: 'flag' },
  ] },
  { labelKey: 'nav.modules.nutrition', items: [
    { to: '/nutrition', labelKey: 'nav.nutrition', icon: 'restaurant' },
    { to: '/foods', labelKey: 'nav.foods', icon: 'nutrition' },
  ] },
  { labelKey: 'nav.modules.finance', items: [
    { to: '/finance', labelKey: 'finance.title', icon: 'account_balance_wallet' },
    { to: '/finance/banking', labelKey: 'banking.title', icon: 'account_balance' },
  ] },
  { to: '/notifications', labelKey: 'notifications.title', icon: 'notifications' },
];
